"""Caminhos do Google Chrome e pastas de dados do programa."""

import os
import sys

CHROME_CANDIDATES = (
    r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
    r"%LocalAppData%\Google\Chrome\Application\chrome.exe",
)


def project_root():
    """Pasta do projeto (ou do bundle quando roda como .exe)."""
    bundled = getattr(sys, "_MEIPASS", None)
    if bundled:
        return bundled
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def resource_path(relative):
    """Caminho de um arquivo de apoio, se ele existir."""
    candidate = os.path.join(project_root(), relative)
    return candidate if os.path.exists(candidate) else ""


def app_data_dir():
    base = os.environ.get("APPDATA") or os.path.expanduser("~")
    path = os.path.join(base, "ChromeProfileManager")
    os.makedirs(path, exist_ok=True)
    return path


def local_install_dir():
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    return os.path.join(base, "ChromeProfileManager")


def logs_dir():
    path = os.path.join(app_data_dir(), "logs")
    os.makedirs(path, exist_ok=True)
    return path


def backups_dir():
    path = os.path.join(app_data_dir(), "backups")
    os.makedirs(path, exist_ok=True)
    return path


def config_path():
    return os.path.join(app_data_dir(), "config.json")


def sites_path():
    return os.path.join(app_data_dir(), "sites.json")


def database_path():
    return os.path.join(app_data_dir(), "cpm_local.db")


def sql_export_path():
    return os.path.join(app_data_dir(), "CHROME_PROFILE_MANAGER_DATABASE.sql")


def detect_chrome_path():
    for raw in CHROME_CANDIDATES:
        expanded = os.path.expandvars(raw)
        if os.path.isfile(expanded):
            return expanded
    for key in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
        base = os.environ.get(key)
        if not base:
            continue
        candidate = os.path.join(base, "Google", "Chrome", "Application", "chrome.exe")
        if os.path.isfile(candidate):
            return candidate
    return ""


def default_user_data_dir():
    local = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    return os.path.join(local, "Google", "Chrome", "User Data")


def chrome_avatar_path(profile_folder):
    """Retorna o caminho do arquivo de avatar do Chrome, se existir."""
    if not profile_folder or not os.path.isdir(profile_folder):
        return ""
    for candidate in ("Google Profile Picture.png", "Edge Profile Picture.png", "avatar.png"):
        full = os.path.join(profile_folder, candidate)
        if os.path.isfile(full):
            return full
    return ""