"""Deteccao automatica dos perfis existentes no Google Chrome."""

from dataclasses import dataclass, field
from datetime import datetime, timedelta
import json
import os
from typing import List, Optional

from .database import get_db
from .logger import get_logger
from .paths import chrome_avatar_path

log = get_logger("detector")

CHROME_EPOCH = datetime(1601, 1, 1)


class ProfileError(Exception):
    """Falha ao localizar a pasta de perfis ou ler os dados do Chrome."""


@dataclass
class ChromeProfile:
    directory: str
    name: str
    path: str
    account: str = ""
    avatar: str = ""
    avatar_file: str = ""
    last_used: Optional[datetime] = None
    nickname: str = ""
    is_favorite: bool = False
    default_site_id: Optional[str] = None
    is_locked: bool = False
    groups: List[str] = field(default_factory=list)

    @property
    def key(self):
        return self.directory.lower()

    @property
    def display_title(self):
        return self.nickname.strip() or self.name or self.directory


def _chrome_time(value):
    """Converte o horario do Chrome (microssegundos desde 1601) em datetime."""
    try:
        if not value:
            return None
        return CHROME_EPOCH + timedelta(microseconds=int(value))
    except (TypeError, ValueError):
        return None


def _read_json(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            return json.load(handle)
    except (OSError, ValueError) as exc:
        log.warning("Nao foi possivel ler %s: %s", path, exc)
        return {}


def _is_profile_folder(path):
    return os.path.isfile(os.path.join(path, "Preferences")) or os.path.isfile(
        os.path.join(path, "Secure Preferences")
    )


def is_profile_locked(profile_path):
    """Detecta se a pasta do perfil possui arquivos de lock ativos no sistema."""
    if not profile_path or not os.path.isdir(profile_path):
        return False
    for marker in ("SingletonLock", "lockfile", ".parentlock"):
        if os.path.exists(os.path.join(profile_path, marker)):
            return True
    return False


def scan_profile_folders(user_data_dir):
    """Varre a pasta User Data atras de Default, Profile 1, Profile 2..."""
    found = []
    try:
        entries = os.listdir(user_data_dir)
    except OSError as exc:
        raise ProfileError("Nao foi possivel ler a pasta de perfis: %s" % exc) from exc
    for entry in entries:
        full = os.path.join(user_data_dir, entry)
        if not os.path.isdir(full):
            continue
        lower = entry.lower()
        if lower == "default" or lower.startswith("profile ") or lower == "guest profile":
            if _is_profile_folder(full):
                found.append(entry)
    return found


def detect_profiles(user_data_dir, db=None):
    """Retorna a lista de perfis encontrados, mesclando favoritos e apelidos locais sem alterar o Chrome."""
    if not user_data_dir:
        raise ProfileError("O caminho dos perfis do Chrome nao foi configurado.")
    if not os.path.isdir(user_data_dir):
        raise ProfileError("Pasta de dados do Chrome nao encontrada: %s" % user_data_dir)

    local_state = _read_json(os.path.join(user_data_dir, "Local State"))
    info_cache = {}
    if isinstance(local_state, dict):
        profile_section = local_state.get("profile") or {}
        if isinstance(profile_section, dict):
            info_cache = profile_section.get("info_cache") or {}
    if not isinstance(info_cache, dict):
        info_cache = {}

    directories = set(info_cache.keys())
    directories.update(scan_profile_folders(user_data_dir))

    database = db or get_db()
    meta_map = database.get_profile_metadata_map()

    # Mapeia grupos por profile_id
    group_map = {}
    with database.connect() as conn:
        rows = conn.execute(
            """
            SELECT m.profile_id, g.name
            FROM profile_group_members m
            JOIN profile_groups g ON g.id = m.group_id
            ORDER BY g.sort_order ASC, g.name ASC
            """
        ).fetchall()
        for row in rows:
            group_map.setdefault(row["profile_id"], []).append(row["name"])

    profiles = []
    for directory in sorted(directories):
        full = os.path.join(user_data_dir, directory)
        if not os.path.isdir(full):
            continue

        info = info_cache.get(directory) or {}
        if not isinstance(info, dict):
            info = {}

        preferences = _read_json(os.path.join(full, "Preferences"))
        pref_profile = {}
        if isinstance(preferences, dict):
            pref_profile = preferences.get("profile") or {}
        if not isinstance(pref_profile, dict):
            pref_profile = {}

        name = (info.get("name") or pref_profile.get("name") or directory).strip()
        account = (info.get("gaia_name") or info.get("user_name") or "").strip()
        avatar = info.get("avatar_icon") or ""
        avatar_file = chrome_avatar_path(full)
        last_used = _chrome_time(info.get("last_used"))
        locked = is_profile_locked(full)

        profile_id = database.upsert_profile_metadata(directory, name or directory, account, avatar)
        meta = meta_map.get(directory.lower()) or {}

        profiles.append(
            ChromeProfile(
                directory=directory,
                name=name or directory,
                path=full,
                account=account,
                avatar=avatar,
                avatar_file=avatar_file,
                last_used=last_used,
                nickname=meta.get("nickname") or "",
                is_favorite=bool(meta.get("is_favorite")),
                default_site_id=meta.get("default_site_id"),
                is_locked=locked,
                groups=group_map.get(profile_id, []),
            )
        )

    if not profiles:
        raise ProfileError("Nenhum perfil do Chrome foi encontrado em: %s" % user_data_dir)

    profiles.sort(
        key=lambda item: (
            not item.is_favorite,
            item.last_used is None,
            -(item.last_used.timestamp() if item.last_used else 0),
        )
    )
    log.info("%d perfis encontrados em %s", len(profiles), user_data_dir)
    return profiles