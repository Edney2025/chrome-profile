"""Tela dedicada ABRIR TODOS OS PERFIS: abertura em massa com modo Global ou Personalizado, fila pausavel e tabela ao vivo."""

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QAbstractItemView,
    QCheckBox,
    QComboBox,
    QFrame,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QLineEdit,
    QMessageBox,
    QProgressBar,
    QPushButton,
    QSpinBox,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from ..automations import (
    BULK_MODE_CUSTOM,
    BULK_MODE_GLOBAL,
    assign_sites_to_profiles,
    calculate_bulk_launch_plan,
    get_last_operation,
    load_bulk_launch_config,
    save_bulk_launch_config,
    save_last_operation,
)
from ..database import get_db
from ..logger import get_logger
from ..monitor import system_metrics
from ..sites import (
    SiteError,
    add_site,
    delete_site,
    list_site_sets,
    load_sites,
    reorder_sites,
    update_site,
)
from .widgets import StatCard, Toast
from .workers import CloseProfilesWorker, OpenProfilesWorker

log = get_logger("bulk_launch_page")

ROW_STATUS_LABELS = {
    "queued": "Na fila",
    "opening": "Abrindo janela...",
    "opened": "Aberto",
    "already_open": "Ja aberto (preservado)",
    "locked": "Bloqueado (lockfile)",
    "cancelled": "Cancelado",
    "failed": "Falhou",
}


class BulkLaunchPage(QWidget):
    """Tela oficial ABRIR TODOS OS PERFIS com controle independente de perfis x abas."""

    refresh_profiles_requested = Signal()
    status_updated = Signal()
    sites_changed = Signal()

    def __init__(self, config, launcher, parent=None):
        super().__init__(parent)
        self.config = config
        self.launcher = launcher
        self.db = get_db()
        self.profiles = []
        self.sites = []
        self.bulk_cfg = load_bulk_launch_config(self.db)
        self.editing_site_id = None
        self.active_custom_profile = ""
        self.worker = None
        self.close_worker = None
        self._row_index_by_dir = {}
        self._syncing_ui = False

        self._build()
        self.reload_sites()
        self._recompute_summary()
        self.toast = Toast(self)

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 18, 24, 16)
        root.setSpacing(10)

        # Cabecalho
        header = QHBoxLayout()
        titles = QVBoxLayout()
        titles.setSpacing(2)
        title = QLabel("ABRIR TODOS OS PERFIS")
        title.setObjectName("PageTitle")
        subtitle = QLabel(
            "Abertura em massa isolada: cada perfil selecionado abre em janela propria com todas as suas abas configuradas"
        )
        subtitle.setObjectName("PageSubtitle")
        titles.addWidget(title)
        titles.addWidget(subtitle)
        header.addLayout(titles, 1)

        self.btn_refresh_profiles = QPushButton("Atualizar perfis")
        self.btn_refresh_profiles.setObjectName("GhostButton")
        self.btn_refresh_profiles.setCursor(Qt.PointingHandCursor)
        self.btn_refresh_profiles.clicked.connect(self.refresh_profiles_requested.emit)
        header.addWidget(self.btn_refresh_profiles)
        root.addLayout(header)

        # Indicadores dinamicos solicitados
        kpi_row = QHBoxLayout()
        kpi_row.setSpacing(10)
        self.kpi_selected = StatCard("PERFIS SELECIONADOS", "0", "#4F8EF7")
        self.kpi_sites_per_profile = StatCard("SITES POR PERFIL", "0", "#38BDF8")
        self.kpi_total_tabs = StatCard("TOTAL DE ABAS PREVISTAS", "0", "#4ADE80")
        self.kpi_concurrency = StatCard("CONCORRENCIA", "3 simultaneos", "#A78BFA")
        kpi_row.addWidget(self.kpi_selected)
        kpi_row.addWidget(self.kpi_sites_per_profile)
        kpi_row.addWidget(self.kpi_total_tabs)
        kpi_row.addWidget(self.kpi_concurrency)
        root.addLayout(kpi_row)

        # Barra principal de controle e execucao
        ctrl_card = QFrame()
        ctrl_card.setObjectName("Card")
        cl = QVBoxLayout(ctrl_card)
        cl.setContentsMargins(14, 12, 14, 12)
        cl.setSpacing(8)

        mode_row = QHBoxLayout()
        mode_row.setSpacing(8)
        mode_row.addWidget(QLabel("Modo de abertura:"))

        self.btn_mode_global = QPushButton("MODO GLOBAL (mesma lista para todos)")
        self.btn_mode_global.setCheckable(True)
        self.btn_mode_global.setCursor(Qt.PointingHandCursor)
        self.btn_mode_global.clicked.connect(lambda: self._set_mode(BULK_MODE_GLOBAL))

        self.btn_mode_custom = QPushButton("MODO PERSONALIZADO (abas por perfil)")
        self.btn_mode_custom.setCheckable(True)
        self.btn_mode_custom.setCursor(Qt.PointingHandCursor)
        self.btn_mode_custom.clicked.connect(lambda: self._set_mode(BULK_MODE_CUSTOM))

        mode_row.addWidget(self.btn_mode_global)
        mode_row.addWidget(self.btn_mode_custom)
        mode_row.addStretch(1)

        mode_row.addWidget(QLabel("Simultaneos:"))
        self.concurrency_combo = QComboBox()
        self.concurrency_combo.addItem("1 por vez (sequencial)", "1")
        self.concurrency_combo.addItem("2 simultaneos", "2")
        self.concurrency_combo.addItem("3 simultaneos", "3")
        self.concurrency_combo.addItem("Personalizado", "custom")
        self.concurrency_combo.currentIndexChanged.connect(self._on_concurrency_preset_changed)

        self.parallel_spin = QSpinBox()
        self.parallel_spin.setRange(1, 20)
        self.parallel_spin.setToolTip("Quantidade maxima de perfis iniciados ao mesmo tempo")
        self.parallel_spin.valueChanged.connect(self._on_parallel_spin_changed)

        self.delay_spin = QSpinBox()
        self.delay_spin.setRange(0, 15000)
        self.delay_spin.setSingleStep(100)
        self.delay_spin.setSuffix(" ms")
        self.delay_spin.valueChanged.connect(self._on_delay_changed)

        mode_row.addWidget(self.concurrency_combo)
        mode_row.addWidget(self.parallel_spin)
        mode_row.addWidget(QLabel("Intervalo:"))
        mode_row.addWidget(self.delay_spin)
        cl.addLayout(mode_row)

        action_row = QHBoxLayout()
        action_row.setSpacing(8)
        self.btn_open_all = QPushButton("ABRIR TODOS OS PERFIS AGORA")
        self.btn_open_all.setObjectName("PrimaryButton")
        self.btn_open_all.setMinimumHeight(42)
        self.btn_open_all.setCursor(Qt.PointingHandCursor)
        self.btn_open_all.clicked.connect(self.launch_all_profiles)

        self.btn_open_selected = QPushButton("Abrir selecionados")
        self.btn_open_selected.setMinimumHeight(42)
        self.btn_open_selected.setCursor(Qt.PointingHandCursor)
        self.btn_open_selected.clicked.connect(self.launch_selected_profiles)

        self.btn_pause = QPushButton("Pausar fila")
        self.btn_pause.setObjectName("GhostButton")
        self.btn_pause.setMinimumHeight(38)
        self.btn_pause.setEnabled(False)
        self.btn_pause.clicked.connect(self.toggle_pause)

        self.btn_cancel = QPushButton("Cancelar proximos")
        self.btn_cancel.setObjectName("DangerButton")
        self.btn_cancel.setMinimumHeight(38)
        self.btn_cancel.setEnabled(False)
        self.btn_cancel.clicked.connect(self.cancel_queue)

        self.btn_repeat_last = QPushButton("Repetir ultima")
        self.btn_repeat_last.setObjectName("GhostButton")
        self.btn_repeat_last.setMinimumHeight(38)
        self.btn_repeat_last.clicked.connect(self.repeat_last)

        self.btn_close_managed = QPushButton("Fechar gerenciados")
        self.btn_close_managed.setObjectName("DangerButton")
        self.btn_close_managed.setMinimumHeight(38)
        self.btn_close_managed.clicked.connect(self.close_managed)

        action_row.addWidget(self.btn_open_all, 2)
        action_row.addWidget(self.btn_open_selected, 1)
        action_row.addWidget(self.btn_pause)
        action_row.addWidget(self.btn_cancel)
        action_row.addWidget(self.btn_repeat_last)
        action_row.addWidget(self.btn_close_managed)
        cl.addLayout(action_row)
        root.addWidget(ctrl_card)

        # Painel duplo: Esquerda Perfis | Direita Lista Central de Sites
        split_row = QHBoxLayout()
        split_row.setSpacing(12)

        # Coluna Esquerda: Perfis detectados
        left_card = QFrame()
        left_card.setObjectName("Card")
        ll = QVBoxLayout(left_card)
        ll.setContentsMargins(14, 12, 14, 12)
        ll.setSpacing(8)

        lh = QHBoxLayout()
        l_title = QLabel("Perfis detectados no Chrome")
        l_title.setObjectName("SectionTitle")
        self.btn_sel_all = QPushButton("Selecionar todos")
        self.btn_sel_all.setObjectName("GhostButton")
        self.btn_sel_all.clicked.connect(self.select_all_profiles)
        self.btn_clear_sel = QPushButton("Desmarcar todos")
        self.btn_clear_sel.setObjectName("GhostButton")
        self.btn_clear_sel.clicked.connect(self.deselect_all_profiles)
        lh.addWidget(l_title)
        lh.addStretch(1)
        lh.addWidget(self.btn_sel_all)
        lh.addWidget(self.btn_clear_sel)
        ll.addLayout(lh)

        self.profile_search = QLineEdit()
        self.profile_search.setPlaceholderText("Filtrar perfil por nome, apelido ou diretorio...")
        self.profile_search.setClearButtonEnabled(True)
        self.profile_search.textChanged.connect(self._filter_profile_table)
        ll.addWidget(self.profile_search)

        self.profile_table = QTableWidget(0, 4)
        self.profile_table.setHorizontalHeaderLabels(["Abrir", "Perfil", "Abas", "Estado"])
        self.profile_table.verticalHeader().setVisible(False)
        self.profile_table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.profile_table.setSelectionMode(QAbstractItemView.SingleSelection)
        self.profile_table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.profile_table.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeToContents)
        self.profile_table.horizontalHeader().setSectionResizeMode(1, QHeaderView.Stretch)
        self.profile_table.horizontalHeader().setSectionResizeMode(2, QHeaderView.ResizeToContents)
        self.profile_table.horizontalHeader().setSectionResizeMode(3, QHeaderView.ResizeToContents)
        self.profile_table.itemClicked.connect(self._on_profile_row_clicked)
        ll.addWidget(self.profile_table, 1)

        split_row.addWidget(left_card, 1)

        # Coluna Direita: Lista central de sites
        right_card = QFrame()
        right_card.setObjectName("Card")
        rl = QVBoxLayout(right_card)
        rl.setContentsMargins(14, 12, 14, 12)
        rl.setSpacing(8)

        rh = QHBoxLayout()
        self.sites_panel_title = QLabel("Lista Global de Sites (ordem das abas)")
        self.sites_panel_title.setObjectName("SectionTitle")
        self.set_combo = QComboBox()
        self.set_combo.addItem("Carregar conjunto...", "")
        self.btn_apply_set = QPushButton("Aplicar conjunto")
        self.btn_apply_set.setObjectName("GhostButton")
        self.btn_apply_set.clicked.connect(self.apply_site_set)
        rh.addWidget(self.sites_panel_title, 1)
        rh.addWidget(self.set_combo)
        rh.addWidget(self.btn_apply_set)
        rl.addLayout(rh)

        # Formulario inline para adicionar / editar site
        form_row = QHBoxLayout()
        form_row.setSpacing(6)
        self.site_name_input = QLineEdit()
        self.site_name_input.setPlaceholderText("Nome do site (ex: ChatGPT)")
        self.site_url_input = QLineEdit()
        self.site_url_input.setPlaceholderText("https://chatgpt.com")
        self.site_url_input.returnPressed.connect(self.submit_site)
        self.btn_save_site = QPushButton("Adicionar site")
        self.btn_save_site.setObjectName("PrimaryButton")
        self.btn_save_site.clicked.connect(self.submit_site)
        self.btn_cancel_edit_site = QPushButton("Cancelar")
        self.btn_cancel_edit_site.setObjectName("GhostButton")
        self.btn_cancel_edit_site.setVisible(False)
        self.btn_cancel_edit_site.clicked.connect(self.reset_site_form)
        form_row.addWidget(self.site_name_input, 1)
        form_row.addWidget(self.site_url_input, 2)
        form_row.addWidget(self.btn_save_site)
        form_row.addWidget(self.btn_cancel_edit_site)
        rl.addLayout(form_row)

        self.site_table = QTableWidget(0, 4)
        self.site_table.setHorizontalHeaderLabels(["Usar", "Ordem", "Site", "URL"])
        self.site_table.verticalHeader().setVisible(False)
        self.site_table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.site_table.setSelectionMode(QAbstractItemView.SingleSelection)
        self.site_table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.site_table.horizontalHeader().setSectionResizeMode(0, QHeaderView.ResizeToContents)
        self.site_table.horizontalHeader().setSectionResizeMode(1, QHeaderView.ResizeToContents)
        self.site_table.horizontalHeader().setSectionResizeMode(2, QHeaderView.Stretch)
        self.site_table.horizontalHeader().setSectionResizeMode(3, QHeaderView.Stretch)
        rl.addWidget(self.site_table, 1)

        site_tools = QHBoxLayout()
        site_tools.setSpacing(6)
        self.btn_move_up = QPushButton("↑ Subir")
        self.btn_move_up.setObjectName("GhostButton")
        self.btn_move_up.clicked.connect(lambda: self.move_selected_site(-1))

        self.btn_move_down = QPushButton("↓ Descer")
        self.btn_move_down.setObjectName("GhostButton")
        self.btn_move_down.clicked.connect(lambda: self.move_selected_site(1))

        self.btn_edit_site = QPushButton("Editar")
        self.btn_edit_site.setObjectName("GhostButton")
        self.btn_edit_site.clicked.connect(self.start_edit_selected_site)

        self.btn_delete_site = QPushButton("Excluir")
        self.btn_delete_site.setObjectName("DangerButton")
        self.btn_delete_site.clicked.connect(self.delete_selected_site)

        self.btn_save_list = QPushButton("Salvar lista")
        self.btn_save_list.setObjectName("GhostButton")
        self.btn_save_list.clicked.connect(self.save_list_now)

        self.btn_assign_profiles = QPushButton("Associar aos perfis selecionados")
        self.btn_assign_profiles.setObjectName("PrimaryButton")
        self.btn_assign_profiles.clicked.connect(self.assign_list_to_selected_profiles)

        site_tools.addWidget(self.btn_move_up)
        site_tools.addWidget(self.btn_move_down)
        site_tools.addWidget(self.btn_edit_site)
        site_tools.addWidget(self.btn_delete_site)
        site_tools.addStretch(1)
        site_tools.addWidget(self.btn_save_list)
        site_tools.addWidget(self.btn_assign_profiles)
        rl.addLayout(site_tools)

        split_row.addWidget(right_card, 1)
        root.addLayout(split_row, 2)

        # Rodape: progresso + tabela de execucao ao vivo
        exec_card = QFrame()
        exec_card.setObjectName("Card")
        el = QVBoxLayout(exec_card)
        el.setContentsMargins(14, 10, 14, 10)
        el.setSpacing(6)

        prog_head = QHBoxLayout()
        self.exec_status_lbl = QLabel("Pronto para abrir todos os perfis com suas respectivas abas.")
        self.exec_status_lbl.setObjectName("Muted")
        self.progress = QProgressBar()
        self.progress.setMaximumHeight(14)
        self.progress.setTextVisible(True)
        self.progress.setValue(0)
        prog_head.addWidget(self.exec_status_lbl, 2)
        prog_head.addWidget(self.progress, 1)
        el.addLayout(prog_head)

        self.exec_table = QTableWidget(0, 5)
        self.exec_table.setHorizontalHeaderLabels(["Perfil", "Janela", "Abas", "Status", "Detalhes / PID"])
        self.exec_table.verticalHeader().setVisible(False)
        self.exec_table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.exec_table.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)
        self.exec_table.horizontalHeader().setSectionResizeMode(1, QHeaderView.ResizeToContents)
        self.exec_table.horizontalHeader().setSectionResizeMode(2, QHeaderView.ResizeToContents)
        self.exec_table.horizontalHeader().setSectionResizeMode(3, QHeaderView.ResizeToContents)
        self.exec_table.horizontalHeader().setSectionResizeMode(4, QHeaderView.Stretch)
        self.exec_table.setMaximumHeight(175)
        el.addWidget(self.exec_table)
        root.addWidget(exec_card, 1)

        self._apply_config_controls()

    def _apply_config_controls(self):
        self._syncing_ui = True
        try:
            mode = self.bulk_cfg.get("mode") or BULK_MODE_GLOBAL
            self.btn_mode_global.setChecked(mode == BULK_MODE_GLOBAL)
            self.btn_mode_custom.setChecked(mode == BULK_MODE_CUSTOM)
            self.btn_mode_global.setObjectName("PrimaryButton" if mode == BULK_MODE_GLOBAL else "GhostButton")
            self.btn_mode_custom.setObjectName("PrimaryButton" if mode == BULK_MODE_CUSTOM else "GhostButton")
            self.btn_mode_global.style().unpolish(self.btn_mode_global)
            self.btn_mode_global.style().polish(self.btn_mode_global)
            self.btn_mode_custom.style().unpolish(self.btn_mode_custom)
            self.btn_mode_custom.style().polish(self.btn_mode_custom)

            preset = self.bulk_cfg.get("concurrency_preset") or "3"
            idx = self.concurrency_combo.findData(preset)
            if idx >= 0:
                self.concurrency_combo.setCurrentIndex(idx)
            mp = int(self.bulk_cfg.get("max_parallel") or 3)
            self.parallel_spin.setValue(mp)
            self.parallel_spin.setEnabled(preset == "custom")
            self.delay_spin.setValue(int(self.bulk_cfg.get("delay_ms") if self.bulk_cfg.get("delay_ms") is not None else 600))
        finally:
            self._syncing_ui = False

    def _save_bulk_cfg(self):
        self.bulk_cfg = save_bulk_launch_config(self.bulk_cfg, db=self.db)
        self._recompute_summary()

    def _set_mode(self, mode):
        self.bulk_cfg["mode"] = mode
        if mode == BULK_MODE_CUSTOM and not self.active_custom_profile and self.profiles:
            self.active_custom_profile = self.profiles[0].directory
        self._save_bulk_cfg()
        self._apply_config_controls()
        self.reload_sites()
        self._render_profile_table()

    def _on_concurrency_preset_changed(self):
        if self._syncing_ui:
            return
        preset = self.concurrency_combo.currentData() or "3"
        self.bulk_cfg["concurrency_preset"] = preset
        if preset in ("1", "2", "3"):
            self.parallel_spin.blockSignals(True)
            self.parallel_spin.setValue(int(preset))
            self.parallel_spin.blockSignals(False)
            self.bulk_cfg["max_parallel"] = int(preset)
        self.parallel_spin.setEnabled(preset == "custom")
        self._save_bulk_cfg()

    def _on_parallel_spin_changed(self, value):
        if self._syncing_ui:
            return
        self.bulk_cfg["max_parallel"] = int(value)
        if str(value) in ("1", "2", "3") and self.concurrency_combo.currentData() != "custom":
            pass
        else:
            self.bulk_cfg["concurrency_preset"] = "custom"
        self._save_bulk_cfg()

    def _on_delay_changed(self, value):
        if self._syncing_ui:
            return
        self.bulk_cfg["delay_ms"] = int(value)
        self._save_bulk_cfg()

    def refresh_profiles(self, profiles=None):
        if profiles is not None:
            self.profiles = list(profiles)
        if not self.bulk_cfg.get("selected_profiles") and self.profiles:
            self.bulk_cfg["selected_profiles"] = [p.directory for p in self.profiles]
            save_bulk_launch_config(self.bulk_cfg, db=self.db)
        if self.profiles and not self.active_custom_profile:
            self.active_custom_profile = self.profiles[0].directory
        self._render_profile_table()
        self._recompute_summary()

    def reload_sites(self):
        self.sites = load_sites(db=self.db, custom_order=True)
        # Inicializa lista global padrao se nenhuma selecao tiver sido salva ainda
        if not self.bulk_cfg.get("global_site_ids") and self.sites:
            fav_ids = [s["id"] for s in self.sites if s.get("is_favorite")]
            self.bulk_cfg["global_site_ids"] = fav_ids or [s["id"] for s in self.sites[:3]]
            save_bulk_launch_config(self.bulk_cfg, db=self.db)

        self.set_combo.blockSignals(True)
        self.set_combo.clear()
        self.set_combo.addItem("Carregar conjunto...", "")
        for ss in list_site_sets(self.db):
            self.set_combo.addItem(f"{ss['name']} ({len(ss['site_ids'])} sites)", ss["site_ids"])
        self.set_combo.blockSignals(False)

        self._render_site_table()
        self._render_profile_table()
        self._recompute_summary()

    def _current_site_ids_list(self):
        mode = self.bulk_cfg.get("mode") or BULK_MODE_GLOBAL
        if mode == BULK_MODE_CUSTOM and self.active_custom_profile:
            return list((self.bulk_cfg.get("per_profile_site_ids") or {}).get(self.active_custom_profile, []))
        return list(self.bulk_cfg.get("global_site_ids") or [])

    def _set_current_site_ids_list(self, ids):
        mode = self.bulk_cfg.get("mode") or BULK_MODE_GLOBAL
        if mode == BULK_MODE_CUSTOM and self.active_custom_profile:
            per_prof = dict(self.bulk_cfg.get("per_profile_site_ids") or {})
            per_prof[self.active_custom_profile] = list(ids)
            self.bulk_cfg["per_profile_site_ids"] = per_prof
        else:
            self.bulk_cfg["global_site_ids"] = list(ids)
        self._save_bulk_cfg()

    def _render_site_table(self):
        mode = self.bulk_cfg.get("mode") or BULK_MODE_GLOBAL
        if mode == BULK_MODE_CUSTOM and self.active_custom_profile:
            prof = next((p for p in self.profiles if p.directory == self.active_custom_profile), None)
            title = prof.display_title if prof else self.active_custom_profile
            self.sites_panel_title.setText(f"Sites do Perfil: {title} ({self.active_custom_profile})")
        else:
            self.sites_panel_title.setText("Lista Global de Sites (ordem das abas para todos os perfis)")

        checked_ids = self._current_site_ids_list()
        checked_set = set(checked_ids)

        self.site_table.blockSignals(True)
        self.site_table.setRowCount(len(self.sites))
        for row, site in enumerate(self.sites):
            sid = site["id"]
            chk_widget = QCheckBox()
            chk_widget.setChecked(sid in checked_set)
            chk_widget.stateChanged.connect(lambda _st, s_id=sid: self._on_site_check_toggled(s_id))
            holder = QWidget()
            hl = QHBoxLayout(holder)
            hl.setContentsMargins(6, 0, 6, 0)
            hl.setAlignment(Qt.AlignCenter)
            hl.addWidget(chk_widget)
            self.site_table.setCellWidget(row, 0, holder)

            order_item = QTableWidgetItem(f"#{row + 1}")
            order_item.setData(Qt.UserRole, sid)
            name_item = QTableWidgetItem(site["name"])
            url_item = QTableWidgetItem(site["url"])
            self.site_table.setItem(row, 1, order_item)
            self.site_table.setItem(row, 2, name_item)
            self.site_table.setItem(row, 3, url_item)
        self.site_table.blockSignals(False)

    def _on_site_check_toggled(self, site_id):
        checked_set = set(self._current_site_ids_list())
        if site_id in checked_set:
            checked_set.remove(site_id)
        else:
            checked_set.add(site_id)
        # Mantem a ordem oficial definida na tabela de sites
        ordered = [s["id"] for s in self.sites if s["id"] in checked_set]
        self._set_current_site_ids_list(ordered)
        self._render_profile_table()

    def _render_profile_table(self):
        selected_set = {d.lower() for d in (self.bulk_cfg.get("selected_profiles") or [])}
        open_dirs = self.launcher.open_directories()
        plan = self._current_plan()
        per_urls = plan.get("per_profile_urls") or {}
        term = (self.profile_search.text() or "").strip().lower()

        filtered = []
        for p in self.profiles:
            hay = f"{p.display_title} {p.directory} {p.account} {' '.join(p.groups or [])}".lower()
            if not term or term in hay:
                filtered.append(p)

        self.profile_table.blockSignals(True)
        self.profile_table.setRowCount(len(filtered))
        for row, p in enumerate(filtered):
            chk = QCheckBox()
            chk.setChecked(p.directory.lower() in selected_set)
            chk.stateChanged.connect(lambda state, d=p.directory: self._on_profile_check_toggled(d, state))
            holder = QWidget()
            hl = QHBoxLayout(holder)
            hl.setContentsMargins(6, 0, 6, 0)
            hl.setAlignment(Qt.AlignCenter)
            hl.addWidget(chk)
            self.profile_table.setCellWidget(row, 0, holder)

            label = p.display_title if p.display_title == p.directory else f"{p.display_title} ({p.directory})"
            if self.bulk_cfg.get("mode") == BULK_MODE_CUSTOM and p.directory == self.active_custom_profile:
                label = f"▶ {label}"
            item_name = QTableWidgetItem(label)
            item_name.setData(Qt.UserRole, p.directory)

            # Contagem real de abas previstas para este perfil
            if self.bulk_cfg.get("mode") == BULK_MODE_CUSTOM:
                cnt = len((self.bulk_cfg.get("per_profile_site_ids") or {}).get(p.directory, []))
            else:
                cnt = len(per_urls.get(p.directory) or self.bulk_cfg.get("global_site_ids") or [])
            item_tabs = QTableWidgetItem(f"{cnt} aba(s)")

            is_open = p.directory.lower() in open_dirs
            state_txt = "Aberto" if is_open else ("Bloqueado (lock)" if p.is_locked else "Fechado")
            item_state = QTableWidgetItem(state_txt)

            self.profile_table.setItem(row, 1, item_name)
            self.profile_table.setItem(row, 2, item_tabs)
            self.profile_table.setItem(row, 3, item_state)
        self.profile_table.blockSignals(False)

    def _filter_profile_table(self):
        self._render_profile_table()

    def _on_profile_row_clicked(self, item):
        row = item.row()
        name_item = self.profile_table.item(row, 1)
        if not name_item:
            return
        directory = name_item.data(Qt.UserRole)
        if directory and self.bulk_cfg.get("mode") == BULK_MODE_CUSTOM:
            self.active_custom_profile = directory
            self._render_site_table()
            self._render_profile_table()

    def _on_profile_check_toggled(self, directory, state):
        current = list(self.bulk_cfg.get("selected_profiles") or [])
        lower_map = {d.lower() for d in current}
        checked = state == Qt.Checked.value if hasattr(Qt.Checked, "value") else bool(state)
        if checked and directory.lower() not in lower_map:
            current.append(directory)
        elif not checked and directory.lower() in lower_map:
            current = [d for d in current if d.lower() != directory.lower()]
        self.bulk_cfg["selected_profiles"] = current
        self._save_bulk_cfg()

    def select_all_profiles(self):
        self.bulk_cfg["selected_profiles"] = [p.directory for p in self.profiles]
        self._save_bulk_cfg()
        self._render_profile_table()

    def deselect_all_profiles(self):
        self.bulk_cfg["selected_profiles"] = []
        self._save_bulk_cfg()
        self._render_profile_table()

    def _current_plan(self, profiles_override=None):
        selected = (
            list(profiles_override)
            if profiles_override is not None
            else list(self.bulk_cfg.get("selected_profiles") or [])
        )
        return calculate_bulk_launch_plan(
            selected_profiles=selected,
            mode=self.bulk_cfg.get("mode") or BULK_MODE_GLOBAL,
            global_site_ids=self.bulk_cfg.get("global_site_ids") or [],
            per_profile_site_ids=self.bulk_cfg.get("per_profile_site_ids") or {},
            db=self.db,
        )

    def _recompute_summary(self):
        plan = self._current_plan()
        p_count = plan["selected_profiles_count"]
        s_label = plan["sites_per_profile_label"]
        t_tabs = plan["total_tabs_planned"]
        mp = int(self.bulk_cfg.get("max_parallel") or 3)

        self.kpi_selected.set_value(p_count)
        self.kpi_sites_per_profile.set_value(s_label)
        self.kpi_total_tabs.set_value(t_tabs)
        self.kpi_concurrency.set_value("1 (seq)" if mp == 1 else f"{mp} simult.")

        if self.worker is None or not self.worker.isRunning():
            self.exec_status_lbl.setText(
                f"Previsto: {p_count} perfil(is) x {s_label} site(s) = {t_tabs} aba(s) em janelas isoladas"
            )

    def submit_site(self):
        name = self.site_name_input.text().strip()
        url = self.site_url_input.text().strip()
        try:
            if self.editing_site_id:
                update_site(self.editing_site_id, name, url, db=self.db)
                self.toast.show_message("Site atualizado", "success")
            else:
                site = add_site(name, url, db=self.db)
                ids = self._current_site_ids_list()
                if site["id"] not in ids:
                    ids.append(site["id"])
                    self._set_current_site_ids_list(ids)
                self.toast.show_message(f"Site '{site['name']}' adicionado", "success")
        except SiteError as exc:
            self.toast.show_message(str(exc), "error", 3600)
            return
        self.reset_site_form()
        self.reload_sites()
        self.sites_changed.emit()

    def reset_site_form(self):
        self.editing_site_id = None
        self.site_name_input.clear()
        self.site_url_input.clear()
        self.btn_save_site.setText("Adicionar site")
        self.btn_cancel_edit_site.setVisible(False)

    def _selected_site_row_id(self):
        row = self.site_table.currentRow()
        if row < 0:
            return None
        item = self.site_table.item(row, 1)
        return item.data(Qt.UserRole) if item else None

    def start_edit_selected_site(self):
        sid = self._selected_site_row_id()
        if not sid:
            self.toast.show_message("Selecione um site na tabela para editar", "warning")
            return
        site = next((s for s in self.sites if s["id"] == sid), None)
        if not site:
            return
        self.editing_site_id = sid
        self.site_name_input.setText(site["name"])
        self.site_url_input.setText(site["url"])
        self.btn_save_site.setText("Salvar edicao")
        self.btn_cancel_edit_site.setVisible(True)
        self.site_name_input.setFocus()

    def delete_selected_site(self):
        sid = self._selected_site_row_id()
        if not sid:
            self.toast.show_message("Selecione um site para excluir", "warning")
            return
        site = next((s for s in self.sites if s["id"] == sid), None)
        ans = QMessageBox.question(
            self,
            "Excluir site",
            f"Remover '{site['name'] if site else sid}' da lista?",
            QMessageBox.Yes | QMessageBox.No,
            QMessageBox.No,
        )
        if ans != QMessageBox.Yes:
            return
        delete_site(sid, db=self.db)
        if self.editing_site_id == sid:
            self.reset_site_form()
        self.reload_sites()
        self.sites_changed.emit()
        self.toast.show_message("Site removido", "success")

    def move_selected_site(self, delta):
        row = self.site_table.currentRow()
        if row < 0:
            self.toast.show_message("Selecione um site para reordenar", "warning")
            return
        target = row + delta
        if target < 0 or target >= len(self.sites):
            return
        ordered_ids = [s["id"] for s in self.sites]
        ordered_ids[row], ordered_ids[target] = ordered_ids[target], ordered_ids[row]
        reorder_sites(ordered_ids, db=self.db)
        # Reordena selecao global preservando nova ordem
        rank = {sid: idx for idx, sid in enumerate(ordered_ids)}
        self.bulk_cfg["global_site_ids"] = sorted(
            [sid for sid in (self.bulk_cfg.get("global_site_ids") or []) if sid in rank],
            key=lambda sid: rank[sid],
        )
        self._save_bulk_cfg()
        self.reload_sites()
        self.site_table.selectRow(target)
        self.sites_changed.emit()

    def apply_site_set(self):
        ids = self.set_combo.currentData()
        if not ids:
            return
        self._set_current_site_ids_list(list(ids))
        self._render_site_table()
        self._render_profile_table()
        self.toast.show_message("Conjunto aplicado na lista atual", "success")

    def save_list_now(self):
        self._save_bulk_cfg()
        self.toast.show_message("Lista e configuracoes salvas no banco SQLite local", "success")

    def assign_list_to_selected_profiles(self):
        dirs = list(self.bulk_cfg.get("selected_profiles") or [])
        if not dirs:
            self.toast.show_message("Selecione pelo menos um perfil na esquerda", "warning")
            return
        ids = self._current_site_ids_list()
        if not ids:
            self.toast.show_message("Marque pelo menos um site na lista central", "warning")
            return
        self.bulk_cfg = assign_sites_to_profiles(
            dirs,
            ids,
            mode=self.bulk_cfg.get("mode") or BULK_MODE_GLOBAL,
            db=self.db,
        )
        self._render_profile_table()
        self._recompute_summary()
        self.toast.show_message(f"Lista associada a {len(dirs)} perfil(is) selecionados!", "success")

    def launch_all_profiles(self):
        if not self.profiles:
            self.toast.show_message("Nenhum perfil detectado ainda", "warning")
            return
        all_dirs = [p.directory for p in self.profiles]
        self.bulk_cfg["selected_profiles"] = all_dirs
        self._save_bulk_cfg()
        self._render_profile_table()
        self._start_bulk_launch(all_dirs)

    def launch_selected_profiles(self):
        dirs = list(self.bulk_cfg.get("selected_profiles") or [])
        if not dirs:
            self.toast.show_message("Selecione pelo menos um perfil para abrir", "warning")
            return
        self._start_bulk_launch(dirs)

    def _start_bulk_launch(self, directories, plan_override=None):
        if self.worker is not None and self.worker.isRunning():
            self.toast.show_message("Ja existe uma abertura em execucao", "warning")
            return

        plan = plan_override or self._current_plan(profiles_override=directories)
        if plan["total_tabs_planned"] <= 0:
            self.toast.show_message(
                "Nenhum site selecionado para os perfis. Marque pelo menos 1 site.", "warning"
            )
            return

        if plan["missing_profiles"]:
            ans = QMessageBox.question(
                self,
                "Perfis sem abas configuradas",
                f"{len(plan['missing_profiles'])} perfil(is) no modo personalizado nao possuem sites configurados e serao ignorados. Deseja continuar?",
                QMessageBox.Yes | QMessageBox.No,
                QMessageBox.Yes,
            )
            if ans != QMessageBox.Yes:
                return

        metrics = system_metrics(
            self.launcher,
            ram_alert_mb=self.config.get("ram_alert_mb") or 4096,
            cpu_alert_percent=self.config.get("cpu_alert_percent") or 85,
        )
        if metrics["low_ram_alert"]:
            ans = QMessageBox.warning(
                self,
                "Alerta de Memoria RAM",
                f"{metrics['alert_message']}\nDeseja abrir {len(directories)} perfis mesmo assim?",
                QMessageBox.Yes | QMessageBox.No,
                QMessageBox.No,
            )
            if ans != QMessageBox.Yes:
                return

        mp = int(self.bulk_cfg.get("max_parallel") or 3)
        delay_ms = int(self.bulk_cfg.get("delay_ms") if self.bulk_cfg.get("delay_ms") is not None else 600)

        save_last_operation(
            {
                "directories": list(plan["selected_profiles"]),
                "urls": list(plan["global_urls"]),
                "per_profile_urls": dict(plan["per_profile_urls"]),
                "mode": plan["mode"],
                "max_parallel": mp,
                "delay_ms": delay_ms,
            },
            self.db,
        )

        # Popula tabela de execucao ao vivo
        self._row_index_by_dir = {}
        self.exec_table.setRowCount(len(plan["selected_profiles"]))
        for idx, d in enumerate(plan["selected_profiles"]):
            self._row_index_by_dir[d.lower()] = idx
            tabs_n = len(plan["per_profile_urls"].get(d) or [])
            self.exec_table.setItem(idx, 0, QTableWidgetItem(d))
            self.exec_table.setItem(idx, 1, QTableWidgetItem(f"Janela #{idx + 1}"))
            self.exec_table.setItem(idx, 2, QTableWidgetItem(f"{tabs_n} aba(s)"))
            self.exec_table.setItem(idx, 3, QTableWidgetItem("Na fila"))
            self.exec_table.setItem(idx, 4, QTableWidgetItem("Aguardando..."))

        self.progress.setRange(0, len(plan["selected_profiles"]))
        self.progress.setValue(0)
        self._set_running_ui(True)
        self.exec_status_lbl.setText(
            f"Iniciando {len(plan['selected_profiles'])} perfis ({plan['total_tabs_planned']} abas) com {mp} simultaneo(s)..."
        )

        udd_map = {p.directory: p.user_data_dir for p in self.profiles if p.user_data_dir}
        worker = OpenProfilesWorker(
            self.launcher,
            plan["selected_profiles"],
            plan["global_urls"],
            per_profile_urls=plan["per_profile_urls"],
            user_data_dirs=udd_map,
            mode="parallel" if mp > 1 else "sequential",
            delay_ms=delay_ms,
            max_parallel=mp,
            parent=self,
        )
        worker.progress_detail.connect(self._on_worker_progress)
        worker.finished_summary.connect(self._on_worker_finished)
        self.worker = worker
        worker.start()

    def _on_worker_progress(self, detail):
        done = int(detail.get("index") or 0)
        total = int(detail.get("total") or 1)
        directory = detail.get("directory") or ""
        status = detail.get("status") or "failed"
        pid = detail.get("pid")
        msg = detail.get("message") or status

        self.progress.setValue(done)
        row = self._row_index_by_dir.get(directory.lower())
        if row is not None:
            self.exec_table.setItem(row, 3, QTableWidgetItem(ROW_STATUS_LABELS.get(status, status)))
            info = f"PID {pid} · {msg}" if pid else msg
            self.exec_table.setItem(row, 4, QTableWidgetItem(info))
        pct = int((done / max(1, total)) * 100)
        self.exec_status_lbl.setText(
            f"{pct}% ({done}/{total}) · {directory}: {ROW_STATUS_LABELS.get(status, status)}"
        )

    def _on_worker_finished(self, summary):
        self._set_running_ui(False)
        self.worker = None
        self._render_profile_table()
        self.status_updated.emit()

        opened = summary.get("opened", 0)
        already = summary.get("already_open", 0)
        locked = summary.get("locked", 0)
        failed = summary.get("failed", 0)
        cancelled = summary.get("cancelled", 0)

        msg = (
            f"Finalizado · {opened} aberto(s) · {already} ja aberto(s) · "
            f"{locked} bloqueado(s) · {cancelled} cancelado(s) · {failed} falha(s)"
        )
        self.exec_status_lbl.setText(msg)
        kind = "warning" if (summary.get("was_cancelled") or failed > 0 or locked > 0) else "success"
        self.toast.show_message(f"{opened} janela(s) iniciada(s)", kind, 3600)

    def toggle_pause(self):
        if not isinstance(self.worker, OpenProfilesWorker):
            return
        if self.worker.is_paused():
            self.worker.resume()
            self.btn_pause.setText("Pausar fila")
            self.exec_status_lbl.setText("Fila retomada pelo usuario...")
        else:
            self.worker.pause()
            self.btn_pause.setText("Retomar fila")
            self.exec_status_lbl.setText("Fila pausada (janelas ja abertas continuam ativas).")

    def cancel_queue(self):
        if isinstance(self.worker, OpenProfilesWorker):
            self.worker.cancel()
            self.exec_status_lbl.setText("Cancelando proximos perfis da fila...")

    def repeat_last(self):
        op = get_last_operation(self.db)
        if not op or not op.get("directories"):
            self.toast.show_message("Nenhuma abertura anterior registrada", "warning")
            return
        dirs = list(op.get("directories") or [])
        per_urls = dict(op.get("per_profile_urls") or {})
        fallback = list(op.get("urls") or [])
        resolved_map = {d: list(per_urls.get(d) or fallback) for d in dirs}
        plan_override = {
            "mode": op.get("mode") or BULK_MODE_GLOBAL,
            "selected_profiles": dirs,
            "global_urls": fallback,
            "per_profile_urls": resolved_map,
            "total_tabs_planned": sum(len(v) for v in resolved_map.values()),
            "missing_profiles": [d for d, u in resolved_map.items() if not u],
        }
        self._start_bulk_launch(dirs, plan_override=plan_override)

    def close_managed(self):
        if not self.launcher.launched:
            self.toast.show_message("Nenhuma janela aberta pelo gerenciador", "warning")
            return
        if self.close_worker is not None and self.close_worker.isRunning():
            return
        dirs = [item.get("directory") for item in self.launcher.managed_snapshot()]
        self.btn_close_managed.setEnabled(False)
        self.exec_status_lbl.setText(f"Fechando {len(dirs)} janela(s) gerenciada(s)...")
        worker = CloseProfilesWorker(self.launcher, dirs, parent=self)
        worker.finished_ok.connect(self._on_close_finished)
        self.close_worker = worker
        worker.start()

    def _on_close_finished(self, closed, skipped):
        self.close_worker = None
        self.btn_close_managed.setEnabled(True)
        self._render_profile_table()
        self.status_updated.emit()
        self.exec_status_lbl.setText(f"{closed} janela(s) gerenciada(s) fechada(s) · {skipped} ignorada(s)")
        self.toast.show_message(f"{closed} janela(s) fechada(s)", "success" if closed else "info")

    def _set_running_ui(self, running):
        self.btn_open_all.setEnabled(not running)
        self.btn_open_selected.setEnabled(not running)
        self.btn_repeat_last.setEnabled(not running)
        self.btn_pause.setEnabled(running)
        self.btn_pause.setText("Pausar fila")
        self.btn_cancel.setEnabled(running)
