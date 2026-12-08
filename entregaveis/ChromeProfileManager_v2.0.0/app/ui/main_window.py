"""Janela principal profissional: Topbar, Sidebar Principal, Segunda Sidebar Contextual e Modulos."""

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QAction, QIcon, QKeySequence, QShortcut
from PySide6.QtWidgets import (
    QApplication,
    QButtonGroup,
    QFrame,
    QHBoxLayout,
    QLabel,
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
from ..database import get_db
from ..groups import get_auto_launch_groups
from ..launcher import Launcher
from ..monitor import system_metrics
from ..paths import resource_path
from ..sites import load_sites
from ..supabase_client import SupabaseClient
from .automations_page import AutomationsPage
from .groups_page import GroupsPage
from .home_page import HomePage
from .logs_page import LogsPage
from .monitor_page import MonitorPage
from .settings_page import SettingsPage
from .sites_page import SitesPage

NAV_ITEMS = [
    ("Perfis", "Gerenciar e abrir"),
    ("Sites", "Cadastro e conjuntos"),
    ("Grupos", "Perfis agrupados"),
    ("Automacoes", "Rotinas e agendas"),
    ("Monitoramento", "RAM, CPU e janelas"),
    ("Configuracoes", "Sistema e Supabase"),
    ("Banco & SQL", "Gerador oficial SQL"),
    ("Logs", "Auditoria e sync"),
]


class MainWindow(QMainWindow):
    def __init__(self, config):
        super().__init__()
        self.config = config
        self.db = get_db()
        self.launcher = Launcher(config, db=self.db)
        self.setWindowTitle(f"Chrome Profile Manager v{__version__}")
        self.resize(1380, 880)
        self.setMinimumSize(1080, 700)
        self._force_quit = False
        self.tray = None
        self._build()
        self._setup_shortcuts()
        self._setup_tray()

        self.topbar_timer = QTimer(self)
        self.topbar_timer.timeout.connect(self._update_topbar_metrics)
        self.topbar_timer.start(4000)
        self._update_topbar_metrics()

        if self.config.get("auto_launch_groups_on_start"):
            QTimer.singleShot(800, self._run_auto_launch_groups)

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
        self.home_page = HomePage(self.config, self.launcher)
        self.sites_page = SitesPage()
        self.groups_page = GroupsPage(self.config)
        self.automations_page = AutomationsPage(self.config)
        self.monitor_page = MonitorPage(self.config, self.launcher)
        self.settings_page = SettingsPage(self.config)
        self.logs_page = LogsPage()

        # Indices 0..5 + 6 (Banco & SQL reutiliza SettingsPage aba 2) + 7 (Logs)
        for page in (
            self.home_page,
            self.sites_page,
            self.groups_page,
            self.automations_page,
            self.monitor_page,
            self.settings_page,
            self.logs_page,
        ):
            self.stack.addWidget(page)
        body.addWidget(self.stack, 1)
        outer.addLayout(body, 1)

        # Conexoes entre modulos
        self.home_page.manage_sites_requested.connect(lambda: self.select_page(1))
        self.home_page.manage_groups_requested.connect(lambda: self.select_page(2))
        self.home_page.status_updated.connect(self._update_topbar_metrics)

        self.sites_page.sites_changed.connect(self.home_page.reload_sites)
        self.sites_page.open_site_set_requested.connect(self._open_site_set_from_sites_page)
        self.sites_page.quick_open_site_requested.connect(self._quick_open_site_from_sites_page)

        self.groups_page.groups_changed.connect(self.home_page.reload_groups_filter)
        self.groups_page.open_group_requested.connect(self._open_group_from_groups_page)

        self.automations_page.execute_routine_requested.connect(self._execute_routine_plan)

        self.settings_page.settings_saved.connect(self.on_settings_saved)
        self.settings_page.supabase_status_changed.connect(lambda _ok, _msg: self._update_topbar_metrics())

        self.select_page(0)

    def _topbar(self):
        bar = QFrame()
        bar.setObjectName("Topbar")
        bar.setFixedHeight(50)
        layout = QHBoxLayout(bar)
        layout.setContentsMargins(16, 6, 16, 6)
        layout.setSpacing(12)

        self.topbar_module = QLabel("Modulo: Perfis")
        self.topbar_module.setStyleSheet("font-weight: 600; color: #DCE7F2;")

        self.topbar_metrics = QLabel("RAM: -- · CPU: -- · Janelas: 0")
        self.topbar_metrics.setObjectName("Muted")

        self.topbar_supabase = QLabel("Supabase: Offline (SQLite)")
        self.topbar_supabase.setStyleSheet("font-size: 11px; color: #F59E0B; font-weight: 600;")

        btn_sync = QPushButton("Sincronizar")
        btn_sync.setObjectName("GhostButton")
        btn_sync.setCursor(Qt.PointingHandCursor)
        btn_sync.clicked.connect(self._quick_sync)

        btn_refresh = QPushButton("Atualizar")
        btn_refresh.setCursor(Qt.PointingHandCursor)
        btn_refresh.clicked.connect(lambda: self.home_page.refresh_profiles())

        layout.addWidget(self.topbar_module)
        layout.addStretch(1)
        layout.addWidget(self.topbar_metrics)
        layout.addWidget(self.topbar_supabase)
        layout.addWidget(btn_sync)
        layout.addWidget(btn_refresh)
        return bar

    def _primary_sidebar(self):
        sidebar = QFrame()
        sidebar.setObjectName("Sidebar")
        sidebar.setFixedWidth(205)

        layout = QVBoxLayout(sidebar)
        layout.setContentsMargins(12, 18, 12, 14)
        layout.setSpacing(4)

        brand = QLabel("Chrome Profile")
        brand.setObjectName("BrandTitle")
        brand_sub = QLabel(f"MANAGER v{__version__}")
        brand_sub.setObjectName("BrandSubtitle")
        layout.addWidget(brand)
        layout.addWidget(brand_sub)
        layout.addSpacing(16)

        self.nav_group = QButtonGroup(self)
        self.nav_group.setExclusive(True)
        for index, (label, _desc) in enumerate(NAV_ITEMS):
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
        panel.setFixedWidth(185)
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

    def _populate_secondary_sidebar(self, index):
        while self.sec_buttons_container.count():
            w = self.sec_buttons_container.takeAt(0).widget()
            if w:
                w.deleteLater()

        items = []
        if index == 0:
            self.sec_title.setText("FILTROS DE PERFIS")
            items = [
                ("Todos os perfis", lambda: self.home_page.set_status_filter("all")),
                ("Somente abertos", lambda: self.home_page.set_status_filter("open")),
                ("Somente fechados", lambda: self.home_page.set_status_filter("closed")),
                ("Favoritos ★", lambda: self.home_page.set_status_filter("favorites")),
                ("Ocupados / Lock", lambda: self.home_page.set_status_filter("busy")),
                ("Reabrir ultimos", self.home_page.reopen_last_profiles),
            ]
        elif index == 1:
            self.sec_title.setText("MODULO SITES")
            items = [
                ("Lista de Sites", lambda: self.sites_page.tabs.setCurrentIndex(0)),
                ("Categorias", lambda: self.sites_page.tabs.setCurrentIndex(1)),
                ("Conjuntos de Sites", lambda: self.sites_page.tabs.setCurrentIndex(2)),
            ]
        elif index == 2:
            self.sec_title.setText("GRUPOS")
            items = [
                ("Atualizar grupos", self.groups_page.reload),
                ("Voltar para Perfis", lambda: self.select_page(0)),
            ]
        elif index == 3:
            self.sec_title.setText("AUTOMACOES")
            items = [
                ("Rotinas e Sessoes", lambda: self.automations_page.tabs.setCurrentIndex(0)),
                ("Agendamentos", lambda: self.automations_page.tabs.setCurrentIndex(1)),
                ("Historico", lambda: self.automations_page.tabs.setCurrentIndex(2)),
            ]
        elif index == 4:
            self.sec_title.setText("MONITORAMENTO")
            items = [
                ("Atualizar metricas", self.monitor_page.refresh),
                ("Fechar gerenciados", self.home_page.close_all),
            ]
        elif index in (5, 6):
            self.sec_title.setText("SISTEMA & BANCO")
            items = [
                ("Caminhos e Abertura", lambda: self.settings_page.select_tab(0)),
                ("Supabase Assistente", lambda: self.settings_page.select_tab(1)),
                ("Gerador SQL Completo", lambda: self.settings_page.select_tab(2)),
                ("Backup e Seguranca", lambda: self.settings_page.select_tab(3)),
            ]
        else:
            self.sec_title.setText("LOGS E AUDITORIA")
            items = [
                ("Log do Sistema", lambda: self.logs_page.tabs.setCurrentIndex(0)),
                ("Logs Supabase", lambda: self.logs_page.tabs.setCurrentIndex(1)),
                ("Atualizar agora", self.logs_page.refresh),
            ]

        for label, callback in items:
            btn = QPushButton(label)
            btn.setObjectName("SubNavButton")
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(callback)
            self.sec_buttons_container.addWidget(btn)

    def select_page(self, index):
        stack_map = {0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 5, 7: 6}
        stack_index = stack_map.get(index, 0)
        self.stack.setCurrentIndex(stack_index)

        button = self.nav_group.button(index)
        if button is not None:
            button.setChecked(True)

        title, desc = NAV_ITEMS[index]
        self.topbar_module.setText(f"Modulo: {title} · {desc}")
        self._populate_secondary_sidebar(index)

        if index == 0:
            self.home_page.refresh_status()
        elif index == 2:
            self.groups_page.reload()
        elif index == 3:
            self.automations_page.reload()
        elif index == 4:
            self.monitor_page.refresh()
        elif index == 5:
            self.settings_page.select_tab(1 if self.settings_page.tabs.currentIndex() == 1 else 0)
        elif index == 6:
            self.settings_page.select_tab(2)
        elif index == 7:
            self.logs_page.refresh()

    def _update_topbar_metrics(self):
        m = system_metrics(
            self.launcher,
            ram_alert_mb=self.config.get("ram_alert_mb") or 4096,
            cpu_alert_percent=self.config.get("cpu_alert_percent") or 85,
        )
        self.topbar_metrics.setText(
            f"RAM: {m['ram_percent']}% · CPU: {m['cpu_percent']}% · Janelas: {m['windows_managed']}/{m['windows_total']}"
        )
        if self.config.has_supabase_credentials():
            self.topbar_supabase.setText("Supabase: Configurado")
            self.topbar_supabase.setStyleSheet("font-size: 11px; color: #4ADE80; font-weight: 600;")
        else:
            self.topbar_supabase.setText("Supabase: Modo Offline (SQLite)")
            self.topbar_supabase.setStyleSheet("font-size: 11px; color: #F59E0B; font-weight: 600;")

    def _quick_sync(self):
        client = SupabaseClient(
            self.config.get("supabase_url") or "",
            self.config.get("supabase_anon_key") or "",
        )
        if not client.is_configured():
            self.select_page(5)
            self.settings_page.select_tab(1)
            self.home_page.toast.show_message("Configure o Supabase na aba Assistente", "info")
            return
        self.settings_page.sync_supabase_now()

    def _open_site_set_from_sites_page(self, site_ids):
        self.select_page(0)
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
            self.select_page(0)
            self.home_page.toast.show_message(
                f"Selecione ao menos um perfil para abrir {site.get('name') or url}", "info"
            )
            return
        self.select_page(0)
        self.home_page._open_directories(dirs, urls_override=[url])

    def _open_group_from_groups_page(self, directories, _name):
        if not directories:
            self.groups_page.toast.show_message("Este grupo nao possui perfis associados", "warning")
            return
        self.select_page(0)
        self.home_page._open_directories(directories)

    def _execute_routine_plan(self, plan):
        self.select_page(0)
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
        self.select_page(0)
        self.home_page.search.setFocus()
        self.home_page.search.selectAll()

    def _setup_tray(self):
        if not QSystemTrayIcon.isSystemTrayAvailable():
            return
        icon_path = resource_path("assets/icon.ico")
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