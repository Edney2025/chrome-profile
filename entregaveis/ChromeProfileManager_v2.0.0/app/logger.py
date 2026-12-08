"""Log em arquivo rotativo, compartilhado por todos os modulos."""

import logging
import os
from logging.handlers import RotatingFileHandler

from .paths import logs_dir

_CONFIGURED = False
LOG_FILE = ""


def _configure():
    global _CONFIGURED, LOG_FILE
    if _CONFIGURED:
        return

    LOG_FILE = os.path.join(logs_dir(), "app.log")
    root = logging.getLogger("cpm")
    root.setLevel(logging.INFO)
    root.propagate = False
    if root.handlers:
        _CONFIGURED = True
        return

    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-7s | %(name)-14s | %(message)s",
        datefmt="%d/%m/%Y %H:%M:%S",
    )

    try:
        file_handler = RotatingFileHandler(
            LOG_FILE, maxBytes=1_500_000, backupCount=5, encoding="utf-8"
        )
        file_handler.setFormatter(formatter)
        root.addHandler(file_handler)
    except OSError:
        pass

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    root.addHandler(stream_handler)
    _CONFIGURED = True


def get_logger(name="cpm"):
    _configure()
    return logging.getLogger("cpm." + name)


def log_file_path():
    _configure()
    return LOG_FILE


def read_recent_logs(limit=600, level=None, search=""):
    """Le linhas recentes do log com filtro opcional de nivel e busca textual."""
    path = log_file_path()
    if not path or not os.path.isfile(path):
        return []
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            lines = handle.readlines()
    except OSError:
        return []

    filtered = []
    lvl = (level or "").strip().upper()
    term = (search or "").strip().lower()
    for line in lines:
        if lvl and lvl != "TODOS" and f"| {lvl}" not in line:
            continue
        if term and term not in line.lower():
            continue
        filtered.append(line)
    return filtered[-limit:]


def clear_logs():
    """Limpa o arquivo de log atual preservando o handler ativo."""
    path = log_file_path()
    if not path or not os.path.isfile(path):
        return True
    try:
        with open(path, "w", encoding="utf-8") as handle:
            handle.write("")
        return True
    except OSError:
        return False