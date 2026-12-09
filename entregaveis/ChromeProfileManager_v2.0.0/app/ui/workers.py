"""Threads que executam abertura, fechamento e tarefas Supabase sem travar a interface."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import threading
import time

from PySide6.QtCore import QThread, Signal

from ..database import get_db
from ..detector import ProfileError, detect_profiles_multi
from ..launcher import LauncherError
from ..logger import get_logger

log = get_logger("workers")


class ProfileDetectWorker(QThread):
    """Executa deteccao automatica incremental de perfis Chrome em segundo plano sem travar a UI."""

    progress = Signal(int, int, str)
    profiles_ready = Signal(list)
    detection_failed = Signal(str)

    def __init__(self, primary_user_data_dir, extra_dirs=None, include_incomplete=False, parent=None):
        super().__init__(parent)
        self.primary_user_data_dir = primary_user_data_dir or ""
        self.extra_dirs = list(extra_dirs or [])
        self.include_incomplete = bool(include_incomplete)

    def run(self):
        try:
            profiles = detect_profiles_multi(
                self.primary_user_data_dir,
                extra_dirs=self.extra_dirs,
                db=get_db(),
                include_incomplete=self.include_incomplete,
                progress_callback=lambda cur, total, msg: self.progress.emit(cur, total, msg),
            )
            self.profiles_ready.emit(profiles)
        except ProfileError as exc:
            self.detection_failed.emit(str(exc))
        except Exception as exc:
            log.error("Erro inesperado na deteccao de perfis: %s", exc)
            self.detection_failed.emit("Erro de leitura ao detectar perfis: %s" % exc)


class OpenProfilesWorker(QThread):
    progress = Signal(int, int, str, str)
    progress_detail = Signal(dict)
    finished_ok = Signal(int, int, int, bool)
    finished_summary = Signal(dict)

    def __init__(
        self,
        launcher,
        directories,
        urls,
        per_profile_urls=None,
        user_data_dirs=None,
        mode="sequential",
        delay_ms=700,
        max_parallel=3,
        parent=None,
    ):
        super().__init__(parent)
        self.launcher = launcher
        self.directories = list(directories)
        self.urls = list(urls)
        self.per_profile_urls = dict(per_profile_urls or {})
        self.user_data_dirs = dict(user_data_dirs or {})
        self.mode = mode
        self.delay_ms = max(0, int(delay_ms))
        self.max_parallel = max(1, min(20, int(max_parallel)))
        self._pause_event = threading.Event()
        self._pause_event.set()
        self._cancelled = False
        self._lock = threading.Lock()

    def pause(self):
        self._pause_event.clear()

    def resume(self):
        self._pause_event.set()

    def is_paused(self):
        return not self._pause_event.is_set()

    def cancel(self):
        self._cancelled = True
        self._pause_event.set()

    def _urls_for(self, directory):
        custom = self.per_profile_urls.get(directory)
        if custom is None:
            custom = self.per_profile_urls.get(directory.lower())
        if custom is not None:
            return list(custom)
        return list(self.urls)

    def _udd_for(self, directory):
        return self.user_data_dirs.get(directory) or self.user_data_dirs.get(directory.lower())

    def _open_one(self, directory):
        if self._cancelled:
            return {
                "directory": directory,
                "status": "cancelled",
                "pid": None,
                "tabs_count": len(self._urls_for(directory)),
                "urls": self._urls_for(directory),
                "message": "Cancelado antes de iniciar.",
            }
        self._pause_event.wait()
        if self._cancelled:
            return {
                "directory": directory,
                "status": "cancelled",
                "pid": None,
                "tabs_count": len(self._urls_for(directory)),
                "urls": self._urls_for(directory),
                "message": "Cancelado na fila.",
            }
        target_urls = self._urls_for(directory)
        if not target_urls:
            return {
                "directory": directory,
                "status": "failed",
                "pid": None,
                "tabs_count": 0,
                "urls": [],
                "message": "Perfil sem sites configurados.",
            }
        try:
            detail = self.launcher.open_profile_detailed(
                directory,
                target_urls,
                user_data_dir=self._udd_for(directory),
            )
            return detail
        except LauncherError as exc:
            log.error("Falha ao abrir %s: %s", directory, exc)
            return {
                "directory": directory,
                "status": "failed",
                "pid": None,
                "tabs_count": len(target_urls),
                "urls": target_urls,
                "message": str(exc),
            }

    def run(self):
        started = time.monotonic()
        total = len(self.directories)
        counts = {"opened": 0, "already_open": 0, "locked": 0, "failed": 0, "cancelled": 0}
        rows = []

        use_pool = self.mode == "parallel" and self.max_parallel > 1
        concurrency = self.max_parallel if use_pool else 1

        if concurrency > 1 and total > 1:
            slots = threading.Semaphore(concurrency)
            in_flight = []
            with ThreadPoolExecutor(max_workers=concurrency) as pool:
                done = 0
                for idx, directory in enumerate(self.directories):
                    while not self._pause_event.is_set() and not self._cancelled:
                        self.msleep(80)
                    if self._cancelled:
                        detail = {
                            "index": done + 1,
                            "total": total,
                            "directory": directory,
                            "status": "cancelled",
                            "pid": None,
                            "tabs_count": len(self._urls_for(directory)),
                            "urls": self._urls_for(directory),
                            "message": "Cancelado pelo usuario na fila.",
                        }
                        counts["cancelled"] += 1
                        done += 1
                        rows.append(detail)
                        self.progress.emit(done, total, directory, "cancelled")
                        self.progress_detail.emit(detail)
                        continue

                    slots.acquire()
                    if self._cancelled:
                        slots.release()
                        continue

                    def _run_slot(d=directory):
                        try:
                            return self._open_one(d)
                        finally:
                            slots.release()

                    fut = pool.submit(_run_slot)
                    in_flight.append((directory, fut))
                    if self.delay_ms and idx + 1 < total and not self._cancelled:
                        step_delay = min(self.delay_ms, 250)
                        self.msleep(step_delay)

                for _directory, future in in_flight:
                    res = future.result()
                    status = res.get("status", "failed")
                    counts[status] = counts.get(status, 0) + 1
                    done += 1
                    res["index"] = done
                    res["total"] = total
                    rows.append(res)
                    self.progress.emit(done, total, res["directory"], status)
                    self.progress_detail.emit(res)
        else:
            for index, directory in enumerate(self.directories, start=1):
                while not self._pause_event.is_set() and not self._cancelled:
                    self.msleep(80)
                if self._cancelled:
                    res = {
                        "index": index,
                        "total": total,
                        "directory": directory,
                        "status": "cancelled",
                        "pid": None,
                        "tabs_count": len(self._urls_for(directory)),
                        "urls": self._urls_for(directory),
                        "message": "Cancelado pelo usuario na fila.",
                    }
                else:
                    res = self._open_one(directory)
                    res["index"] = index
                    res["total"] = total
                status = res.get("status", "failed")
                counts[status] = counts.get(status, 0) + 1
                rows.append(res)
                self.progress.emit(index, total, directory, status)
                self.progress_detail.emit(res)

                if self.delay_ms and index < total and not self._cancelled:
                    slept = 0
                    while slept < self.delay_ms and not self._cancelled:
                        if not self._pause_event.is_set():
                            self.msleep(80)
                            continue
                        step = min(100, self.delay_ms - slept)
                        self.msleep(step)
                        slept += step

        elapsed_ms = int((time.monotonic() - started) * 1000)
        skipped = counts["already_open"] + counts["locked"]
        get_db().record_operation(
            "open_batch",
            target_summary=f"{len(self.directories)} perfil(is)",
            status="cancelled" if self._cancelled else ("success" if counts["failed"] == 0 else "partial"),
            opened_count=counts["opened"],
            failed_count=counts["failed"],
            duration_ms=elapsed_ms,
            details=f"Concorrencia: {concurrency} · Ja abertos: {counts['already_open']} · Lock: {counts['locked']}",
        )
        self.finished_ok.emit(counts["opened"], skipped, counts["failed"], self._cancelled)
        self.finished_summary.emit(
            {
                "opened": counts["opened"],
                "already_open": counts["already_open"],
                "locked": counts["locked"],
                "cancelled": counts["cancelled"],
                "failed": counts["failed"],
                "was_cancelled": self._cancelled,
                "duration_ms": elapsed_ms,
                "rows": rows,
            }
        )


class CloseProfilesWorker(QThread):
    finished_ok = Signal(int, int)

    def __init__(self, launcher, directories, parent=None):
        super().__init__(parent)
        self.launcher = launcher
        self.directories = list(directories)

    def run(self):
        started = time.monotonic()
        closed = 0
        skipped = 0
        for directory in self.directories:
            status = self.launcher.close_profile(directory)
            if status == "closed":
                closed += 1
            else:
                skipped += 1
        elapsed_ms = int((time.monotonic() - started) * 1000)
        get_db().record_operation(
            "close_batch",
            target_summary=f"{len(self.directories)} perfil(is)",
            status="success",
            closed_count=closed,
            duration_ms=elapsed_ms,
            details=f"Ignorados (externos/fechados): {skipped}",
        )
        self.finished_ok.emit(closed, skipped)


class SupabaseTaskWorker(QThread):
    completed = Signal(dict)

    def __init__(self, fn, *args, **kwargs):
        super().__init__()
        self.fn = fn
        self.args = args
        self.kwargs = kwargs

    def run(self):
        try:
            result = self.fn(*self.args, **self.kwargs)
            self.completed.emit(result if isinstance(result, dict) else {"ok": True, "result": result})
        except Exception as exc:
            self.completed.emit({"ok": False, "message": str(exc)})