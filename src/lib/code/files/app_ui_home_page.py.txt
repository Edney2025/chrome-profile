"""Tela de perfis: deteccao automatica, personalizacao de cartoes, favoritos, grupos, conjuntos e acoes."""

import os
import shutil
import uuid

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QFileDialog,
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
from ..detector import ProfileError, validate_avatar_image
from ..groups import list_groups, set_group_members
from ..launcher import LauncherError
from ..logger import get_logger
from ..monitor import system_metrics
from ..paths import custom_avatars_dir, detect_chrome_path
from ..sites import (
    list_categories,
    list_site_sets,
    load_last_site_selection,
    load_sites,
    save_last_site_selection,
)
from .widgets import (
    CARD_COLORS,
    PRESET_AVATARS,
    PROFILE_ICONS,
    ProfileCard,
    SiteChip,
    StatCard,
    Toast,
)
from .workers import CloseProfilesWorker, OpenProfilesWorker, ProfileDetectWorker

log = get_logger("home")

STATUS_TEXT = {
    "opened": "aberto",
    "already_open": "ja estava aberto",
    "locked": "bloqueado (lockfile)",
    "failed": "falhou",
    "cancelled": "cancelado",
}


class EditProfileDialog(QDialog):
    def __init__(self, profile, sites, groups, parent=None):
        super().__init__(parent)
        self.profile = profile
        self.setWindowTitle(f"Personalizar perfil — {profile.directory}")
        self.resize(520, 520)
        self.selected_image_path = profile.custom_image_path or ""
        self.selected_color = profile.card_color or ""
        self.reset_requested = False

        layout = QVBoxLayout(self)
        layout.setSpacing(10)

        info_lbl = QLabel(
            f"Nome original no Chrome: {profile.name}  ·  Diretorio: {profile.directory}"
        )
        info_lbl.setObjectName("Muted")
        info_lbl.setWordWrap(True)
        layout.addWidget(info_lbl)

        layout.addWidget(QLabel("Apelido personalizado (nao altera o Chrome):"))
        self.nick_input = QLineEdit(profile.nickname or "")
        self.nick_input.setPlaceholderText("Ex: Conta Principal, Loja 01, Campanha Ads...")
        layout.addWidget(self.nick_input)

        # Icone ou avatar predefinido
        layout.addWidget(QLabel("Icone ou avatar predefinido do cartao:"))
        self.icon_combo = QComboBox()
        for sym, desc in PROFILE_ICONS:
            label = f"{sym}  {desc}" if sym else desc
            self.icon_combo.addItem(label, sym)
        for sym, desc in PRESET_AVATARS:
            self.icon_combo.addItem(f"{sym}  {desc}", sym)
        icon_idx = self.icon_combo.findData(profile.custom_icon or "")
        if icon_idx >= 0:
            self.icon_combo.setCurrentIndex(icon_idx)
        layout.addWidget(self.icon_combo)

        # Imagem personalizada do computador
        layout.addWidget(QLabel("Imagem personalizada (copiada apenas para a pasta do gerenciador):"))
        img_row = QHBoxLayout()
        self.image_label = QLabel(
            os.path.basename(self.selected_image_path) if self.selected_image_path else "Nenhuma imagem enviada"
        )
        self.image_label.setObjectName("Muted")
        btn_pick_img = QPushButton("Escolher imagem do computador...")
        btn_pick_img.clicked.connect(self._pick_image)
        btn_clear_img = QPushButton("Remover imagem")
        btn_clear_img.setObjectName("GhostButton")
        btn_clear_img.clicked.connect(self._clear_image)
        img_row.addWidget(self.image_label, 1)
        img_row.addWidget(btn_pick_img)
        img_row.addWidget(btn_clear_img)
        layout.addLayout(img_row)

        # Cor do cartao
        layout.addWidget(QLabel("Cor de destaque do cartao:"))
        self.color_combo = QComboBox()
        for hex_val, name in CARD_COLORS:
            self.color_combo.addItem(f"{name} ({hex_val or 'Padrao'})", hex_val)
        c_idx = self.color_combo.findData(profile.card_color or "")
        if c_idx >= 0:
            self.color_combo.setCurrentIndex(c_idx)
        layout.addWidget(self.color_combo)

        # Site padrao
        layout.addWidget(QLabel("Site padrao deste perfil:"))
        self.site_combo = QComboBox()
        self.site_combo.addItem("Usar selecao geral de sites", "")
        for s in sites:
            self.site_combo.addItem(f"{s['name']} ({s['url']})", s["id"])
        idx = self.site_combo.findData(profile.default_site_id or "")
        if idx >= 0:
            self.site_combo.setCurrentIndex(idx)
        layout.addWidget(self.site_combo)

        # Grupos
        layout.addWidget(QLabel("Grupos deste perfil:"))
        self.group_checks = []
        if not groups:
            no_grp = QLabel("Nenhum grupo criado ainda. Crie grupos na aba Grupos.")
            no_grp.setObjectName("Muted")
            layout.addWidget(no_grp)
        else:
            grp_scroll = QScrollArea()
            grp_scroll.setWidgetResizable(True)
            grp_scroll.setMaximumHeight(95)
            grp_box = QWidget()
            gl = QGridLayout(grp_box)
            gl.setContentsMargins(0, 0, 0, 0)
            current_groups = set(profile.groups or [])
            for idx_g, grp in enumerate(groups):
                cb = QCheckBox(grp["name"])
                cb.setChecked(grp["name"] in current_groups)
                cb.setProperty("group", grp)
                gl.addWidget(cb, idx_g // 2, idx_g % 2)
                self.group_checks.append(cb)
            grp_scroll.setWidget(grp_box)
            layout.addWidget(grp_scroll)

        bottom = QHBoxLayout()
        btn_reset = QPushButton("Restaurar aparencia padrao")
        btn_reset.setObjectName("GhostButton")
        btn_reset.clicked.connect(self._on_reset_default)

        buttons = QDialogButtonBox(QDialogButtonBox.Save | QDialogButtonBox.Cancel)
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        bottom.addWidget(btn_reset)
        bottom.addStretch(1)
        bottom.addWidget(buttons)
        layout.addLayout(bottom)

    def _pick_image(self):
        path, _ = QFileDialog.getOpenFileName(
            self,
            "Escolher imagem para o perfil",
            "",
            "Imagens suportadas (*.png *.jpg *.jpeg *.webp)",
        )
        if not path:
            return
        try:
            self.selected_image_path = _copy_custom_avatar(self.profile.directory, path)
            self.image_label.setText(os.path.basename(self.selected_image_path))
        except ProfileError as exc:
            QMessageBox.warning(self, "Imagem invalida", str(exc))

    def _clear_image(self):
        self.selected_image_path = ""
        self.image_label.setText("Nenhuma imagem enviada")

    def _on_reset_default(self):
        self.reset_requested = True
        self.accept()


def _copy_custom_avatar(directory, src_path, max_mb=5):
    """Valida e copia imagem escolhida pelo usuario exclusivamente para a pasta de avatares do app."""
    validate_avatar_image(src_path, max_mb=max_mb)
    dest_dir = custom_avatars_dir()
    ext = os.path.splitext(src_path)[1].lower() or ".png"
    safe_name = "".join(ch if ch.isalnum() else "_" for ch in directory)
    target = os.path.join(dest_dir, f"{safe_name}_{uuid.uuid4().hex[:8]}{ext}")
    shutil.copy2(src_path, target)
    return target


class HomePage(QWidget):
    manage_sites_requested = Signal()
    manage_groups_requested = Signal()
    status_updated = Signal()
    profiles_refreshed = Signal(list)
    detect_state_changed = Signal(str, str)
    pick_chrome_requested = Signal()
    pick_user_data_requested = Signal()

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
        self.detect_worker = None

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
        title = QLabel("Perfis do Google Chrome")
        title.setObjectName("PageTitle")
        subtitle = QLabel(
            "Deteccao automatica, cartoes personalizaveis, favoritos, grupos e fechamento restrito ao app"
        )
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

        # Banner de caminho do Chrome ausente
        self.missing_banner = QFrame()
        self.missing_banner.setObjectName("WarningBanner")
        mb = QHBoxLayout(self.missing_banner)
        mb.setContentsMargins(14, 10, 14, 10)
        self.missing_banner_lbl = QLabel(
            "Google Chrome ou pasta User Data nao encontrados. Selecione os caminhos manualmente."
        )
        self.missing_banner_lbl.setWordWrap(True)
        self.missing_banner_lbl.setStyleSheet("color: #FBBF24; font-weight: 600;")
        btn_chrome = QPushButton("Selecionar chrome.exe")
        btn_chrome.clicked.connect(self.pick_chrome_requested.emit)
        btn_udd = QPushButton("Selecionar User Data")
        btn_udd.clicked.connect(self.pick_user_data_requested.emit)
        mb.addWidget(self.missing_banner_lbl, 1)
        mb.addWidget(btn_chrome)
        mb.addWidget(btn_udd)
        self.missing_banner.setVisible(False)
        root.addWidget(self.missing_banner)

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

        self.open_button = QPushButton("ABRIR PERFIS SELECIONADOS")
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

    def set_search_text(self, text):
        self.search.setText(text or "")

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
        if self.detect_worker is not None and self.detect_worker.isRunning():
            return
        self.status_label.setText("Detectando perfis do Google Chrome...")
        self.detect_state_changed.emit("detecting", "Detectando perfis do Google Chrome...")
        self.refresh_button.setEnabled(False)

        worker = ProfileDetectWorker(
            self.config.get("user_data_dir"),
            extra_dirs=self.config.get("extra_user_data_dirs") or [],
            parent=self,
        )
        worker.progress.connect(self._on_detect_progress)
        worker.profiles_ready.connect(self._on_detect_ready)
        worker.detection_failed.connect(self._on_detect_failed)
        self.detect_worker = worker
        worker.start()

    def _on_detect_progress(self, _cur, _total, msg):
        self.status_label.setText(msg)
        self.detect_state_changed.emit("detecting", msg)

    def _on_detect_ready(self, profiles):
        self.detect_worker = None
        self.refresh_button.setEnabled(True)
        chrome_exe = (self.config.get("chrome_path") or "").strip() or detect_chrome_path()
        chrome_missing = not (chrome_exe and os.path.isfile(chrome_exe))
        self.profiles = list(profiles)
        self.launcher.set_profile_user_data_dirs(self.profiles)
        self.missing_banner.setVisible(chrome_missing)
        if chrome_missing:
            self.missing_banner_lbl.setText(
                "Perfis encontrados, mas chrome.exe nao foi localizado automaticamente. Selecione chrome.exe para abrir perfis."
            )
        self.reload_groups_filter()
        self._render_cards()
        self.refresh_status()
        self.stat_total.set_value(len(self.profiles))
        self.stat_favs.set_value(len([p for p in self.profiles if p.is_favorite]))
        msg = "%d perfis encontrados" % len(self.profiles)
        self.status_label.setText(msg)
        self.detect_state_changed.emit("ready", msg)
        self.toast.show_message(msg, "success")
        self.profiles_refreshed.emit(list(self.profiles))

    def _on_detect_failed(self, err_msg):
        self.detect_worker = None
        self.refresh_button.setEnabled(True)
        log.error("Falha na deteccao: %s", err_msg)
        self.profiles = []
        self.missing_banner.setVisible(True)
        self.missing_banner_lbl.setText(err_msg)
        self._render_cards()
        self.status_label.setText(err_msg)
        state = "empty" if "Nenhum perfil" in err_msg else "error"
        self.detect_state_changed.emit(state, err_msg)
        self.toast.show_message(err_msg, "error", 4200)
        self.profiles_refreshed.emit([])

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
            card.open_with_sites_requested.connect(self.open_single)
            card.close_requested.connect(self.close_single)
            card.restart_requested.connect(self.restart_single)
            card.favorite_toggled.connect(self.toggle_favorite)
            card.edit_profile_requested.connect(self.edit_profile_metadata)
            card.rename_requested.connect(self.rename_profile_quick)
            card.change_image_requested.connect(self.change_profile_image_quick)
            card.add_to_group_requested.connect(self.add_profile_to_group_quick)
            card.restore_default_requested.connect(self.restore_profile_default)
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
        selected_cat = self.cat_filter.currentData() or "all"
        self.cat_filter.blockSignals(True)
        self.cat_filter.clear()
        self.cat_filter.addItem("Todas", "all")
        for cat in list_categories(self.db):
            self.cat_filter.addItem(cat["name"], cat["id"])
        cat_idx = self.cat_filter.findData(selected_cat)
        self.cat_filter.setCurrentIndex(cat_idx if cat_idx >= 0 else 0)
        self.cat_filter.blockSignals(False)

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

        udd_map = {p.directory: p.user_data_dir for p in self.profiles if p.user_data_dir}
        worker = OpenProfilesWorker(
            self.launcher,
            directories,
            urls,
            per_profile_urls=per_profile_urls,
            user_data_dirs=udd_map,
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
        groups = list_groups(self.db)
        dlg = EditProfileDialog(prof, self.sites, groups, self)
        if dlg.exec() != QDialog.Accepted:
            return
        if dlg.reset_requested:
            self.db.reset_profile_customization(directory, display_name=prof.name)
            self.refresh_profiles()
            self.toast.show_message("Aparencia padrao restaurada", "success")
            return

        self.db.set_profile_customization(
            directory,
            nickname=dlg.nick_input.text(),
            custom_icon=dlg.icon_combo.currentData() or "",
            custom_image_path=dlg.selected_image_path or "",
            card_color=dlg.color_combo.currentData() or "",
            display_name=prof.name,
        )
        self.db.set_profile_default_site(directory, dlg.site_combo.currentData(), display_name=prof.name)

        # Atualiza associacao aos grupos
        for cb in dlg.group_checks:
            grp = cb.property("group")
            members = list(grp.get("member_directories") or [])
            lower_members = {m.lower() for m in members}
            if cb.isChecked() and directory.lower() not in lower_members:
                members.append(directory)
                set_group_members(grp["id"], members, db=self.db)
            elif not cb.isChecked() and directory.lower() in lower_members:
                members = [m for m in members if m.lower() != directory.lower()]
                set_group_members(grp["id"], members, db=self.db)

        self.refresh_profiles()
        self.toast.show_message("Personalizacao salva com sucesso", "success")

    def rename_profile_quick(self, directory):
        prof = next((p for p in self.profiles if p.directory == directory), None)
        if not prof:
            return
        nick, ok = QInputDialog.getText(
            self,
            f"Renomear cartao ({directory})",
            "Novo apelido (deixe vazio para usar o nome do Chrome):",
            text=prof.nickname or prof.name,
        )
        if not ok:
            return
        self.db.set_profile_nickname(directory, nick, display_name=prof.name)
        self.refresh_profiles()
        self.toast.show_message("Apelido atualizado", "success")

    def change_profile_image_quick(self, directory):
        prof = next((p for p in self.profiles if p.directory == directory), None)
        if not prof:
            return
        path, _ = QFileDialog.getOpenFileName(
            self,
            f"Escolher imagem para {directory}",
            "",
            "Imagens suportadas (*.png *.jpg *.jpeg *.webp)",
        )
        if not path:
            return
        try:
            copied = _copy_custom_avatar(
                directory, path, max_mb=int(self.config.get("custom_avatar_max_mb") or 5)
            )
        except ProfileError as exc:
            self.toast.show_message(str(exc), "error", 4000)
            return
        self.db.set_profile_customization(
            directory,
            custom_image_path=copied,
            display_name=prof.name,
        )
        self.refresh_profiles()
        self.toast.show_message("Imagem personalizada aplicada", "success")

    def add_profile_to_group_quick(self, directory):
        groups = list_groups(self.db)
        if not groups:
            self.toast.show_message("Crie um grupo na aba Grupos primeiro", "warning")
            self.manage_groups_requested.emit()
            return
        names = [g["name"] for g in groups]
        chosen, ok = QInputDialog.getItem(
            self,
            f"Adicionar {directory} a um grupo",
            "Escolha o grupo:",
            names,
            0,
            False,
        )
        if not ok or not chosen:
            return
        grp = next((g for g in groups if g["name"] == chosen), None)
        if grp:
            members = list(grp.get("member_directories") or [])
            if directory.lower() not in {m.lower() for m in members}:
                members.append(directory)
                set_group_members(grp["id"], members, db=self.db)
            self.refresh_profiles()
            self.toast.show_message(f"Perfil adicionado ao grupo '{chosen}'", "success")

    def restore_profile_default(self, directory):
        prof = next((p for p in self.profiles if p.directory == directory), None)
        self.db.reset_profile_customization(directory, display_name=prof.name if prof else directory)
        self.refresh_profiles()
        self.toast.show_message("Aparencia padrao restaurada", "info")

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
            is_managed = self.launcher.is_managed(card.profile.directory)
            card.set_open(is_open, is_managed=is_managed)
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