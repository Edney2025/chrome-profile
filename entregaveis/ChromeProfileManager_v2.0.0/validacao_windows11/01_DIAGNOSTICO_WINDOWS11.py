"""Diagnostico completo e auditavel para Windows 11 64 bits — Chrome Profile Manager v2.0.0.

Executa os 16 blocos de validacao solicitados sem alterar perfis reais do Chrome e
produz:
  - validacao_windows11.log
  - validacao_windows11_resultado.json
  - RELATORIO_VALIDACAO_WINDOWS11.md

Estados permitidos: APROVADO, REPROVADO, NÃO EXECUTADO, BLOQUEADO POR AMBIENTE.
"""

import argparse
from datetime import datetime, timezone
import json
import os
import platform
import subprocess
import sys
import tempfile
import traceback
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
    candidates.extend([
        here.parent.parent,
        here.parent,
        Path.cwd(),
    ])
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        candidates.append(Path(local_app) / "ChromeProfileManager" / "src")
    for c in candidates:
        if (c / "main.py").is_file() and (c / "app" / "__init__.py").is_file():
            return c
    return here.parent.parent


class DiagnosticRunner:
    def __init__(self, src_root: Path, out_dir: Path, allow_chrome_test=False, allow_schtasks_test=False, allow_build_test=False):
        self.src_root = src_root
        self.out_dir = out_dir
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.allow_chrome_test = allow_chrome_test
        self.allow_schtasks_test = allow_schtasks_test
        self.allow_build_test = allow_build_test
        self.results = []
        self.log_lines = []
        self.is_windows = os.name == "nt"
        self.local_root = (
            Path(os.environ.get("LOCALAPPDATA", "")) / "ChromeProfileManager"
            if os.environ.get("LOCALAPPDATA")
            else None
        )

    def log(self, msg):
        line = f"[{now_iso()}] {msg}"
        self.log_lines.append(line)
        print(line)

    def add(self, nome, prereq, comando, esperado, obtido, evidencia, status):
        if status not in ALLOWED_STATUSES:
            raise ValueError(f"Status invalido: {status}")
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

    def _run_cmd(self, cmd, cwd=None, timeout=180):
        return subprocess.run(
            cmd,
            cwd=str(cwd or self.src_root),
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )

    def run_all(self):
        self.log(f"Inicio do diagnostico | SO={platform.system()} {platform.release()} | Arch={platform.machine()} | Python={sys.version.split()[0]}")
        self.log(f"Raiz dos fontes: {self.src_root}")

        sys.path.insert(0, str(self.src_root))

        self.check_01_clean_install()
        self.check_02_install_without_python()
        self.check_03_dependencies()
        self.check_04_pyinstaller_build()
        self.check_05_exe_smoke()
        self.check_06_pyside6_gui()
        self.check_07_real_profiles_detection()
        self.check_08_controlled_open_close()
        self.check_09_multi_tabs()
        self.check_10_groups_isolated()
        self.check_11_sites_isolated()
        self.check_12_routines_isolated()
        self.check_13_schtasks()
        self.check_14_ram_cpu_monitor()
        self.check_15_backup_restore_isolated()
        self.check_16_safe_uninstall_isolated()
        self.check_17_bulk_launch_and_local_api()

        self.write_reports()

    def check_01_clean_install(self):
        nome = "1. Instalacao limpa (%LOCALAPPDATA%\\ChromeProfileManager)"
        prereq = "Windows 11 64 bits + execucao de 01_INSTALAR_CHROME_MANAGER.bat"
        cmd = "Verificar estrutura em %LOCALAPPDATA%\\ChromeProfileManager e instalador.log"
        esperado = "Pastas src, .venv, logs e ChromeProfileManager.exe presentes sem erros."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, f"SO atual e {platform.system()}; instalacao Windows nao executavel aqui.", "Ambiente Linux/container", "BLOQUEADO POR AMBIENTE")
            return
        if not self.local_root or not self.local_root.exists():
            self.add(nome, prereq, cmd, esperado, "Pasta %LOCALAPPDATA%\\ChromeProfileManager ainda nao foi criada.", "Execute 01_INSTALAR_CHROME_MANAGER.bat primeiro.", "NÃO EXECUTADO")
            return
        required = [self.local_root / "src" / "main.py", self.local_root / ".venv" / "Scripts" / "python.exe", self.local_root / "logs" / "instalador.log"]
        missing = [str(p) for p in required if not p.exists()]
        if missing:
            self.add(nome, prereq, cmd, esperado, f"Arquivos ausentes: {', '.join(missing)}", f"Raiz inspecionada: {self.local_root}", "REPROVADO")
        else:
            log_tail = (self.local_root / "logs" / "instalador.log").read_text(encoding="utf-8", errors="replace").splitlines()[-5:]
            self.add(nome, prereq, cmd, esperado, "Instalacao limpa confirmada com src, .venv e instalador.log.", " | ".join(log_tail), "APROVADO")

    def check_02_install_without_python(self):
        nome = "2. Instalacao sem Python previo (bootstrap python.org)"
        prereq = "Windows 11 sem Python no PATH ou log do instalador automatico"
        cmd = "Inspecionar instalador.log + presenca de .venv isolado"
        esperado = "01_INSTALAR_CHROME_MANAGER.bat localiza ou baixa Python oficial e cria .venv."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, "Instalador Windows (.bat) nao pode ser executado em Linux.", "Verificacao apenas no Windows 11.", "BLOQUEADO POR AMBIENTE")
            return
        log_file = (self.local_root / "logs" / "instalador.log") if self.local_root else None
        if not log_file or not log_file.is_file():
            self.add(nome, prereq, cmd, esperado, "instalador.log ausente; bootstrap automatico nao executado ainda.", "Rode 01_INSTALAR_CHROME_MANAGER.bat em maquina limpa.", "NÃO EXECUTADO")
            return
        txt = log_file.read_text(encoding="utf-8", errors="replace")
        has_py = "Python:" in txt and ("Instalacao concluida" in txt or "Python pronto" in txt)
        if has_py:
            py_lines = [ln for ln in txt.splitlines() if "Python" in ln or "Instalacao" in ln][-3:]
            self.add(nome, prereq, cmd, esperado, "Bootstrap/deteccao do Python e ambiente .venv confirmados no log real.", " | ".join(py_lines), "APROVADO")
        else:
            self.add(nome, prereq, cmd, esperado, "Log encontrado, mas sem confirmacao de bootstrap Python concluido.", txt[-250:], "REPROVADO")

    def check_03_dependencies(self):
        nome = "3. Dependencias (PySide6, psutil, sqlite3)"
        prereq = "Ambiente Python ativo (.venv ou sistema)"
        cmd = "import PySide6, psutil, sqlite3"
        esperado = "Todos os modulos obrigatorios importam e expoem versoes."
        missing = []
        versions = []
        for mod in ("sqlite3", "psutil", "PySide6"):
            try:
                m = __import__(mod)
                versions.append(f"{mod}={getattr(m, '__version__', getattr(m, 'sqlite_version', 'ok'))}")
            except Exception as exc:
                missing.append(f"{mod}: {exc}")
        if not missing:
            self.add(nome, prereq, cmd, esperado, "Todas as dependencias importaram normalmente.", ", ".join(versions), "APROVADO")
        elif not self.is_windows:
            self.add(nome, prereq, cmd, esperado, f"Dependencias ausentes neste container Linux: {', '.join(missing)}", ", ".join(versions) or "somente stdlib/sqlite3", "BLOQUEADO POR AMBIENTE")
        else:
            self.add(nome, prereq, cmd, esperado, f"Falha ao importar dependencias: {', '.join(missing)}", ", ".join(versions), "REPROVADO")

    def check_04_pyinstaller_build(self):
        nome = "4. Compilacao PyInstaller (ChromeProfileManager.exe)"
        prereq = "Windows 11 + PyInstaller instalado no .venv"
        cmd = "python -m PyInstaller --noconfirm --clean --onefile --windowed --name ChromeProfileManager --icon assets\\icon.ico --add-data assets;assets --collect-submodules app --hidden-import sqlite3 main.py"
        esperado = "PyInstaller conclui com codigo 0 e gera dist\\ChromeProfileManager.exe com icone nativo."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, "PyInstaller para Windows (.exe) nao executavel neste ambiente Linux.", "Necessario Windows 11", "BLOQUEADO POR AMBIENTE")
            return
        if not self.allow_build_test:
            exe_candidates = [
                self.src_root / "dist" / "ChromeProfileManager.exe",
                (self.local_root / "ChromeProfileManager.exe") if self.local_root else Path("__missing__"),
            ]
            found = [str(p) for p in exe_candidates if p.is_file()]
            if found:
                size_mb = round(Path(found[0]).stat().st_size / (1024 * 1024), 2)
                self.add(nome, prereq, "Inspecionar executavel compilado existente (use --allow-build-test para recompilar)", esperado, f"Executavel encontrado ({size_mb} MB).", found[0], "APROVADO")
            else:
                self.add(nome, prereq, cmd, esperado, "Executavel nao encontrado e --allow-build-test nao informado.", "Execute build.bat ou passe --allow-build-test", "NÃO EXECUTADO")
            return
        from app.icon_builder import ensure_app_icon
        icon_file = ensure_app_icon(self.src_root / "assets" / "icon.ico")
        res = self._run_cmd([
            sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--onefile", "--windowed",
            "--name", "ChromeProfileManager", "--icon", str(icon_file),
            "--add-data", f"{icon_file.parent};assets",
            "--hidden-import", "psutil", "--hidden-import", "sqlite3",
            "--collect-submodules", "app", "main.py",
        ], timeout=600)
        exe = self.src_root / "dist" / "ChromeProfileManager.exe"
        if res.returncode == 0 and exe.is_file():
            self.add(nome, prereq, cmd, esperado, f"Compilacao concluida ({round(exe.stat().st_size/(1024*1024),2)} MB).", str(exe), "APROVADO")
        else:
            self.add(nome, prereq, cmd, esperado, f"PyInstaller falhou (rc={res.returncode}).", (res.stderr or res.stdout)[-300:], "REPROVADO")

    def check_05_exe_smoke(self):
        nome = "5. Execucao real ChromeProfileManager.exe (--list-profiles)"
        prereq = "ChromeProfileManager.exe compilado no Windows 11"
        cmd = "ChromeProfileManager.exe --list-profiles"
        esperado = "Executavel responde com codigo 0 e lista perfis sem crash."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, "Binario Windows .exe nao executa neste container Linux.", "Necessario Windows 11", "BLOQUEADO POR AMBIENTE")
            return
        exe = (self.local_root / "ChromeProfileManager.exe") if self.local_root and (self.local_root / "ChromeProfileManager.exe").is_file() else (self.src_root / "dist" / "ChromeProfileManager.exe")
        if not exe.is_file():
            self.add(nome, prereq, cmd, esperado, "ChromeProfileManager.exe nao encontrado.", str(exe), "NÃO EXECUTADO")
            return
        res = self._run_cmd([str(exe), "--list-profiles"], timeout=30)
        if res.returncode == 0:
            self.add(nome, prereq, cmd, esperado, "ChromeProfileManager.exe executado sem erros.", (res.stdout or "exit 0")[:240], "APROVADO")
        else:
            self.add(nome, prereq, cmd, esperado, f"Erro ao executar .exe (rc={res.returncode}).", (res.stderr or res.stdout)[:240], "REPROVADO")

    def check_06_pyside6_gui(self):
        nome = "6. Interface PySide6 (Dashboard, 12 itens sidebar, Topbar, tray, Grade/Lista)"
        prereq = "PySide6 instalado + suporte a QApplication"
        cmd = "Instanciar QApplication + MainWindow (offscreen) e validar Dashboard, 12 itens e widgets"
        esperado = "MainWindow inicializa com DashboardPage, 12 itens na sidebar, busca global, atalhos e tray."
        try:
            os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
            from PySide6.QtWidgets import QApplication
            from app.config import Config
            from app.ui.main_window import MainWindow
        except Exception as exc:
            status = "BLOQUEADO POR AMBIENTE" if not self.is_windows else "REPROVADO"
            self.add(nome, prereq, cmd, esperado, f"PySide6 indisponivel neste ambiente: {exc}", repr(exc), status)
            return

        try:
            app_qt = QApplication.instance() or QApplication([])
            win = MainWindow(Config())
            checks = {
                "stack_pages": win.stack.count(),
                "has_dashboard": hasattr(win, "dashboard_page"),
                "has_bulk_launch": hasattr(win, "bulk_launch_page"),
                "dashboard_cards": hasattr(win.dashboard_page, "cards_grid"),
                "sidebar_items": len(win.nav_group.buttons()),
                "has_global_search": hasattr(win, "global_search"),
                "has_theme_toggle": hasattr(win, "btn_theme"),
                "has_tray_attr": hasattr(win, "tray"),
                "shortcuts_count": len(getattr(win, "_shortcuts", [])),
                "view_mode_btn": hasattr(win.home_page, "view_mode_btn"),
                "sort_combo": hasattr(win.home_page, "sort_combo"),
                "minimize_to_tray": hasattr(win.settings_page, "minimize_to_tray"),
            }
            win._force_quit = True
            win.close()
            app_qt.processEvents()
            if (
                checks["stack_pages"] >= 9
                and checks["has_dashboard"]
                and checks["has_bulk_launch"]
                and checks["dashboard_cards"]
                and checks["sidebar_items"] >= 12
                and checks["has_global_search"]
                and checks["has_theme_toggle"]
                and checks["has_tray_attr"]
                and checks["shortcuts_count"] >= 4
                and checks["view_mode_btn"]
                and checks["sort_combo"]
                and checks["minimize_to_tray"]
            ):
                self.add(nome, prereq, cmd, esperado, "MainWindow com Dashboard, Abrir todos os perfis e todas as paginas instanciadas com sucesso.", json.dumps(checks), "APROVADO")
            else:
                self.add(nome, prereq, cmd, esperado, f"Componentes esperados ausentes: {checks}", json.dumps(checks), "REPROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Falha ao instanciar interface PySide6: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_07_real_profiles_detection(self):
        nome = "7. Deteccao de perfis reais do Google Chrome"
        prereq = "Google Chrome instalado com perfis em %LOCALAPPDATA%\\Google\\Chrome\\User Data"
        cmd = "detect_profiles(default_user_data_dir(), db=temp_db)"
        esperado = "Le Local State/Preferences sem modificar nenhum arquivo do Chrome e lista >= 1 perfil."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, "Instalacao real do Google Chrome Windows ausente no container Linux.", "Necessario Windows 11 com Chrome", "BLOQUEADO POR AMBIENTE")
            return
        try:
            from app.paths import default_user_data_dir
            from app.detector import detect_profiles
            from app.database import LocalDatabase
            udd = default_user_data_dir()
            if not os.path.isdir(udd):
                self.add(nome, prereq, cmd, esperado, f"Pasta User Data do Chrome nao encontrada em {udd}.", udd, "BLOQUEADO POR AMBIENTE")
                return
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_profiles.db"))
                profs = detect_profiles(udd, db=tdb)
                dirs = [p.directory for p in profs[:10]]
                if len(profs) >= 1:
                    self.add(nome, prereq, cmd, esperado, f"{len(profs)} perfil(is) real(is) detectado(s) sem alteracao nos dados do Chrome.", f"Amostra: {', '.join(dirs)}", "APROVADO")
                else:
                    self.add(nome, prereq, cmd, esperado, "Pasta existe, mas nenhum perfil valido foi encontrado.", udd, "REPROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Erro na deteccao de perfis reais: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_08_controlled_open_close(self):
        nome = "8. Abertura e fechamento controlado (sem fechar janelas externas)"
        prereq = "Windows 11 + chrome.exe real + parametro --allow-chrome-test"
        cmd = "Launcher.open_profile() + Launcher.close_profile() + protecao External"
        esperado = "Abre janela gerenciada com PID proprio, fecha somente o PID gerenciado e retorna 'not_ours' para perfil externo."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, "Execucao real de chrome.exe bloqueada no container Linux.", "Necessario Windows 11 + Chrome", "BLOQUEADO POR AMBIENTE")
            return
        if not self.allow_chrome_test:
            self.add(nome, prereq, cmd, esperado, "Teste real de abertura do Chrome pulado por seguranca (execute com --allow-chrome-test).", "Flag --allow-chrome-test nao informada", "NÃO EXECUTADO")
            return
        try:
            from app.config import Config
            from app.database import LocalDatabase
            from app.detector import detect_profiles
            from app.launcher import Launcher
            from app.paths import detect_chrome_path, default_user_data_dir
            chrome = detect_chrome_path()
            udd = default_user_data_dir()
            if not chrome or not os.path.isdir(udd):
                self.add(nome, prereq, cmd, esperado, "chrome.exe ou User Data ausente.", f"chrome={chrome}, udd={udd}", "BLOQUEADO POR AMBIENTE")
                return
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_launch.db"))
                profs = detect_profiles(udd, db=tdb)
                if not profs:
                    self.add(nome, prereq, cmd, esperado, "Nenhum perfil Chrome disponivel.", udd, "BLOQUEADO POR AMBIENTE")
                    return
                target = next((p.directory for p in profs if not p.is_open), profs[0].directory)
                cfg = Config({"chrome_path": chrome, "user_data_dir": udd})
                launcher = Launcher(cfg, db=tdb)
                st_ext = launcher.close_profile("PerfilExternoInexistenteTeste")
                st_open = launcher.open_profile(target, ["https://example.com"])
                if st_open == "already_open":
                    self.add(nome, prereq, cmd, esperado, f"Perfil {target} ja estava aberto pelo usuario; nao forcado.", f"external_guard={st_ext}", "NÃO EXECUTADO")
                    return
                pid = launcher.launched.get(target.lower(), {}).get("pid")
                st_close = launcher.close_profile(target)
                if st_ext == "not_ours" and st_open == "opened" and st_close in ("closed", "not_running"):
                    self.add(nome, prereq, cmd, esperado, f"Perfil {target} aberto (PID {pid}) e encerrado com seguranca; guarda externa='not_ours'.", f"open={st_open}, close={st_close}", "APROVADO")
                else:
                    self.add(nome, prereq, cmd, esperado, f"Retorno inesperado: ext={st_ext}, open={st_open}, close={st_close}", str(launcher.launched), "REPROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Erro no teste controlado do Chrome: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_09_multi_tabs(self):
        nome = "9. Abertura de multiplas abas simultaneas"
        prereq = "Windows 11 + chrome.exe real + --allow-chrome-test"
        cmd = "Launcher.open_profile(target, [url1, url2, url3])"
        esperado = "Inicia instancia com as 3 URLs como argumentos e fecha com seguranca."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, "Execucao real de chrome.exe bloqueada no container Linux.", "Necessario Windows 11 + Chrome", "BLOQUEADO POR AMBIENTE")
            return
        if not self.allow_chrome_test:
            self.add(nome, prereq, cmd, esperado, "Teste real de multiplas abas pulado (execute com --allow-chrome-test).", "Flag --allow-chrome-test nao informada", "NÃO EXECUTADO")
            return
        try:
            from app.config import Config
            from app.database import LocalDatabase
            from app.detector import detect_profiles
            from app.launcher import Launcher
            from app.paths import detect_chrome_path, default_user_data_dir
            chrome = detect_chrome_path()
            udd = default_user_data_dir()
            if not chrome or not os.path.isdir(udd):
                self.add(nome, prereq, cmd, esperado, "chrome.exe ou User Data ausente.", "", "BLOQUEADO POR AMBIENTE")
                return
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_tabs.db"))
                profs = detect_profiles(udd, db=tdb)
                target = next((p.directory for p in profs if not p.is_open), None)
                if not target:
                    self.add(nome, prereq, cmd, esperado, "Todos os perfis ja estao abertos pelo usuario.", "", "NÃO EXECUTADO")
                    return
                cfg = Config({"chrome_path": chrome, "user_data_dir": udd})
                launcher = Launcher(cfg, db=tdb)
                urls = ["https://example.com/?a=1", "https://example.com/?b=2", "https://example.com/?c=3"]
                st_open = launcher.open_profile(target, urls)
                saved_urls = launcher.launched.get(target.lower(), {}).get("urls", [])
                st_close = launcher.close_profile(target)
                if st_open == "opened" and len(saved_urls) == 3 and st_close in ("closed", "not_running"):
                    self.add(nome, prereq, cmd, esperado, f"3 abas enviadas ao perfil {target} e encerradas.", ", ".join(saved_urls), "APROVADO")
                else:
                    self.add(nome, prereq, cmd, esperado, f"Falha multi-abas: open={st_open}, urls={saved_urls}", "", "REPROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Erro no teste multi-abas: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_10_groups_isolated(self):
        nome = "10. Grupos de perfis (CRUD SQLite isolado)"
        prereq = "Python + sqlite3 (app.groups, app.database)"
        cmd = "create_group -> list_groups -> update_group -> delete_group"
        esperado = "Persiste grupo, membros N:N, atualizacao e exclusao em banco temporario."
        try:
            from app.database import LocalDatabase
            from app.groups import create_group, list_groups, update_group, delete_group
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_groups.db"))
                tdb.upsert_profile_metadata("Default", "Perfil Padrao")
                grp = create_group("Grupo Diag", description="Teste", color="#2F6FEB", member_directories=["Default"], db=tdb)
                listed = list_groups(db=tdb)
                assert len(listed) == 1 and listed[0]["member_directories"] == ["Default"]
                update_group(grp["id"], "Grupo Diag Editado", member_directories=["Default"], db=tdb)
                assert list_groups(db=tdb)[0]["name"] == "Grupo Diag Editado"
                delete_group(grp["id"], db=tdb)
                assert len(list_groups(db=tdb)) == 0
                self.add(nome, prereq, cmd, esperado, "CRUD completo de grupos e membros N:N validado.", f"Grupo ID {grp['id']} criado, editado e excluido", "APROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Falha em Grupos: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_11_sites_isolated(self):
        nome = "11. Sites, categorias, conjuntos e validacao de URL"
        prereq = "Python + sqlite3 (app.sites)"
        cmd = "add_site + SiteError em URL invalida + save_site_set + delete_site"
        esperado = "Normaliza URLs, rejeita invalidas e persiste conjuntos em banco temporario."
        try:
            from app.database import LocalDatabase
            from app.sites import SiteError, add_site, load_sites, save_site_set, list_site_sets, delete_site
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_sites.db"))
                bad_rejected = False
                try:
                    add_site("Invalido", "nao e url", db=tdb)
                except SiteError:
                    bad_rejected = True
                assert bad_rejected
                s = add_site("Diag Site", "exemplo.com", category_id="cat_trabalho", is_favorite=True, db=tdb)
                assert s["url"] == "https://exemplo.com"
                ss = save_site_set("Conjunto Diag", [s["id"]], db=tdb)
                assert len(list_site_sets(db=tdb)) == 1
                delete_site(s["id"], db=tdb)
                assert all(item["id"] != s["id"] for item in load_sites(db=tdb))
                self.add(nome, prereq, cmd, esperado, "Validacao de URL, site e conjunto confirmados em SQLite real.", f"Conjunto {ss['id']} validado", "APROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Falha em Sites: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_12_routines_isolated(self):
        nome = "12. Rotinas e sites especificos por perfil"
        prereq = "Python + sqlite3 (app.automations)"
        cmd = "save_routine(per_profile_sites) -> get_routine_execution_plan -> delete_routine"
        esperado = "Resolve plano de URLs especifico por perfil e remove rotina limpa."
        try:
            from app.database import LocalDatabase
            from app.sites import add_site
            from app.automations import (
                build_schtasks_command,
                delete_routine,
                get_routine_execution_plan,
                list_routines,
                save_routine,
            )
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_routines.db"))
                s1 = add_site("S1", "https://s1.example.com", db=tdb)
                s2 = add_site("S2", "https://s2.example.com", db=tdb)
                rout = save_routine(
                    "Rotina Diag",
                    profile_dirs=["Default", "Profile 1"],
                    site_ids=[s1["id"]],
                    per_profile_sites={"Default": [s1["id"], s2["id"]], "Profile 1": [s2["id"]]},
                    db=tdb,
                )
                plan = get_routine_execution_plan(rout["id"], db=tdb)
                assert len(plan["per_profile_urls"]["Default"]) == 2
                assert len(plan["per_profile_urls"]["Profile 1"]) == 1
                cmd_daily = build_schtasks_command("CPM_Diag", "daily", "09:00", "mon,fri", rout["id"])
                assert "/SC" in cmd_daily and f'--run-routine {rout["id"]}' in " ".join(cmd_daily)
                delete_routine(rout["id"], db=tdb)
                assert len(list_routines(db=tdb)) == 0
                self.add(nome, prereq, cmd, esperado, "Plano por perfil e comando schtasks resolvidos e rotina removida sem erros.", f"Rotina {rout['id']}", "APROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Falha em Rotinas: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_13_schtasks(self):
        nome = "13. Agendamentos reais via Windows Task Scheduler (schtasks)"
        prereq = "Windows 11 + schtasks.exe + --allow-schtasks-test"
        cmd = "create_schedule + schtasks /Query + delete_schedule"
        esperado = "Tarefa criada no Windows Task Scheduler apontando para --run-routine e removida ao final."
        if not self.is_windows:
            self.add(nome, prereq, cmd, esperado, "schtasks.exe nao existe no container Linux.", "Necessario Windows 11", "BLOQUEADO POR AMBIENTE")
            return
        if not self.allow_schtasks_test:
            self.add(nome, prereq, cmd, esperado, "Teste real no schtasks.exe pulado (execute com --allow-schtasks-test).", "Flag --allow-schtasks-test nao informada", "NÃO EXECUTADO")
            return
        try:
            from app.database import LocalDatabase
            from app.sites import add_site
            from app.automations import save_routine, create_schedule, delete_schedule, delete_routine
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_sched.db"))
                s1 = add_site("S1", "https://example.com", db=tdb)
                rout = save_routine("Rotina Agenda Diag", profile_dirs=["Default"], site_ids=[s1["id"]], db=tdb)
                sched = create_schedule(rout["id"], "Agenda Diag", schedule_type="daily", run_time="23:55", is_enabled=True, db=tdb)
                tname = sched["windows_task_name"]
                q = self._run_cmd(["schtasks", "/Query", "/TN", tname])
                delete_schedule(sched["id"], db=tdb)
                delete_routine(rout["id"], db=tdb)
                if q.returncode == 0:
                    self.add(nome, prereq, cmd, esperado, f"Tarefa {tname} registrada, consultada via schtasks /Query e removida.", q.stdout[:220], "APROVADO")
                else:
                    self.add(nome, prereq, cmd, esperado, f"schtasks falhou ao registrar/consultar {tname}: {sched.get('system_message')}", (q.stderr or q.stdout)[:220], "REPROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Erro ao testar schtasks: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_14_ram_cpu_monitor(self):
        nome = "14. Monitoramento real de RAM e CPU via psutil"
        prereq = "psutil instalado no Windows 11"
        cmd = "SystemMonitor(config, launcher).snapshot()"
        esperado = "Le RAM total/livre, CPU % e contagem de processos Chrome reais."
        try:
            import psutil  # noqa: F401
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"psutil indisponivel neste ambiente: {exc}", "Instalar psutil", "BLOQUEADO POR AMBIENTE" if not self.is_windows else "REPROVADO")
            return
        try:
            from app.config import Config
            from app.database import LocalDatabase
            from app.launcher import Launcher
            from app.monitor import SystemMonitor
            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_mon.db"))
                cfg = Config()
                mon = SystemMonitor(cfg, Launcher(cfg, db=tdb))
                snap = mon.snapshot()
                assert snap["total_ram_mb"] > 0 and snap["free_ram_mb"] >= 0
                self.add(nome, prereq, cmd, esperado, f"Leitura psutil real concluida: RAM livre {snap['free_ram_mb']} MB / CPU {snap['cpu_percent']}%.", json.dumps(snap), "APROVADO")
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Erro no monitoramento psutil: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_15_backup_restore_isolated(self):
        nome = "15. Backup ZIP e restauracao integra (em pasta isolada)"
        prereq = "Python + sqlite3 + zipfile (app.backup)"
        cmd = "create_backup_zip -> alteracao -> restore_backup_zip -> conferir dados"
        esperado = "ZIP gerado com backup_manifest.json e dados restaurados corretamente."
        try:
            import app.paths as paths
            import app.backup as backup_mod
            from app.database import LocalDatabase
            from app.sites import add_site, load_sites, delete_site
            with tempfile.TemporaryDirectory() as tmp:
                orig_app_dir = paths.app_data_dir
                orig_backups = paths.backups_dir
                orig_avatars = paths.custom_avatars_dir
                orig_cfg = paths.config_path
                orig_sites = paths.sites_path
                orig_db = paths.database_path
                try:
                    tdir = Path(tmp) / "appdata"
                    bdir = tdir / "backups"
                    adir = tdir / "avatars"
                    tdir.mkdir(parents=True, exist_ok=True)
                    bdir.mkdir(parents=True, exist_ok=True)
                    adir.mkdir(parents=True, exist_ok=True)
                    paths.app_data_dir = lambda: str(tdir)
                    paths.backups_dir = lambda: str(bdir)
                    paths.custom_avatars_dir = lambda: str(adir)
                    paths.config_path = lambda: str(tdir / "config.json")
                    paths.sites_path = lambda: str(tdir / "sites.json")
                    paths.database_path = lambda: str(tdir / "cpm_local.db")
                    backup_mod.app_data_dir = paths.app_data_dir
                    backup_mod.backups_dir = paths.backups_dir
                    backup_mod.custom_avatars_dir = paths.custom_avatars_dir
                    backup_mod.config_path = paths.config_path
                    backup_mod.sites_path = paths.sites_path
                    backup_mod.database_path = paths.database_path

                    Path(paths.config_path()).write_text('{"open_mode":"sequential"}', encoding="utf-8")
                    (adir / "default_avatar.png").write_bytes(b"PNGDATA_TEST")
                    tdb = LocalDatabase(paths.database_path())
                    s = add_site("Backup Site", "https://backup.example.com", db=tdb)
                    count_before = len(load_sites(db=tdb))
                    zpath, manifest = backup_mod.create_backup_zip()
                    delete_site(s["id"], db=tdb)
                    (adir / "default_avatar.png").unlink()
                    assert len(load_sites(db=tdb)) == count_before - 1
                    restored = backup_mod.restore_backup_zip(zpath)
                    tdb2 = LocalDatabase(paths.database_path())
                    assert len(load_sites(db=tdb2)) == count_before
                    assert (adir / "default_avatar.png").read_bytes() == b"PNGDATA_TEST"
                    self.add(nome, prereq, cmd, esperado, f"Backup criado e restaurado ({len(restored)} arquivos incluindo avatars).", f"ZIP={os.path.basename(zpath)} | manifest={len(manifest['files'])}", "APROVADO")
                finally:
                    paths.app_data_dir = orig_app_dir
                    paths.backups_dir = orig_backups
                    paths.custom_avatars_dir = orig_avatars
                    paths.config_path = orig_cfg
                    paths.sites_path = orig_sites
                    paths.database_path = orig_db
                    backup_mod.app_data_dir = orig_app_dir
                    backup_mod.backups_dir = orig_backups
                    backup_mod.custom_avatars_dir = orig_avatars
                    backup_mod.config_path = orig_cfg
                    backup_mod.sites_path = orig_sites
                    backup_mod.database_path = orig_db
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Falha em Backup/Restore: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_16_safe_uninstall_isolated(self):
        nome = "16. Desinstalacao segura preservando Google Chrome User Data"
        prereq = "app.backup.safe_uninstall_summary em diretorios sinteticos"
        cmd = "safe_uninstall_summary(remove_user_data=True) com pasta Chrome ao lado"
        esperado = "Remove somente pastas do app e mantem 100% intacta a pasta Google\\Chrome\\User Data."
        try:
            import app.paths as paths
            import app.backup as backup_mod
            with tempfile.TemporaryDirectory() as tmp:
                orig_local = paths.local_install_dir
                orig_app = paths.app_data_dir
                try:
                    inst_dir = Path(tmp) / "Local" / "ChromeProfileManager"
                    data_dir = Path(tmp) / "Roaming" / "ChromeProfileManager"
                    chrome_dir = Path(tmp) / "Local" / "Google" / "Chrome" / "User Data" / "Default"
                    inst_dir.mkdir(parents=True)
                    data_dir.mkdir(parents=True)
                    chrome_dir.mkdir(parents=True)
                    (inst_dir / "dummy.exe").write_text("x", encoding="utf-8")
                    (data_dir / "cpm_local.db").write_text("x", encoding="utf-8")
                    (chrome_dir / "Preferences").write_text('{"profile":{"name":"Intacto"}}', encoding="utf-8")

                    paths.local_install_dir = lambda: str(inst_dir)
                    paths.app_data_dir = lambda: str(data_dir)
                    backup_mod.local_install_dir = paths.local_install_dir
                    backup_mod.app_data_dir = paths.app_data_dir

                    summary = backup_mod.safe_uninstall_summary(remove_user_data=True)
                    assert not inst_dir.exists() and not data_dir.exists()
                    assert (chrome_dir / "Preferences").is_file()
                    assert summary["chrome_profiles_preserved"] is True
                    self.add(nome, prereq, cmd, esperado, "Pastas do programa removidas; pasta do Chrome 100% preservada.", json.dumps(summary), "APROVADO")
                finally:
                    paths.local_install_dir = orig_local
                    paths.app_data_dir = orig_app
                    backup_mod.local_install_dir = orig_local
                    backup_mod.app_data_dir = orig_app
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Falha na desinstalacao segura: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def check_17_bulk_launch_and_local_api(self):
        nome = "17. Abertura em massa (Global/Personalizado) e API localhost offline"
        prereq = "Python + sqlite3 (app.automations, app.sites, app.local_api)"
        cmd = "calculate_bulk_launch_plan(global & custom) + LocalApiServer auth/health"
        esperado = "Calcula 20x5=100 (Global) e listas por perfil (Personalizado), persiste ordem e bloqueia acesso sem Bearer token."
        try:
            import urllib.error
            import urllib.request
            from app.automations import (
                BULK_MODE_CUSTOM,
                BULK_MODE_GLOBAL,
                calculate_bulk_launch_plan,
                load_bulk_launch_config,
                save_bulk_launch_config,
            )
            from app.config import Config
            from app.database import LocalDatabase
            from app.launcher import Launcher
            from app.local_api import LocalApiServer, LocalBackendController
            from app.sites import add_site, load_sites, reorder_sites

            with tempfile.TemporaryDirectory() as tmp:
                tdb = LocalDatabase(os.path.join(tmp, "diag_bulk.db"))
                site_ids = [add_site(f"S{i}", f"https://s{i}.example.com", db=tdb)["id"] for i in range(5)]
                reorder_sites(list(reversed(site_ids)), db=tdb)
                reordered = [s["id"] for s in load_sites(db=tdb, custom_order=True) if s["id"] in site_ids]
                assert reordered == list(reversed(site_ids))

                profs = [f"Profile {i}" for i in range(1, 21)]
                plan_global = calculate_bulk_launch_plan(
                    selected_profiles=profs,
                    mode=BULK_MODE_GLOBAL,
                    global_site_ids=reordered,
                    db=tdb,
                )
                assert plan_global["selected_profiles_count"] == 20
                assert plan_global["total_tabs_planned"] == 100

                per_map = {d: reordered[: (idx % 5) + 1] for idx, d in enumerate(profs)}
                save_bulk_launch_config(
                    {
                        "selected_profiles": profs,
                        "mode": BULK_MODE_CUSTOM,
                        "global_site_ids": reordered,
                        "per_profile_site_ids": per_map,
                        "max_parallel": 3,
                    },
                    db=tdb,
                )
                reloaded = load_bulk_launch_config(db=tdb)
                assert reloaded["mode"] == BULK_MODE_CUSTOM
                plan_custom = calculate_bulk_launch_plan(
                    selected_profiles=profs,
                    mode=BULK_MODE_CUSTOM,
                    global_site_ids=reordered,
                    per_profile_site_ids=per_map,
                    db=tdb,
                )
                assert plan_custom["total_tabs_planned"] == 60

                cfg = Config({"user_data_dir": tmp})
                ctrl = LocalBackendController(cfg, launcher=Launcher(cfg, db=tdb), db=tdb, token="diag-token")
                srv = LocalApiServer(ctrl, host="127.0.0.1", port=0)
                port = srv.start()
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=5) as resp:
                        assert resp.status == 200
                    unauth_code = 0
                    try:
                        urllib.request.urlopen(f"http://127.0.0.1:{port}/api/state", timeout=5)
                    except urllib.error.HTTPError as err:
                        unauth_code = err.code
                    assert unauth_code == 401
                finally:
                    srv.stop()

                self.add(
                    nome,
                    prereq,
                    cmd,
                    esperado,
                    "Plano 20x5=100 (Global), 20 perfis personalizados=60 abas, reordenacao e seguranca Bearer 401 validados.",
                    f"global_tabs={plan_global['total_tabs_planned']} custom_tabs={plan_custom['total_tabs_planned']}",
                    "APROVADO",
                )
        except Exception as exc:
            self.add(nome, prereq, cmd, esperado, f"Falha na validacao de abertura em massa/API local: {exc}", traceback.format_exc()[-300:], "REPROVADO")

    def write_reports(self):
        counts = {s: sum(1 for r in self.results if r["status"] == s) for s in ALLOWED_STATUSES}
        payload = {
            "generated_at": now_iso(),
            "platform": {
                "system": platform.system(),
                "release": platform.release(),
                "machine": platform.machine(),
                "python": sys.version.split()[0],
            },
            "summary": counts,
            "items": self.results,
        }
        json_path = self.out_dir / "validacao_windows11_resultado.json"
        json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

        log_path = self.out_dir / "validacao_windows11.log"
        log_path.write_text("\n".join(self.log_lines) + "\n", encoding="utf-8")

        md = [
            "# CHECKLIST AUTOMATICO DE VALIDACAO — WINDOWS 11",
            "",
            f"- Data UTC: `{payload['generated_at']}`",
            f"- Ambiente: `{platform.system()} {platform.release()} ({platform.machine()})` | Python `{sys.version.split()[0]}`",
            f"- Resumo: APROVADO=**{counts['APROVADO']}** | REPROVADO=**{counts['REPROVADO']}** | NÃO EXECUTADO=**{counts['NÃO EXECUTADO']}** | BLOQUEADO POR AMBIENTE=**{counts['BLOQUEADO POR AMBIENTE']}**",
            "",
            "| Nome | Pré-requisito | Comando ou ação executada | Resultado esperado | Resultado obtido | Log ou evidência | Status |",
            "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
        ]
        for r in self.results:
            md.append(
                f"| {r['nome']} | {r['prerequisito']} | `{r['comando']}` | {r['esperado']} | {r['obtido']} | {r['evidencia']} | **{r['status']}** |"
            )
        md_path = self.out_dir / "RELATORIO_VALIDACAO_WINDOWS11.md"
        md_path.write_text("\n".join(md) + "\n", encoding="utf-8")
        self.log(f"Relatorios gravados em: {self.out_dir}")


def main():
    parser = argparse.ArgumentParser(description="Diagnostico de validacao Windows 11 — Chrome Profile Manager")
    parser.add_argument("--src", default=None, help="Pasta raiz dos arquivos Python do projeto")
    parser.add_argument("--out", default=None, help="Pasta de saida dos logs e relatorios")
    parser.add_argument("--allow-chrome-test", action="store_true", help="Permite abrir/fechar janela de teste do Google Chrome")
    parser.add_argument("--allow-schtasks-test", action="store_true", help="Permite criar e remover tarefa temporaria no schtasks")
    parser.add_argument("--allow-build-test", action="store_true", help="Executa recompilacao real do PyInstaller")
    args = parser.parse_args()

    src_root = locate_project_root(args.src)
    out_dir = Path(args.out).resolve() if args.out else (Path(__file__).resolve().parent / "saida_validacao")
    runner = DiagnosticRunner(
        src_root=src_root,
        out_dir=out_dir,
        allow_chrome_test=args.allow_chrome_test,
        allow_schtasks_test=args.allow_schtasks_test,
        allow_build_test=args.allow_build_test,
    )
    runner.run_all()
    counts = {s: sum(1 for r in runner.results if r["status"] == s) for s in ALLOWED_STATUSES}
    print(f"\nResumo final: {counts}")
    sys.exit(1 if counts["REPROVADO"] > 0 else 0)


if __name__ == "__main__":
    main()
