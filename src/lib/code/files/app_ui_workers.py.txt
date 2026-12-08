"""Threads que executam abertura, fechamento e tarefas Supabase sem travar a interface."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import threading
import time

from PySide6.QtCore import QThread, Signal

from ..database import get_db
from ..launcher import LauncherError
from ..logger import get_logger

log = get_logger("workers")


class OpenProfilesWorker(QThread):
    progress = Signal(int, int, str, str)
    finished_ok = Signal(int, int, int, bool)

    def __init__(
        self,
        launcher,
        directories,
        urls,
        per_profile_urls=None,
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
        self.mode = mode
        self.delay_ms = max(0, int(delay_ms))
        self.max_parallel = max(1, int(max_parallel))
        self._pause_event = threading.Event()
        self._pause_event.set()
        self._cancelled = False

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
        custom = self.per_profile_urls.get(directory) or self.per_profile_urls.get(directory.lower())
        return list(custom) if custom else list(self.urls)

    def _open_one(self, directory):
        if self._cancelled:
            return "cancelled"
        self._pause_event.wait()
        if self._cancelled:
            return "cancelled"
        try:
            return self.launcher.open_profile(directory, self._urls_for(directory))
        except LauncherError as exc:
            log.error("Falha ao abrir %s: %s", directory, exc)
            return "failed"

    def run(self):
        started = time.monotonic()
        total = len(self.directories)
        counts = {"opened": 0, "already_open": 0, "failed": 0, "cancelled": 0}

        if self.mode == "parallel":
            with ThreadPoolExecutor(max_workers=self.max_parallel) as pool:
                futures = {}
                for item in self.directories:
                    if self._cancelled:
                        break
                    futures[pool.submit(self._open_one, item)] = item
                done = 0
                for future in as_completed(futures):
                    directory = futures[future]
                    status = future.result()
                    counts[status] = counts.get(status, 0) + 1
                    done += 1
                    self.progress.emit(done, total, directory, status)
        else:
            for index, directory in enumerate(self.directories, start=1):
                if self._cancelled:
                    break
                self._pause_event.wait()
                if self._cancelled:
                    break
                status = self._open_one(directory)
                counts[status] = counts.get(status, 0) + 1
                self.progress.emit(index, total, directory, status)
                if self.delay_ms and index < total and not self._cancelled:
                    slept = 0
                    while slept < self.delay_ms and not self._cancelled:
                        self._pause_event.wait()
                        step = min(100, self.delay_ms - slept)
                        self.msleep(step)
                        slept += step

        elapsed_ms = int((time.monotonic() - started) * 1000)
        get_db().record_operation(
            "open_batch",
            target_summary=f"{len(self.directories)} perfil(is)",
            status="cancelled" if self._cancelled else ("success" if counts["failed"] == 0 else "partial"),
            opened_count=counts["opened"],
            failed_count=counts["failed"],
            duration_ms=elapsed_ms,
            details=f"Modo: {self.mode} · Ignorados: {counts['already_open']}",
        )
        self.finished_ok.emit(counts["opened"], counts["already_open"], counts["failed"], self._cancelled)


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