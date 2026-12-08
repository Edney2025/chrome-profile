"""Gerenciamento de grupos personalizados de perfis."""

from .database import get_db, new_id, utc_now
from .logger import get_logger

log = get_logger("groups")


class GroupError(Exception):
    """Erro ao criar, editar ou associar grupo de perfis."""


def list_groups(db=None):
    database = db or get_db()
    with database.connect() as conn:
        groups = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM profile_groups ORDER BY sort_order ASC, name ASC"
            ).fetchall()
        ]
        for group in groups:
            rows = conn.execute(
                """
                SELECT p.id, p.directory, p.display_name, p.nickname
                FROM profile_group_members m
                JOIN chrome_profiles p ON p.id = m.profile_id
                WHERE m.group_id = ?
                ORDER BY p.display_name ASC
                """,
                (group["id"],),
            ).fetchall()
            group["members"] = [dict(r) for r in rows]
            group["member_directories"] = [r["directory"] for r in rows]
            group["auto_launch_on_start"] = bool(group["auto_launch_on_start"])
        return groups


def create_group(name, description="", color="#2F6FEB", auto_launch_on_start=False, member_directories=None, db=None):
    clean = (name or "").strip()
    if not clean:
        raise GroupError("Informe o nome do grupo.")
    database = db or get_db()
    now = utc_now()
    gid = new_id()
    try:
        with database.connect() as conn:
            conn.execute(
                """
                INSERT INTO profile_groups(id, name, description, color, auto_launch_on_start, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (gid, clean, (description or "").strip(), color or "#2F6FEB", 1 if auto_launch_on_start else 0, now, now),
            )
            saved = dict(conn.execute("SELECT * FROM profile_groups WHERE id = ?", (gid,)).fetchone())
    except Exception as exc:
        raise GroupError("Ja existe um grupo com esse nome.") from exc

    database.enqueue_sync("profile_groups", gid, "upsert", saved)
    if member_directories is not None:
        set_group_members(gid, member_directories, db=database)
    log.info("Grupo criado: %s", clean)
    return saved


def update_group(group_id, name, description="", color="#2F6FEB", auto_launch_on_start=False, member_directories=None, db=None):
    clean = (name or "").strip()
    if not clean:
        raise GroupError("Informe o nome do grupo.")
    database = db or get_db()
    now = utc_now()
    with database.connect() as conn:
        existing = conn.execute("SELECT * FROM profile_groups WHERE id = ?", (group_id,)).fetchone()
        if not existing:
            raise GroupError("Grupo nao encontrado.")
        conn.execute(
            """
            UPDATE profile_groups
            SET name = ?, description = ?, color = ?, auto_launch_on_start = ?, updated_at = ?
            WHERE id = ?
            """,
            (clean, (description or "").strip(), color or "#2F6FEB", 1 if auto_launch_on_start else 0, now, group_id),
        )
        saved = dict(conn.execute("SELECT * FROM profile_groups WHERE id = ?", (group_id,)).fetchone())
    database.enqueue_sync("profile_groups", group_id, "upsert", saved)
    if member_directories is not None:
        set_group_members(group_id, member_directories, db=database)
    log.info("Grupo atualizado: %s", clean)
    return saved


def delete_group(group_id, db=None):
    database = db or get_db()
    with database.connect() as conn:
        conn.execute("DELETE FROM profile_groups WHERE id = ?", (group_id,))
    database.enqueue_sync("profile_groups", group_id, "delete", {"id": group_id})
    log.info("Grupo removido: %s", group_id)


def set_group_members(group_id, directories, db=None):
    database = db or get_db()
    now = utc_now()
    profile_ids = []
    meta_map = database.get_profile_metadata_map()
    for directory in directories:
        existing_prof = meta_map.get(directory.lower())
        if existing_prof:
            profile_ids.append(existing_prof["id"])
        else:
            profile_ids.append(database.upsert_profile_metadata(directory, directory))

    pending_events = []
    with database.connect() as conn:
        old_rows = conn.execute("SELECT id FROM profile_group_members WHERE group_id = ?", (group_id,)).fetchall()
        for r in old_rows:
            pending_events.append(("delete", r["id"], {"id": r["id"]}))
        conn.execute("DELETE FROM profile_group_members WHERE group_id = ?", (group_id,))

        for pid in profile_ids:
            mid = new_id()
            conn.execute(
                "INSERT OR IGNORE INTO profile_group_members(id, group_id, profile_id, created_at) VALUES (?, ?, ?, ?)",
                (mid, group_id, pid, now),
            )
            pending_events.append(
                ("upsert", mid, {"id": mid, "group_id": group_id, "profile_id": pid, "created_at": now})
            )

    for action, record_id, payload in pending_events:
        database.enqueue_sync("profile_group_members", record_id, action, payload)


def get_auto_launch_groups(db=None):
    return [g for g in list_groups(db=db) if g.get("auto_launch_on_start") and g.get("member_directories")]
