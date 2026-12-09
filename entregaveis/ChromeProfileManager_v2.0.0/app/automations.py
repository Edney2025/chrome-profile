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


# --- Configuracao persistente de Abertura em Massa ("ABRIR TODOS OS PERFIS") ---

BULK_MODE_GLOBAL = "global"
BULK_MODE_CUSTOM = "custom"


def default_bulk_launch_config():
    return {
        "selected_profiles": [],
        "mode": BULK_MODE_GLOBAL,
        "global_site_ids": [],
        "per_profile_site_ids": {},
        "concurrency_preset": "3",
        "max_parallel": 3,
        "delay_ms": 600,
    }


def sanitize_bulk_launch_config(raw):
    cfg = default_bulk_launch_config()
    if not isinstance(raw, dict):
        return cfg
    if isinstance(raw.get("selected_profiles"), list):
        seen = set()
        selected = []
        for item in raw["selected_profiles"]:
            d = str(item or "").strip()
            if d and d.lower() not in seen:
                seen.add(d.lower())
                selected.append(d)
        cfg["selected_profiles"] = selected
    mode = str(raw.get("mode") or BULK_MODE_GLOBAL).strip().lower()
    cfg["mode"] = BULK_MODE_CUSTOM if mode == BULK_MODE_CUSTOM else BULK_MODE_GLOBAL

    if isinstance(raw.get("global_site_ids"), list):
        cfg["global_site_ids"] = [str(s) for s in raw["global_site_ids"] if s]

    per_prof = {}
    if isinstance(raw.get("per_profile_site_ids"), dict):
        for k, v in raw["per_profile_site_ids"].items():
            if k and isinstance(v, list):
                per_prof[str(k)] = [str(s) for s in v if s]
    cfg["per_profile_site_ids"] = per_prof

    preset = str(raw.get("concurrency_preset") or "3")
    cfg["concurrency_preset"] = preset if preset in ("1", "2", "3", "custom") else "3"
    try:
        mp = int(raw.get("max_parallel") or 3)
    except (TypeError, ValueError):
        mp = 3
    cfg["max_parallel"] = max(1, min(20, mp))
    try:
        delay = int(raw.get("delay_ms") if raw.get("delay_ms") is not None else 600)
    except (TypeError, ValueError):
        delay = 600
    cfg["delay_ms"] = max(0, min(15000, delay))
    return cfg


def load_bulk_launch_config(db=None):
    database = db or get_db()
    raw = database.get_preference("bulk_launch_config", None)
    return sanitize_bulk_launch_config(raw)


def save_bulk_launch_config(config_data, db=None):
    database = db or get_db()
    clean = sanitize_bulk_launch_config(config_data)
    database.set_preference("bulk_launch_config", clean)
    return clean


def set_profile_custom_sites(directory, site_ids, db=None):
    database = db or get_db()
    cfg = load_bulk_launch_config(db=database)
    per_prof = dict(cfg.get("per_profile_site_ids") or {})
    per_prof[str(directory)] = [str(s) for s in (site_ids or []) if s]
    cfg["per_profile_site_ids"] = per_prof
    return save_bulk_launch_config(cfg, db=database)


def assign_sites_to_profiles(directories, site_ids, mode=None, db=None):
    """Associa uma lista ordenada de sites aos perfis selecionados (no modo global ou personalizado)."""
    database = db or get_db()
    cfg = load_bulk_launch_config(db=database)
    clean_ids = [str(s) for s in (site_ids or []) if s]
    target_mode = (mode or cfg.get("mode") or BULK_MODE_GLOBAL).lower()
    if target_mode == BULK_MODE_GLOBAL:
        cfg["global_site_ids"] = clean_ids
    else:
        per_prof = dict(cfg.get("per_profile_site_ids") or {})
        for d in (directories or []):
            if d:
                per_prof[str(d)] = list(clean_ids)
        cfg["per_profile_site_ids"] = per_prof
    cfg["mode"] = BULK_MODE_CUSTOM if target_mode == BULK_MODE_CUSTOM else BULK_MODE_GLOBAL
    return save_bulk_launch_config(cfg, db=database)


def calculate_bulk_launch_plan(
    selected_profiles,
    mode=BULK_MODE_GLOBAL,
    global_site_ids=None,
    per_profile_site_ids=None,
    db=None,
):
    """Calcula plano real de abertura multi-abas (N perfis x M abas globais ou personalizadas)."""
    from .sites import load_sites

    database = db or get_db()
    sites = load_sites(db=database, custom_order=True)
    by_id = {s["id"]: s for s in sites}

    profiles = []
    seen_p = set()
    for d in (selected_profiles or []):
        clean = str(d or "").strip()
        if clean and clean.lower() not in seen_p:
            seen_p.add(clean.lower())
            profiles.append(clean)

    def _resolve_ordered(ids):
        resolved = []
        seen_urls = set()
        for sid in (ids or []):
            site = by_id.get(sid)
            if site and site["url"] not in seen_urls:
                seen_urls.add(site["url"])
                resolved.append(site)
        return resolved

    target_mode = BULK_MODE_CUSTOM if str(mode).lower() == BULK_MODE_CUSTOM else BULK_MODE_GLOBAL
    global_resolved = _resolve_ordered(global_site_ids or [])

    per_profile_map = per_profile_site_ids if isinstance(per_profile_site_ids, dict) else {}
    per_profile_lower = {str(k).lower(): v for k, v in per_profile_map.items()}

    per_profile_urls = {}
    per_profile_sites = {}
    missing_profiles = []
    counts_per_profile = []

    for directory in profiles:
        if target_mode == BULK_MODE_CUSTOM:
            raw_ids = per_profile_map.get(directory)
            if raw_ids is None:
                raw_ids = per_profile_lower.get(directory.lower(), [])
            resolved = _resolve_ordered(raw_ids)
        else:
            resolved = list(global_resolved)
        per_profile_sites[directory] = resolved
        per_profile_urls[directory] = [s["url"] for s in resolved]
        counts_per_profile.append(len(resolved))
        if not resolved:
            missing_profiles.append(directory)

    total_tabs = sum(counts_per_profile)
    if target_mode == BULK_MODE_GLOBAL:
        sites_per_profile = len(global_resolved)
        sites_per_profile_label = str(sites_per_profile)
    else:
        if not counts_per_profile:
            sites_per_profile = len(global_resolved)
            sites_per_profile_label = str(sites_per_profile)
        elif min(counts_per_profile) == max(counts_per_profile):
            sites_per_profile = counts_per_profile[0]
            sites_per_profile_label = str(sites_per_profile)
        else:
            sites_per_profile = round(total_tabs / max(1, len(counts_per_profile)), 1)
            sites_per_profile_label = f"{min(counts_per_profile)}-{max(counts_per_profile)}"

    return {
        "mode": target_mode,
        "selected_profiles": profiles,
        "selected_profiles_count": len(profiles),
        "global_sites": global_resolved,
        "global_urls": [s["url"] for s in global_resolved],
        "sites_per_profile": sites_per_profile,
        "sites_per_profile_label": sites_per_profile_label,
        "total_tabs_planned": total_tabs,
        "per_profile_urls": per_profile_urls,
        "per_profile_sites": per_profile_sites,
        "missing_profiles": missing_profiles,
    }


# --- Agendamentos (independentes da UI via Windows Task Scheduler schtasks) ---

def _task_command_for_routine(routine_id):
    if getattr(sys, "frozen", False):
        return f'"{sys.executable}" --run-routine {routine_id}'
    main_py = os.path.join(project_root(), "main.py")
    return f'"{sys.executable}" "{main_py}" --run-routine {routine_id}'


def _autostart_command():
    if getattr(sys, "frozen", False):
        return f'"{sys.executable}"'
    main_py = os.path.join(project_root(), "main.py")
    return f'"{sys.executable}" "{main_py}"'


def build_schtasks_command(task_name, schedule_type, run_time, days_of_week, routine_id):
    """Monta exatamente os argumentos do schtasks.exe para agendamentos reais no Windows."""
    cmd_str = _task_command_for_routine(routine_id)
    base = ["schtasks", "/Create", "/F", "/TN", task_name, "/TR", cmd_str]
    if schedule_type == "startup":
        base.extend(["/SC", "ONLOGON"])
    elif schedule_type == "weekly":
        days = ",".join(
            DAY_MAP[d.strip().lower()]
            for d in (days_of_week or "").split(",")
            if d.strip().lower() in DAY_MAP
        )
        base.extend(["/SC", "WEEKLY", "/D", days or "MON", "/ST", run_time])
    elif schedule_type == "once":
        today = datetime.now().strftime("%d/%m/%Y")
        base.extend(["/SC", "ONCE", "/ST", run_time, "/SD", today])
    else:
        base.extend(["/SC", "DAILY", "/ST", run_time])
    return base


def _register_windows_task(task_name, schedule_type, run_time, days_of_week, routine_id):
    if os.name != "nt":
        return False, "Agendamento salvo no banco local (Task Scheduler ativo apenas no Windows)."

    base = build_schtasks_command(task_name, schedule_type, run_time, days_of_week, routine_id)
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


def query_windows_task(task_name):
    """Consulta o status real de uma tarefa no Windows Task Scheduler."""
    if os.name != "nt" or not task_name:
        return {"exists": False, "supported": False, "message": "schtasks disponivel apenas no Windows."}
    try:
        res = subprocess.run(
            ["schtasks", "/Query", "/TN", task_name, "/FO", "LIST"],
            capture_output=True,
            text=True,
            check=False,
        )
        return {
            "exists": res.returncode == 0,
            "supported": True,
            "message": (res.stdout or res.stderr or "").strip(),
        }
    except OSError as exc:
        return {"exists": False, "supported": True, "message": str(exc)}


def configure_windows_autostart(enabled=True):
    """Ativa ou remove a inicializacao automatica do programa no logon do Windows."""
    task_name = "ChromeProfileManager_AutoStart"
    if os.name != "nt":
        return {
            "ok": True,
            "windows": False,
            "message": "Preferencia salva (registro de inicializacao automatica ativo no Windows 11).",
        }
    if enabled:
        cmd = [
            "schtasks",
            "/Create",
            "/F",
            "/TN",
            task_name,
            "/SC",
            "ONLOGON",
            "/TR",
            _autostart_command(),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=False)
        ok = res.returncode == 0
        return {
            "ok": ok,
            "windows": True,
            "message": "Inicio automatico com o Windows ativado."
            if ok
            else (res.stderr or res.stdout or "Falha ao configurar inicio automatico.").strip(),
        }
    _delete_windows_task(task_name)
    return {"ok": True, "windows": True, "message": "Inicio automatico com o Windows desativado."}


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
