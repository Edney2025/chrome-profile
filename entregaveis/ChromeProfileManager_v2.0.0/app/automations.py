"""Rotinas de abertura, sessoes personalizadas, repeticao de operacoes e agendamentos no Windows."""

from datetime import datetime
import json
import os
import subprocess
import sys

from .database import get_db, new_id, utc_now
from .logger import get_logger
from .paths import project_root

log = get_logger("automations")

DAY_MAP = {
    "mon": "MON",
    "tue": "TUE",
    "wed": "WED",
    "thu": "THU",
    "fri": "FRI",
    "sat": "SAT",
    "sun": "SUN",
}


class AutomationError(Exception):
    """Erro ao criar ou agendar rotina."""


def list_routines(db=None):
    database = db or get_db()
    with database.connect() as conn:
        rows = conn.execute("SELECT * FROM routines ORDER BY updated_at DESC, name ASC").fetchall()
        result = []
        for r in rows:
            item = dict(r)
            item["profile_dirs"] = json.loads(item.get("profile_dirs_json") or "[]")
            item["site_ids"] = json.loads(item.get("site_ids_json") or "[]")
            item["per_profile_sites"] = json.loads(item.get("per_profile_sites_json") or "{}")
            item["is_active"] = bool(item.get("is_active"))
            result.append(item)
        return result


def save_routine(
    name,
    profile_dirs=None,
    group_id=None,
    site_ids=None,
    site_set_id=None,
    per_profile_sites=None,
    open_mode="sequential",
    delay_ms=700,
    description="",
    routine_id=None,
    db=None,
):
    clean = (name or "").strip()
    if not clean:
        raise AutomationError("Informe o nome da rotina ou sessao.")
    if not profile_dirs and not group_id:
        raise AutomationError("Escolha pelo menos um perfil ou grupo.")
    if not site_ids and not site_set_id and not per_profile_sites:
        raise AutomationError("Escolha pelo menos um site ou conjunto de sites.")

    database = db or get_db()
    now = utc_now()
    rid = routine_id or new_id()
    p_json = json.dumps(list(profile_dirs or []), ensure_ascii=False)
    s_json = json.dumps(list(site_ids or []), ensure_ascii=False)
    pp_json = json.dumps(dict(per_profile_sites or {}), ensure_ascii=False)

    with database.connect() as conn:
        if routine_id:
            conn.execute(
                """
                UPDATE routines SET name=?, description=?, profile_dirs_json=?, group_id=?,
                    site_ids_json=?, site_set_id=?, per_profile_sites_json=?, open_mode=?, delay_ms=?, updated_at=?
                WHERE id=?
                """,
                (clean, description, p_json, group_id, s_json, site_set_id, pp_json, open_mode, int(delay_ms), now, rid),
            )
        else:
            conn.execute(
                """
                INSERT INTO routines(
                    id, name, description, profile_dirs_json, group_id, site_ids_json,
                    site_set_id, per_profile_sites_json, open_mode, delay_ms, is_active, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                """,
                (rid, clean, description, p_json, group_id, s_json, site_set_id, pp_json, open_mode, int(delay_ms), now, now),
            )
        saved = dict(conn.execute("SELECT * FROM routines WHERE id = ?", (rid,)).fetchone())
    database.enqueue_sync("routines", rid, "upsert", saved)
    saved["profile_dirs"] = json.loads(saved["profile_dirs_json"])
    saved["site_ids"] = json.loads(saved["site_ids_json"])
    saved["per_profile_sites"] = json.loads(saved["per_profile_sites_json"])
    return saved


def delete_routine(routine_id, db=None):
    database = db or get_db()
    with database.connect() as conn:
        scheds = conn.execute("SELECT id, windows_task_name FROM schedules WHERE routine_id = ?", (routine_id,)).fetchall()
        for s in scheds:
            _delete_windows_task(s["windows_task_name"])
        conn.execute("DELETE FROM routines WHERE id = ?", (routine_id,))
    database.enqueue_sync("routines", routine_id, "delete", {"id": routine_id})


def get_routine_execution_plan(routine_id, db=None):
    """Resolve perfis (ou grupo) e URLs (ou conjunto) de uma rotina para execucao real."""
    database = db or get_db()
    with database.connect() as conn:
        row = conn.execute("SELECT * FROM routines WHERE id = ?", (routine_id,)).fetchone()
        if not row:
            raise AutomationError("Rotina nao encontrada.")
        routine = dict(row)

        directories = list(json.loads(routine.get("profile_dirs_json") or "[]"))
        if routine.get("group_id"):
            members = conn.execute(
                """
                SELECT p.directory FROM profile_group_members m
                JOIN chrome_profiles p ON p.id = m.profile_id
                WHERE m.group_id = ?
                """,
                (routine["group_id"],),
            ).fetchall()
            for m in members:
                if m["directory"] not in directories:
                    directories.append(m["directory"])

        site_ids = list(json.loads(routine.get("site_ids_json") or "[]"))
        if routine.get("site_set_id"):
            ss = conn.execute("SELECT site_ids_json FROM site_sets WHERE id = ?", (routine["site_set_id"],)).fetchone()
            if ss:
                for sid in json.loads(ss["site_ids_json"] or "[]"):
                    if sid not in site_ids:
                        site_ids.append(sid)

        all_sites = {
            r["id"]: r["url"] for r in conn.execute("SELECT id, url FROM sites").fetchall()
        }
        urls = [all_sites[sid] for sid in site_ids if sid in all_sites]
        per_profile_raw = json.loads(routine.get("per_profile_sites_json") or "{}")
        per_profile_urls = {
            k: [all_sites[sid] for sid in v if sid in all_sites]
            for k, v in per_profile_raw.items()
        }

        return {
            "routine": routine,
            "directories": directories,
            "urls": urls,
            "per_profile_urls": per_profile_urls,
            "open_mode": routine.get("open_mode") or "sequential",
            "delay_ms": int(routine.get("delay_ms") or 700),
        }


def save_last_operation(payload, db=None):
    database = db or get_db()
    database.set_preference("last_operation_payload", payload)


def get_last_operation(db=None):
    database = db or get_db()
    val = database.get_preference("last_operation_payload", None)
    return val if isinstance(val, dict) else None


# --- Agendamentos (independentes da UI via Windows Task Scheduler schtasks) ---

def _task_command_for_routine(routine_id):
    if getattr(sys, "frozen", False):
        return f'"{sys.executable}" --run-routine {routine_id}'
    main_py = os.path.join(project_root(), "main.py")
    return f'"{sys.executable}" "{main_py}" --run-routine {routine_id}'


def _register_windows_task(task_name, schedule_type, run_time, days_of_week, routine_id):
    if os.name != "nt":
        return False, "Agendamento salvo no banco local (Task Scheduler ativo apenas no Windows)."

    cmd_str = _task_command_for_routine(routine_id)
    base = ["schtasks", "/Create", "/F", "/TN", task_name, "/TR", cmd_str]
    if schedule_type == "startup":
        base.extend(["/SC", "ONLOGON"])
    elif schedule_type == "weekly":
        days = ",".join(DAY_MAP[d.strip().lower()] for d in days_of_week.split(",") if d.strip().lower() in DAY_MAP)
        base.extend(["/SC", "WEEKLY", "/D", days or "MON", "/ST", run_time])
    elif schedule_type == "once":
        today = datetime.now().strftime("%d/%m/%Y")
        base.extend(["/SC", "ONCE", "/ST", run_time, "/SD", today])
    else:
        base.extend(["/SC", "DAILY", "/ST", run_time])

    try:
        res = subprocess.run(base, capture_output=True, text=True, check=False)
        if res.returncode == 0:
            return True, "Tarefa agendada registrada no Windows."
        return False, (res.stderr or res.stdout or "Erro ao criar tarefa").strip()
    except OSError as exc:
        return False, str(exc)


def _delete_windows_task(task_name):
    if os.name != "nt" or not task_name:
        return
    try:
        subprocess.run(["schtasks", "/Delete", "/F", "/TN", task_name], capture_output=True, check=False)
    except OSError:
        pass


def list_schedules(db=None):
    database = db or get_db()
    with database.connect() as conn:
        rows = conn.execute(
            """
            SELECT s.*, r.name AS routine_name
            FROM schedules s
            LEFT JOIN routines r ON r.id = s.routine_id
            ORDER BY s.created_at DESC
            """
        ).fetchall()
        result = []
        for r in rows:
            item = dict(r)
            item["is_enabled"] = bool(item["is_enabled"])
            result.append(item)
        return result


def create_schedule(routine_id, name, schedule_type="daily", run_time="09:00", days_of_week="mon,tue,wed,thu,fri", is_enabled=True, db=None):
    clean = (name or "").strip()
    if not clean:
        raise AutomationError("Informe um nome para o agendamento.")
    if schedule_type not in ("daily", "weekly", "startup", "once"):
        raise AutomationError("Tipo de agendamento invalido.")
    if schedule_type != "startup":
        try:
            datetime.strptime(run_time, "%H:%M")
        except ValueError as exc:
            raise AutomationError("Horario invalido. Use HH:MM (ex: 09:30).") from exc

    database = db or get_db()
    sid = new_id()
    task_name = f"ChromeProfileManager_{sid[:8]}"
    now = utc_now()

    if is_enabled:
        ok, msg = _register_windows_task(task_name, schedule_type, run_time, days_of_week, routine_id)
        log.info("Agendamento %s: %s", task_name, msg)
    else:
        msg = "Agendamento criado desativado."

    with database.connect() as conn:
        conn.execute(
            """
            INSERT INTO schedules(
                id, routine_id, name, schedule_type, run_time, days_of_week,
                windows_task_name, is_enabled, last_run_at, next_run_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)
            """,
            (sid, routine_id, clean, schedule_type, run_time, days_of_week, task_name, 1 if is_enabled else 0, now, now),
        )
        saved = dict(conn.execute("SELECT * FROM schedules WHERE id = ?", (sid,)).fetchone())
    database.enqueue_sync("schedules", sid, "upsert", saved)
    saved["system_message"] = msg
    return saved


def toggle_schedule(schedule_id, enabled, db=None):
    database = db or get_db()
    now = utc_now()
    with database.connect() as conn:
        row = conn.execute("SELECT * FROM schedules WHERE id = ?", (schedule_id,)).fetchone()
        if not row:
            raise AutomationError("Agendamento nao encontrado.")
        sched = dict(row)
        if enabled:
            _register_windows_task(
                sched["windows_task_name"],
                sched["schedule_type"],
                sched["run_time"],
                sched["days_of_week"],
                sched["routine_id"],
            )
        else:
            _delete_windows_task(sched["windows_task_name"])
        conn.execute("UPDATE schedules SET is_enabled = ?, updated_at = ? WHERE id = ?", (1 if enabled else 0, now, schedule_id))
        updated = dict(conn.execute("SELECT * FROM schedules WHERE id = ?", (schedule_id,)).fetchone())
    database.enqueue_sync("schedules", schedule_id, "upsert", updated)
    return updated


def delete_schedule(schedule_id, db=None):
    database = db or get_db()
    with database.connect() as conn:
        row = conn.execute("SELECT windows_task_name FROM schedules WHERE id = ?", (schedule_id,)).fetchone()
        if row:
            _delete_windows_task(row["windows_task_name"])
        conn.execute("DELETE FROM schedules WHERE id = ?", (schedule_id,))
    database.enqueue_sync("schedules", schedule_id, "delete", {"id": schedule_id})
