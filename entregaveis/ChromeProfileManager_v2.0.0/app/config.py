"""Configuracoes do programa, gravadas em JSON na pasta do usuario."""

import base64
import json
import os
import threading

from .logger import get_logger
from .paths import config_path, default_user_data_dir, detect_chrome_path

log = get_logger("config")
_CONFIG_LOCK = threading.RLock()

DEFAULTS = {
    "chrome_path": "",
    "user_data_dir": "",
    "auto_detect": True,
    "auto_refresh_seconds": 15,
    "open_mode": "sequential",
    "open_delay_ms": 700,
    "max_parallel": 3,
    "ram_alert_mb": 4096,
    "cpu_alert_percent": 85,
    "auto_launch_groups_on_start": False,
    "last_selected_profiles": [],
    "last_selected_sites": [],
    "last_opened_profiles": [],
    "supabase_url": "",
    "supabase_anon_key": "",
    "supabase_auto_sync": False,
    "last_sync_at": "",
    "update_manifest_url": "",
    "auto_update_check": False,
    "minimize_to_tray": False,
    "start_with_windows": False,
    "theme": "dark",
    "extra_user_data_dirs": [],
    "custom_avatar_max_mb": 5,
    "profile_view_mode": "grid",
    "profile_sort": "favorites",
    "local_api_enabled": True,
    "local_api_port": 47832,
}


class ConfigSecurityError(Exception):
    """Erro quando uma credencial administrativa indevida e informada."""


def is_forbidden_service_role_key(key):
    """Impede o uso de chave service_role ou sb_secret_ no aplicativo desktop."""
    token = (key or "").strip()
    if not token:
        return False
    if token.startswith("sb_secret_"):
        return True
    parts = token.split(".")
    if len(parts) == 3:
        try:
            padded = parts[1] + "=" * (-len(parts[1]) % 4)
            payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
            if isinstance(payload, dict) and payload.get("role") == "service_role":
                return True
        except Exception:
            pass
    return "service_role" in token.lower()


class Config:
    """Configuracoes do aplicativo, persistidas em config.json."""

    def __init__(self, data=None):
        self._lock = _CONFIG_LOCK
        self.data = dict(DEFAULTS)
        if isinstance(data, dict):
            for key, value in data.items():
                if key in self.data:
                    if key == "supabase_anon_key" and is_forbidden_service_role_key(str(value)):
                        log.warning("Chave service_role ignorada por seguranca.")
                        continue
                    self.data[key] = value

    @classmethod
    def load(cls):
        path = config_path()
        data = {}
        with _CONFIG_LOCK:
            if os.path.isfile(path):
                try:
                    with open(path, "r", encoding="utf-8") as handle:
                        loaded = json.load(handle)
                    if isinstance(loaded, dict):
                        data = loaded
                except (OSError, ValueError) as exc:
                    log.warning("Nao foi possivel ler %s: %s", path, exc)

        config = cls(data)
        if not config.get("chrome_path"):
            config.set("chrome_path", detect_chrome_path())
        if not config.get("user_data_dir"):
            config.set("user_data_dir", default_user_data_dir())
        return config

    def get(self, key, default=None):
        with self._lock:
            return self.data.get(key, DEFAULTS.get(key, default))

    def set(self, key, value):
        if key == "supabase_anon_key" and is_forbidden_service_role_key(str(value or "")):
            raise ConfigSecurityError(
                "Por seguranca, nunca use a chave service_role no aplicativo desktop. "
                "Informe apenas a chave publica (anon / publishable)."
            )
        with self._lock:
            self.data[key] = value

    def has_supabase_credentials(self):
        return bool(
            (self.get("supabase_url") or "").strip()
            and (self.get("supabase_anon_key") or "").strip()
        )

    def save(self):
        path = config_path()
        tmp_path = f"{path}.tmp"
        with self._lock:
            snapshot = dict(self.data)
            try:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(tmp_path, "w", encoding="utf-8") as handle:
                    json.dump(snapshot, handle, indent=2, ensure_ascii=False)
                os.replace(tmp_path, path)
                log.info("Configuracoes salvas em %s", path)
                return True
            except OSError as exc:
                log.error("Falha ao salvar configuracoes: %s", exc)
                try:
                    if os.path.exists(tmp_path):
                        os.remove(tmp_path)
                except OSError:
                    pass
                return False