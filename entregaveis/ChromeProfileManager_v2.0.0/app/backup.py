"""Backup, restauracao, atualizacao segura e desinstalacao sem tocar nos perfis do Chrome."""

from datetime import datetime
import json
import os
import shutil
import zipfile

from . import __version__
from .logger import get_logger
from .paths import (
    app_data_dir,
    backups_dir,
    config_path,
    custom_avatars_dir,
    database_path,
    local_install_dir,
    sites_path,
)

log = get_logger("backup")


class BackupError(Exception):
    """Erro ao gerar ou restaurar backup."""


def create_backup_zip(destination_zip=None):
    """Cria um ZIP contendo config.json, sites.json, cpm_local.db e avatares personalizados."""
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = destination_zip or os.path.join(backups_dir(), f"cpm_backup_{stamp}.zip")
    os.makedirs(os.path.dirname(os.path.abspath(dest)), exist_ok=True)

    candidates = [
        ("config.json", config_path()),
        ("sites.json", sites_path()),
        ("cpm_local.db", database_path()),
    ]
    manifest = {
        "app": "Chrome Profile Manager",
        "version": __version__,
        "created_at": datetime.now().isoformat(),
        "files": [],
    }
    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arcname, filepath in candidates:
            if os.path.isfile(filepath):
                zf.write(filepath, arcname=arcname)
                manifest["files"].append(arcname)
        avatars_folder = custom_avatars_dir()
        if os.path.isdir(avatars_folder):
            for fname in sorted(os.listdir(avatars_folder)):
                full = os.path.join(avatars_folder, fname)
                if os.path.isfile(full):
                    arcname = f"avatars/{fname}"
                    zf.write(full, arcname=arcname)
                    manifest["files"].append(arcname)
        zf.writestr("backup_manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False))

    log.info("Backup criado em %s (%d arquivos)", dest, len(manifest["files"]))
    return dest, manifest


def restore_backup_zip(source_zip):
    """Valida integridade do ZIP de backup e restaura configuracoes, avatares e banco local."""
    if not source_zip or not os.path.isfile(source_zip):
        raise BackupError("Arquivo de backup nao encontrado.")

    try:
        with zipfile.ZipFile(source_zip, "r") as zf:
            names = set(zf.namelist())
            if "backup_manifest.json" not in names:
                raise BackupError("Arquivo invalido: backup_manifest.json ausente.")
            manifest = json.loads(zf.read("backup_manifest.json").decode("utf-8"))
            if manifest.get("app") != "Chrome Profile Manager":
                raise BackupError("Backup nao pertence ao Chrome Profile Manager.")

            create_backup_zip(
                os.path.join(backups_dir(), f"pre_restore_{datetime.now().strftime('%Y%m%d_%H%M%S')}.zip")
            )

            target_map = {
                "config.json": config_path(),
                "sites.json": sites_path(),
                "cpm_local.db": database_path(),
            }
            restored = []
            for name, dest_path in target_map.items():
                if name in names:
                    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
                    with open(dest_path, "wb") as out:
                        out.write(zf.read(name))
                    restored.append(name)

            avatars_dest = custom_avatars_dir()
            for name in sorted(names):
                if name.startswith("avatars/") and not name.endswith("/"):
                    safe_name = os.path.basename(name)
                    if not safe_name:
                        continue
                    os.makedirs(avatars_dest, exist_ok=True)
                    with open(os.path.join(avatars_dest, safe_name), "wb") as out:
                        out.write(zf.read(name))
                    restored.append(name)
    except zipfile.BadZipFile as exc:
        raise BackupError("Arquivo ZIP corrompido.") from exc

    log.info("Backup restaurado de %s: %s", source_zip, ", ".join(restored))
    return restored


def _parse_semver(ver):
    parts = []
    for piece in str(ver or "0.0.0").lstrip("v").split("."):
        try:
            parts.append(int(piece.split("-")[0]))
        except ValueError:
            parts.append(0)
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])


def check_for_updates(supabase_client=None):
    """Verifica se ha versao mais recente no Supabase (app_versions) sem baixar codigo nao verificado."""
    if supabase_client is None or not supabase_client.is_configured():
        return {
            "checked": False,
            "has_update": False,
            "current_version": __version__,
            "latest_version": __version__,
            "message": "Conecte o Supabase para verificar atualizacoes seguras.",
        }
    try:
        rows = supabase_client.fetch_rows("app_versions", limit=20)
        if not rows:
            return {
                "checked": True,
                "has_update": False,
                "current_version": __version__,
                "latest_version": __version__,
                "message": "Voce ja esta na versao mais recente.",
            }
        rows.sort(key=lambda r: _parse_semver(r.get("version")), reverse=True)
        latest = rows[0]
        latest_ver = latest.get("version") or __version__
        has_update = _parse_semver(latest_ver) > _parse_semver(__version__)
        if has_update:
            create_backup_zip()
        return {
            "checked": True,
            "has_update": has_update,
            "current_version": __version__,
            "latest_version": latest_ver,
            "release_notes": latest.get("release_notes") or "",
            "download_url": latest.get("download_url") or "",
            "message": (
                f"Nova versao disponivel: v{latest_ver} (atual: v{__version__}). Backup preventivo criado."
                if has_update
                else f"Sistema atualizado (v{__version__})."
            ),
        }
    except Exception as exc:
        return {
            "checked": False,
            "has_update": False,
            "current_version": __version__,
            "latest_version": __version__,
            "message": f"Nao foi possivel verificar atualizacoes: {exc}",
        }


def safe_uninstall_summary(remove_user_data=False):
    """Desinstalacao segura: remove apenas pastas do gerenciador e NUNCA toca no Google Chrome."""
    removed = []
    local_dir = local_install_dir()
    if os.path.isdir(local_dir):
        shutil.rmtree(local_dir, ignore_errors=True)
        removed.append(local_dir)
    if remove_user_data:
        app_dir = app_data_dir()
        if os.path.isdir(app_dir):
            shutil.rmtree(app_dir, ignore_errors=True)
            removed.append(app_dir)
    return {
        "removed": removed,
        "chrome_profiles_preserved": True,
        "message": "Desinstalacao concluida. Os perfis originais do Google Chrome foram preservados.",
    }
