"""Deteccao automatica e inteligente dos perfis existentes no Google Chrome (somente leitura)."""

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

CHROME_INTERNAL_DIRS = {
    "avphishing",
    "browsermetrics",
    "certificaterevocation",
    "component_crx_cache",
    "crashpad",
    "crowddeny",
    "desktopsharinghub",
    "extensions_crx_cache",
    "filetypepolicies",
    "firstpartysets",
    "graphitedawncache",
    "grshadercache",
    "hyphen-data",
    "mei_preload",
    "meipreload",
    "native messaging hosts",
    "numberformat",
    "optimizationhints",
    "origintrials",
    "pkimetadata",
    "pnacl",
    "privacy-sandbox-attestations",
    "safebrowsing",
    "safe browsing",
    "screenai",
    "shadercache",
    "snapshots",
    "ssleerrorassistant",
    "subresource filter",
    "swreporter",
    "tpcdmetadata",
    "trusttokencache",
    "wdsdata",
    "widevinecdm",
    "zxcvbndata",
}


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
    custom_icon: str = ""
    custom_image_path: str = ""
    card_color: str = ""
    is_available: bool = True
    is_incomplete: bool = False
    is_running: bool = False

    @property
    def key(self):
        return self.directory.lower()

    @property
    def display_title(self):
        return self.nickname.strip() or self.name or self.directory

    @property
    def user_data_dir(self):
        return os.path.dirname(self.path) if self.path else ""


def _chrome_time(value):
    """Converte o horario do Chrome (microssegundos desde 1601) em datetime."""
    try:
        if not value:
            return None
        val = int(float(value))
        if val <= 0:
            return None
        return CHROME_EPOCH + timedelta(microseconds=val)
    except (TypeError, ValueError, OverflowError):
        return None


def format_last_used(dt):
    if dt is None:
        return "Sem registro"
    return dt.strftime("%d/%m/%Y %H:%M")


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


def _is_system_or_cache_dir(dirname):
    lower = (dirname or "").strip().lower()
    if not lower or lower.startswith("."):
        return True
    if lower in CHROME_INTERNAL_DIRS:
        return True
    if lower.replace(" ", "") in CHROME_INTERNAL_DIRS:
        return True
    return False


def is_profile_locked(profile_path):
    """Detecta se a pasta do perfil possui arquivos de lock ativos no sistema."""
    if not profile_path or not os.path.isdir(profile_path):
        return False
    for marker in ("SingletonLock", "lockfile", ".parentlock"):
        if os.path.exists(os.path.join(profile_path, marker)):
            return True
    return False


def scan_profile_folders(user_data_dir):
    """Varre a pasta User Data com suporte a quantos perfis existirem (Default, Profile 1..N ou nomeados)."""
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
        if _is_profile_folder(full):
            found.append(entry)
        elif not _is_system_or_cache_dir(entry) and (
            lower == "default" or lower.startswith("profile ")
        ):
            # Pasta numerada de perfil ainda sem Preferences (temporario/incompleto)
            found.append(entry)
    return found


ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def validate_avatar_image(file_path, max_mb=5):
    """Valida formato (PNG/JPG/JPEG/WEBP), assinatura binaria e limite de tamanho antes de copiar."""
    if not file_path or not os.path.isfile(file_path):
        raise ProfileError("Arquivo de imagem nao encontrado.")
    ext = os.path.splitext(file_path)[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise ProfileError("Formato nao suportado. Use apenas PNG, JPG, JPEG ou WEBP.")
    max_bytes = max(1, int(max_mb)) * 1024 * 1024
    size = os.path.getsize(file_path)
    if size <= 0:
        raise ProfileError("Arquivo de imagem vazio.")
    if size > max_bytes:
        raise ProfileError(f"Imagem maior que o limite permitido de {max_mb} MB.")
    try:
        with open(file_path, "rb") as handle:
            head = handle.read(16)
    except OSError as exc:
        raise ProfileError("Nao foi possivel ler a imagem selecionada: %s" % exc) from exc

    is_png = head.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpg = head.startswith(b"\xff\xd8\xff")
    is_webp = head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    if not (is_png or is_jpg or is_webp):
        raise ProfileError("O arquivo selecionado nao e uma imagem PNG, JPG ou WEBP valida.")
    return True


def detect_profiles(
    user_data_dir,
    db=None,
    include_incomplete=False,
    progress_callback=None,
    mark_missing=True,
):
    """Retorna todos os perfis encontrados cruzando Local State com pastas fisicas sem alterar o Chrome."""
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

    scanned = scan_profile_folders(user_data_dir)
    # Deduplica preservando o nome canonico (preferindo a pasta fisica existente)
    canonical_dirs = {}
    for entry in scanned:
        canonical_dirs[entry.lower()] = entry
    for entry in info_cache.keys():
        if entry.lower() not in canonical_dirs:
            canonical_dirs[entry.lower()] = entry

    database = db or get_db()
    meta_map = database.get_profile_metadata_map()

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
    available_dirs = []
    sorted_keys = sorted(canonical_dirs.keys())
    total_keys = len(sorted_keys)

    for idx, key in enumerate(sorted_keys, start=1):
        directory = canonical_dirs[key]
        if progress_callback and (idx == 1 or idx == total_keys or idx % 10 == 0):
            progress_callback(idx, total_keys, f"Analisando perfis ({idx}/{total_keys}): {directory}")

        full = os.path.join(user_data_dir, directory)
        exists_physically = os.path.isdir(full)
        has_preferences = exists_physically and _is_profile_folder(full)
        is_temp_dir = directory.lower() in ("guest profile", "system profile")
        is_incomplete = (not exists_physically) or (not has_preferences) or is_temp_dir

        if is_incomplete and not include_incomplete and not has_preferences:
            # Perfis puramente temporarios ou fantasmas sem Preferences nao poluem a lista padrao,
            # mas ficam registrados sem crash e sem classificacao incorreta.
            continue
        if not exists_physically:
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
        last_used = _chrome_time(info.get("active_time") or info.get("last_used"))
        locked = is_profile_locked(full)

        profile_id = database.upsert_profile_metadata(
            directory, name or directory, account, avatar, is_available=True
        )
        available_dirs.append(directory)
        meta = meta_map.get(directory.lower()) or {}

        custom_img = meta.get("custom_image_path") or ""
        if custom_img and not os.path.isfile(custom_img):
            custom_img = ""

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
                custom_icon=meta.get("custom_icon") or "",
                custom_image_path=custom_img,
                card_color=meta.get("card_color") or "",
                is_available=True,
                is_incomplete=is_incomplete,
                is_running=locked,
            )
        )

    if mark_missing:
        database.mark_missing_profiles_unavailable(available_dirs)

    if not profiles:
        raise ProfileError("Nenhum perfil do Chrome foi encontrado em: %s" % user_data_dir)

    profiles.sort(
        key=lambda item: (
            not item.is_favorite,
            item.last_used is None,
            -(item.last_used.timestamp() if item.last_used else 0),
            item.directory.lower(),
        )
    )
    log.info("%d perfis encontrados em %s", len(profiles), user_data_dir)
    return profiles


def detect_profiles_multi(
    primary_user_data_dir,
    extra_dirs=None,
    db=None,
    include_incomplete=False,
    progress_callback=None,
):
    """Varre o User Data principal + pastas extras configuradas sem duplicar registros."""
    database = db or get_db()
    candidates = []
    seen_roots = set()
    for path in [primary_user_data_dir] + list(extra_dirs or []):
        clean = (path or "").strip()
        if not clean:
            continue
        norm = os.path.normcase(os.path.abspath(clean))
        if norm not in seen_roots and os.path.isdir(clean):
            seen_roots.add(norm)
            candidates.append(clean)

    if not candidates:
        raise ProfileError("Pasta de dados do Chrome nao encontrada: %s" % (primary_user_data_dir or ""))

    combined = []
    seen_dirs = set()
    last_error = None
    for idx, root_dir in enumerate(candidates):
        try:
            batch = detect_profiles(
                root_dir,
                db=database,
                include_incomplete=include_incomplete,
                progress_callback=progress_callback if idx == 0 else None,
                mark_missing=False,
            )
            for item in batch:
                if item.key not in seen_dirs:
                    seen_dirs.add(item.key)
                    combined.append(item)
        except ProfileError as exc:
            last_error = exc

    if not combined:
        if last_error is not None:
            raise last_error
        raise ProfileError("Nenhum perfil do Chrome foi encontrado.")

    database.mark_missing_profiles_unavailable([p.directory for p in combined])
    combined.sort(
        key=lambda item: (
            not item.is_favorite,
            item.last_used is None,
            -(item.last_used.timestamp() if item.last_used else 0),
            item.directory.lower(),
        )
    )
    return combined