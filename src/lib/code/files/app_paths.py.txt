"""Caminhos do Google Chrome e pastas de dados do programa."""

import os
import shutil
import sys

CHROME_CANDIDATES = (
    r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
    r"%LocalAppData%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles%\Google\Chrome Beta\Application\chrome.exe",
    r"%LocalAppData%\Google\Chrome SxS\Application\chrome.exe",
    r"%LocalAppData%\Chromium\Application\chrome.exe",
)

DRIVE_SUBPATHS = (
    os.path.join("Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    os.path.join("Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    os.path.join("Google", "Chrome", "Application", "chrome.exe"),
    os.path.join("Chrome", "Application", "chrome.exe"),
    os.path.join("Program Files", "Google", "Chrome Beta", "Application", "chrome.exe"),
    os.path.join("Program Files", "Chromium", "Application", "chrome.exe"),
)

USER_DATA_CANDIDATES = (
    ("Google", "Chrome", "User Data"),
    ("Google", "Chrome Beta", "User Data"),
    ("Google", "Chrome SxS", "User Data"),
    ("Chromium", "User Data"),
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


def custom_avatars_dir():
    """Pasta exclusiva do gerenciador para imagens personalizadas dos cartoes (nunca altera o Chrome)."""
    path = os.path.join(app_data_dir(), "avatars")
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


def _detect_chrome_from_registry():
    if os.name != "nt":
        return ""
    try:
        import winreg
    except ImportError:
        return ""

    subkeys = (
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe",
        r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe",
    )
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for subkey in subkeys:
            try:
                with winreg.OpenKey(hive, subkey) as key:
                    val, _ = winreg.QueryValueEx(key, "")
                    if val and os.path.isfile(val):
                        return val
            except OSError:
                continue
    return ""


def detect_chrome_path():
    for raw in CHROME_CANDIDATES:
        expanded = os.path.expandvars(raw)
        if os.path.isfile(expanded):
            return expanded

    for key in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
        base = os.environ.get(key)
        if not base:
            continue
        for parts in (
            ("Google", "Chrome", "Application", "chrome.exe"),
            ("Google", "Chrome Beta", "Application", "chrome.exe"),
            ("Chromium", "Application", "chrome.exe"),
        ):
            candidate = os.path.join(base, *parts)
            if os.path.isfile(candidate):
                return candidate

    reg_path = _detect_chrome_from_registry()
    if reg_path:
        return reg_path

    for exe_name in ("chrome.exe", "chrome", "google-chrome", "chromium"):
        found = shutil.which(exe_name)
        if found and os.path.isfile(found):
            return found

    if os.name == "nt":
        for letter in "CDEFGHIJKLMNOPQRSTUVWXYZ":
            root = f"{letter}:\\"
            if not os.path.isdir(root):
                continue
            for rel in DRIVE_SUBPATHS:
                candidate = os.path.join(root, rel)
                if os.path.isfile(candidate):
                    return candidate

    return ""


def default_user_data_dir():
    local = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    primary = os.path.join(local, "Google", "Chrome", "User Data")
    if os.path.isdir(primary):
        return primary
    for parts in USER_DATA_CANDIDATES[1:]:
        alt = os.path.join(local, *parts)
        if os.path.isdir(alt):
            return alt
    return primary


def discover_user_data_dirs():
    """Retorna pastas User Data compativeis encontradas no sistema (somente leitura)."""
    local = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    found = []
    seen = set()
    for parts in USER_DATA_CANDIDATES:
        candidate = os.path.join(local, *parts)
        norm = os.path.normcase(os.path.abspath(candidate))
        if norm not in seen and os.path.isdir(candidate):
            seen.add(norm)
            found.append(candidate)
    if os.name == "nt":
        for letter in "CDEFGHIJKLMNOPQRSTUVWXYZ":
            root = f"{letter}:\\"
            if not os.path.isdir(root):
                continue
            for tail in (
                os.path.join("Chrome", "User Data"),
                os.path.join("Google", "Chrome", "User Data"),
            ):
                candidate = os.path.join(root, tail)
                norm = os.path.normcase(os.path.abspath(candidate))
                if norm not in seen and os.path.isdir(candidate):
                    seen.add(norm)
                    found.append(candidate)
    return found


def chrome_avatar_path(profile_folder):
    """Retorna o caminho do arquivo de avatar do Chrome, se existir."""
    if not profile_folder or not os.path.isdir(profile_folder):
        return ""
    for candidate in ("Google Profile Picture.png", "Edge Profile Picture.png", "avatar.png"):
        full = os.path.join(profile_folder, candidate)
        if os.path.isfile(full):
            return full
    return ""