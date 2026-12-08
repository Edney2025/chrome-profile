"""Abertura e fechamento seguro de perfis do Chrome, rastreando apenas o que foi iniciado aqui."""

import os
import subprocess
import time

try:
    import psutil
except ImportError:
    psutil = None

from .database import get_db
from .detector import is_profile_locked
from .logger import get_logger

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


class Launcher:
    """Controla apenas as janelas que o proprio gerenciador iniciou."""

    def __init__(self, config, db=None):
        self.config = config
        self.db = db or get_db()
        self.launched = {}
        self.last_opened = list(config.get("last_opened_profiles") or [])

    def chrome_path(self):
        return (self.config.get("chrome_path") or "").strip()

    def user_data_dir(self):
        return (self.config.get("user_data_dir") or "").strip()

    def open_directories(self):
        return running_directories(self.user_data_dir())

    def is_open(self, directory):
        return directory.lower() in self.open_directories()

    def is_managed(self, directory):
        return directory.lower() in self.launched

    def is_busy(self, directory):
        """Retorna True se o perfil esta aberto ou possui arquivo de lock ativo."""
        if self.is_open(directory):
            return True
        udd = self.user_data_dir()
        if udd:
            return is_profile_locked(os.path.join(udd, directory))
        return False

    def window_counts(self):
        """Conta janelas/processos principais do Chrome: total, gerenciadas e externas."""
        open_dirs = self.open_directories()
        managed = len([k for k in self.launched if k in open_dirs])
        total = len(open_dirs)
        external = max(0, total - managed)
        return {"total": total, "managed": managed, "external": external}

    def open_profile(self, directory, urls, record_history=False):
        chrome = self.chrome_path()
        if not chrome or not os.path.isfile(chrome):
            raise LauncherError(
                "chrome.exe nao encontrado. Ajuste o caminho em Configuracoes."
            )
        clean_urls = [u for u in (urls or []) if u]
        if not clean_urls:
            raise LauncherError("Selecione pelo menos um site para abrir.")
        if self.is_open(directory):
            log.info("Perfil %s ja esta aberto, ignorando", directory)
            return "already_open"

        arguments = [
            chrome,
            "--new-window",
            "--no-default-browser-check",
            f"--profile-directory={directory}",
        ]
        udd = self.user_data_dir()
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
            "pid": process.pid,
            "urls": list(clean_urls),
            "started": time.time(),
        }
        if directory not in self.last_opened:
            self.last_opened.append(directory)
        self.config.set("last_opened_profiles", self.last_opened[-30:])
        self.config.save()

        log.info(
            "Perfil %s aberto (pid %s) com %d aba(s)", directory, process.pid, len(clean_urls)
        )
        if record_history:
            self.db.record_operation(
                "open_profile",
                target_summary=directory,
                status="success",
                opened_count=1,
                details=f"{len(clean_urls)} aba(s): {', '.join(clean_urls[:5])}",
            )
        return "opened"

    def close_profile(self, directory, record_history=False):
        key = directory.lower()
        if key not in self.launched:
            log.warning("Perfil %s nao foi aberto pelo gerenciador (preservado)", directory)
            return "not_ours"

        pids = set()
        record = self.launched.get(key) or {}
        recorded_pid = record.get("pid")
        if recorded_pid and psutil is not None:
            try:
                if psutil.Process(recorded_pid).is_running():
                    pids.add(recorded_pid)
            except psutil.Error:
                pass

        target_udd = os.path.normcase(os.path.normpath(self.user_data_dir())) if self.user_data_dir() else ""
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
            self.launched.pop(key, None)
            log.info("Perfil %s ja estava fechado", directory)
            return "not_running"

        closed = any(_terminate(pid) for pid in pids)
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
        saved_urls = list(urls or (self.launched.get(key) or {}).get("urls") or [])
        if key in self.launched:
            status = self.close_profile(directory)
            if status == "failed":
                return "failed"
            time.sleep(0.8)
        elif self.is_open(directory):
            raise LauncherError(
                "Este perfil foi aberto fora do gerenciador e nao sera fechado por seguranca."
            )
        return self.open_profile(directory, saved_urls, record_history=True)

    def close_all(self):
        result = {"closed": 0, "skipped": 0, "failed": 0}
        for key in list(self.launched.keys()):
            directory = self.launched[key].get("directory", key)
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