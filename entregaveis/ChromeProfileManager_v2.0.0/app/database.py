"""Banco de dados local SQLite para funcionamento 100% offline e sincronizacao controlada."""

from contextlib import contextmanager
from datetime import datetime, timezone
import json
import sqlite3
import threading
import uuid

from . import SCHEMA_VERSION
from .logger import get_logger
from .paths import database_path

log = get_logger("database")
_LOCK = threading.RLock()


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def new_id():
    return str(uuid.uuid4())


class LocalDatabase:
    """Persistencia local em SQLite com fila de sincronizacao para o Supabase."""

    def __init__(self, db_path=None):
        self.db_path = db_path or database_path()
        self._init_schema()

    @contextmanager
    def connect(self):
        with _LOCK:
            conn = sqlite3.connect(self.db_path, timeout=15)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    def _init_schema(self):
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS system_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS app_users (
                    id TEXT PRIMARY KEY,
                    auth_user_id TEXT UNIQUE,
                    email TEXT UNIQUE,
                    display_name TEXT NOT NULL DEFAULT 'Operador Local',
                    role TEXT NOT NULL DEFAULT 'user',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS site_categories (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL UNIQUE,
                    color TEXT NOT NULL DEFAULT '#2F6FEB',
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sites (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    url TEXT NOT NULL,
                    category_id TEXT REFERENCES site_categories(id) ON DELETE SET NULL,
                    is_favorite INTEGER NOT NULL DEFAULT 0,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS chrome_profiles (
                    id TEXT PRIMARY KEY,
                    directory TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    nickname TEXT NOT NULL DEFAULT '',
                    account_hint TEXT NOT NULL DEFAULT '',
                    avatar_name TEXT NOT NULL DEFAULT '',
                    custom_icon TEXT NOT NULL DEFAULT '',
                    custom_image_path TEXT NOT NULL DEFAULT '',
                    card_color TEXT NOT NULL DEFAULT '',
                    is_available INTEGER NOT NULL DEFAULT 1,
                    is_favorite INTEGER NOT NULL DEFAULT 0,
                    default_site_id TEXT REFERENCES sites(id) ON DELETE SET NULL,
                    last_seen_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS profile_groups (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL UNIQUE,
                    description TEXT NOT NULL DEFAULT '',
                    color TEXT NOT NULL DEFAULT '#2F6FEB',
                    auto_launch_on_start INTEGER NOT NULL DEFAULT 0,
                    sort_order INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS profile_group_members (
                    id TEXT PRIMARY KEY,
                    group_id TEXT NOT NULL REFERENCES profile_groups(id) ON DELETE CASCADE,
                    profile_id TEXT NOT NULL REFERENCES chrome_profiles(id) ON DELETE CASCADE,
                    created_at TEXT NOT NULL,
                    UNIQUE(group_id, profile_id)
                );

                CREATE TABLE IF NOT EXISTS site_sets (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL UNIQUE,
                    description TEXT NOT NULL DEFAULT '',
                    site_ids_json TEXT NOT NULL DEFAULT '[]',
                    is_last_selection INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS routines (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    profile_dirs_json TEXT NOT NULL DEFAULT '[]',
                    group_id TEXT REFERENCES profile_groups(id) ON DELETE SET NULL,
                    site_ids_json TEXT NOT NULL DEFAULT '[]',
                    site_set_id TEXT REFERENCES site_sets(id) ON DELETE SET NULL,
                    per_profile_sites_json TEXT NOT NULL DEFAULT '{}',
                    open_mode TEXT NOT NULL DEFAULT 'sequential',
                    delay_ms INTEGER NOT NULL DEFAULT 700,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS schedules (
                    id TEXT PRIMARY KEY,
                    routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
                    name TEXT NOT NULL,
                    schedule_type TEXT NOT NULL DEFAULT 'daily',
                    run_time TEXT NOT NULL DEFAULT '09:00',
                    days_of_week TEXT NOT NULL DEFAULT 'mon,tue,wed,thu,fri',
                    windows_task_name TEXT NOT NULL DEFAULT '',
                    is_enabled INTEGER NOT NULL DEFAULT 1,
                    last_run_at TEXT,
                    next_run_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS operation_history (
                    id TEXT PRIMARY KEY,
                    operation_type TEXT NOT NULL,
                    target_summary TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'success',
                    opened_count INTEGER NOT NULL DEFAULT 0,
                    closed_count INTEGER NOT NULL DEFAULT 0,
                    failed_count INTEGER NOT NULL DEFAULT 0,
                    duration_ms INTEGER NOT NULL DEFAULT 0,
                    details TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sync_logs (
                    id TEXT PRIMARY KEY,
                    direction TEXT NOT NULL,
                    entity_name TEXT NOT NULL,
                    records_count INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL,
                    message TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS user_preferences (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL DEFAULT '',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS app_versions (
                    version TEXT PRIMARY KEY,
                    schema_version TEXT NOT NULL,
                    release_notes TEXT NOT NULL DEFAULT '',
                    download_url TEXT NOT NULL DEFAULT '',
                    sha256_checksum TEXT NOT NULL DEFAULT '',
                    applied_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sync_queue (
                    id TEXT PRIMARY KEY,
                    table_name TEXT NOT NULL,
                    record_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    last_error TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );
                """
            )
            self._ensure_column(conn, "app_users", "auth_user_id TEXT")
            self._ensure_column(conn, "app_versions", "release_notes TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "app_versions", "download_url TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "app_versions", "sha256_checksum TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "app_versions", "applied_at TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "nickname TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "account_hint TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "avatar_name TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "custom_icon TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "custom_image_path TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "card_color TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "is_available INTEGER NOT NULL DEFAULT 1")
            self._ensure_column(conn, "chrome_profiles", "is_favorite INTEGER NOT NULL DEFAULT 0")
            self._ensure_column(conn, "chrome_profiles", "default_site_id TEXT")
            self._ensure_column(conn, "chrome_profiles", "last_seen_at TEXT")
            self._ensure_column(conn, "chrome_profiles", "created_at TEXT NOT NULL DEFAULT ''")
            self._ensure_column(conn, "chrome_profiles", "updated_at TEXT NOT NULL DEFAULT ''")
            now = utc_now()
            conn.execute(
                "INSERT OR IGNORE INTO app_versions(version, schema_version, release_notes, download_url, sha256_checksum, applied_at) VALUES (?, ?, ?, '', '', ?)",
                (SCHEMA_VERSION, SCHEMA_VERSION, "Schema inicial v2.0 com 14 tabelas e modo offline", now),
            )
            default_categories = [
                ("cat_geral", "Geral", "#2F6FEB", 0),
                ("cat_trabalho", "Trabalho", "#10B981", 1),
                ("cat_social", "Redes Sociais", "#8B5CF6", 2),
                ("cat_email", "E-mail", "#0EA5E9", 3),
                ("cat_streaming", "Streaming", "#F59E0B", 4),
            ]
            for cid, name, color, order in default_categories:
                conn.execute(
                    "INSERT OR IGNORE INTO site_categories(id, name, color, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                    (cid, name, color, order, now, now),
                )

    def enqueue_sync(self, table_name, record_id, action, payload):
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO sync_queue(id, table_name, record_id, action, payload_json, attempts, last_error, created_at)
                VALUES (?, ?, ?, ?, ?, 0, '', ?)
                """,
                (new_id(), table_name, str(record_id), action, json.dumps(payload, ensure_ascii=False), utc_now()),
            )

    def get_pending_sync_items(self, limit=200):
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM sync_queue ORDER BY created_at ASC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def remove_sync_item(self, queue_id):
        with self.connect() as conn:
            conn.execute("DELETE FROM sync_queue WHERE id = ?", (queue_id,))

    def mark_sync_error(self, queue_id, error_msg):
        with self.connect() as conn:
            conn.execute(
                "UPDATE sync_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?",
                (str(error_msg)[:400], queue_id),
            )

    def _ensure_column(self, conn, table_name, column_def):
        col_name = column_def.split()[0]
        existing = {
            row["name"] for row in conn.execute(f"PRAGMA table_info({table_name})").fetchall()
        }
        if col_name not in existing:
            conn.execute(f"ALTER TABLE {table_name} ADD COLUMN {column_def}")

    def upsert_profile_metadata(self, directory, display_name, account_hint="", avatar_name="", is_available=True):
        now = utc_now()
        avail = 1 if is_available else 0
        inserted_payload = None
        with self.connect() as conn:
            row = conn.execute(
                "SELECT * FROM chrome_profiles WHERE lower(directory) = lower(?)",
                (directory,),
            ).fetchone()
            if row:
                conn.execute(
                    """
                    UPDATE chrome_profiles
                    SET display_name = ?, account_hint = ?, avatar_name = ?, is_available = ?, last_seen_at = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (display_name, account_hint, avatar_name, avail, now, now, row["id"]),
                )
                return row["id"]
            pid = new_id()
            conn.execute(
                """
                INSERT INTO chrome_profiles(
                    id, directory, display_name, nickname, account_hint, avatar_name,
                    custom_icon, custom_image_path, card_color, is_available,
                    is_favorite, default_site_id, last_seen_at, created_at, updated_at
                ) VALUES (?, ?, ?, '', ?, ?, '', '', '', ?, 0, NULL, ?, ?, ?)
                """,
                (pid, directory, display_name, account_hint, avatar_name, avail, now, now, now),
            )
            inserted_payload = dict(conn.execute("SELECT * FROM chrome_profiles WHERE id = ?", (pid,)).fetchone())
        if inserted_payload is not None:
            self.enqueue_sync("chrome_profiles", pid, "upsert", inserted_payload)
        return pid

    def mark_missing_profiles_unavailable(self, active_directories):
        """Marca como indisponiveis perfis ausentes do disco sem apagar apelidos, favoritos ou grupos."""
        active_set = {str(d).lower() for d in (active_directories or [])}
        now = utc_now()
        with self.connect() as conn:
            rows = conn.execute("SELECT id, directory FROM chrome_profiles WHERE is_available != 0").fetchall()
            for r in rows:
                if (r["directory"] or "").lower() not in active_set:
                    conn.execute(
                        "UPDATE chrome_profiles SET is_available = 0, updated_at = ? WHERE id = ?",
                        (now, r["id"]),
                    )

    def get_profile_metadata_map(self):
        with self.connect() as conn:
            rows = conn.execute("SELECT * FROM chrome_profiles").fetchall()
            return {row["directory"].lower(): dict(row) for row in rows}

    def _ensure_profile_id(self, directory, display_name=None):
        meta = self.get_profile_metadata_map().get((directory or "").lower())
        if meta:
            return meta["id"]
        return self.upsert_profile_metadata(directory, display_name or directory)

    def set_profile_favorite(self, directory, is_favorite, display_name=None):
        now = utc_now()
        pid = self._ensure_profile_id(directory, display_name)
        with self.connect() as conn:
            conn.execute(
                "UPDATE chrome_profiles SET is_favorite = ?, updated_at = ? WHERE id = ?",
                (1 if is_favorite else 0, now, pid),
            )
            updated = dict(conn.execute("SELECT * FROM chrome_profiles WHERE id = ?", (pid,)).fetchone())
        self.enqueue_sync("chrome_profiles", updated["id"], "upsert", updated)
        return updated

    def set_profile_nickname(self, directory, nickname, display_name=None):
        now = utc_now()
        pid = self._ensure_profile_id(directory, display_name)
        with self.connect() as conn:
            conn.execute(
                "UPDATE chrome_profiles SET nickname = ?, updated_at = ? WHERE id = ?",
                ((nickname or "").strip(), now, pid),
            )
            updated = dict(conn.execute("SELECT * FROM chrome_profiles WHERE id = ?", (pid,)).fetchone())
        self.enqueue_sync("chrome_profiles", updated["id"], "upsert", updated)
        return updated

    def set_profile_default_site(self, directory, site_id, display_name=None):
        now = utc_now()
        pid = self._ensure_profile_id(directory, display_name)
        with self.connect() as conn:
            conn.execute(
                "UPDATE chrome_profiles SET default_site_id = ?, updated_at = ? WHERE id = ?",
                (site_id or None, now, pid),
            )
            updated = dict(conn.execute("SELECT * FROM chrome_profiles WHERE id = ?", (pid,)).fetchone())
        self.enqueue_sync("chrome_profiles", updated["id"], "upsert", updated)
        return updated

    def set_profile_customization(
        self,
        directory,
        nickname=None,
        custom_icon=None,
        custom_image_path=None,
        card_color=None,
        display_name=None,
    ):
        now = utc_now()
        pid = self._ensure_profile_id(directory, display_name)
        updates = ["updated_at = ?"]
        params = [now]
        if nickname is not None:
            updates.append("nickname = ?")
            params.append((nickname or "").strip())
        if custom_icon is not None:
            updates.append("custom_icon = ?")
            params.append((custom_icon or "").strip())
        if custom_image_path is not None:
            updates.append("custom_image_path = ?")
            params.append((custom_image_path or "").strip())
        if card_color is not None:
            updates.append("card_color = ?")
            params.append((card_color or "").strip())
        params.append(pid)
        with self.connect() as conn:
            conn.execute(
                f"UPDATE chrome_profiles SET {', '.join(updates)} WHERE id = ?",
                params,
            )
            updated = dict(conn.execute("SELECT * FROM chrome_profiles WHERE id = ?", (pid,)).fetchone())
        self.enqueue_sync("chrome_profiles", updated["id"], "upsert", updated)
        return updated

    def reset_profile_customization(self, directory, display_name=None):
        return self.set_profile_customization(
            directory,
            nickname="",
            custom_icon="",
            custom_image_path="",
            card_color="",
            display_name=display_name,
        )

    def record_operation(
        self,
        operation_type,
        target_summary="",
        status="success",
        opened_count=0,
        closed_count=0,
        failed_count=0,
        duration_ms=0,
        details="",
    ):
        item = {
            "id": new_id(),
            "operation_type": operation_type,
            "target_summary": target_summary,
            "status": status,
            "opened_count": int(opened_count),
            "closed_count": int(closed_count),
            "failed_count": int(failed_count),
            "duration_ms": int(duration_ms),
            "details": details,
            "created_at": utc_now(),
        }
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO operation_history(
                    id, operation_type, target_summary, status, opened_count,
                    closed_count, failed_count, duration_ms, details, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["id"],
                    item["operation_type"],
                    item["target_summary"],
                    item["status"],
                    item["opened_count"],
                    item["closed_count"],
                    item["failed_count"],
                    item["duration_ms"],
                    item["details"],
                    item["created_at"],
                ),
            )
        self.enqueue_sync("operation_history", item["id"], "upsert", item)
        return item

    def list_operation_history(self, limit=100):
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM operation_history ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def record_sync_log(self, direction, entity_name, records_count, status, message=""):
        item = {
            "id": new_id(),
            "direction": direction,
            "entity_name": entity_name,
            "records_count": int(records_count),
            "status": status,
            "message": message,
            "created_at": utc_now(),
        }
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO sync_logs(id, direction, entity_name, records_count, status, message, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["id"],
                    item["direction"],
                    item["entity_name"],
                    item["records_count"],
                    item["status"],
                    item["message"],
                    item["created_at"],
                ),
            )
        return item

    def list_sync_logs(self, limit=100):
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM sync_logs ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def set_preference(self, key, value):
        now = utc_now()
        val = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO user_preferences(key, value, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (key, val, now),
            )

    def get_preference(self, key, default=None):
        with self.connect() as conn:
            row = conn.execute(
                "SELECT value FROM user_preferences WHERE key = ?", (key,)
            ).fetchone()
            if not row:
                return default
            raw = row["value"]
            try:
                return json.loads(raw)
            except Exception:
                return raw

    def table_counts(self):
        tables = [
            "system_settings",
            "app_users",
            "chrome_profiles",
            "profile_groups",
            "profile_group_members",
            "site_categories",
            "sites",
            "site_sets",
            "routines",
            "schedules",
            "operation_history",
            "sync_logs",
            "user_preferences",
            "app_versions",
            "sync_queue",
        ]
        counts = {}
        with self.connect() as conn:
            for table in tables:
                row = conn.execute(f"SELECT COUNT(*) AS c FROM {table}").fetchone()
                counts[table] = int(row["c"]) if row else 0
        return counts


_DB_INSTANCE = None


def get_db(db_path=None):
    global _DB_INSTANCE
    if db_path is not None:
        return LocalDatabase(db_path)
    if _DB_INSTANCE is None:
        _DB_INSTANCE = LocalDatabase()
    return _DB_INSTANCE
