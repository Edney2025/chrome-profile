"""Procedimento seguro de validacao real do Supabase — Chrome Profile Manager v2.0.0.

Regras de seguranca:
  - NUNCA aceita ou solicita chave service_role ou sb_secret_.
  - Utiliza apenas Project URL e chave publica (anon / publishable).
  - Nao inventa aprovacao quando nao ha projeto Supabase ao vivo informado.
"""

import argparse
from datetime import datetime, timezone
import json
import os
import sys
import tempfile
import traceback
import uuid
from pathlib import Path

ALLOWED_STATUSES = (
    "APROVADO",
    "REPROVADO",
    "NÃO EXECUTADO",
    "BLOQUEADO POR AMBIENTE",
)


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def locate_project_root(explicit_src=None):
    candidates = []
    if explicit_src:
        candidates.append(Path(explicit_src).resolve())
    here = Path(__file__).resolve()
    candidates.extend([here.parent.parent, here.parent, Path.cwd()])
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        candidates.append(Path(local_app) / "ChromeProfileManager" / "src")
    for c in candidates:
        if (c / "main.py").is_file() and (c / "app" / "__init__.py").is_file():
            return c
    return here.parent.parent


class SupabaseValidator:
    def __init__(self, src_root: Path, out_dir: Path, url="", anon_key="", offline_only=False):
        self.src_root = src_root
        self.out_dir = out_dir
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.url = (url or "").strip()
        self.anon_key = (anon_key or "").strip()
        self.offline_only = offline_only
        self.results = []
        self.logs = []

    def log(self, msg):
        line = f"[{now_iso()}] {msg}"
        self.logs.append(line)
        print(line)

    def add(self, nome, prereq, comando, esperado, obtido, evidencia, status):
        if status not in ALLOWED_STATUSES:
            raise ValueError(status)
        self.results.append({
            "nome": nome,
            "prerequisito": prereq,
            "comando": comando,
            "esperado": esperado,
            "obtido": obtido,
            "evidencia": evidencia,
            "status": status,
        })
        self.log(f"[{status}] {nome} -> {obtido}")

    def run_all(self):
        sys.path.insert(0, str(self.src_root))
        from app.config import is_forbidden_service_role_key
        from app.database import LocalDatabase
        from app.sites import add_site, load_sites, delete_site
        from app.supabase_client import SupabaseClient, SupabaseError, validate_supabase_credentials

        # 1. Bloqueio de service_role / sb_secret_
        try:
            dummy_secret = "sb_secret_" + "bloqueio_teste"
            assert is_forbidden_service_role_key(dummy_secret) is True
            rejected_secret = False
            try:
                validate_supabase_credentials("https://exemplo.supabase.co", dummy_secret)
            except SupabaseError:
                rejected_secret = True
            assert rejected_secret
            if self.anon_key and is_forbidden_service_role_key(self.anon_key):
                self.add(
                    "1. Bloqueio estrito de chave service_role / sb_secret_",
                    "Chave informada pelo operador deve ser anon/publishable",
                    "is_forbidden_service_role_key(chave)",
                    "Chaves service_role/sb_secret_ bloqueadas automaticamente.",
                    "Chave fornecida e administrativa (service_role / sb_secret_) e foi bloqueada.",
                    "Validacao recusou a chave com erro de seguranca.",
                    "REPROVADO",
                )
                self.write_reports()
                return
            self.add(
                "1. Bloqueio estrito de chave service_role / sb_secret_",
                "Modulo app.config + app.supabase_client",
                "is_forbidden_service_role_key('sb_secret_...') + validate_supabase_credentials",
                "Rejeita qualquer chave administrativa e aceita somente anon/publishable.",
                "Bloqueio ativo e confirmado.",
                "SupabaseError disparada para chave sb_secret_",
                "APROVADO",
            )
        except Exception as exc:
            self.add("1. Bloqueio estrito de chave service_role / sb_secret_", "app.config", "validate_supabase_credentials", "Bloquear service_role", str(exc), traceback.format_exc()[-240:], "REPROVADO")

        # 2. Validacao de credenciais invalidas (sintaxe e chave vazia)
        try:
            err_count = 0
            for bad_u, bad_k in [("", "abc"), ("ftp://invalido", "abc"), ("https://exemplo.supabase.co", "")]:
                try:
                    validate_supabase_credentials(bad_u, bad_k)
                except SupabaseError:
                    err_count += 1
            assert err_count == 3
            self.add(
                "2. Rejeicao de credenciais invalidas / malformadas",
                "app.supabase_client.validate_supabase_credentials",
                "Testar URL vazia, esquema invalido e chave vazia",
                "Rejeita com mensagem clara antes de enviar rede.",
                "3 de 3 entradas invalidas rejeitadas corretamente.",
                "SupabaseError capturada nos 3 casos.",
                "APROVADO",
            )
        except Exception as exc:
            self.add("2. Rejeicao de credenciais invalidas", "app.supabase_client", "validate_supabase_credentials", "Rejeitar entradas invalidas", str(exc), traceback.format_exc()[-240:], "REPROVADO")

        # 8 (local). Funcionamento offline independente com SQLite
        try:
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "offline_check.db"))
                site = add_site("Teste Offline", "https://offline.example.com", db=tdb)
                assert any(s["id"] == site["id"] for s in load_sites(db=tdb))
                assert len(tdb.get_pending_sync_items()) >= 1
                delete_site(site["id"], db=tdb)
                offline_client = SupabaseClient("", "")
                res_off = offline_client.sync_all(tdb)
                assert res_off["ok"] is False and "offline" in res_off["message"].lower()
                self.add(
                    "8. Funcionamento 100% offline sem Supabase configurado",
                    "SQLite local (app.database, app.sites)",
                    "CRUD local + sync_all() sem URL/chave configurada",
                    "Operacoes locais funcionam normalmente e enfileiram na sync_queue.",
                    "CRUD local executado e sync_all retornou modo offline controlado.",
                    res_off["message"],
                    "APROVADO",
                )
        except Exception as exc:
            self.add("8. Funcionamento 100% offline", "SQLite local", "LocalDatabase CRUD", "Funcionar sem rede", str(exc), traceback.format_exc()[-240:], "REPROVADO")

        live_tests = [
            ("3. Conexao HTTPS real com projeto Supabase", "URL + chave publica anon/publishable", "SupabaseClient.test_connection()", "HTTP 200 em /rest/v1/"),
            ("4. Verificacao das 14 tabelas no Supabase", "CHROME_PROFILE_MANAGER_DATABASE.sql executado no SQL Editor", "SupabaseClient.verify_database_structure()", "14/14 tabelas presentes"),
            ("5. Politicas RLS e permissoes (CRUD seguro com limpeza)", "Tabelas criadas + RLS ativo", "cpm_verify_schema() + upsert/fetch/delete em linha de teste", "rls_enabled_count >= 14 e CRUD OK"),
            ("6. Sincronizacao real offline -> Supabase", "Banco verificado + fila local isolada", "SupabaseClient.sync_all(temp_db)", "sync_queue zerada e registro no Supabase"),
            ("7. Recuperacao apos queda de conexao", "Conexao simulada falhando e depois restaurada", "sync_all() com falha -> last_error -> sync_all() online", "Retry drena a fila sem duplicar nem perder dados"),
        ]
        if self.offline_only or not self.url or not self.anon_key:
            reason = "Modo --offline-only ativo ou credenciais Supabase reais nao informadas."
            st = "BLOQUEADO POR AMBIENTE" if self.offline_only else "NÃO EXECUTADO"
            for nome, pre, cmd, esp in live_tests:
                self.add(nome, pre, cmd, esp, reason, "Informe --url e --anon-key no computador do usuario para executar ao vivo.", st)
            self.write_reports()
            return

        client = SupabaseClient(self.url, self.anon_key, timeout=12)

        # 3. Conexao real
        conn_res = client.test_connection()
        if conn_res["ok"]:
            self.add(live_tests[0][0], live_tests[0][1], live_tests[0][2], live_tests[0][3], conn_res["message"], f"HTTP {conn_res['status']} ({conn_res['latency_ms']} ms)", "APROVADO")
        else:
            self.add(live_tests[0][0], live_tests[0][1], live_tests[0][2], live_tests[0][3], conn_res["message"], str(conn_res), "REPROVADO")

        # 4. Criacao / verificacao das 14 tabelas
        ver = client.verify_database_structure()
        if ver["ok"]:
            self.add(live_tests[1][0], live_tests[1][1], live_tests[1][2], live_tests[1][3], ver["message"], f"Presentes: {len(ver['tables_present'])} | Schema: {ver['schema_version']}", "APROVADO")
        else:
            self.add(live_tests[1][0], live_tests[1][1], live_tests[1][2], live_tests[1][3], ver["message"], f"Faltam: {ver['tables_missing']}", "REPROVADO")

        # 5. RLS e permissoes
        test_site_id = f"diag_{uuid.uuid4().hex[:8]}"
        try:
            rls_count = int(ver.get("rls_enabled_count") or 0)
            now = now_iso()
            client.upsert_rows("sites", [{
                "id": test_site_id,
                "name": "Diagnostico RLS",
                "url": "https://diag-rls.example.com",
                "category_id": "cat_geral",
                "is_favorite": False,
                "sort_order": 999,
                "created_at": now,
                "updated_at": now,
            }])
            fetched = [r for r in client.fetch_rows("sites", limit=500) if r.get("id") == test_site_id]
            assert len(fetched) == 1
            client.delete_row("sites", test_site_id)
            if rls_count >= 14:
                self.add(live_tests[2][0], live_tests[2][1], live_tests[2][2], live_tests[2][3], f"RLS ativo em {rls_count}/14 tabelas e CRUD de teste aprovado e limpo.", f"Registro {test_site_id} gravado, lido e removido", "APROVADO")
            else:
                self.add(live_tests[2][0], live_tests[2][1], live_tests[2][2], live_tests[2][3], f"CRUD funcionou, mas rls_enabled_count={rls_count} (< 14).", f"ver={ver}", "REPROVADO")
        except Exception as exc:
            self.add(live_tests[2][0], live_tests[2][1], live_tests[2][2], live_tests[2][3], f"Falha em RLS/permissoes: {exc}", traceback.format_exc()[-240:], "REPROVADO")

        # 6. Sincronizacao real offline -> Supabase (com limpeza ao final)
        sync_site_id = None
        try:
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "live_sync.db"))
                site = add_site("Diag Sync Ao Vivo", "https://diag-sync.example.com", db=tdb)
                sync_site_id = site["id"]
                sres = client.sync_all(tdb)
                assert sres["ok"] and len(tdb.get_pending_sync_items()) == 0
                remote_rows = [r for r in client.fetch_rows("sites", limit=500) if r.get("id") == sync_site_id]
                assert len(remote_rows) == 1
                client.delete_row("sites", sync_site_id)
                self.add(live_tests[3][0], live_tests[3][1], live_tests[3][2], live_tests[3][3], sres["message"], f"Item {sync_site_id} sincronizado, conferido no Supabase e limpo.", "APROVADO")
        except Exception as exc:
            if sync_site_id:
                try:
                    client.delete_row("sites", sync_site_id)
                except Exception:
                    pass
            self.add(live_tests[3][0], live_tests[3][1], live_tests[3][2], live_tests[3][3], f"Falha na sincronizacao real: {exc}", traceback.format_exc()[-240:], "REPROVADO")

        # 7. Recuperacao apos queda de conexao
        rec_id = None
        try:
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "live_recovery.db"))
                site = add_site("Diag Recovery", "https://diag-rec.example.com", db=tdb)
                rec_id = site["id"]
                broken_client = SupabaseClient("https://127.0.0.1:9", self.anon_key, timeout=1)
                fail_res = broken_client.sync_all(tdb)
                assert fail_res["ok"] is False
                pending_after_drop = tdb.get_pending_sync_items()
                assert len(pending_after_drop) >= 1 and pending_after_drop[0]["attempts"] >= 1
                ok_res = client.sync_all(tdb)
                assert ok_res["ok"] and len(tdb.get_pending_sync_items()) == 0
                client.delete_row("sites", rec_id)
                self.add(live_tests[4][0], live_tests[4][1], live_tests[4][2], live_tests[4][3], "Falha registrada em sync_queue (attempts >= 1) e recuperada 100% ao voltar online.", ok_res["message"], "APROVADO")
        except Exception as exc:
            if rec_id:
                try:
                    client.delete_row("sites", rec_id)
                except Exception:
                    pass
            self.add(live_tests[4][0], live_tests[4][1], live_tests[4][2], live_tests[4][3], f"Falha no teste de recuperacao: {exc}", traceback.format_exc()[-240:], "REPROVADO")

        self.write_reports()

    def write_reports(self):
        counts = {s: sum(1 for r in self.results if r["status"] == s) for s in ALLOWED_STATUSES}
        payload = {
            "generated_at": now_iso(),
            "offline_only": self.offline_only,
            "supabase_url_informed": bool(self.url),
            "summary": counts,
            "items": self.results,
        }
        (self.out_dir / "validacao_supabase_resultado.json").write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        (self.out_dir / "validacao_supabase.log").write_text("\n".join(self.logs) + "\n", encoding="utf-8")

        md = [
            "# CHECKLIST AUTOMATICO DE VALIDACAO — SUPABASE",
            "",
            f"- Data UTC: `{payload['generated_at']}`",
            f"- Resumo: APROVADO=**{counts['APROVADO']}** | REPROVADO=**{counts['REPROVADO']}** | NÃO EXECUTADO=**{counts['NÃO EXECUTADO']}** | BLOQUEADO POR AMBIENTE=**{counts['BLOQUEADO POR AMBIENTE']}**",
            "",
            "| Nome | Pré-requisito | Comando ou ação executada | Resultado esperado | Resultado obtido | Log ou evidência | Status |",
            "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
        ]
        for r in self.results:
            md.append(
                f"| {r['nome']} | {r['prerequisito']} | `{r['comando']}` | {r['esperado']} | {r['obtido']} | {r['evidencia']} | **{r['status']}** |"
            )
        (self.out_dir / "RELATORIO_VALIDACAO_SUPABASE.md").write_text("\n".join(md) + "\n", encoding="utf-8")
        self.log(f"Relatorios Supabase gravados em: {self.out_dir}")


def main():
    parser = argparse.ArgumentParser(description="Validador seguro do Supabase — Chrome Profile Manager")
    parser.add_argument("--src", default=None)
    parser.add_argument("--out", default=None)
    parser.add_argument("--url", default=os.environ.get("CPM_SUPABASE_URL", ""))
    parser.add_argument("--anon-key", default=os.environ.get("CPM_SUPABASE_ANON_KEY", ""))
    parser.add_argument("--offline-only", action="store_true")
    args = parser.parse_args()

    url = args.url
    anon_key = args.anon_key
    if not args.offline_only and (not url or not anon_key) and sys.stdin.isatty():
        print("\n=== VALIDACAO SEGURA DO SUPABASE (CHAVE PUBLICA ANON / PUBLISHABLE) ===")
        print("NUNCA informe chaves service_role ou sb_secret_. Deixe vazio para apenas testes offline.\n")
        url = input("Project URL (ex: https://xyz.supabase.co): ").strip()
        anon_key = input("Chave publica anon/publishable: ").strip()

    src_root = locate_project_root(args.src)
    out_dir = Path(args.out).resolve() if args.out else (Path(__file__).resolve().parent / "saida_validacao")
    validator = SupabaseValidator(src_root=src_root, out_dir=out_dir, url=url, anon_key=anon_key, offline_only=args.offline_only)
    validator.run_all()
    counts = {s: sum(1 for r in validator.results if r["status"] == s) for s in ALLOWED_STATUSES}
    print(f"\nResumo final Supabase: {counts}")
    sys.exit(1 if counts["REPROVADO"] > 0 else 0)


if __name__ == "__main__":
    main()
