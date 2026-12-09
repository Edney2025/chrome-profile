"""Chrome Profile Manager - ponto de entrada (GUI e execucao agendada sem interface)."""

import argparse
import json
import sys
import time

from app import __version__
from app.automations import get_last_operation, get_routine_execution_plan
from app.config import Config
from app.database import get_db
from app.detector import ProfileError, detect_profiles_multi
from app.icon_builder import ensure_app_icon
from app.launcher import Launcher, LauncherError
from app.logger import get_logger
from app.paths import resource_path


def list_profiles_headless(config):
    """Lista perfis detectados no Chrome sem abrir a interface grafica."""
    db = get_db()
    udd = config.get("user_data_dir") or ""
    extra = config.get("extra_user_data_dirs") or []
    try:
        profiles = detect_profiles_multi(udd, extra_dirs=extra, db=db)
        payload = {
            "status": "ok",
            "version": __version__,
            "user_data_dir": udd,
            "count": len(profiles),
            "profiles": [
                {
                    "directory": p.directory,
                    "name": p.name,
                    "nickname": p.nickname,
                    "account": p.account,
                    "is_favorite": p.is_favorite,
                    "is_locked": p.is_locked,
                }
                for p in profiles
            ],
        }
    except ProfileError as exc:
        payload = {
            "status": "empty",
            "version": __version__,
            "user_data_dir": udd,
            "count": 0,
            "profiles": [],
            "message": str(exc),
        }
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


def run_routine_headless(routine_id, config):
    """Executa uma rotina agendada sem abrir a interface grafica."""
    log = get_logger("scheduler")
    db = get_db()
    launcher = Launcher(config, db=db)
    plan = get_routine_execution_plan(routine_id, db=db)
    dirs = plan.get("directories") or []
    urls = plan.get("urls") or []
    per_prof = plan.get("per_profile_urls") or {}
    delay_ms = int(plan.get("delay_ms") or 700)

    opened = 0
    failed = 0
    for idx, directory in enumerate(dirs):
        target_urls = per_prof.get(directory) or urls
        try:
            res = launcher.open_profile(directory, target_urls)
            if res == "opened":
                opened += 1
        except LauncherError as exc:
            failed += 1
            log.error("Falha na rotina %s (%s): %s", routine_id, directory, exc)
        if delay_ms > 0 and idx + 1 < len(dirs):
            time.sleep(delay_ms / 1000.0)

    db.record_operation(
        "scheduled_routine",
        target_summary=plan["routine"]["name"],
        status="success" if failed == 0 else "partial",
        opened_count=opened,
        failed_count=failed,
        details="Execucao automatica sem interface",
    )
    log.info("Rotina agendada %s finalizada: %d aberto(s), %d falha(s)", routine_id, opened, failed)
    return 0 if failed == 0 else 1


def repeat_last_headless(config):
    """Repete a ultima operacao registrada em modo headless."""
    db = get_db()
    op = get_last_operation(db)
    if not op or not op.get("directories"):
        print(json.dumps({"status": "empty", "message": "Nenhuma operacao anterior registrada."}, ensure_ascii=False))
        return 1
    launcher = Launcher(config, db=db)
    opened = 0
    failed = 0
    per_prof = op.get("per_profile_urls") or {}
    urls = op.get("urls") or []
    for directory in op.get("directories") or []:
        target_urls = per_prof.get(directory) or urls
        try:
            if launcher.open_profile(directory, target_urls) == "opened":
                opened += 1
        except LauncherError:
            failed += 1
    print(json.dumps({"status": "ok" if failed == 0 else "partial", "opened": opened, "failed": failed}, ensure_ascii=False))
    return 0 if failed == 0 else 1


def main():
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--run-routine", dest="routine_id", default="")
    parser.add_argument("--list-profiles", action="store_true")
    parser.add_argument("--repeat-last", action="store_true")
    parser.add_argument("--serve-api", action="store_true")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--version", action="store_true")
    args, qt_args = parser.parse_known_args()

    if args.version:
        print(f"Chrome Profile Manager v{__version__}")
        return 0

    logger = get_logger("app")
    config = Config.load()

    if args.list_profiles:
        return list_profiles_headless(config)

    if args.repeat_last:
        return repeat_last_headless(config)

    if args.routine_id:
        return run_routine_headless(args.routine_id, config)

    if args.serve_api:
        from app.local_api import serve_headless

        port = int(args.port or config.get("local_api_port") or 47832)
        return serve_headless(config, port=port)

    from PySide6.QtGui import QIcon
    from PySide6.QtWidgets import QApplication
    from app.theme import apply_theme
    from app.ui.main_window import MainWindow

    QApplication.setApplicationName("Chrome Profile Manager")
    QApplication.setOrganizationName("ChromeProfileManager")

    app = QApplication([sys.argv[0]] + qt_args)
    app.setStyle("Fusion")

    logger.info("Chrome Profile Manager iniciado")
    logger.info("chrome.exe: %s", config.get("chrome_path") or "(nao encontrado)")
    logger.info("Pasta de perfis: %s", config.get("user_data_dir"))

    icon_path = resource_path("assets/icon.ico") or ensure_app_icon()
    if icon_path:
        app.setWindowIcon(QIcon(icon_path))

    apply_theme(app, theme=config.get("theme") or "dark")

    window = MainWindow(config)
    window.show()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())