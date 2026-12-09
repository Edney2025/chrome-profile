"""Servidor HTTP local autenticado (127.0.0.1) para integrar o portal localhost ao nucleo Python 100% offline."""

from concurrent.futures import ThreadPoolExecutor
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import secrets
import threading
import time
from urllib.parse import urlparse

from . import __version__
from .automations import (
    BULK_MODE_CUSTOM,
    BULK_MODE_GLOBAL,
    assign_sites_to_profiles,
    calculate_bulk_launch_plan,
    get_last_operation,
    load_bulk_launch_config,
    save_bulk_launch_config,
    save_last_operation,
)
from .database import get_db
from .detector import ProfileError, detect_profiles_multi
from .groups import list_groups
from .launcher import Launcher, LauncherError
from .logger import get_logger
from .sites import (
    SiteError,
    add_site,
    delete_site,
    list_categories,
    list_site_sets,
    load_sites,
    reorder_sites,
    update_site,
)

log = get_logger("local_api")

ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
}

MAX_JSON_BODY_BYTES = 262144


class BulkExecutionManager:
    """Gerencia fila de abertura em massa com concorrencia real, pausa, retomada e cancelamento."""

    def __init__(self, launcher, db=None):
        self.launcher = launcher
        self.db = db or get_db()
        self._lock = threading.RLock()
        self._pause_event = threading.Event()
        self._pause_event.set()
        self._cancelled = False
        self._thread = None
        self._state = {
            "running": False,
            "paused": False,
            "cancelled": False,
            "mode": BULK_MODE_GLOBAL,
            "max_parallel": 3,
            "total": 0,
            "completed": 0,
            "opened": 0,
            "already_open": 0,
            "locked": 0,
            "failed": 0,
            "cancelled_count": 0,
            "rows": [],
            "started_at": None,
            "finished_at": None,
            "error": "",
        }

    def snapshot(self):
        with self._lock:
            return {
                **{k: v for k, v in self._state.items() if k != "rows"},
                "rows": [dict(r) for r in self._state["rows"]],
            }

    def is_running(self):
        with self._lock:
            return bool(self._state["running"])

    def start(self, plan, max_parallel=3, delay_ms=600):
        directories = list(plan.get("selected_profiles") or [])
        if not directories:
            raise ValueError("Selecione pelo menos um perfil para abrir.")
        per_profile_urls = dict(plan.get("per_profile_urls") or {})
        total_tabs = int(plan.get("total_tabs_planned") or 0)
        if total_tabs <= 0:
            raise ValueError("Nenhum site configurado para os perfis selecionados.")

        concurrency = max(1, min(20, int(max_parallel or 3)))
        delay = max(0, min(15000, int(delay_ms if delay_ms is not None else 600)))

        with self._lock:
            if self._state["running"]:
                raise RuntimeError("Ja existe uma abertura em massa em execucao.")
            self._pause_event.set()
            self._cancelled = False
            initial_rows = [
                {
                    "profile": directory,
                    "window_label": f"Janela #{idx + 1}",
                    "tabs_count": len(per_profile_urls.get(directory) or []),
                    "urls": list(per_profile_urls.get(directory) or []),
                    "pid": None,
                    "status": "queued",
                    "message": "Na fila",
                }
                for idx, directory in enumerate(directories)
            ]
            self._state = {
                "running": True,
                "paused": False,
                "cancelled": False,
                "mode": plan.get("mode") or BULK_MODE_GLOBAL,
                "max_parallel": concurrency,
                "total": len(directories),
                "completed": 0,
                "opened": 0,
                "already_open": 0,
                "locked": 0,
                "failed": 0,
                "cancelled_count": 0,
                "rows": initial_rows,
                "started_at": time.time(),
                "finished_at": None,
                "error": "",
            }

        save_last_operation(
            {
                "directories": directories,
                "urls": list(plan.get("global_urls") or []),
                "per_profile_urls": per_profile_urls,
                "mode": plan.get("mode") or BULK_MODE_GLOBAL,
                "max_parallel": concurrency,
                "delay_ms": delay,
            },
            self.db,
        )

        worker = threading.Thread(
            target=self._run_worker,
            args=(directories, per_profile_urls, concurrency, delay),
            daemon=True,
        )
        self._thread = worker
        worker.start()
        return self.snapshot()

    def _update_row(self, index, **fields):
        with self._lock:
            row = self._state["rows"][index]
            row.update(fields)

    def _run_one(self, index, directory, urls):
        while not self._pause_event.is_set() and not self._cancelled:
            time.sleep(0.05)
        if self._cancelled:
            return {
                "status": "cancelled",
                "pid": None,
                "message": "Cancelado pelo usuario na fila.",
            }
        if not urls:
            return {
                "status": "failed",
                "pid": None,
                "message": "Nenhum site associado a este perfil.",
            }
        self._update_row(index, status="opening", message="Iniciando janela do Chrome...")
        try:
            detail = self.launcher.open_profile_detailed(directory, urls)
            return detail
        except LauncherError as exc:
            return {
                "status": "failed",
                "pid": None,
                "message": str(exc),
            }

    def _record_result(self, index, detail):
        status = detail.get("status", "failed")
        with self._lock:
            self._state["rows"][index].update(
                {
                    "status": status,
                    "pid": detail.get("pid"),
                    "message": detail.get("message") or status,
                }
            )
            self._state["completed"] += 1
            if status == "opened":
                self._state["opened"] += 1
            elif status == "already_open":
                self._state["already_open"] += 1
            elif status == "locked":
                self._state["locked"] += 1
            elif status == "cancelled":
                self._state["cancelled_count"] += 1
            else:
                self._state["failed"] += 1

    def _run_worker(self, directories, per_profile_urls, concurrency, delay_ms):
        started = time.monotonic()
        try:
            if concurrency > 1 and len(directories) > 1:
                slots = threading.Semaphore(concurrency)
                in_flight = []
                with ThreadPoolExecutor(max_workers=concurrency) as pool:
                    for idx, directory in enumerate(directories):
                        while not self._pause_event.is_set() and not self._cancelled:
                            time.sleep(0.05)
                        if self._cancelled:
                            self._record_result(
                                idx,
                                {"status": "cancelled", "pid": None, "message": "Cancelado pelo usuario na fila."},
                            )
                            continue
                        slots.acquire()
                        if self._cancelled:
                            slots.release()
                            self._record_result(
                                idx,
                                {"status": "cancelled", "pid": None, "message": "Cancelado pelo usuario na fila."},
                            )
                            continue
                        urls = list(per_profile_urls.get(directory) or [])

                        def _task(i=idx, d=directory, u=urls):
                            try:
                                return self._run_one(i, d, u)
                            finally:
                                slots.release()

                        fut = pool.submit(_task)
                        in_flight.append((idx, fut))
                        if delay_ms > 0 and idx + 1 < len(directories):
                            time.sleep(min(delay_ms, 250) / 1000.0)

                    for idx, fut in in_flight:
                        self._record_result(idx, fut.result())
            else:
                for idx, directory in enumerate(directories):
                    while not self._pause_event.is_set() and not self._cancelled:
                        time.sleep(0.05)
                    if self._cancelled:
                        self._record_result(
                            idx,
                            {"status": "cancelled", "pid": None, "message": "Cancelado pelo usuario na fila."},
                        )
                        continue
                    urls = list(per_profile_urls.get(directory) or [])
                    res = self._run_one(idx, directory, urls)
                    self._record_result(idx, res)
                    if delay_ms > 0 and idx + 1 < len(directories) and not self._cancelled:
                        slept = 0
                        while slept < delay_ms and not self._cancelled:
                            if not self._pause_event.is_set():
                                time.sleep(0.05)
                                continue
                            step = min(100, delay_ms - slept)
                            time.sleep(step / 1000.0)
                            slept += step
        finally:
            elapsed_ms = int((time.monotonic() - started) * 1000)
            with self._lock:
                self._state["running"] = False
                self._state["paused"] = False
                self._state["finished_at"] = time.time()
                opened = self._state["opened"]
                failed = self._state["failed"]
                already = self._state["already_open"]
                locked = self._state["locked"]
                cancelled = self._state["cancelled"]
            self.db.record_operation(
                "bulk_launch",
                target_summary=f"{len(directories)} perfil(is) ({self._state['mode']})",
                status="cancelled" if cancelled else ("success" if failed == 0 else "partial"),
                opened_count=opened,
                failed_count=failed,
                duration_ms=elapsed_ms,
                details=f"Concorrencia: {concurrency} · Ja abertos: {already} · Lock: {locked}",
            )

    def pause(self):
        with self._lock:
            if not self._state["running"]:
                return self.snapshot()
            self._pause_event.clear()
            self._state["paused"] = True
            return self.snapshot()

    def resume(self):
        with self._lock:
            if not self._state["running"]:
                return self.snapshot()
            self._pause_event.set()
            self._state["paused"] = False
            return self.snapshot()

    def cancel(self):
        with self._lock:
            self._cancelled = True
            self._pause_event.set()
            if self._state["running"]:
                self._state["cancelled"] = True
                self._state["paused"] = False
            return self.snapshot()


class LocalBackendController:
    """Fachada unificada entre SQLite, Detector, Launcher e HTTP API localhost."""

    def __init__(self, config, launcher=None, db=None, token=None):
        self.config = config
        self.db = db or get_db()
        self.launcher = launcher or Launcher(config, db=self.db)
        self.token = token or secrets.token_urlsafe(24)
        self.bulk = BulkExecutionManager(self.launcher, db=self.db)
        self._profiles = []
        self._last_detect_error = ""
        self.refresh_profiles(silent=True)

    def refresh_profiles(self, silent=False):
        udd = (self.config.get("user_data_dir") or "").strip()
        extra = list(self.config.get("extra_user_data_dirs") or [])
        try:
            profiles = detect_profiles_multi(udd, extra_dirs=extra, db=self.db)
            self._profiles = list(profiles)
            self._last_detect_error = ""
            self.launcher.set_profile_user_data_dirs(self._profiles)
            return self._profiles
        except ProfileError as exc:
            self._profiles = []
            self._last_detect_error = str(exc)
            if not silent:
                raise
            return []

    def full_state(self):
        open_dirs = self.launcher.open_directories()
        bulk_cfg = load_bulk_launch_config(self.db)
        selected = bulk_cfg.get("selected_profiles") or [p.directory for p in self._profiles]
        plan = calculate_bulk_launch_plan(
            selected_profiles=selected,
            mode=bulk_cfg.get("mode") or BULK_MODE_GLOBAL,
            global_site_ids=bulk_cfg.get("global_site_ids") or [],
            per_profile_site_ids=bulk_cfg.get("per_profile_site_ids") or {},
            db=self.db,
        )
        return {
            "ok": True,
            "version": __version__,
            "offline": True,
            "chrome_path": self.config.get("chrome_path") or "",
            "user_data_dir": self.config.get("user_data_dir") or "",
            "detect_error": self._last_detect_error,
            "profiles": [
                {
                    "directory": p.directory,
                    "name": p.name,
                    "nickname": p.nickname,
                    "display_title": p.display_title,
                    "account": p.account,
                    "user_data_dir": p.user_data_dir,
                    "is_favorite": p.is_favorite,
                    "is_locked": p.is_locked,
                    "is_open": p.directory.lower() in open_dirs,
                    "is_managed": self.launcher.is_managed(p.directory),
                    "groups": list(p.groups or []),
                }
                for p in self._profiles
            ],
            "sites": load_sites(db=self.db, custom_order=True),
            "categories": list_categories(self.db),
            "site_sets": list_site_sets(self.db),
            "groups": list_groups(self.db),
            "bulk_config": bulk_cfg,
            "bulk_plan": {
                "mode": plan["mode"],
                "selected_profiles_count": plan["selected_profiles_count"],
                "sites_per_profile": plan["sites_per_profile"],
                "sites_per_profile_label": plan["sites_per_profile_label"],
                "total_tabs_planned": plan["total_tabs_planned"],
                "per_profile_urls": plan["per_profile_urls"],
                "missing_profiles": plan["missing_profiles"],
            },
            "queue": self.bulk.snapshot(),
            "managed": self.launcher.managed_snapshot(),
            "last_operation": get_last_operation(self.db),
            "history": self.db.list_operation_history(limit=20),
        }


class LocalApiServer:
    """Servidor HTTP local em 127.0.0.1 protegido por token de pareamento e Origin estrita."""

    def __init__(self, controller, host="127.0.0.1", port=47832):
        self.controller = controller
        self.host = host
        self.requested_port = int(port)
        self.port = int(port)
        self._httpd = None
        self._thread = None

    def start(self):
        if self._httpd is not None:
            return self.port
        ctrl = self.controller

        class Handler(BaseHTTPRequestHandler):
            server_version = "ChromeProfileManagerLocalAPI/2.0"

            def log_message(self, format, *args):
                log.debug("HTTP %s", format % args)

            def _origin(self):
                return (self.headers.get("Origin") or "").strip()

            def _origin_allowed(self):
                origin = self._origin()
                return (not origin) or (origin in ALLOWED_ORIGINS)

            def _write_cors_headers(self):
                origin = self._origin()
                if origin in ALLOWED_ORIGINS:
                    self.send_header("Access-Control-Allow-Origin", origin)
                    self.send_header("Vary", "Origin")
                    self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                    self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")

            def _send_json(self, code, payload):
                raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self._write_cors_headers()
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def _require_auth(self):
                if not self._origin_allowed():
                    self._send_json(403, {"ok": False, "error": "Origem nao autorizada."})
                    return False
                auth = (self.headers.get("Authorization") or "").strip()
                prefix = "Bearer "
                if not auth.startswith(prefix):
                    self._send_json(401, {"ok": False, "error": "Token Bearer ausente."})
                    return False
                candidate = auth[len(prefix):].strip()
                if not candidate or not hmac.compare_digest(candidate, ctrl.token):
                    self._send_json(401, {"ok": False, "error": "Token invalido."})
                    return False
                return True

            def _read_json(self):
                length_raw = self.headers.get("Content-Length") or "0"
                try:
                    length = int(length_raw)
                except ValueError:
                    raise ValueError("Content-Length invalido.")
                if length < 0 or length > MAX_JSON_BODY_BYTES:
                    raise ValueError("Corpo JSON excede o limite permitido.")
                if length == 0:
                    return {}
                raw = self.rfile.read(length)
                data = json.loads(raw.decode("utf-8"))
                if not isinstance(data, dict):
                    raise ValueError("Payload JSON deve ser um objeto.")
                return data

            def do_OPTIONS(self):
                if not self._origin_allowed():
                    self._send_json(403, {"ok": False, "error": "Origem nao autorizada."})
                    return
                self.send_response(204)
                self._write_cors_headers()
                self.end_headers()

            def do_GET(self):
                path = urlparse(self.path).path
                if path == "/api/health":
                    if not self._origin_allowed():
                        self._send_json(403, {"ok": False, "error": "Origem nao autorizada."})
                        return
                    self._send_json(
                        200,
                        {"ok": True, "service": "chrome-profile-manager", "version": __version__, "offline": True},
                    )
                    return

                if not self._require_auth():
                    return

                if path == "/api/state":
                    self._send_json(200, ctrl.full_state())
                elif path == "/api/launch/status":
                    self._send_json(200, {"ok": True, "queue": ctrl.bulk.snapshot()})
                else:
                    self._send_json(404, {"ok": False, "error": "Rota nao encontrada."})

            def do_POST(self):
                if not self._require_auth():
                    return
                path = urlparse(self.path).path
                try:
                    body = self._read_json()
                except (ValueError, UnicodeDecodeError) as exc:
                    self._send_json(400, {"ok": False, "error": str(exc)})
                    return

                try:
                    if path == "/api/profiles/detect":
                        ctrl.refresh_profiles(silent=True)
                        self._send_json(200, ctrl.full_state())
                    elif path == "/api/sites":
                        site = add_site(
                            body.get("name"),
                            body.get("url"),
                            category_id=body.get("category_id") or "cat_geral",
                            is_favorite=bool(body.get("is_favorite")),
                            db=ctrl.db,
                        )
                        self._send_json(201, {"ok": True, "site": site, "state": ctrl.full_state()})
                    elif path == "/api/sites/reorder":
                        sites = reorder_sites(body.get("site_ids") or [], db=ctrl.db)
                        self._send_json(200, {"ok": True, "sites": sites, "state": ctrl.full_state()})
                    elif path == "/api/bulk/assign":
                        saved = assign_sites_to_profiles(
                            body.get("directories") or [],
                            body.get("site_ids") or [],
                            mode=body.get("mode"),
                            db=ctrl.db,
                        )
                        self._send_json(200, {"ok": True, "bulk_config": saved, "state": ctrl.full_state()})
                    elif path == "/api/launch/bulk":
                        cfg = load_bulk_launch_config(ctrl.db)
                        mode = body.get("mode") or cfg.get("mode") or BULK_MODE_GLOBAL
                        dirs = body.get("directories")
                        if dirs is None:
                            dirs = cfg.get("selected_profiles") or [p.directory for p in ctrl._profiles]
                        g_ids = body.get("global_site_ids")
                        if g_ids is None:
                            g_ids = cfg.get("global_site_ids") or []
                        pp_ids = body.get("per_profile_site_ids")
                        if pp_ids is None:
                            pp_ids = cfg.get("per_profile_site_ids") or {}
                        max_p = body.get("max_parallel") or cfg.get("max_parallel") or 3
                        delay_ms = body.get("delay_ms") if body.get("delay_ms") is not None else cfg.get("delay_ms")

                        save_bulk_launch_config(
                            {
                                **cfg,
                                "selected_profiles": dirs,
                                "mode": mode,
                                "global_site_ids": g_ids,
                                "per_profile_site_ids": pp_ids,
                                "max_parallel": max_p,
                                "delay_ms": delay_ms,
                            },
                            db=ctrl.db,
                        )
                        plan = calculate_bulk_launch_plan(
                            selected_profiles=dirs,
                            mode=mode,
                            global_site_ids=g_ids,
                            per_profile_site_ids=pp_ids,
                            db=ctrl.db,
                        )
                        queue = ctrl.bulk.start(plan, max_parallel=max_p, delay_ms=delay_ms)
                        self._send_json(200, {"ok": True, "queue": queue})
                    elif path == "/api/launch/pause":
                        self._send_json(200, {"ok": True, "queue": ctrl.bulk.pause()})
                    elif path == "/api/launch/resume":
                        self._send_json(200, {"ok": True, "queue": ctrl.bulk.resume()})
                    elif path == "/api/launch/cancel":
                        self._send_json(200, {"ok": True, "queue": ctrl.bulk.cancel()})
                    elif path == "/api/launch/repeat-last":
                        op = get_last_operation(ctrl.db)
                        if not op or not op.get("directories"):
                            self._send_json(400, {"ok": False, "error": "Nenhuma operacao anterior registrada."})
                            return
                        dirs = list(op.get("directories") or [])
                        per_urls = dict(op.get("per_profile_urls") or {})
                        fallback = list(op.get("urls") or [])
                        resolved_map = {d: list(per_urls.get(d) or fallback) for d in dirs}
                        plan = {
                            "mode": op.get("mode") or BULK_MODE_GLOBAL,
                            "selected_profiles": dirs,
                            "global_urls": fallback,
                            "per_profile_urls": resolved_map,
                            "total_tabs_planned": sum(len(v) for v in resolved_map.values()),
                        }
                        queue = ctrl.bulk.start(
                            plan,
                            max_parallel=op.get("max_parallel") or 3,
                            delay_ms=op.get("delay_ms") if op.get("delay_ms") is not None else 600,
                        )
                        self._send_json(200, {"ok": True, "queue": queue})
                    elif path == "/api/close-managed":
                        res = ctrl.launcher.close_all()
                        self._send_json(200, {"ok": True, "result": res, "state": ctrl.full_state()})
                    else:
                        self._send_json(404, {"ok": False, "error": "Rota nao encontrada."})
                except (SiteError, LauncherError, ValueError, RuntimeError) as exc:
                    self._send_json(400, {"ok": False, "error": str(exc)})

            def do_PUT(self):
                if not self._require_auth():
                    return
                path = urlparse(self.path).path
                try:
                    body = self._read_json()
                except (ValueError, UnicodeDecodeError) as exc:
                    self._send_json(400, {"ok": False, "error": str(exc)})
                    return

                try:
                    if path == "/api/bulk/config":
                        saved = save_bulk_launch_config(body, db=ctrl.db)
                        self._send_json(200, {"ok": True, "bulk_config": saved, "state": ctrl.full_state()})
                    elif path.startswith("/api/sites/"):
                        site_id = path.rsplit("/", 1)[-1].strip()
                        updated = update_site(
                            site_id,
                            body.get("name"),
                            body.get("url"),
                            category_id=body.get("category_id"),
                            is_favorite=body.get("is_favorite"),
                            db=ctrl.db,
                        )
                        self._send_json(200, {"ok": True, "site": updated, "state": ctrl.full_state()})
                    else:
                        self._send_json(404, {"ok": False, "error": "Rota nao encontrada."})
                except (SiteError, ValueError) as exc:
                    self._send_json(400, {"ok": False, "error": str(exc)})

            def do_DELETE(self):
                if not self._require_auth():
                    return
                path = urlparse(self.path).path
                if path.startswith("/api/sites/"):
                    site_id = path.rsplit("/", 1)[-1].strip()
                    delete_site(site_id, db=ctrl.db)
                    self._send_json(200, {"ok": True, "state": ctrl.full_state()})
                else:
                    self._send_json(404, {"ok": False, "error": "Rota nao encontrada."})

        self._httpd = ThreadingHTTPServer((self.host, self.requested_port), Handler)
        self.port = self._httpd.server_address[1]
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()
        log.info("API localhost iniciada em http://%s:%d", self.host, self.port)
        return self.port

    def stop(self):
        if self._httpd is not None:
            try:
                self._httpd.shutdown()
                self._httpd.server_close()
            except Exception:
                pass
            self._httpd = None
            self._thread = None


def serve_headless(config, port=47832, token=None):
    """Executa o servidor localhost em modo headless para controle direto via portal React."""
    db = get_db()
    launcher = Launcher(config, db=db)
    controller = LocalBackendController(config, launcher=launcher, db=db, token=token)
    server = LocalApiServer(controller, host="127.0.0.1", port=port)
    bound_port = server.start()
    print(
        json.dumps(
            {
                "status": "listening",
                "url": f"http://127.0.0.1:{bound_port}",
                "token": controller.token,
                "profiles_detected": len(controller._profiles),
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
    try:
        while True:
            time.sleep(1.0)
    except KeyboardInterrupt:
        server.stop()
    return 0
