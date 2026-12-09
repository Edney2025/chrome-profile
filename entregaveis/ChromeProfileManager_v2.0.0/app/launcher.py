"""Abertura e fechamento seguro de perfis do Chrome, rastreando apenas o que foi iniciado aqui."""

import os
import subprocess
import threading
import time

try:
    import psutil
except ImportError:
    psutil = None

from .database import get_db
from .detector import is_profile_locked
from .logger import get_logger
from .sites import SiteError, normalize_url

log = get_logger("launcher")

CHROME_NAMES = {"chrome.exe", "chrome"}
CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0


class LauncherError(Exception):
    """Falha ao abrir ou fechar uma instancia do Chrome."""


def _iter_chrome_processes():
    if psutil is None:
        return
    for process in psutil.process_iter(["pid", "name", "cmdline"]):
        try:
            name = (process.info.get("name") or "").lower()
            if name not in CHROME_NAMES:
                continue
            cmdline = process.info.get("cmdline") or []
            if not cmdline:
                continue
            yield process.info["pid"], cmdline
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue


def _flag_value(cmdline, flag):
    for argument in cmdline:
        if argument.lower().startswith(flag):
            parts = argument.split("=", 1)
            if len(parts) == 2:
                return parts[1].strip('"')
    return None


def _is_child_process(cmdline):
    return any(argument.lower().startswith("--type=") for argument in cmdline)


def running_directories(user_data_dir=""):
    """Diretorios de perfil com janela aberta agora (somente processos principais)."""
    open_dirs = set()
    target = os.path.normcase(os.path.normpath(user_data_dir)) if user_data_dir else ""
    for _pid, cmdline in _iter_chrome_processes():
        if _is_child_process(cmdline):
            continue
        data_dir = _flag_value(cmdline, "--user-data-dir=")
        if data_dir and target and os.path.normcase(os.path.normpath(data_dir)) != target:
            continue
        profile_dir = _flag_value(cmdline, "--profile-directory=")
        open_dirs.add((profile_dir or "Default").lower())
    return open_dirs


def _terminate(pid, timeout=6.0):
    if psutil is None:
        return False
    try:
        process = psutil.Process(pid)
    except psutil.NoSuchProcess:
        return True
    except psutil.Error:
        return False

    if os.name == "nt":
        try:
            subprocess.run(
                ["taskkill", "/PID", str(pid)],
                capture_output=True,
                creationflags=CREATE_NO_WINDOW,
                check=False,
            )
        except OSError as exc:
            log.warning("taskkill falhou para %s: %s", pid, exc)
    else:
        try:
            process.terminate()
        except psutil.Error:
            pass

    try:
        process.wait(timeout=timeout)
        return True
    except psutil.TimeoutExpired:
        log.warning("Processo %s nao fechou sozinho, encerrando a forca", pid)
    except psutil.Error as exc:
        log.warning("Erro ao aguardar o processo %s: %s", pid, exc)
        return False

    try:
        process.kill()
        process.wait(timeout=timeout)
        return True
    except psutil.Error as exc:
        log.error("Nao foi possivel encerrar o processo %s: %s", pid, exc)
        return False


def _validate_directory_name(directory):
    clean = (directory or "").strip()
    if not clean or "/" in clean or "\\" in clean or ".." in clean:
        raise LauncherError("Nome de diretorio do perfil invalido.")
    return clean


def _validate_urls(urls):
    clean_urls = []
    seen = set()
    for raw in (urls or []):
        text = str(raw or "").strip()
        if not text:
            continue
        try:
            normalized = normalize_url(text)
        except SiteError as exc:
            raise LauncherError(f"URL invalida '{text}': {exc}") from exc
        if normalized not in seen:
            seen.add(normalized)
            clean_urls.append(normalized)
    if not clean_urls:
        raise LauncherError("Selecione pelo menos um site valido para abrir.")
    return clean_urls


class Launcher:
    """Controla apenas as janelas que o proprio gerenciador iniciou, com isolamento por perfil."""

    def __init__(self, config, db=None):
        self.config = config
        self.db = db or get_db()
        self._lock = threading.RLock()
        self.launched = {}
        self.profile_udd_map = {}
        self.last_opened = list(config.get("last_opened_profiles") or [])

    def chrome_path(self):
        return (self.config.get("chrome_path") or "").strip()

    def user_data_dir(self):
        return (self.config.get("user_data_dir") or "").strip()

    def set_profile_user_data_dirs(self, profiles_or_map):
        """Registra a pasta User Data de origem para cada perfil detectado (suporte a multiplas pastas)."""
        mapping = {}
        if isinstance(profiles_or_map, dict):
            for directory, udd in profiles_or_map.items():
                if directory and udd:
                    mapping[str(directory).lower()] = str(udd).strip()
        elif profiles_or_map:
            for item in profiles_or_map:
                directory = getattr(item, "directory", None)
                udd = getattr(item, "user_data_dir", None)
                if not udd and getattr(item, "path", None):
                    udd = os.path.dirname(item.path)
                if directory and udd:
                    mapping[str(directory).lower()] = str(udd).strip()
        with self._lock:
            self.profile_udd_map.update(mapping)

    def resolve_user_data_dir(self, directory, user_data_dir=None):
        if user_data_dir:
            return str(user_data_dir).strip()
        with self._lock:
            mapped = self.profile_udd_map.get((directory or "").lower())
        return mapped or self.user_data_dir()

    def open_directories(self):
        roots = {self.user_data_dir()}
        with self._lock:
            roots.update(self.profile_udd_map.values())
        open_dirs = set()
        for root in roots:
            if root:
                open_dirs.update(running_directories(root))
        if not any(roots):
            open_dirs.update(running_directories(""))
        return open_dirs

    def is_open(self, directory, user_data_dir=None):
        udd = self.resolve_user_data_dir(directory, user_data_dir)
        return directory.lower() in running_directories(udd)

    def is_managed(self, directory):
        with self._lock:
            return directory.lower() in self.launched

    def is_busy(self, directory, user_data_dir=None):
        """Retorna True se o perfil esta aberto ou possui arquivo de lock ativo."""
        udd = self.resolve_user_data_dir(directory, user_data_dir)
        if self.is_open(directory, user_data_dir=udd):
            return True
        if udd:
            return is_profile_locked(os.path.join(udd, directory))
        return False

    def window_counts(self):
        """Conta janelas/processos principais do Chrome: total, gerenciadas e externas."""
        open_dirs = self.open_directories()
        with self._lock:
            managed = len([k for k in self.launched if k in open_dirs])
        total = len(open_dirs)
        external = max(0, total - managed)
        return {"total": total, "managed": managed, "external": external}

    def open_profile_detailed(self, directory, urls, record_history=False, user_data_dir=None):
        directory = _validate_directory_name(directory)
        chrome = self.chrome_path()
        if not chrome or not os.path.isfile(chrome):
            raise LauncherError(
                "chrome.exe nao encontrado. Ajuste o caminho em Configuracoes."
            )
        clean_urls = _validate_urls(urls)
        udd = self.resolve_user_data_dir(directory, user_data_dir)
        if udd:
            profile_folder = os.path.join(udd, directory)
            if not os.path.isdir(profile_folder):
                raise LauncherError(
                    f"Pasta fisica do perfil '{directory}' nao encontrada em {udd}."
                )

        with self._lock:
            if self.is_open(directory, user_data_dir=udd):
                log.info("Perfil %s ja esta aberto, preservando janela atual", directory)
                return {
                    "directory": directory,
                    "user_data_dir": udd,
                    "status": "already_open",
                    "pid": (self.launched.get(directory.lower()) or {}).get("pid"),
                    "tabs_count": len(clean_urls),
                    "urls": list(clean_urls),
                    "message": "Perfil ja aberto no Chrome (preservado sem enviar abas).",
                }

            if udd and is_profile_locked(os.path.join(udd, directory)):
                log.warning("Perfil %s esta bloqueado por lockfile ativo", directory)
                return {
                    "directory": directory,
                    "user_data_dir": udd,
                    "status": "locked",
                    "pid": None,
                    "tabs_count": len(clean_urls),
                    "urls": list(clean_urls),
                    "message": "Perfil com arquivo de lock ativo (SingletonLock).",
                }

            arguments = [
                chrome,
                "--new-window",
                "--no-default-browser-check",
                f"--profile-directory={directory}",
            ]
            if udd:
                arguments.append(f"--user-data-dir={udd}")
            arguments.extend(clean_urls)

            creationflags = 0
            if os.name == "nt":
                creationflags = subprocess.CREATE_NEW_PROCESS_GROUP

            try:
                process = subprocess.Popen(
                    arguments,
                    close_fds=True,
                    shell=False,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    creationflags=creationflags,
                )
            except OSError as exc:
                log.error("Falha ao abrir o perfil %s: %s", directory, exc)
                raise LauncherError("Nao foi possivel iniciar o Chrome: %s" % exc) from exc

            key = directory.lower()
            self.launched[key] = {
                "directory": directory,
                "user_data_dir": udd,
                "pid": process.pid,
                "urls": list(clean_urls),
                "tabs_count": len(clean_urls),
                "started": time.time(),
            }
            if directory not in self.last_opened:
                self.last_opened.append(directory)
            self.config.set("last_opened_profiles", self.last_opened[-50:])
            self.config.save()

        log.info(
            "Perfil %s aberto (pid %s) com %d aba(s) isolada(s)",
            directory,
            process.pid,
            len(clean_urls),
        )
        if record_history:
            self.db.record_operation(
                "open_profile",
                target_summary=directory,
                status="success",
                opened_count=1,
                details=f"{len(clean_urls)} aba(s): {', '.join(clean_urls[:5])}",
            )
        return {
            "directory": directory,
            "user_data_dir": udd,
            "status": "opened",
            "pid": process.pid,
            "tabs_count": len(clean_urls),
            "urls": list(clean_urls),
            "message": f"Janela iniciada com {len(clean_urls)} aba(s) (PID {process.pid}).",
        }

    def open_profile(self, directory, urls, record_history=False, user_data_dir=None):
        res = self.open_profile_detailed(
            directory,
            urls,
            record_history=record_history,
            user_data_dir=user_data_dir,
        )
        return res["status"]

    def close_profile(self, directory, record_history=False):
        key = directory.lower()
        with self._lock:
            if key not in self.launched:
                log.warning("Perfil %s nao foi aberto pelo gerenciador (preservado)", directory)
                return "not_ours"
            record = dict(self.launched.get(key) or {})

        pids = set()
        recorded_pid = record.get("pid")
        if recorded_pid and psutil is not None:
            try:
                if psutil.Process(recorded_pid).is_running():
                    pids.add(recorded_pid)
            except psutil.Error:
                pass

        record_udd = record.get("user_data_dir") or self.resolve_user_data_dir(directory)
        target_udd = os.path.normcase(os.path.normpath(record_udd)) if record_udd else ""
        for pid, cmdline in _iter_chrome_processes():
            if _is_child_process(cmdline):
                continue
            data_dir = _flag_value(cmdline, "--user-data-dir=")
            if data_dir and target_udd and os.path.normcase(os.path.normpath(data_dir)) != target_udd:
                continue
            profile_dir = _flag_value(cmdline, "--profile-directory=")
            if (profile_dir or "Default").lower() == key:
                pids.add(pid)

        if not pids:
            with self._lock:
                self.launched.pop(key, None)
            log.info("Perfil %s ja estava fechado", directory)
            return "not_running"

        closed = any(_terminate(pid) for pid in pids)
        with self._lock:
            self.launched.pop(key, None)
        log.info("Perfil %s fechado (%d processo(s))", directory, len(pids))
        if record_history:
            self.db.record_operation(
                "close_profile",
                target_summary=directory,
                status="success" if closed else "failed",
                closed_count=1 if closed else 0,
                failed_count=0 if closed else 1,
            )
        return "closed" if closed else "failed"

    def restart_profile(self, directory, urls=None):
        """Fecha o perfil gerenciado (se aberto por nos) e reabre com os sites."""
        key = directory.lower()
        with self._lock:
            saved_record = dict(self.launched.get(key) or {})
        saved_urls = list(urls or saved_record.get("urls") or [])
        saved_udd = saved_record.get("user_data_dir")
        if saved_record:
            status = self.close_profile(directory)
            if status == "failed":
                return "failed"
            time.sleep(0.8)
        elif self.is_open(directory, user_data_dir=saved_udd):
            raise LauncherError(
                "Este perfil foi aberto fora do gerenciador e nao sera fechado por seguranca."
            )
        return self.open_profile(directory, saved_urls, record_history=True, user_data_dir=saved_udd)

    def managed_snapshot(self):
        with self._lock:
            return [dict(item) for item in self.launched.values()]

    def close_all(self):
        result = {"closed": 0, "skipped": 0, "failed": 0}
        with self._lock:
            keys = list(self.launched.keys())
            directories = [(self.launched[k] or {}).get("directory", k) for k in keys]
        for directory in directories:
            status = self.close_profile(directory)
            if status == "closed":
                result["closed"] += 1
            elif status == "failed":
                result["failed"] += 1
            else:
                result["skipped"] += 1
        self.db.record_operation(
            "close_all",
            target_summary="Todas as janelas gerenciadas",
            status="success" if result["failed"] == 0 else "partial",
            closed_count=result["closed"],
            failed_count=result["failed"],
        )
        return result