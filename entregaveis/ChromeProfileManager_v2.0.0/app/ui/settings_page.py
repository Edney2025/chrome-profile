"""Tela de configuracoes: Caminhos, Supabase (assistente 7 passos), Gerador de SQL e Backup/Seguranca."""

import os

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QApplication,
    QCheckBox,
    QComboBox,
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPlainTextEdit,
    QPushButton,
    QScrollArea,
    QSpinBox,
    QTabWidget,
    QVBoxLayout,
    QWidget,
)

from ..automations import configure_windows_autostart
from ..backup import check_for_updates, create_backup_zip, restore_backup_zip, safe_uninstall_summary
from ..config import ConfigSecurityError
from ..database import get_db
from ..logger import get_logger
from ..paths import default_user_data_dir, detect_chrome_path
from ..sql_generator import generate_complete_sql, save_sql_file
from ..supabase_client import SupabaseClient
from ..theme import apply_theme
from .widgets import Toast
from .workers import SupabaseTaskWorker

log = get_logger("settings_page")

WIZARD_STEPS = [
    "PASSO 1 — Crie uma conta gratuita em https://supabase.com/ e faca login.",
    "PASSO 2 — Clique em 'New Project', escolha um nome e aguarde o projeto ficar pronto.",
    "PASSO 3 — No painel do Supabase, abra 'Project Settings' > 'Data API' e copie a 'Project URL'.",
    "PASSO 4 — Na mesma area ('API Keys'), copie a chave publica 'anon' / 'publishable' (NUNCA use a service_role!).",
    "PASSO 5 — Cole os dois valores nos campos abaixo.",
    "PASSO 6 — Clique em 'TESTAR CONEXAO' para validar.",
    "PASSO 7 — Clique em 'Conectar e Salvar' e depois gere/execute o SQL na aba 'Gerenciador do Banco de Dados'.",
]


class SettingsPage(QWidget):
    settings_saved = Signal()
    supabase_status_changed = Signal(bool, str)

    def __init__(self, config, local_api_info=None, parent=None):
        super().__init__(parent)
        self.config = config
        self.local_api_info = dict(local_api_info or {})
        self.db = get_db()
        self.task_worker = None
        self._build()
        self.load_values()
        self.toast = Toast(self)

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 16)
        root.setSpacing(12)

        title = QLabel("Configuracoes do Sistema e Banco de Dados")
        title.setObjectName("PageTitle")
        subtitle = QLabel("Caminhos do Chrome, assistente Supabase, gerador de SQL e backup seguro")
        subtitle.setObjectName("PageSubtitle")
        root.addWidget(title)
        root.addWidget(subtitle)

        self.tabs = QTabWidget()
        self.tabs.addTab(self._build_general_tab(), "Caminhos e Abertura")
        self.tabs.addTab(self._build_supabase_tab(), "Supabase — Conexao do Banco")
        self.tabs.addTab(self._build_sql_tab(), "Gerenciador do Banco de Dados (SQL)")
        self.tabs.addTab(self._build_backup_tab(), "Backup, Seguranca e Atualizacao")
        root.addWidget(self.tabs, 1)

    def select_tab(self, index):
        self.tabs.setCurrentIndex(index)

    def _build_general_tab(self):
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(12)

        # Caminhos
        paths_card = QFrame()
        paths_card.setObjectName("Card")
        pl = QVBoxLayout(paths_card)
        pl.setContentsMargins(14, 12, 14, 12)
        pl.setSpacing(8)
        pl.addWidget(QLabel("Caminhos do Google Chrome"))

        chrome_row = QHBoxLayout()
        self.chrome_input = QLineEdit()
        chrome_browse = QPushButton("Procurar")
        chrome_browse.clicked.connect(self.pick_chrome)
        chrome_auto = QPushButton("Detectar")
        chrome_auto.setObjectName("GhostButton")
        chrome_auto.clicked.connect(self.auto_chrome)
        chrome_row.addWidget(QLabel("chrome.exe:"))
        chrome_row.addWidget(self.chrome_input, 1)
        chrome_row.addWidget(chrome_browse)
        chrome_row.addWidget(chrome_auto)
        pl.addLayout(chrome_row)

        data_row = QHBoxLayout()
        self.data_input = QLineEdit()
        data_browse = QPushButton("Procurar")
        data_browse.clicked.connect(self.pick_user_data)
        data_auto = QPushButton("Padrao")
        data_auto.setObjectName("GhostButton")
        data_auto.clicked.connect(self.auto_user_data)
        data_row.addWidget(QLabel("User Data:"))
        data_row.addWidget(self.data_input, 1)
        data_row.addWidget(data_browse)
        data_row.addWidget(data_auto)
        pl.addLayout(data_row)

        extra_row = QHBoxLayout()
        self.extra_dirs_input = QLineEdit()
        self.extra_dirs_input.setPlaceholderText(
            "Pastas User Data extras separadas por ';' (opcional: outro disco ou Chrome Beta)"
        )
        btn_add_extra = QPushButton("Adicionar pasta")
        btn_add_extra.setObjectName("GhostButton")
        btn_add_extra.clicked.connect(self.pick_extra_user_data)
        extra_row.addWidget(QLabel("Pastas extras:"))
        extra_row.addWidget(self.extra_dirs_input, 1)
        extra_row.addWidget(btn_add_extra)
        pl.addLayout(extra_row)
        layout.addWidget(paths_card)

        # Comportamento
        beh_card = QFrame()
        beh_card.setObjectName("Card")
        bl = QVBoxLayout(beh_card)
        bl.setContentsMargins(14, 12, 14, 12)
        bl.setSpacing(8)
        bl.addWidget(QLabel("Comportamento, Tema e Inicializacao"))

        self.auto_detect = QCheckBox("Detectar perfis automaticamente ao abrir o programa")
        self.auto_launch_groups = QCheckBox("Abrir grupos marcados com auto-inicio ao iniciar o programa")
        self.minimize_to_tray = QCheckBox("Minimizar para a bandeja do sistema (System Tray) ao fechar a janela")
        self.start_with_windows = QCheckBox("Iniciar Chrome Profile Manager automaticamente com o Windows")
        bl.addWidget(self.auto_detect)
        bl.addWidget(self.auto_launch_groups)
        bl.addWidget(self.minimize_to_tray)
        bl.addWidget(self.start_with_windows)

        mode_row = QHBoxLayout()
        self.mode_combo = QComboBox()
        self.mode_combo.addItem("Sequencial (um por vez)", "sequential")
        self.mode_combo.addItem("Paralelo (varios ao mesmo tempo)", "parallel")
        self.theme_combo = QComboBox()
        self.theme_combo.addItem("Escuro Grafite (Padrao)", "dark")
        self.theme_combo.addItem("Claro Profissional", "light")
        mode_row.addWidget(QLabel("Modo de abertura:"))
        mode_row.addWidget(self.mode_combo, 1)
        mode_row.addWidget(QLabel("Tema:"))
        mode_row.addWidget(self.theme_combo)
        bl.addLayout(mode_row)

        delay_row = QHBoxLayout()
        self.delay_spin = QSpinBox()
        self.delay_spin.setRange(0, 15000)
        self.delay_spin.setSingleStep(100)
        self.delay_spin.setSuffix(" ms")
        self.parallel_spin = QSpinBox()
        self.parallel_spin.setRange(1, 20)
        self.refresh_spin = QSpinBox()
        self.refresh_spin.setRange(0, 300)
        self.refresh_spin.setSuffix(" s")
        delay_row.addWidget(QLabel("Intervalo:"))
        delay_row.addWidget(self.delay_spin)
        delay_row.addWidget(QLabel("Paralelismo max:"))
        delay_row.addWidget(self.parallel_spin)
        delay_row.addWidget(QLabel("Auto-atualizar lista:"))
        delay_row.addWidget(self.refresh_spin)
        bl.addLayout(delay_row)

        alert_row = QHBoxLayout()
        self.ram_alert_spin = QSpinBox()
        self.ram_alert_spin.setRange(512, 65536)
        self.ram_alert_spin.setSingleStep(512)
        self.ram_alert_spin.setSuffix(" MB")
        self.cpu_alert_spin = QSpinBox()
        self.cpu_alert_spin.setRange(30, 99)
        self.cpu_alert_spin.setSuffix(" %")
        alert_row.addWidget(QLabel("Alerta RAM minima:"))
        alert_row.addWidget(self.ram_alert_spin)
        alert_row.addWidget(QLabel("Alerta CPU max:"))
        alert_row.addWidget(self.cpu_alert_spin)
        bl.addLayout(alert_row)
        layout.addWidget(beh_card)

        # Ponte Localhost (127.0.0.1) para controle offline do Chrome via Portal Web
        api_card = QFrame()
        api_card.setObjectName("Card")
        al = QVBoxLayout(api_card)
        al.setContentsMargins(14, 12, 14, 12)
        al.setSpacing(8)
        al.addWidget(QLabel("Integracao Localhost (127.0.0.1) — Portal Web <-> Chrome Real"))

        self.local_api_enabled = QCheckBox("Ativar servidor HTTP local autenticado em 127.0.0.1 para abrir perfis pelo portal localhost")
        al.addWidget(self.local_api_enabled)

        api_row = QHBoxLayout()
        self.local_api_url_lbl = QLineEdit()
        self.local_api_url_lbl.setReadOnly(True)
        self.local_api_token_input = QLineEdit()
        self.local_api_token_input.setReadOnly(True)
        self.local_api_token_input.setEchoMode(QLineEdit.Password)
        btn_copy_token = QPushButton("Copiar token de pareamento")
        btn_copy_token.setObjectName("GhostButton")
        btn_copy_token.clicked.connect(self._copy_local_api_token)
        api_row.addWidget(QLabel("Endpoint:"))
        api_row.addWidget(self.local_api_url_lbl, 1)
        api_row.addWidget(QLabel("Token:"))
        api_row.addWidget(self.local_api_token_input, 1)
        api_row.addWidget(btn_copy_token)
        al.addLayout(api_row)
        layout.addWidget(api_card)

        save_row = QHBoxLayout()
        save_row.addStretch(1)
        self.save_button = QPushButton("Salvar configuracoes")
        self.save_button.setObjectName("PrimaryButton")
        self.save_button.clicked.connect(self.save)
        save_row.addWidget(self.save_button)
        layout.addLayout(save_row)
        layout.addStretch(1)
        scroll.setWidget(tab)
        return scroll

    def _build_supabase_tab(self):
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        wizard_card = QFrame()
        wizard_card.setObjectName("Card")
        wl = QVBoxLayout(wizard_card)
        wl.setContentsMargins(14, 12, 14, 12)
        wl.setSpacing(4)
        wtitle = QLabel("ASSISTENTE DE CONEXAO SUPABASE (PARA INICIANTES)")
        wtitle.setObjectName("SectionTitle")
        wl.addWidget(wtitle)
        for step in WIZARD_STEPS:
            lbl = QLabel(step)
            lbl.setWordWrap(True)
            lbl.setObjectName("Muted")
            wl.addWidget(lbl)
        layout.addWidget(wizard_card)

        conn_card = QFrame()
        conn_card.setObjectName("Card")
        cl = QVBoxLayout(conn_card)
        cl.setContentsMargins(14, 12, 14, 12)
        cl.setSpacing(8)

        cl.addWidget(QLabel("URL do Projeto Supabase:"))
        self.supa_url = QLineEdit()
        self.supa_url.setPlaceholderText("https://seuprojeto.supabase.co")
        cl.addWidget(self.supa_url)

        cl.addWidget(QLabel("Chave Publica (anon / publishable key — nunca use service_role):"))
        self.supa_key = QLineEdit()
        self.supa_key.setEchoMode(QLineEdit.Password)
        self.supa_key.setPlaceholderText("eyJ... ou sb_publishable_...")
        cl.addWidget(self.supa_key)

        self.supa_auto_sync = QCheckBox("Sincronizar automaticamente quando conectado (modo offline continua sempre ativo)")
        cl.addWidget(self.supa_auto_sync)

        btns = QHBoxLayout()
        self.btn_connect = QPushButton("Conectar e Salvar")
        self.btn_connect.setObjectName("PrimaryButton")
        self.btn_connect.clicked.connect(self.connect_supabase)

        self.btn_test = QPushButton("Testar Conexao")
        self.btn_test.clicked.connect(self.test_supabase)

        self.btn_verify_db = QPushButton("Verificar Banco de Dados")
        self.btn_verify_db.clicked.connect(self.verify_supabase_db)

        self.btn_sync = QPushButton("Sincronizar Agora")
        self.btn_sync.clicked.connect(self.sync_supabase_now)

        self.btn_disconnect = QPushButton("Desconectar")
        self.btn_disconnect.setObjectName("DangerButton")
        self.btn_disconnect.clicked.connect(self.disconnect_supabase)

        btns.addWidget(self.btn_connect)
        btns.addWidget(self.btn_test)
        btns.addWidget(self.btn_verify_db)
        btns.addWidget(self.btn_sync)
        btns.addWidget(self.btn_disconnect)
        cl.addLayout(btns)

        self.supa_status = QLabel("Status: Modo Offline Local (SQLite ativo)")
        self.supa_status.setWordWrap(True)
        self.supa_status.setStyleSheet("padding: 8px; border-radius: 8px; background-color: #0D1622; color: #9DB0C2;")
        cl.addWidget(self.supa_status)
        layout.addWidget(conn_card)
        layout.addStretch(1)
        scroll.setWidget(tab)
        return scroll

    def _build_sql_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        info = QLabel(
            "GERENCIADOR DO BANCO DE DADOS — Gera o script SQL oficial completo (CHROME_PROFILE_MANAGER_DATABASE.sql) "
            "a partir da estrutura real do sistema (14 tabelas, chaves estrangeiras, indices, funcoes, triggers e RLS)."
        )
        info.setWordWrap(True)
        info.setObjectName("Muted")
        layout.addWidget(info)

        actions = QHBoxLayout()
        btn_gen = QPushButton("GERAR SQL COMPLETO DO SISTEMA")
        btn_gen.setObjectName("PrimaryButton")
        btn_gen.clicked.connect(self.generate_and_show_sql)

        btn_copy = QPushButton("Copiar SQL")
        btn_copy.clicked.connect(self.copy_sql)

        btn_download = QPushButton("Baixar CHROME_PROFILE_MANAGER_DATABASE.sql")
        btn_download.clicked.connect(self.download_sql)

        btn_verify = QPushButton("Verificar Estrutura / Tabelas / RLS / Versao")
        btn_verify.setObjectName("GhostButton")
        btn_verify.clicked.connect(self.verify_supabase_db)

        actions.addWidget(btn_gen)
        actions.addWidget(btn_copy)
        actions.addWidget(btn_download)
        actions.addWidget(btn_verify)
        layout.addLayout(actions)

        self.sql_viewer = QPlainTextEdit()
        self.sql_viewer.setReadOnly(True)
        self.sql_viewer.setLineWrapMode(QPlainTextEdit.NoWrap)
        self.sql_viewer.setPlainText(generate_complete_sql())
        layout.addWidget(self.sql_viewer, 1)
        return tab

    def _build_backup_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        bk_card = QFrame()
        bk_card.setObjectName("Card")
        bl = QVBoxLayout(bk_card)
        bl.setContentsMargins(14, 12, 14, 12)
        bl.setSpacing(8)
        bl.addWidget(QLabel("Backup e Restauracao (Configuracoes, Sites, Grupos, Rotinas e Historico)"))

        row = QHBoxLayout()
        btn_bk = QPushButton("Exportar Backup (.zip)")
        btn_bk.setObjectName("PrimaryButton")
        btn_bk.clicked.connect(self.export_backup)

        btn_restore = QPushButton("Restaurar Backup (.zip)")
        btn_restore.clicked.connect(self.import_backup)

        btn_update = QPushButton("Verificar Atualizacao Segura")
        btn_update.setObjectName("GhostButton")
        btn_update.clicked.connect(self.check_updates_now)

        btn_uninstall = QPushButton("Desinstalar Programa (Preserva Chrome)")
        btn_uninstall.setObjectName("DangerButton")
        btn_uninstall.clicked.connect(self.safe_uninstall_now)

        row.addWidget(btn_bk)
        row.addWidget(btn_restore)
        row.addWidget(btn_update)
        row.addWidget(btn_uninstall)
        bl.addLayout(row)

        self.backup_status = QLabel("Os perfis originais do Google Chrome nunca sao alterados ou apagados.")
        self.backup_status.setObjectName("Muted")
        self.backup_status.setWordWrap(True)
        bl.addWidget(self.backup_status)
        layout.addWidget(bk_card)
        layout.addStretch(1)
        return tab

    def load_values(self):
        self.chrome_input.setText(self.config.get("chrome_path") or "")
        self.data_input.setText(self.config.get("user_data_dir") or "")
        extras = self.config.get("extra_user_data_dirs") or []
        self.extra_dirs_input.setText("; ".join(extras))
        self.auto_detect.setChecked(bool(self.config.get("auto_detect")))
        self.auto_launch_groups.setChecked(bool(self.config.get("auto_launch_groups_on_start")))
        self.minimize_to_tray.setChecked(bool(self.config.get("minimize_to_tray")))
        self.start_with_windows.setChecked(bool(self.config.get("start_with_windows")))
        index = self.mode_combo.findData(self.config.get("open_mode"))
        self.mode_combo.setCurrentIndex(index if index >= 0 else 0)
        t_idx = self.theme_combo.findData(self.config.get("theme") or "dark")
        self.theme_combo.setCurrentIndex(t_idx if t_idx >= 0 else 0)
        self.delay_spin.setValue(int(self.config.get("open_delay_ms") or 0))
        self.parallel_spin.setValue(int(self.config.get("max_parallel") or 3))
        self.refresh_spin.setValue(int(self.config.get("auto_refresh_seconds") or 15))
        self.ram_alert_spin.setValue(int(self.config.get("ram_alert_mb") or 4096))
        self.cpu_alert_spin.setValue(int(self.config.get("cpu_alert_percent") or 85))
        self.local_api_enabled.setChecked(bool(self.config.get("local_api_enabled", True)))
        port = self.local_api_info.get("port") or self.config.get("local_api_port") or 47832
        self.local_api_url_lbl.setText(f"http://127.0.0.1:{port}")
        self.local_api_token_input.setText(self.local_api_info.get("token") or "(inativo)")

        self.supa_url.setText(self.config.get("supabase_url") or "")
        self.supa_key.setText(self.config.get("supabase_anon_key") or "")
        self.supa_auto_sync.setChecked(bool(self.config.get("supabase_auto_sync")))
        if self.config.has_supabase_credentials():
            self.supa_status.setText("Status: Credenciais configuradas. Clique em 'Testar Conexao' ou 'Sincronizar Agora'.")

    def set_local_api_info(self, info):
        self.local_api_info = dict(info or {})
        port = self.local_api_info.get("port") or self.config.get("local_api_port") or 47832
        self.local_api_url_lbl.setText(f"http://127.0.0.1:{port}")
        self.local_api_token_input.setText(self.local_api_info.get("token") or "(inativo)")

    def _copy_local_api_token(self):
        token = self.local_api_info.get("token") or ""
        if not token:
            self.toast.show_message("Servidor localhost inativo no momento", "warning")
            return
        QApplication.clipboard().setText(token)
        self.toast.show_message("Token de pareamento copiado para a area de transferencia", "success")

    def pick_chrome(self):
        path, _ = QFileDialog.getOpenFileName(self, "Selecione o chrome.exe", "", "Executavel (*.exe)")
        if path:
            self.chrome_input.setText(path)

    def pick_user_data(self):
        path = QFileDialog.getExistingDirectory(self, "Selecione a pasta User Data")
        if path:
            self.data_input.setText(path)

    def pick_extra_user_data(self):
        path = QFileDialog.getExistingDirectory(self, "Adicionar outra pasta User Data")
        if not path:
            return
        cur = [p.strip() for p in self.extra_dirs_input.text().split(";") if p.strip()]
        if path not in cur:
            cur.append(path)
        self.extra_dirs_input.setText("; ".join(cur))

    def auto_chrome(self):
        path = detect_chrome_path()
        if path:
            self.chrome_input.setText(path)
            self.toast.show_message("Chrome encontrado", "success")
        else:
            self.toast.show_message("Chrome nao encontrado automaticamente", "warning")

    def auto_user_data(self):
        self.data_input.setText(default_user_data_dir())

    def save(self):
        self.config.set("chrome_path", self.chrome_input.text().strip())
        self.config.set("user_data_dir", self.data_input.text().strip())
        extras = [p.strip() for p in self.extra_dirs_input.text().split(";") if p.strip()]
        self.config.set("extra_user_data_dirs", extras)
        self.config.set("auto_detect", self.auto_detect.isChecked())
        self.config.set("auto_launch_groups_on_start", self.auto_launch_groups.isChecked())
        self.config.set("minimize_to_tray", self.minimize_to_tray.isChecked())
        autostart_enabled = self.start_with_windows.isChecked()
        self.config.set("start_with_windows", autostart_enabled)
        theme_val = self.theme_combo.currentData() or "dark"
        self.config.set("theme", theme_val)
        self.config.set("open_mode", self.mode_combo.currentData())
        self.config.set("open_delay_ms", self.delay_spin.value())
        self.config.set("max_parallel", self.parallel_spin.value())
        self.config.set("auto_refresh_seconds", self.refresh_spin.value())
        self.config.set("ram_alert_mb", self.ram_alert_spin.value())
        self.config.set("cpu_alert_percent", self.cpu_alert_spin.value())
        self.config.set("local_api_enabled", self.local_api_enabled.isChecked())
        self.config.save()

        configure_windows_autostart(autostart_enabled)
        app = QApplication.instance()
        if app is not None:
            apply_theme(app, theme=theme_val)

        self.settings_saved.emit()
        self.toast.show_message("Configuracoes salvas", "success")

    def _current_supabase_client(self):
        return SupabaseClient(self.supa_url.text().strip(), self.supa_key.text().strip())

    def _run_async(self, fn, callback):
        if self.task_worker is not None and self.task_worker.isRunning():
            return
        self.supa_status.setText("Status: Executando operacao no Supabase...")
        w = SupabaseTaskWorker(fn)
        w.completed.connect(callback)
        self.task_worker = w
        w.start()

    def connect_supabase(self):
        url = self.supa_url.text().strip()
        key = self.supa_key.text().strip()
        try:
            self.config.set("supabase_url", url)
            self.config.set("supabase_anon_key", key)
            self.config.set("supabase_auto_sync", self.supa_auto_sync.isChecked())
            self.config.save()
        except ConfigSecurityError as exc:
            self.supa_status.setText("ERRO DE SEGURANCA: " + str(exc))
            self.toast.show_message("Chave service_role bloqueada por seguranca", "error", 4500)
            return
        self.test_supabase()

    def test_supabase(self):
        client = self._current_supabase_client()
        self._run_async(client.test_connection, self._on_test_result)

    def _on_test_result(self, res):
        ok = bool(res.get("ok"))
        msg = res.get("message", "")
        self.supa_status.setText(("CONECTADO: " if ok else "FALHA: ") + msg)
        self.supabase_status_changed.emit(ok, msg)
        self.toast.show_message(msg, "success" if ok else "error", 3600)

    def verify_supabase_db(self):
        client = self._current_supabase_client()
        self._run_async(client.verify_database_structure, self._on_verify_result)

    def _on_verify_result(self, res):
        ok = bool(res.get("ok"))
        msg = res.get("message", "")
        self.supa_status.setText(("ESTRUTURA OK: " if ok else "PENDENCIA NO BANCO: ") + msg)
        self.toast.show_message(msg, "success" if ok else "warning", 4500)

    def sync_supabase_now(self):
        client = self._current_supabase_client()
        self._run_async(lambda: client.sync_all(self.db), self._on_sync_result)

    def _on_sync_result(self, res):
        ok = bool(res.get("ok"))
        msg = res.get("message", "")
        self.supa_status.setText(msg)
        self.toast.show_message(msg, "success" if ok else "warning", 4000)

    def disconnect_supabase(self):
        self.supa_url.clear()
        self.supa_key.clear()
        self.config.set("supabase_url", "")
        self.config.set("supabase_anon_key", "")
        self.config.set("supabase_auto_sync", False)
        self.config.save()
        self.supa_status.setText("Status: Desconectado. Modo Offline Local (SQLite) ativo.")
        self.supabase_status_changed.emit(False, "Desconectado")
        self.toast.show_message("Desconectado do Supabase", "info")

    def generate_and_show_sql(self):
        sql = generate_complete_sql()
        self.sql_viewer.setPlainText(sql)
        save_sql_file()
        self.toast.show_message("SQL completo gerado a partir da estrutura oficial!", "success")

    def copy_sql(self):
        sql = self.sql_viewer.toPlainText()
        QApplication.clipboard().setText(sql)
        self.toast.show_message("SQL copiado para a area de transferencia", "success")

    def download_sql(self):
        default_name = "CHROME_PROFILE_MANAGER_DATABASE.sql"
        path, _ = QFileDialog.getSaveFileName(self, "Salvar SQL completo", default_name, "SQL (*.sql)")
        if not path:
            return
        _saved_path, _sql = save_sql_file(path)
        self.toast.show_message(f"Arquivo salvo em {os.path.basename(path)}", "success")

    def export_backup(self):
        path, _ = QFileDialog.getSaveFileName(self, "Salvar Backup", "cpm_backup.zip", "ZIP (*.zip)")
        if not path:
            return
        dest, manifest = create_backup_zip(path)
        self.backup_status.setText(f"Backup exportado: {dest} ({len(manifest['files'])} arquivos)")
        self.toast.show_message("Backup exportado com sucesso", "success")

    def import_backup(self):
        path, _ = QFileDialog.getOpenFileName(self, "Selecionar Backup", "", "ZIP (*.zip)")
        if not path:
            return
        try:
            restored = restore_backup_zip(path)
            self.config = self.config.load()
            self.load_values()
            self.settings_saved.emit()
            self.backup_status.setText(f"Restaurado com sucesso: {', '.join(restored)}")
            self.toast.show_message("Backup restaurado com sucesso", "success")
        except Exception as exc:
            self.toast.show_message(str(exc), "error", 4000)

    def check_updates_now(self):
        res = check_for_updates(self._current_supabase_client())
        self.backup_status.setText(res.get("message", ""))
        self.toast.show_message(res.get("message", ""), "info", 4000)

    def safe_uninstall_now(self):
        ans = QMessageBox.question(
            self,
            "Desinstalacao Segura",
            "Deseja remover apenas os arquivos do gerenciador (mantendo 100% intactos seus perfis do Google Chrome)?",
            QMessageBox.Yes | QMessageBox.No,
            QMessageBox.No,
        )
        if ans != QMessageBox.Yes:
            return
        res = safe_uninstall_summary(remove_user_data=False)
        self.backup_status.setText(res["message"])
        self.toast.show_message(res["message"], "success", 4500)