"""Cliente REST independente para Supabase (sem service_role e com suporte offline)."""

import json
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from .config import is_forbidden_service_role_key
from .logger import get_logger
from .sql_generator import REQUIRED_TABLE_NAMES

log = get_logger("supabase")


class SupabaseError(Exception):
    """Erro controlado de comunicacao ou validacao do Supabase."""


def validate_supabase_credentials(url, anon_key):
    clean_url = (url or "").strip().rstrip("/")
    clean_key = (anon_key or "").strip()

    if not clean_url:
        raise SupabaseError("Informe a URL do projeto Supabase (ex: https://xyz.supabase.co).")
    parsed = urlparse(clean_url)
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        raise SupabaseError("URL do Supabase invalida. Deve comecar com https://")
    if not clean_key:
        raise SupabaseError("Informe a chave publica (anon / publishable) do Supabase.")
    if is_forbidden_service_role_key(clean_key):
        raise SupabaseError(
            "Chave administrativa (service_role / sb_secret_) detectada e bloqueada por seguranca. "
            "Use apenas a chave publica anon ou publishable."
        )
    return clean_url, clean_key


class SupabaseClient:
    """Comunicacao HTTPS direta com PostgREST/RPC do Supabase usando apenas chave publica."""

    def __init__(self, url="", anon_key="", timeout=8):
        self.url = (url or "").strip().rstrip("/")
        self.anon_key = (anon_key or "").strip()
        self.timeout = timeout

    def is_configured(self):
        return bool(self.url and self.anon_key and not is_forbidden_service_role_key(self.anon_key))

    def _headers(self, extra=None):
        headers = {
            "apikey": self.anon_key,
            "Authorization": f"Bearer {self.anon_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if extra:
            headers.update(extra)
        return headers

    def _request(self, method, path, payload=None, extra_headers=None):
        clean_url, _ = validate_supabase_credentials(self.url, self.anon_key)
        target = f"{clean_url}{path}"
        data = None
        if payload is not None:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req = Request(target, data=data, headers=self._headers(extra_headers), method=method)
        try:
            with urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                status = resp.status
                return status, (json.loads(raw) if raw.strip() else None)
        except HTTPError as exc:
            body = ""
            try:
                body = exc.read().decode("utf-8", errors="replace")
            except Exception:
                pass
            raise SupabaseError(f"HTTP {exc.code}: {body[:240] or exc.reason}") from exc
        except URLError as exc:
            raise SupabaseError(f"Sem conexao com o Supabase: {exc.reason}") from exc
        except Exception as exc:
            raise SupabaseError(f"Falha ao comunicar com Supabase: {exc}") from exc

    def test_connection(self):
        """Testa se a URL e a chave publica respondem corretamente."""
        start = time.monotonic()
        try:
            validate_supabase_credentials(self.url, self.anon_key)
            status, _ = self._request("GET", "/rest/v1/")
            ms = int((time.monotonic() - start) * 1000)
            return {
                "ok": True,
                "status": status,
                "latency_ms": ms,
                "message": f"Conexao confirmada com sucesso ({ms} ms).",
            }
        except SupabaseError as exc:
            return {
                "ok": False,
                "status": 0,
                "latency_ms": int((time.monotonic() - start) * 1000),
                "message": str(exc),
            }

    def verify_database_structure(self):
        """Verifica tabelas existentes, politicas RLS e versao do esquema via RPC ou REST."""
        try:
            validate_supabase_credentials(self.url, self.anon_key)
        except SupabaseError as exc:
            return {
                "ok": False,
                "tables_present": [],
                "tables_missing": list(REQUIRED_TABLE_NAMES),
                "schema_version": "desconhecida",
                "rls_enabled_count": 0,
                "message": str(exc),
            }

        # Tenta usar a funcao oficial cpm_verify_schema() criada pelo gerador SQL
        try:
            _status, rpc_data = self._request("POST", "/rest/v1/rpc/cpm_verify_schema", payload={})
            if isinstance(rpc_data, dict):
                present = rpc_data.get("tables") or []
                missing = [t for t in REQUIRED_TABLE_NAMES if t not in present]
                rls_count = int(rpc_data.get("rls_enabled_count") or 0)
                schema_ver = rpc_data.get("schema_version") or "desconhecida"
                ok = len(missing) == 0
                msg = (
                    f"Banco verificado: {len(present)}/{len(REQUIRED_TABLE_NAMES)} tabelas, "
                    f"RLS ativo em {rls_count} tabelas, versao {schema_ver}."
                    if ok
                    else f"Faltam {len(missing)} tabela(s): {', '.join(missing)}. Execute o SQL no Supabase."
                )
                return {
                    "ok": ok,
                    "tables_present": present,
                    "tables_missing": missing,
                    "schema_version": schema_ver,
                    "rls_enabled_count": rls_count,
                    "message": msg,
                }
        except SupabaseError:
            pass

        # Fallback: verifica tabela por tabela via REST
        present = []
        missing = []
        for table in REQUIRED_TABLE_NAMES:
            try:
                self._request("GET", f"/rest/v1/{table}?select=*&limit=0")
                present.append(table)
            except SupabaseError:
                missing.append(table)

        schema_ver = "desconhecida"
        if "app_versions" in present:
            try:
                _s, rows = self._request("GET", "/rest/v1/app_versions?select=schema_version&limit=1")
                if isinstance(rows, list) and rows:
                    schema_ver = rows[0].get("schema_version") or schema_ver
            except SupabaseError:
                pass

        ok = len(missing) == 0
        return {
            "ok": ok,
            "tables_present": present,
            "tables_missing": missing,
            "schema_version": schema_ver,
            "rls_enabled_count": len(present) if ok else 0,
            "message": (
                f"Todas as {len(present)} tabelas foram encontradas (versao {schema_ver})."
                if ok
                else f"Faltam {len(missing)} tabela(s): {', '.join(missing)}. Gere e execute o SQL no Supabase."
            ),
        }

    def upsert_rows(self, table, rows):
        if not rows:
            return 0
        self._request(
            "POST",
            f"/rest/v1/{table}",
            payload=rows,
            extra_headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        )
        return len(rows)

    def delete_row(self, table, row_id):
        self._request("DELETE", f"/rest/v1/{table}?id=eq.{row_id}")

    def fetch_rows(self, table, limit=500):
        _status, data = self._request("GET", f"/rest/v1/{table}?select=*&limit={int(limit)}")
        return data if isinstance(data, list) else []

    def sync_all(self, db):
        """Executa fila offline pendente e sincroniza tabelas principais com seguranca."""
        if not self.is_configured():
            return {"ok": False, "synced": 0, "errors": 0, "message": "Supabase nao configurado (modo offline ativo)."}

        synced = 0
        errors = 0
        fk_order = {
            "system_settings": 0,
            "site_categories": 1,
            "sites": 2,
            "chrome_profiles": 3,
            "profile_groups": 4,
            "profile_group_members": 5,
            "site_sets": 6,
            "routines": 7,
            "schedules": 8,
            "operation_history": 9,
            "user_preferences": 10,
        }

        # 1. Processa fila pendente gerada em modo offline (respeitando ordem de FKs e drenando todos os lotes)
        failed_ids = set()
        while True:
            pending = [i for i in db.get_pending_sync_items(limit=5000) if i["id"] not in failed_ids]
            if not pending:
                break
            upserts = [i for i in pending if i["action"] != "delete"]
            deletes = [i for i in pending if i["action"] == "delete"]
            upserts.sort(key=lambda i: (fk_order.get(i["table_name"], 99), i["created_at"]))
            deletes.sort(key=lambda i: (-fk_order.get(i["table_name"], 99), i["created_at"]))

            for item in upserts + deletes:
                try:
                    payload = json.loads(item["payload_json"])
                    table = item["table_name"]
                    if item["action"] == "delete":
                        self.delete_row(table, item["record_id"])
                    else:
                        clean_payload = self._sanitize_for_supabase(table, payload)
                        self.upsert_rows(table, [clean_payload])
                    db.remove_sync_item(item["id"])
                    synced += 1
                except Exception as exc:
                    errors += 1
                    failed_ids.add(item["id"])
                    db.mark_sync_error(item["id"], str(exc))

        # 2. Envia estado atual das tabelas locais
        sync_tables = [
            "site_categories",
            "sites",
            "chrome_profiles",
            "profile_groups",
            "profile_group_members",
            "site_sets",
            "routines",
            "schedules",
        ]
        with db.connect() as conn:
            for table in sync_tables:
                try:
                    rows = [dict(r) for r in conn.execute(f"SELECT * FROM {table}").fetchall()]
                    if rows:
                        clean = [self._sanitize_for_supabase(table, r) for r in rows]
                        self.upsert_rows(table, clean)
                        synced += len(clean)
                        db.record_sync_log("push", table, len(clean), "success", "Sincronizado com sucesso")
                except Exception as exc:
                    errors += 1
                    db.record_sync_log("push", table, 0, "error", str(exc))

        status = "success" if errors == 0 else "partial"
        return {
            "ok": errors == 0,
            "synced": synced,
            "errors": errors,
            "status": status,
            "message": f"Sincronizacao concluida: {synced} registro(s) enviados, {errors} falha(s).",
        }

    def _sanitize_for_supabase(self, table, row):
        data = dict(row)
        # Converte inteiros booleanos do SQLite para bool JSON do PostgreSQL
        for bool_col in ("is_favorite", "auto_launch_on_start", "is_last_selection", "is_active", "is_enabled"):
            if bool_col in data and isinstance(data[bool_col], int):
                data[bool_col] = bool(data[bool_col])

        if table in ("system_settings", "user_preferences") and isinstance(data.get("value"), str):
            raw_val = data["value"]
            try:
                data["value"] = json.loads(raw_val)
            except ValueError:
                data["value"] = raw_val

        if table == "site_sets" and "site_ids_json" in data:
            data["site_ids"] = json.loads(data.pop("site_ids_json") or "[]")
        if table == "routines":
            if "profile_dirs_json" in data:
                data["profile_dirs"] = json.loads(data.pop("profile_dirs_json") or "[]")
            if "site_ids_json" in data:
                data["site_ids"] = json.loads(data.pop("site_ids_json") or "[]")
            if "per_profile_sites_json" in data:
                data["per_profile_sites"] = json.loads(data.pop("per_profile_sites_json") or "{}")
        return data
