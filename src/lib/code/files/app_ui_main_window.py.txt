"""Janela principal profissional: Dashboard em primeiro plano, 12 itens na sidebar, topbar completa e modulos."""

import os

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QAction, QIcon, QKeySequence, QShortcut
from PySide6.QtWidgets import (
    QApplication,
    QButtonGroup,
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMenu,
    QPushButton,
    QStackedWidget,
    QStyle,
    QSystemTrayIcon,
    QVBoxLayout,
    QWidget,
)

from .. import __version__
from ..automations import get_routine_execution_plan
from ..database import get_db
from ..groups import get_auto_launch_groups
from ..icon_builder import ensure_app_icon
from ..launcher import Launcher
from ..local_api import LocalApiServer, LocalBackendController
from ..logger import get_logger
from ..monitor import system_metrics
from ..paths import detect_chrome_path, resource_path
from ..supabase_client import SupabaseClient
from ..theme import apply_theme
from .automations_page import AutomationsPage
from .bulk_launch_page import BulkLaunchPage
from .dashboard_page import DashboardPage
from .groups_page import GroupsPage
from .home_page import HomePage
from .logs_page import LogsPage
from .monitor_page import MonitorPage
from .settings_page import SettingsPage
from .sites_page import SitesPage

log = get_logger("main_window")

NAV_ITEMS = [
    ("dashboard", "Dashboard", "Visao executiva"),
    ("bulk_open", "Abrir todos os perfis", "Abertura em massa e abas"),
    ("profiles", "Todos os perfis", "Deteccao e cartoes"),
    ("favorites", "Favoritos", "Perfis em destaque"),
    ("groups", "Grupos", "Perfis agrupados"),
    ("sites", "Sites", "Cadastro e categorias"),
    ("site_sets", "Conjuntos de sites", "Abertura rapida"),
    ("routines", "Rotinas", "Sessoes e combinacoes"),
    ("schedules", "Agendamentos", "Windows Task Scheduler"),
    ("monitor", "Monitoramento", "RAM, CPU e processos"),
    ("history", "Histórico", "Ultimas operacoes"),
    ("backup", "Backup", "ZIP e seguranca"),
    ("settings", "Configurações", "Sistema, Supabase e SQL"),
]


class MainWindow(QMainWindow):
    def __init__(self, config):
        super().__init__()
        self.config = config
        self.db = get_db()
        self.launcher = Launcher(config, db=self.db)
        self.setWindowTitle(f"Chrome Profile Manager v{__version__}")
        self.resize(1420, 900)
        self.setMinimumSize(1120, 720)
        self._force_quit = False
        self.tray = None
        self.local_api_controller = None
        self.local_api_server = None
        self._start_local_api()
        self._build()
        self._setup_shortcuts()
        self._setup_tray()

        self.topbar_timer = QTimer(self)
        self.topbar_timer.timeout.connect(self._update_topbar_metrics)
        self.topbar_timer.start(4000)
        self._update_topbar_metrics()
        self.dashboard_page.refresh(self.home_page.profiles)
        self.bulk_launch_page.refresh_profiles(self.home_page.profiles)

        if self.config.get("auto_launch_groups_on_start"):
            QTimer.singleShot(800, self._run_auto_launch_groups)

    def _start_local_api(self):
        if not self.config.get("local_api_enabled", True):
            return
        try:
            self.local_api_controller = LocalBackendController(
                self.config, launcher=self.launcher, db=self.db
            )
            port = int(self.config.get("local_api_port") or 47832)
            server = LocalApiServer(self.local_api_controller, host="127.0.0.1", port=port)
            server.start()
            self.local_api_server = server
        except OSError as exc:
            log.warning("API localhost nao iniciada na porta padrao: %s", exc)
            self.local_api_server = None

    def _local_api_info(self):
        if self.local_api_server and self.local_api_controller:
            return {
                "port": self.local_api_server.port,
                "token": self.local_api_controller.token,
            }
        return {"port": self.config.get("local_api_port") or 47832, "token": ""}

    def _build(self):
        central = QWidget()
        self.setCentralWidget(central)

        outer = QVBoxLayout(central)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)

        outer.addWidget(self._topbar())

        body = QHBoxLayout()
        body.setContentsMargins(0, 0, 0, 0)
        body.setSpacing(0)

        body.addWidget(self._primary_sidebar())
        body.addWidget(self._secondary_sidebar())

        self.stack = QStackedWidget()
        self.dashboard_page = DashboardPage(self.config, self.launcher)
        self.bulk_launch_page = BulkLaunchPage(self.config, self.launcher)
        self.home_page = HomePage(self.config, self.launcher)
        self.sites_page = SitesPage()
        self.groups_page = GroupsPage(self.config)
        self.automations_page = AutomationsPage(self.config)
        self.monitor_page = MonitorPage(self.config, self.launcher)
        self.settings_page = SettingsPage(self.config, local_api_info=self._local_api_info())
        self.logs_page = LogsPage()

        for page in (
            self.dashboard_page,
            self.home_page,
            self.sites_page,
            self.groups_page,
            self.automations_page,
            self.monitor_page,
            self.settings_page,
            self.logs_page,
            self.bulk_launch_page,
        ):
            self.stack.addWidget(page)
        body.addWidget(self.stack, 1)
        outer.addLayout(body, 1)

        # Conexoes Dashboard
        self.dashboard_page.open_profile_requested.connect(self._open_single_from_dashboard)
        self.dashboard_page.open_profiles_requested.connect(self._open_many_from_dashboard)
        self.dashboard_page.close_profile_requested.connect(self.home_page.close_single)
        self.dashboard_page.restart_profile_requested.connect(self.home_page.restart_single)
        self.dashboard_page.favorite_toggled.connect(self.home_page.toggle_favorite)
        self.dashboard_page.edit_profile_requested.connect(self.home_page.edit_profile_metadata)
        self.dashboard_page.rename_requested.connect(self.home_page.rename_profile_quick)
        self.dashboard_page.change_image_requested.connect(self.home_page.change_profile_image_quick)
        self.dashboard_page.add_to_group_requested.connect(self.home_page.add_profile_to_group_quick)
        self.dashboard_page.restore_default_requested.connect(self.home_page.restore_profile_default)
        self.dashboard_page.open_group_requested.connect(self._open_group_from_groups_page)
        self.dashboard_page.execute_routine_requested.connect(self._execute_routine_by_id)
        self.dashboard_page.open_site_set_requested.connect(self._open_site_set_from_sites_page)
        self.dashboard_page.navigate_requested.connect(self.navigate_by_key)
        self.dashboard_page.refresh_detection_requested.connect(self.home_page.refresh_profiles)
        self.dashboard_page.reopen_last_requested.connect(self.home_page.reopen_last_profiles)
        self.dashboard_page.pick_chrome_requested.connect(self._pick_chrome_exe)
        self.dashboard_page.pick_user_data_requested.connect(self._pick_user_data_dir)

        # Conexoes Abertura em Massa
        self.bulk_launch_page.refresh_profiles_requested.connect(self.home_page.refresh_profiles)
        self.bulk_launch_page.status_updated.connect(self._on_profiles_or_status_updated)
        self.bulk_launch_page.sites_changed.connect(self._on_sites_changed_everywhere)

        # Conexoes HomePage
        self.home_page.manage_sites_requested.connect(lambda: self.navigate_by_key("sites"))
        self.home_page.manage_groups_requested.connect(lambda: self.navigate_by_key("groups"))
        self.home_page.status_updated.connect(self._on_profiles_or_status_updated)
        self.home_page.profiles_refreshed.connect(self._on_profiles_refreshed_everywhere)
        self.home_page.detect_state_changed.connect(self.dashboard_page.set_detection_state)
        self.home_page.pick_chrome_requested.connect(self._pick_chrome_exe)
        self.home_page.pick_user_data_requested.connect(self._pick_user_data_dir)

        # Conexoes Sites, Grupos, Automacoes e Configuracoes
        self.sites_page.sites_changed.connect(self._on_sites_changed_everywhere)
        self.sites_page.open_site_set_requested.connect(self._open_site_set_from_sites_page)
        self.sites_page.quick_open_site_requested.connect(self._quick_open_site_from_sites_page)

        self.groups_page.groups_changed.connect(self._on_groups_changed)
        self.groups_page.open_group_requested.connect(self._open_group_from_groups_page)

        self.automations_page.execute_routine_requested.connect(self._execute_routine_plan)

        self.settings_page.settings_saved.connect(self.on_settings_saved)
        self.settings_page.supabase_status_changed.connect(lambda _ok, _msg: self._update_topbar_metrics())

        self.navigate_by_key("dashboard")

    def _topbar(self):
        bar = QFrame()
        bar.setObjectName("Topbar")
        bar.setFixedHeight(56)
        layout = QHBoxLayout(bar)
        layout.setContentsMargins(16, 6, 16, 6)
        layout.setSpacing(10)

        logo = QLabel("CM")
        logo.setObjectName("AppAvatar")
        logo.setFixedSize(32, 32)
        logo.setAlignment(Qt.AlignCenter)

        title_box = QVBoxLayout()
        title_box.setSpacing(0)
        brand = QLabel("Chrome Profile Manager")
        brand.setStyleSheet("font-weight: 700; font-size: 13px; color: #F2F7FF;")
        self.topbar_module = QLabel("Dashboard")
        self.topbar_module.setObjectName("Muted")
        title_box.addWidget(brand)
        title_box.addWidget(self.topbar_module)

        self.global_search = QLineEdit()
        self.global_search.setObjectName("GlobalSearch")
        self.global_search.setPlaceholderText("Busca global de perfis, contas ou grupos (Ctrl+F)...")
        self.global_search.setClearButtonEnabled(True)
        self.global_search.textChanged.connect(self._on_global_search_changed)
        self.global_search.returnPressed.connect(lambda: self.navigate_by_key("profiles"))

        self.topbar_chrome = QPushButton("Chrome: verificando")
        self.topbar_chrome.setObjectName("GhostButton")
        self.topbar_chrome.setCursor(Qt.PointingHandCursor)
        self.topbar_chrome.clicked.connect(lambda: self.navigate_by_key("settings"))

        self.topbar_metrics = QLabel("RAM: -- · CPU: --")
        self.topbar_metrics.setObjectName("Muted")

        self.topbar_supabase = QLabel("Sync: Offline (SQLite)")
        self.topbar_supabase.setStyleSheet("font-size: 11px; color: #F59E0B; font-weight: 600;")

        btn_sync = QPushButton("Sincronizar")
        btn_sync.setObjectName("GhostButton")
        btn_sync.setCursor(Qt.PointingHandCursor)
        btn_sync.clicked.connect(self._quick_sync)

        btn_refresh = QPushButton("Atualizar perfis")
        btn_refresh.setObjectName("PrimaryButton")
        btn_refresh.setCursor(Qt.PointingHandCursor)
        btn_refresh.clicked.connect(self.home_page.refresh_profiles)

        self.btn_theme = QPushButton(
            "Tema: Claro" if (self.config.get("theme") or "dark") == "light" else "Tema: Escuro"
        )
        self.btn_theme.setObjectName("GhostButton")
        self.btn_theme.setCursor(Qt.PointingHandCursor)
        self.btn_theme.clicked.connect(self._toggle_theme)

        btn_settings = QPushButton("Config")
        btn_settings.setObjectName("GhostButton")
        btn_settings.setCursor(Qt.PointingHandCursor)
        btn_settings.clicked.connect(lambda: self.navigate_by_key("settings"))

        app_avatar = QLabel("v2")
        app_avatar.setObjectName("AppAvatar")
        app_avatar.setFixedSize(30, 30)
        app_avatar.setAlignment(Qt.AlignCenter)
        app_avatar.setToolTip(f"Chrome Profile Manager v{__version__}")

        layout.addWidget(logo)
        layout.addLayout(title_box)
        layout.addSpacing(8)
        layout.addWidget(self.global_search, 1)
        layout.addWidget(self.topbar_chrome)
        layout.addWidget(self.topbar_metrics)
        layout.addWidget(self.topbar_supabase)
        layout.addWidget(btn_sync)
        layout.addWidget(btn_refresh)
        layout.addWidget(self.btn_theme)
        layout.addWidget(btn_settings)
        layout.addWidget(app_avatar)
        return bar

    def _primary_sidebar(self):
        sidebar = QFrame()
        sidebar.setObjectName("Sidebar")
        sidebar.setFixedWidth(212)

        layout = QVBoxLayout(sidebar)
        layout.setContentsMargins(12, 16, 12, 14)
        layout.setSpacing(3)

        brand = QLabel("Chrome Profile")
        brand.setObjectName("BrandTitle")
        brand_sub = QLabel(f"MANAGER v{__version__}")
        brand_sub.setObjectName("BrandSubtitle")
        layout.addWidget(brand)
        layout.addWidget(brand_sub)
        layout.addSpacing(12)

        self.nav_group = QButtonGroup(self)
        self.nav_group.setExclusive(True)
        for index, (_key, label, _desc) in enumerate(NAV_ITEMS):
            button = QPushButton(label)
            button.setObjectName("NavButton")
            button.setCheckable(True)
            button.setCursor(Qt.PointingHandCursor)
            self.nav_group.addButton(button, index)
            layout.addWidget(button)
        self.nav_group.idClicked.connect(self.select_page)

        layout.addStretch(1)

        footer = QLabel("Windows 11 64 bits\nSQLite Offline + Supabase")
        footer.setObjectName("Muted")
        layout.addWidget(footer)
        return sidebar

    def _secondary_sidebar(self):
        panel = QFrame()
        panel.setObjectName("SecondarySidebar")
        panel.setFixedWidth(186)
        self.sec_layout = QVBoxLayout(panel)
        self.sec_layout.setContentsMargins(10, 18, 10, 14)
        self.sec_layout.setSpacing(6)
        self.sec_title = QLabel("Acoes Rapidas")
        self.sec_title.setObjectName("BrandSubtitle")
        self.sec_layout.addWidget(self.sec_title)
        self.sec_buttons_container = QVBoxLayout()
        self.sec_buttons_container.setSpacing(4)
        self.sec_layout.addLayout(self.sec_buttons_container)
        self.sec_layout.addStretch(1)
        return panel

    def _populate_secondary_sidebar(self, key):
        while self.sec_buttons_container.count():
            w = self.sec_buttons_container.takeAt(0).widget()
            if w:
                w.deleteLater()

        if key == "dashboard":
            self.sec_title.setText("ATALHOS DASHBOARD")
            items = [
                ("Atualizar deteccao", self.home_page.refresh_profiles),
                ("Abrir todos os perfis", lambda: self.navigate_by_key("bulk_open")),
                ("Ver favoritos", lambda: self.navigate_by_key("favorites")),
                ("Reabrir ultimos", self.home_page.reopen_last_profiles),
                ("Logs do sistema", self._open_logs_page),
            ]
        elif key == "bulk_open":
            self.sec_title.setText("ABERTURA EM MASSA")
            items = [
                ("Abrir todos agora", self.bulk_launch_page.launch_all_profiles),
                ("Selecionar todos", self.bulk_launch_page.select_all_profiles),
                ("Desmarcar todos", self.bulk_launch_page.deselect_all_profiles),
                ("Repetir ultima", self.bulk_launch_page.repeat_last),
                ("Fechar gerenciados", self.bulk_launch_page.close_managed),
            ]
        elif key in ("profiles", "favorites"):
            self.sec_title.setText("FILTROS DE PERFIS")
            items = [
                ("Todos os perfis", lambda: self.home_page.set_status_filter("all")),
                ("Somente abertos", lambda: self.home_page.set_status_filter("open")),
                ("Somente fechados", lambda: self.home_page.set_status_filter("closed")),
                ("Favoritos ★", lambda: self.home_page.set_status_filter("favorites")),
                ("Ocupados / Lock", lambda: self.home_page.set_status_filter("busy")),
                ("Reabrir ultimos", self.home_page.reopen_last_profiles),
            ]
        elif key in ("sites", "site_sets"):
            self.sec_title.setText("SITES & CONJUNTOS")
            items = [
                ("Lista de Sites", lambda: self.sites_page.tabs.setCurrentIndex(0)),
                ("Categorias", lambda: self.sites_page.tabs.setCurrentIndex(1)),
                ("Conjuntos de Sites", lambda: self.sites_page.tabs.setCurrentIndex(2)),
            ]
        elif key == "groups":
            self.sec_title.setText("GRUPOS")
            items = [
                ("Atualizar grupos", self.groups_page.reload),
                ("Ir para Perfis", lambda: self.navigate_by_key("profiles")),
            ]
        elif key in ("routines", "schedules", "history"):
            self.sec_title.setText("AUTOMACOES")
            items = [
                ("Rotinas e Sessoes", lambda: self.automations_page.tabs.setCurrentIndex(0)),
                ("Agendamentos", lambda: self.automations_page.tabs.setCurrentIndex(1)),
                ("Historico", lambda: self.automations_page.tabs.setCurrentIndex(2)),
            ]
        elif key == "monitor":
            self.sec_title.setText("MONITORAMENTO")
            items = [
                ("Atualizar metricas", self.monitor_page.refresh),
                ("Fechar gerenciados", self.home_page.close_all),
                ("Logs do sistema", self._open_logs_page),
            ]
        else:
            self.sec_title.setText("SISTEMA & BACKUP")
            items = [
                ("Caminhos e Abertura", lambda: self.settings_page.select_tab(0)),
                ("Supabase Assistente", lambda: self.settings_page.select_tab(1)),
                ("Gerador SQL Completo", lambda: self.settings_page.select_tab(2)),
                ("Backup e Restauracao", lambda: self.settings_page.select_tab(3)),
                ("Logs do sistema", self._open_logs_page),
            ]

        for label, callback in items:
            btn = QPushButton(label)
            btn.setObjectName("SubNavButton")
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(callback)
            self.sec_buttons_container.addWidget(btn)

    def navigate_by_key(self, key):
        for idx, (nav_key, _label, _desc) in enumerate(NAV_ITEMS):
            if nav_key == key:
                self.select_page(idx)
                return
        self.select_page(0)

    def select_page(self, index):
        if index < 0 or index >= len(NAV_ITEMS):
            index = 0
        key, label, desc = NAV_ITEMS[index]

        key_to_stack = {
            "dashboard": 0,
            "bulk_open": 8,
            "profiles": 1,
            "favorites": 1,
            "sites": 2,
            "site_sets": 2,
            "groups": 3,
            "routines": 4,
            "schedules": 4,
            "history": 4,
            "monitor": 5,
            "backup": 6,
            "settings": 6,
        }
        self.stack.setCurrentIndex(key_to_stack.get(key, 0))

        button = self.nav_group.button(index)
        if button is not None:
            button.setChecked(True)

        self.topbar_module.setText(f"{label} · {desc}")
        self._populate_secondary_sidebar(key)

        if key == "dashboard":
            self.dashboard_page.refresh(self.home_page.profiles)
        elif key == "bulk_open":
            self.bulk_launch_page.reload_sites()
            self.bulk_launch_page.refresh_profiles(self.home_page.profiles)
        elif key == "profiles":
            self.home_page.set_status_filter("all")
            self.home_page.refresh_status()
        elif key == "favorites":
            self.home_page.set_status_filter("favorites")
            self.home_page.refresh_status()
        elif key == "sites":
            self.sites_page.tabs.setCurrentIndex(0)
        elif key == "site_sets":
            self.sites_page.tabs.setCurrentIndex(2)
        elif key == "groups":
            self.groups_page.reload()
        elif key == "routines":
            self.automations_page.reload()
            self.automations_page.tabs.setCurrentIndex(0)
        elif key == "schedules":
            self.automations_page.reload()
            self.automations_page.tabs.setCurrentIndex(1)
        elif key == "history":
            self.automations_page.reload()
            self.automations_page.tabs.setCurrentIndex(2)
        elif key == "monitor":
            self.monitor_page.refresh()
        elif key == "backup":
            self.settings_page.select_tab(3)
        elif key == "settings":
            self.settings_page.select_tab(0)

    def _open_logs_page(self):
        self.stack.setCurrentIndex(7)
        self.topbar_module.setText("Logs · Auditoria local e sincronizacao")
        self.logs_page.refresh()

    def _on_global_search_changed(self, text):
        self.home_page.set_search_text(text)
        self.dashboard_page.set_search_text(text)

    def _toggle_theme(self):
        current = (self.config.get("theme") or "dark").lower()
        next_theme = "light" if current == "dark" else "dark"
        self.config.set("theme", next_theme)
        self.config.save()
        self.btn_theme.setText("Tema: Claro" if next_theme == "light" else "Tema: Escuro")
        app = QApplication.instance()
        if app is not None:
            apply_theme(app, theme=next_theme)
        self.settings_page.load_values()

    def _on_groups_changed(self):
        self.home_page.reload_groups_filter()
        self.dashboard_page.refresh(self.home_page.profiles)

    def _on_sites_changed_everywhere(self):
        self.home_page.reload_sites()
        self.sites_page.reload()
        self.bulk_launch_page.reload_sites()

    def _on_profiles_refreshed_everywhere(self, profiles):
        self.dashboard_page.refresh(profiles)
        self.bulk_launch_page.refresh_profiles(profiles)
        if self.local_api_controller is not None:
            self.local_api_controller.refresh_profiles(silent=True)

    def _on_profiles_or_status_updated(self):
        self._update_topbar_metrics()
        self.dashboard_page.refresh(self.home_page.profiles)
        self.home_page.refresh_status()

    def _update_topbar_metrics(self):
        chrome_cfg = (self.config.get("chrome_path") or "").strip() or detect_chrome_path()
        udd = (self.config.get("user_data_dir") or "").strip()
        if chrome_cfg and os.path.isfile(chrome_cfg) and udd and os.path.isdir(udd):
            self.topbar_chrome.setText("Chrome: Conectado")
            self.topbar_chrome.setStyleSheet("color: #4ADE80; border-color: #1F6B45;")
        else:
            self.topbar_chrome.setText("Chrome: Nao encontrado")
            self.topbar_chrome.setStyleSheet("color: #FBBF24; border-color: #7C5212;")

        m = system_metrics(
            self.launcher,
            ram_alert_mb=self.config.get("ram_alert_mb") or 4096,
            cpu_alert_percent=self.config.get("cpu_alert_percent") or 85,
        )
        self.topbar_metrics.setText(
            f"RAM: {m['ram_percent']}% · CPU: {m['cpu_percent']}% · Janelas: {m['windows_managed']}/{m['windows_total']}"
        )
        if self.config.has_supabase_credentials():
            self.topbar_supabase.setText("Sync: Supabase")
            self.topbar_supabase.setStyleSheet("font-size: 11px; color: #4ADE80; font-weight: 600;")
        else:
            self.topbar_supabase.setText("Sync: Offline (SQLite)")
            self.topbar_supabase.setStyleSheet("font-size: 11px; color: #F59E0B; font-weight: 600;")

    def _pick_chrome_exe(self):
        path, _ = QFileDialog.getOpenFileName(self, "Selecione o chrome.exe", "", "Executavel (*.exe)")
        if not path:
            return
        self.config.set("chrome_path", path)
        self.config.save()
        self.settings_page.load_values()
        self.on_settings_saved()

    def _pick_user_data_dir(self):
        path = QFileDialog.getExistingDirectory(self, "Selecione a pasta User Data do Chrome")
        if not path:
            return
        self.config.set("user_data_dir", path)
        self.config.save()
        self.settings_page.load_values()
        self.on_settings_saved()

    def _open_single_from_dashboard(self, directory):
        self.home_page.open_single(directory)

    def _open_many_from_dashboard(self, directories):
        self.home_page._open_directories(directories)

    def _execute_routine_by_id(self, routine_id):
        try:
            plan = get_routine_execution_plan(routine_id, self.db)
            self._execute_routine_plan(plan)
        except Exception as exc:
            self.home_page.toast.show_message(str(exc), "error")

    def _quick_sync(self):
        client = SupabaseClient(
            self.config.get("supabase_url") or "",
            self.config.get("supabase_anon_key") or "",
        )
        if not client.is_configured():
            self.navigate_by_key("settings")
            self.settings_page.select_tab(1)
            self.home_page.toast.show_message("Configure o Supabase na aba Assistente", "info")
            return
        self.settings_page.sync_supabase_now()

    def _open_site_set_from_sites_page(self, site_ids):
        self.navigate_by_key("profiles")
        target = set(site_ids)
        for chip in self.home_page.chips:
            chip.setChecked(chip.site_id in target)
        self.home_page.open_selected()

    def _quick_open_site_from_sites_page(self, site):
        url = (site or {}).get("url")
        if not url:
            return
        dirs = [c.profile.directory for c in self.home_page.cards if c.is_checked()]
        if not dirs:
            self.navigate_by_key("profiles")
            self.home_page.toast.show_message(
                f"Selecione ao menos um perfil para abrir {site.get('name') or url}", "info"
            )
            return
        self.navigate_by_key("profiles")
        self.home_page._open_directories(dirs, urls_override=[url])

    def _open_group_from_groups_page(self, directories, _name):
        if not directories:
            self.groups_page.toast.show_message("Este grupo nao possui perfis associados", "warning")
            return
        self.navigate_by_key("profiles")
        self.home_page._open_directories(directories)

    def _execute_routine_plan(self, plan):
        self.navigate_by_key("profiles")
        dirs = plan.get("directories") or []
        urls = plan.get("urls") or []
        per_prof = plan.get("per_profile_urls") or {}
        if not dirs:
            self.home_page.toast.show_message("Rotina sem perfis configurados", "warning")
            return
        self.home_page._open_directories(dirs, urls_override=urls, per_profile_urls=per_prof)

    def _run_auto_launch_groups(self):
        groups = get_auto_launch_groups(self.db)
        if not groups:
            return
        dirs = []
        for g in groups:
            for d in g.get("member_directories", []):
                if d not in dirs:
                    dirs.append(d)
        if dirs:
            self.home_page._open_directories(dirs)

    def _setup_shortcuts(self):
        self._shortcuts = [
            QShortcut(QKeySequence("Ctrl+R"), self, activated=self.home_page.refresh_profiles),
            QShortcut(QKeySequence("Ctrl+O"), self, activated=self.home_page.open_selected),
            QShortcut(QKeySequence("Ctrl+F"), self, activated=self._focus_profile_search),
            QShortcut(QKeySequence("Ctrl+Q"), self, activated=self._quit_app),
        ]

    def _focus_profile_search(self):
        self.global_search.setFocus()
        self.global_search.selectAll()

    def _setup_tray(self):
        if not QSystemTrayIcon.isSystemTrayAvailable():
            return
        icon_path = resource_path("assets/icon.ico") or ensure_app_icon()
        icon = QIcon(icon_path) if icon_path else self.style().standardIcon(QStyle.SP_ComputerIcon)
        self.tray = QSystemTrayIcon(icon, self)
        self.tray.setToolTip(f"Chrome Profile Manager v{__version__}")

        menu = QMenu(self)
        act_show = QAction("Abrir Chrome Profile Manager", self)
        act_show.triggered.connect(self._restore_from_tray)
        act_refresh = QAction("Atualizar perfis (Ctrl+R)", self)
        act_refresh.triggered.connect(self.home_page.refresh_profiles)
        act_close_all = QAction("Fechar janelas gerenciadas", self)
        act_close_all.triggered.connect(self.home_page.close_all)
        act_quit = QAction("Sair do programa (Ctrl+Q)", self)
        act_quit.triggered.connect(self._quit_app)

        menu.addAction(act_show)
        menu.addAction(act_refresh)
        menu.addAction(act_close_all)
        menu.addSeparator()
        menu.addAction(act_quit)

        self.tray.setContextMenu(menu)
        self.tray.activated.connect(self._on_tray_activated)
        self.tray.show()

    def _on_tray_activated(self, reason):
        if reason in (QSystemTrayIcon.Trigger, QSystemTrayIcon.DoubleClick):
            self._restore_from_tray()

    def _restore_from_tray(self):
        self.showNormal()
        self.raise_()
        self.activateWindow()

    def _quit_app(self):
        self._force_quit = True
        if self.local_api_server is not None:
            self.local_api_server.stop()
            self.local_api_server = None
        if self.tray is not None:
            self.tray.hide()
        app = QApplication.instance()
        if app is not None:
            app.quit()

    def closeEvent(self, event):
        if (
            not self._force_quit
            and self.config.get("minimize_to_tray")
            and self.tray is not None
            and self.tray.isVisible()
        ):
            event.ignore()
            self.hide()
            self.tray.showMessage(
                "Chrome Profile Manager",
                "Programa minimizado na bandeja. Clique com o botao direito no icone para sair.",
                QSystemTrayIcon.Information,
                2500,
            )
            return
        super().closeEvent(event)

    def on_settings_saved(self):
        self.home_page.refresh_profiles()
        self._update_topbar_metrics()
        self.dashboard_page.refresh(self.home_page.profiles)