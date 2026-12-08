"""Tela inicial: perfis, filtros, favoritos, grupos, conjuntos de sites e acoes."""

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtWidgets import (
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QInputDialog,
    QLabel,
    QLineEdit,
    QMessageBox,
    QProgressBar,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from ..automations import get_last_operation, save_last_operation, save_routine
from ..database import get_db
from ..detector import ProfileError, detect_profiles
from ..groups import list_groups
from ..launcher import LauncherError
from ..logger import get_logger
from ..monitor import system_metrics
from ..sites import (
    list_categories,
    list_site_sets,
    load_last_site_selection,
    load_sites,
    save_last_site_selection,
)
from .widgets import ProfileCard, SiteChip, StatCard, Toast
from .workers import CloseProfilesWorker, OpenProfilesWorker

log = get_logger("home")

STATUS_TEXT = {
    "opened": "aberto",
    "already_open": "ja estava aberto",
    "failed": "falhou",
    "cancelled": "cancelado",
}


class EditProfileDialog(QDialog):
    def __init__(self, profile, sites, parent=None):
        super().__init__(parent)
        self.setWindowTitle(f"Personalizar {profile.directory}")
        self.resize(420, 210)
        layout = QVBoxLayout(self)
        layout.setSpacing(10)

        layout.addWidget(QLabel(f"Perfil: {profile.name} ({profile.directory})"))
        self.nick_input = QLineEdit(profile.nickname or "")
        self.nick_input.setPlaceholderText("Apelido personalizado (nao altera o Chrome)")
        layout.addWidget(QLabel("Apelido:"))
        layout.addWidget(self.nick_input)

        self.site_combo = QComboBox()
        self.site_combo.addItem("Usar selecao geral de sites", "")
        for s in sites:
            self.site_combo.addItem(f"{s['name']} ({s['url']})", s["id"])
        idx = self.site_combo.findData(profile.default_site_id or "")
        if idx >= 0:
            self.site_combo.setCurrentIndex(idx)
        layout.addWidget(QLabel("Site padrao deste perfil:"))
        layout.addWidget(self.site_combo)

        buttons = QDialogButtonBox(QDialogButtonBox.Save | QDialogButtonBox.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        layout.addWidget(buttons)


class HomePage(QWidget):
    manage_sites_requested = Signal()
    manage_groups_requested = Signal()
    status_updated = Signal()

    def __init__(self, config, launcher, parent=None):
        super().__init__(parent)
        self.config = config
        self.launcher = launcher
        self.db = get_db()
        self.profiles = []
        self.sites = []
        self.cards = []
        self.visible_cards = []
        self.chips = []
        self.columns = 2
        self.view_mode = self.config.get("profile_view_mode") or "grid"
        if self.view_mode not in ("grid", "list"):
            self.view_mode = "grid"
        self.worker = None

        self._build()
        self.reload_sites()
        self.reload_groups_filter()

        self.auto_timer = QTimer(self)
        self.auto_timer.timeout.connect(self._on_auto_refresh)
        self._configure_auto_timer()

        if self.config.get("auto_detect"):
            self.refresh_profiles()

    def _configure_auto_timer(self):
        secs = int(self.config.get("auto_refresh_seconds") or 0)
        if secs > 0:
            self.auto_timer.start(secs * 1000)
        else:
            self.auto_timer.stop()

    def _on_auto_refresh(self):
        if self.worker is None or not self.worker.isRunning():
            self.refresh_status()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 16)
        root.setSpacing(12)

        header = QHBoxLayout()
        titles = QVBoxLayout()
        titles.setSpacing(2)
        title = QLabel("Perfis do Chrome")
        title.setObjectName("PageTitle")
        subtitle = QLabel("Deteccao automatica, favoritos, apelidos, grupos e controle seguro")
        subtitle.setObjectName("PageSubtitle")
        titles.addWidget(title)
        titles.addWidget(subtitle)
        header.addLayout(titles)
        header.addStretch(1)

        self.reopen_last_btn = QPushButton("Reabrir ultimos")
        self.reopen_last_btn.setObjectName("GhostButton")
        self.reopen_last_btn.setCursor(Qt.PointingHandCursor)
        self.reopen_last_btn.clicked.connect(self.reopen_last_profiles)

        self.repeat_last_btn = QPushButton("Repetir ultima")
        self.repeat_last_btn.setObjectName("GhostButton")
        self.repeat_last_btn.setCursor(Qt.PointingHandCursor)
        self.repeat_last_btn.clicked.connect(self.repeat_last_operation)

        self.refresh_button = QPushButton("Atualizar perfis")
        self.refresh_button.setCursor(Qt.PointingHandCursor)
        self.refresh_button.clicked.connect(self.refresh_profiles)

        header.addWidget(self.reopen_last_btn)
        header.addWidget(self.repeat_last_btn)
        header.addWidget(self.refresh_button)
        root.addLayout(header)

        stats = QHBoxLayout()
        stats.setSpacing(10)
        self.stat_total = StatCard("Perfis encontrados", "0", "#4F8EF7")
        self.stat_open = StatCard("Abertos agora", "0", "#4ADE80")
        self.stat_selected = StatCard("Selecionados", "0", "#A78BFA")
        self.stat_favs = StatCard("Favoritos", "0", "#F59E0B")
        stats.addWidget(self.stat_total)
        stats.addWidget(self.stat_open)
        stats.addWidget(self.stat_selected)
        stats.addWidget(self.stat_favs)
        root.addLayout(stats)

        root.addWidget(self._sites_card())
        root.addWidget(self._actions_card())

        self.scroll = QScrollArea()
        self.scroll.setWidgetResizable(True)
        self.scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        container = QWidget()
        list_layout = QVBoxLayout(container)
        list_layout.setContentsMargins(0, 0, 0, 0)
        list_layout.setSpacing(10)
        self.profiles_grid = QGridLayout()
        self.profiles_grid.setHorizontalSpacing(10)
        self.profiles_grid.setVerticalSpacing(10)
        list_layout.addLayout(self.profiles_grid)
        list_layout.addStretch(1)
        self.scroll.setWidget(container)
        root.addWidget(self.scroll, 1)

        self.toast = Toast(self)

    def _sites_card(self):
        card = QFrame()
        card.setObjectName("Card")
        layout = QVBoxLayout(card)
        layout.setContentsMargins(14, 12, 14, 12)
        layout.setSpacing(8)

        head = QHBoxLayout()
        label = QLabel("Sites e Conjuntos")
        label.setObjectName("SectionTitle")
        self.sites_count = QLabel("")
        self.sites_count.setObjectName("Muted")

        self.cat_filter = QComboBox()
        self.cat_filter.currentIndexChanged.connect(self.reload_sites)

        self.set_combo = QComboBox()
        self.open_set_btn = QPushButton("Abrir conjunto (1 clique)")
        self.open_set_btn.setObjectName("GhostButton")
        self.open_set_btn.setCursor(Qt.PointingHandCursor)
        self.open_set_btn.clicked.connect(self.apply_and_open_site_set)

        manage = QPushButton("Gerenciar sites")
        manage.setObjectName("GhostButton")
        manage.setCursor(Qt.PointingHandCursor)
        manage.clicked.connect(self.manage_sites_requested.emit)

        head.addWidget(label)
        head.addWidget(self.sites_count)
        head.addStretch(1)
        head.addWidget(QLabel("Categoria:"))
        head.addWidget(self.cat_filter)
        head.addWidget(self.set_combo)
        head.addWidget(self.open_set_btn)
        head.addWidget(manage)
        layout.addLayout(head)

        self.sites_grid = QGridLayout()
        self.sites_grid.setHorizontalSpacing(6)
        self.sites_grid.setVerticalSpacing(6)
        layout.addLayout(self.sites_grid)
        return card

    def _actions_card(self):
        card = QFrame()
        card.setObjectName("Card")
        layout = QVBoxLayout(card)
        layout.setContentsMargins(14, 12, 14, 12)
        layout.setSpacing(8)

        self.open_button = QPushButton("ABRIR PERFIS")
        self.open_button.setObjectName("PrimaryButton")
        self.open_button.setMinimumHeight(38)
        self.open_button.setCursor(Qt.PointingHandCursor)
        self.open_button.clicked.connect(self.open_selected)

        self.open_default_sites_btn = QPushButton("Abrir c/ site padrao")
        self.open_default_sites_btn.setCursor(Qt.PointingHandCursor)
        self.open_default_sites_btn.setToolTip("Abre cada perfil usando seu site padrao cadastrado")
        self.open_default_sites_btn.clicked.connect(self.open_with_per_profile_defaults)

        self.close_all_button = QPushButton("FECHAR GERENCIADOS")
        self.close_all_button.setObjectName("DangerButton")
        self.close_all_button.setCursor(Qt.PointingHandCursor)
        self.close_all_button.clicked.connect(self.close_all)

        self.close_selected_button = QPushButton("FECHAR SELECIONADOS")
        self.close_selected_button.setCursor(Qt.PointingHandCursor)
        self.close_selected_button.clicked.connect(self.close_selected)

        self.save_combo_btn = QPushButton("Salvar rotina")
        self.save_combo_btn.setObjectName("GhostButton")
        self.save_combo_btn.setCursor(Qt.PointingHandCursor)
        self.save_combo_btn.clicked.connect(self.save_current_combination)

        row = QHBoxLayout()
        row.setSpacing(6)
        row.addWidget(self.open_button, 2)
        row.addWidget(self.open_default_sites_btn, 1)
        row.addWidget(self.close_selected_button, 1)
        row.addWidget(self.close_all_button, 1)
        row.addWidget(self.save_combo_btn)
        layout.addLayout(row)

        self.search = QLineEdit()
        self.search.setPlaceholderText("Pesquisar perfil por nome, apelido, diretorio, conta ou grupo")
        self.search.setClearButtonEnabled(True)
        self.search.textChanged.connect(self._apply_filter)

        self.status_filter = QComboBox()
        self.status_filter.addItem("Todos status", "all")
        self.status_filter.addItem("Abertos", "open")
        self.status_filter.addItem("Fechados", "closed")
        self.status_filter.addItem("Favoritos", "favorites")
        self.status_filter.addItem("Ocupados / Bloqueados", "busy")
        self.status_filter.currentIndexChanged.connect(self._apply_filter)

        self.group_filter = QComboBox()
        self.group_filter.currentIndexChanged.connect(self._apply_filter)

        self.sort_combo = QComboBox()
        self.sort_combo.addItem("Ordenar: Favoritos", "favorites")
        self.sort_combo.addItem("Ordenar: Ultimo uso", "last_used")
        self.sort_combo.addItem("Ordenar: Nome A-Z", "name")
        self.sort_combo.addItem("Ordenar: Diretorio", "directory")
        saved_sort = self.config.get("profile_sort") or "favorites"
        sort_idx = self.sort_combo.findData(saved_sort)
        if sort_idx >= 0:
            self.sort_combo.setCurrentIndex(sort_idx)
        self.sort_combo.currentIndexChanged.connect(self._on_sort_changed)

        self.view_mode_btn = QPushButton(
            "Grade (cartoes)" if self.view_mode == "list" else "Lista compacta"
        )
        self.view_mode_btn.setObjectName("GhostButton")
        self.view_mode_btn.setCursor(Qt.PointingHandCursor)
        self.view_mode_btn.setToolTip("Alternar entre visualizacao em Grade e Lista compacta")
        self.view_mode_btn.clicked.connect(self.toggle_view_mode)

        self.select_all_button = QPushButton("Selecionar visiveis")
        self.select_all_button.setObjectName("GhostButton")
        self.select_all_button.setCursor(Qt.PointingHandCursor)
        self.select_all_button.clicked.connect(self.select_all)

        self.clear_button = QPushButton("Desmarcar")
        self.clear_button.setObjectName("GhostButton")
        self.clear_button.setCursor(Qt.PointingHandCursor)
        self.clear_button.clicked.connect(self.clear_selection)

        tools = QHBoxLayout()
        tools.setSpacing(6)
        tools.addWidget(self.search, 2)
        tools.addWidget(self.status_filter)
        tools.addWidget(self.group_filter)
        tools.addWidget(self.sort_combo)
        tools.addWidget(self.view_mode_btn)
        tools.addWidget(self.select_all_button)
        tools.addWidget(self.clear_button)
        layout.addLayout(tools)

        progress_row = QHBoxLayout()
        self.progress = QProgressBar()
        self.progress.setVisible(False)
        self.progress.setTextVisible(False)

        self.pause_btn = QPushButton("Pausar")
        self.pause_btn.setObjectName("GhostButton")
        self.pause_btn.setVisible(False)
        self.pause_btn.clicked.connect(self.toggle_pause)

        self.cancel_btn = QPushButton("Cancelar")
        self.cancel_btn.setObjectName("DangerButton")
        self.cancel_btn.setVisible(False)
        self.cancel_btn.clicked.connect(self.cancel_operation)

        progress_row.addWidget(self.progress, 1)
        progress_row.addWidget(self.pause_btn)
        progress_row.addWidget(self.cancel_btn)
        layout.addLayout(progress_row)

        self.status_label = QLabel("Pronto")
        self.status_label.setObjectName("Muted")
        layout.addWidget(self.status_label)
        return card

    def set_status_filter(self, key):
        idx = self.status_filter.findData(key)
        if idx >= 0:
            self.status_filter.setCurrentIndex(idx)

    def reload_groups_filter(self):
        current = self.group_filter.currentData() or "all"
        self.group_filter.blockSignals(True)
        self.group_filter.clear()
        self.group_filter.addItem("Todos os grupos", "all")
        for g in list_groups(self.db):
            self.group_filter.addItem(f"Grupo: {g['name']}", g["name"])
        idx = self.group_filter.findData(current)
        self.group_filter.setCurrentIndex(idx if idx >= 0 else 0)
        self.group_filter.blockSignals(False)

    def refresh_profiles(self):
        self._configure_auto_timer()
        try:
            self.profiles = detect_profiles(self.config.get("user_data_dir"), db=self.db)
        except ProfileError as exc:
            log.error("Falha na deteccao: %s", exc)
            self.profiles = []
            self._render_cards()
            self.status_label.setText(str(exc))
            self.toast.show_message(str(exc), "error", 4200)
            return

        self.reload_groups_filter()
        self._render_cards()
        self.refresh_status()
        self.stat_total.set_value(len(self.profiles))
        self.stat_favs.set_value(len([p for p in self.profiles if p.is_favorite]))
        self.status_label.setText("%d perfis encontrados" % len(self.profiles))
        self.toast.show_message("%d perfis encontrados" % len(self.profiles), "success")

    def _render_cards(self):
        for card in self.cards:
            card.setParent(None)
            card.deleteLater()
        self.cards = []
        while self.profiles_grid.count():
            self.profiles_grid.takeAt(0)

        sites_by_id = {s["id"]: s for s in self.sites}
        last_selected = set(self.config.get("last_selected_profiles") or [])

        for profile in self.profiles:
            card = ProfileCard(profile, sites_by_id=sites_by_id)
            if profile.directory in last_selected:
                card.set_checked(True)
            card.selection_changed.connect(self._on_profile_selection_changed)
            card.open_requested.connect(self.open_single)
            card.close_requested.connect(self.close_single)
            card.restart_requested.connect(self.restart_single)
            card.favorite_toggled.connect(self.toggle_favorite)
            card.edit_profile_requested.connect(self.edit_profile_metadata)
            self.cards.append(card)

        self._apply_filter()
        self._update_selected_stat()

    def _on_profile_selection_changed(self):
        dirs = [c.profile.directory for c in self.cards if c.is_checked()]
        self.config.set("last_selected_profiles", dirs)
        self.config.save()
        self._update_selected_stat()

    def _rebuild_grid(self):
        while self.profiles_grid.count():
            self.profiles_grid.takeAt(0)
        cols = 1 if self.view_mode == "list" else self.columns
        for index, card in enumerate(self.visible_cards):
            self.profiles_grid.addWidget(card, index // cols, index % cols)

    def _set_view_mode(self, mode):
        self.view_mode = "list" if mode == "list" else "grid"
        self.view_mode_btn.setText(
            "Grade (cartoes)" if self.view_mode == "list" else "Lista compacta"
        )
        for card in self.cards:
            card.set_compact(self.view_mode == "list")
        self.config.set("profile_view_mode", self.view_mode)
        self.config.save()
        self.db.set_preference("profile_view_mode", self.view_mode)
        self._rebuild_grid()

    def toggle_view_mode(self):
        self._set_view_mode("list" if self.view_mode == "grid" else "grid")

    def _on_sort_changed(self):
        sort_key = self.sort_combo.currentData() or "favorites"
        self.config.set("profile_sort", sort_key)
        self.config.save()
        self.db.set_preference("profile_sort", sort_key)
        self._apply_filter()

    def reload_sites(self):
        # Atualiza combo de categorias preservando selecao
        selected_cat = self.cat_filter.currentData() or "all"
        self.cat_filter.blockSignals(True)
        self.cat_filter.clear()
        self.cat_filter.addItem("Todas", "all")
        for cat in list_categories(self.db):
            self.cat_filter.addItem(cat["name"], cat["id"])
        cat_idx = self.cat_filter.findData(selected_cat)
        self.cat_filter.setCurrentIndex(cat_idx if cat_idx >= 0 else 0)
        self.cat_filter.blockSignals(False)

        # Atualiza combo de conjuntos
        self.set_combo.clear()
        self.set_combo.addItem("Conjuntos de sites...", None)
        for ss in list_site_sets(self.db):
            self.set_combo.addItem(f"{ss['name']} ({len(ss['site_ids'])})", ss)

        while self.sites_grid.count():
            item = self.sites_grid.takeAt(0)
            widget = item.widget()
            if widget is not None:
                widget.deleteLater()
        self.chips = []

        self.sites = load_sites(db=self.db)
        filtered_sites = load_sites(category_id=self.cat_filter.currentData(), db=self.db)
        last_ids = set(load_last_site_selection(self.db))

        for index, site in enumerate(filtered_sites):
            chip = SiteChip(site)
            if last_ids:
                chip.setChecked(site["id"] in last_ids)
            chip.toggled.connect(self._on_site_chip_toggled)
            self.sites_grid.addWidget(chip, index // 5, index % 5)
            self.chips.append(chip)
        self._update_sites_count()

    def _on_site_chip_toggled(self):
        ids = [c.site_id for c in self.chips if c.isChecked()]
        save_last_site_selection(ids, self.db)
        self._update_sites_count()

    def _update_sites_count(self):
        total = len(self.chips)
        selected = len([chip for chip in self.chips if chip.isChecked()])
        self.sites_count.setText("· %d de %d selecionados" % (selected, total))

    def _selected_urls(self):
        return [chip.site.get("url") for chip in self.chips if chip.isChecked()]

    def _selected_site_ids(self):
        return [chip.site_id for chip in self.chips if chip.isChecked()]

    def apply_and_open_site_set(self):
        ss = self.set_combo.currentData()
        if not ss:
            self.toast.show_message("Escolha um conjunto de sites na lista", "warning")
            return
        target_ids = set(ss.get("site_ids") or [])
        for chip in self.chips:
            chip.blockSignals(True)
            chip.setChecked(chip.site_id in target_ids)
            chip.blockSignals(False)
        save_last_site_selection(list(target_ids), self.db)
        self._update_sites_count()
        dirs = [c.profile.directory for c in self.cards if c.is_checked()]
        if dirs:
            self._open_directories(dirs)
        else:
            self.toast.show_message(f"Conjunto '{ss['name']}' marcado. Selecione perfis para abrir.", "info")

    def select_all(self):
        for card in self.visible_cards:
            card.set_checked(True)
        self._on_profile_selection_changed()

    def clear_selection(self):
        for card in self.cards:
            card.set_checked(False)
        self._on_profile_selection_changed()

    def _update_selected_stat(self):
        self.stat_selected.set_value(len([card for card in self.cards if card.is_checked()]))

    def _apply_filter(self):
        term = self.search.text()
        st = self.status_filter.currentData() or "all"
        grp = self.group_filter.currentData() or "all"
        sort_key = self.sort_combo.currentData() or "favorites"
        visible = []
        for card in self.cards:
            card.set_compact(self.view_mode == "list")
            matches = card.matches(term, status_filter=st, group_filter=grp)
            card.setVisible(matches)
            if matches:
                visible.append(card)

        if sort_key == "name":
            visible.sort(key=lambda c: (c.profile.display_title or "").lower())
        elif sort_key == "directory":
            visible.sort(key=lambda c: (c.profile.directory or "").lower())
        elif sort_key == "last_used":
            visible.sort(
                key=lambda c: (
                    c.profile.last_used is None,
                    -(c.profile.last_used.timestamp() if c.profile.last_used else 0),
                    (c.profile.display_title or "").lower(),
                )
            )
        else:
            visible.sort(
                key=lambda c: (
                    not c.profile.is_favorite,
                    c.profile.last_used is None,
                    -(c.profile.last_used.timestamp() if c.profile.last_used else 0),
                )
            )

        self.visible_cards = visible
        self._rebuild_grid()

    def _check_memory_before_open(self):
        metrics = system_metrics(
            self.launcher,
            ram_alert_mb=self.config.get("ram_alert_mb") or 4096,
            cpu_alert_percent=self.config.get("cpu_alert_percent") or 85,
        )
        if metrics["low_ram_alert"]:
            ans = QMessageBox.warning(
                self,
                "Alerta de Memoria RAM",
                f"{metrics['alert_message']}\nDeseja abrir os perfis mesmo assim?",
                QMessageBox.Yes | QMessageBox.No,
                QMessageBox.No,
            )
            return ans == QMessageBox.Yes
        return True

    def open_selected(self):
        directories = [card.profile.directory for card in self.cards if card.is_checked()]
        if not directories:
            self.toast.show_message("Selecione pelo menos um perfil", "warning")
            return
        self._open_directories(directories)

    def open_with_per_profile_defaults(self):
        directories = [card.profile.directory for card in self.cards if card.is_checked()]
        if not directories:
            self.toast.show_message("Selecione pelo menos um perfil", "warning")
            return
        sites_by_id = {s["id"]: s["url"] for s in self.sites}
        per_profile = {}
        for p in self.profiles:
            if p.directory in directories and p.default_site_id and p.default_site_id in sites_by_id:
                per_profile[p.directory] = [sites_by_id[p.default_site_id]]
        self._open_directories(directories, per_profile_urls=per_profile)

    def open_single(self, directory):
        self._open_directories([directory])

    def _open_directories(self, directories, urls_override=None, per_profile_urls=None):
        if self.worker is not None and self.worker.isRunning():
            return
        urls = list(urls_override) if urls_override else self._selected_urls()
        if not urls and not per_profile_urls:
            self.toast.show_message("Selecione pelo menos um site", "warning")
            return
        if not self._check_memory_before_open():
            return

        save_last_operation(
            {
                "directories": list(directories),
                "urls": list(urls),
                "per_profile_urls": dict(per_profile_urls or {}),
                "mode": self.config.get("open_mode") or "sequential",
            },
            self.db,
        )

        self._set_busy(True, show_cancel=True)
        self.progress.setVisible(True)
        self.progress.setRange(0, len(directories))
        self.progress.setValue(0)
        self.status_label.setText("Abrindo %d perfil(is)..." % len(directories))

        worker = OpenProfilesWorker(
            self.launcher,
            directories,
            urls,
            per_profile_urls=per_profile_urls,
            mode=self.config.get("open_mode") or "sequential",
            delay_ms=self.config.get("open_delay_ms") or 0,
            max_parallel=self.config.get("max_parallel") or 3,
        )
        worker.progress.connect(self._on_open_progress)
        worker.finished_ok.connect(self._on_open_finished)
        self.worker = worker
        worker.start()

    def toggle_pause(self):
        if not isinstance(self.worker, OpenProfilesWorker):
            return
        if self.worker.is_paused():
            self.worker.resume()
            self.pause_btn.setText("Pausar")
            self.status_label.setText("Operacao retomada...")
        else:
            self.worker.pause()
            self.pause_btn.setText("Retomar")
            self.status_label.setText("Operacao pausada pelo usuario")

    def cancel_operation(self):
        if isinstance(self.worker, OpenProfilesWorker):
            self.worker.cancel()
            self.status_label.setText("Cancelando operacao...")

    def _on_open_progress(self, index, total, directory, status):
        self.progress.setValue(index)
        pct = int((index / max(1, total)) * 100)
        self.status_label.setText(
            f"{pct}% ({index}/{total}) · {directory}: {STATUS_TEXT.get(status, status)}"
        )

    def _on_open_finished(self, opened, skipped, failed, cancelled):
        self._set_busy(False)
        self.progress.setVisible(False)
        self.worker = None
        self.refresh_status()
        if cancelled:
            self.status_label.setText(f"Operacao cancelada · {opened} aberto(s)")
            self.toast.show_message("Operacao cancelada", "warning")
        else:
            self.status_label.setText(
                "Concluido · %d aberto(s) · %d ignorado(s) · %d falha(s)" % (opened, skipped, failed)
            )
            kind = "success" if failed == 0 else "warning"
            self.toast.show_message("%d perfil(is) aberto(s)" % opened, kind)

    def reopen_last_profiles(self):
        dirs = list(self.config.get("last_opened_profiles") or [])
        if not dirs:
            self.toast.show_message("Nenhum perfil aberto recentemente", "warning")
            return
        self._open_directories(dirs)

    def repeat_last_operation(self):
        op = get_last_operation(self.db)
        if not op or not op.get("directories"):
            self.toast.show_message("Nenhuma operacao anterior registrada", "warning")
            return
        self._open_directories(
            op["directories"],
            urls_override=op.get("urls"),
            per_profile_urls=op.get("per_profile_urls"),
        )

    def save_current_combination(self):
        dirs = [c.profile.directory for c in self.cards if c.is_checked()]
        site_ids = self._selected_site_ids()
        if not dirs or not site_ids:
            self.toast.show_message("Selecione perfis e sites para salvar a combinacao", "warning")
            return
        name, ok = QInputDialog.getText(self, "Salvar combinacao como rotina", "Nome da rotina:")
        if not ok or not name.strip():
            return
        save_routine(
            name=name.strip(),
            profile_dirs=dirs,
            site_ids=site_ids,
            open_mode=self.config.get("open_mode") or "sequential",
            delay_ms=self.config.get("open_delay_ms") or 700,
            db=self.db,
        )
        self.toast.show_message(f"Rotina '{name.strip()}' salva!", "success")

    def toggle_favorite(self, directory, is_fav):
        prof = next((p for p in self.profiles if p.directory == directory), None)
        self.db.set_profile_favorite(directory, is_fav, display_name=prof.name if prof else directory)
        self.refresh_profiles()

    def edit_profile_metadata(self, directory):
        prof = next((p for p in self.profiles if p.directory == directory), None)
        if not prof:
            return
        dlg = EditProfileDialog(prof, self.sites, self)
        if dlg.exec() == QDialog.Accepted:
            self.db.set_profile_nickname(directory, dlg.nick_input.text(), display_name=prof.name)
            self.db.set_profile_default_site(directory, dlg.site_combo.currentData(), display_name=prof.name)
            self.refresh_profiles()
            self.toast.show_message("Perfil atualizado", "success")

    def restart_single(self, directory):
        urls = self._selected_urls()
        try:
            res = self.launcher.restart_profile(directory, urls=urls)
            self.refresh_status()
            self.toast.show_message(f"Perfil {directory}: {res}", "success")
        except LauncherError as exc:
            self.toast.show_message(str(exc), "warning", 4000)

    def close_single(self, directory):
        self._close_directories([directory])

    def close_selected(self):
        directories = [card.profile.directory for card in self.cards if card.is_checked()]
        if not directories:
            self.toast.show_message("Selecione pelo menos um perfil", "warning")
            return
        self._close_directories(directories)

    def close_all(self):
        if not self.launcher.launched:
            self.toast.show_message("Nenhuma janela aberta pelo gerenciador", "warning")
            return
        directories = [item.get("directory") for item in self.launcher.launched.values()]
        self._close_directories(directories)

    def _close_directories(self, directories):
        if self.worker is not None and self.worker.isRunning():
            return
        self._set_busy(True)
        self.status_label.setText("Fechando %d perfil(is)..." % len(directories))
        worker = CloseProfilesWorker(self.launcher, directories)
        worker.finished_ok.connect(self._on_close_finished)
        self.worker = worker
        worker.start()

    def _on_close_finished(self, closed, skipped):
        self._set_busy(False)
        self.worker = None
        self.refresh_status()
        self.status_label.setText("%d janela(s) fechada(s) · %d ignorada(s)" % (closed, skipped))
        kind = "success" if closed else "warning"
        self.toast.show_message("%d janela(s) fechada(s)" % closed, kind)

    def refresh_status(self):
        open_dirs = self.launcher.open_directories()
        count = 0
        for card in self.cards:
            is_open = card.profile.directory.lower() in open_dirs
            card.set_open(is_open)
            if is_open:
                count += 1
        self.stat_open.set_value(count)
        self.status_updated.emit()
        return count

    def _set_busy(self, busy, show_cancel=False):
        for button in (
            self.open_button,
            self.open_default_sites_btn,
            self.close_all_button,
            self.close_selected_button,
            self.refresh_button,
        ):
            button.setEnabled(not busy)
        self.pause_btn.setVisible(busy and show_cancel)
        self.pause_btn.setText("Pausar")
        self.cancel_btn.setVisible(busy and show_cancel)

    def resizeEvent(self, event):
        super().resizeEvent(event)
        width = self.width()
        if width < 840:
            columns = 1
        elif width < 1300:
            columns = 2
        else:
            columns = 3
        if columns != self.columns:
            self.columns = columns
            self._rebuild_grid()
        if self.toast.isVisible():
            self.toast.reposition()