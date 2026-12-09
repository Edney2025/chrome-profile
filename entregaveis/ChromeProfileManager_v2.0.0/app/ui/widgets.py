"""Componentes visuais reutilizados pelas telas (cartoes personalizaveis, badges e toasts)."""

import os

from PySide6.QtCore import QEasingCurve, QPropertyAnimation, Qt, QTimer, Signal
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import (
    QCheckBox,
    QFrame,
    QGraphicsOpacityEffect,
    QHBoxLayout,
    QLabel,
    QMenu,
    QPushButton,
    QVBoxLayout,
)

from ..detector import format_last_used

AVATAR_COLORS = [
    "#2F6FEB",
    "#8B5CF6",
    "#0EA5E9",
    "#10B981",
    "#F59E0B",
    "#EF4444",
    "#EC4899",
    "#14B8A6",
]

CARD_COLORS = [
    ("", "Padrao"),
    ("#2F6FEB", "Azul"),
    ("#10B981", "Esmeralda"),
    ("#8B5CF6", "Violeta"),
    ("#0EA5E9", "Ciano"),
    ("#F59E0B", "Ambar"),
    ("#EF4444", "Coral"),
    ("#EC4899", "Rosa"),
    ("#14B8A6", "Turquesa"),
]

PROFILE_ICONS = [
    ("", "Inicial do perfil"),
    ("💼", "Trabalho"),
    ("👤", "Pessoal"),
    ("⚡", "Desenvolvimento"),
    ("🛒", "E-commerce"),
    ("🏦", "Financeiro"),
    ("🎬", "Midia"),
    ("✉️", "E-mail"),
    ("🛡️", "Privado"),
    ("🚀", "Campanhas"),
    ("🌐", "Web / Geral"),
    ("⭐", "Destaque"),
    ("📁", "Projetos"),
]

PRESET_AVATARS = [
    ("🔵", "Circulo Azul"),
    ("🟢", "Circulo Verde"),
    ("🟣", "Circulo Roxo"),
    ("🟡", "Circulo Ambar"),
    ("🔴", "Circulo Vermelho"),
    ("🔷", "Diamante Ciano"),
]


class StatCard(QFrame):
    def __init__(self, title, value="0", accent="#4F8EF7", parent=None):
        super().__init__(parent)
        self.setObjectName("Card")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(16, 12, 16, 12)
        layout.setSpacing(3)

        self.value_label = QLabel(str(value))
        self.value_label.setStyleSheet(
            "font-size: 22px; font-weight: 700; color: %s;" % accent
        )
        self.title_label = QLabel(title)
        self.title_label.setObjectName("Muted")

        layout.addWidget(self.value_label)
        layout.addWidget(self.title_label)

    def set_value(self, value, subtitle=None):
        self.value_label.setText(str(value))
        if subtitle is not None:
            self.title_label.setText(str(subtitle))


class StatusBadge(QLabel):
    def __init__(self, is_open=False, is_busy=False, parent=None):
        super().__init__(parent)
        self.setObjectName("StatusBadge")
        self.setAlignment(Qt.AlignCenter)
        self.set_state(is_open, is_busy)

    def set_open(self, is_open, is_managed=False):
        self.set_state(is_open, False, is_managed=is_managed)

    def set_state(
        self,
        is_open,
        is_busy=False,
        is_managed=False,
        is_available=True,
        is_incomplete=False,
    ):
        if not is_available:
            self.setText("INDISPONIVEL")
            self.setProperty("state", "unavailable")
        elif is_open:
            self.setText("EM EXECUCAO · APP" if is_managed else "EM EXECUCAO · EXT")
            self.setProperty("state", "open")
        elif is_busy:
            self.setText("BLOQUEADO")
            self.setProperty("state", "busy")
        elif is_incomplete:
            self.setText("INCOMPLETO")
            self.setProperty("state", "incomplete")
        else:
            self.setText("FECHADO")
            self.setProperty("state", "closed")
        self.style().unpolish(self)
        self.style().polish(self)


class ProfileCard(QFrame):
    selection_changed = Signal()
    open_requested = Signal(str)
    open_with_sites_requested = Signal(str)
    close_requested = Signal(str)
    restart_requested = Signal(str)
    favorite_toggled = Signal(str, bool)
    edit_profile_requested = Signal(str)
    rename_requested = Signal(str)
    change_image_requested = Signal(str)
    add_to_group_requested = Signal(str)
    restore_default_requested = Signal(str)

    def __init__(self, profile, sites_by_id=None, parent=None, show_checkbox=True):
        super().__init__(parent)
        self.profile = profile
        self.sites_by_id = sites_by_id or {}
        self.setObjectName("ProfileCard")
        self.setMinimumHeight(134)

        accent = (profile.card_color or "").strip()
        if accent:
            self.setStyleSheet(
                "QFrame#ProfileCard { border: 1px solid %s; border-radius: 12px; }"
                "QFrame#ProfileCard:hover { border: 1px solid %s; }" % (accent, accent)
            )

        self._root_layout = QVBoxLayout(self)
        self._root_layout.setContentsMargins(14, 12, 14, 12)
        self._root_layout.setSpacing(8)

        top = QHBoxLayout()
        top.setSpacing(10)

        self.checkbox = QCheckBox()
        self.checkbox.setCursor(Qt.PointingHandCursor)
        self.checkbox.setVisible(show_checkbox)
        self.checkbox.stateChanged.connect(lambda _state: self.selection_changed.emit())

        avatar = QLabel()
        avatar.setFixedSize(42, 42)
        avatar.setAlignment(Qt.AlignCenter)
        pixmap_loaded = False
        for img_path in (profile.custom_image_path, profile.avatar_file):
            if img_path and os.path.isfile(img_path):
                pix = QPixmap(img_path)
                if not pix.isNull():
                    avatar.setPixmap(
                        pix.scaled(42, 42, Qt.KeepAspectRatioByExpanding, Qt.SmoothTransformation)
                    )
                    avatar.setStyleSheet(
                        "border-radius: 21px; border: 2px solid %s;"
                        % (accent or "#2F6FEB")
                    )
                    pixmap_loaded = True
                    break
        if not pixmap_loaded:
            color = accent or AVATAR_COLORS[
                sum(ord(char) for char in profile.directory) % len(AVATAR_COLORS)
            ]
            symbol = (profile.custom_icon or "").strip() or (profile.display_title or "?")[0].upper()
            avatar.setText(symbol)
            font_sz = "18px" if profile.custom_icon else "15px"
            avatar.setStyleSheet(
                "background-color: %s; color: #FFFFFF; border-radius: 21px;"
                "font-weight: 700; font-size: %s;" % (color, font_sz)
            )

        texts = QVBoxLayout()
        texts.setSpacing(2)
        title_text = profile.display_title
        if profile.nickname and profile.name and profile.nickname != profile.name:
            title_text = "%s (%s)" % (profile.nickname, profile.name)
        self.name_label = QLabel(title_text)
        self.name_label.setStyleSheet("font-size: 13.5px; font-weight: 600;")

        detail_parts = [profile.directory]
        if profile.account:
            detail_parts.append(profile.account)
        if profile.last_used:
            detail_parts.append("Uso: " + format_last_used(profile.last_used))
        if profile.groups:
            detail_parts.append("Grupos: " + ", ".join(profile.groups))
        if profile.default_site_id and profile.default_site_id in self.sites_by_id:
            detail_parts.append("Padrao: " + self.sites_by_id[profile.default_site_id].get("name", ""))
        if profile.is_incomplete:
            detail_parts.append("Incompleto/Temporario")

        self.dir_label = QLabel("  ·  ".join(detail_parts))
        self.dir_label.setObjectName("Muted")
        self.dir_label.setWordWrap(True)
        self.dir_label.setToolTip(profile.path)
        texts.addWidget(self.name_label)
        texts.addWidget(self.dir_label)

        self.fav_button = QPushButton("★" if profile.is_favorite else "☆")
        self.fav_button.setObjectName("GhostButton")
        self.fav_button.setFixedSize(28, 28)
        self.fav_button.setCursor(Qt.PointingHandCursor)
        self.fav_button.setToolTip("Favoritar perfil")
        if profile.is_favorite:
            self.fav_button.setStyleSheet("color: #F59E0B; border-color: #6B4F16;")
        self.fav_button.clicked.connect(
            lambda: self.favorite_toggled.emit(self.profile.directory, not self.profile.is_favorite)
        )

        self.badge = StatusBadge(False, profile.is_locked)

        top.addWidget(self.checkbox)
        top.addWidget(avatar)
        top.addLayout(texts, 1)
        top.addWidget(self.fav_button, 0, Qt.AlignTop)
        top.addWidget(self.badge, 0, Qt.AlignTop)

        bottom = QHBoxLayout()
        bottom.setSpacing(6)

        self.edit_button = QPushButton("Editar")
        self.edit_button.setObjectName("GhostButton")
        self.edit_button.setCursor(Qt.PointingHandCursor)
        self.edit_button.setToolTip("Personalizar nome, apelido, icone, imagem e cor do cartao")
        self.edit_button.clicked.connect(
            lambda: self.edit_profile_requested.emit(self.profile.directory)
        )

        self.more_button = QPushButton("Mais ▾")
        self.more_button.setObjectName("GhostButton")
        self.more_button.setCursor(Qt.PointingHandCursor)
        self._build_more_menu()

        bottom.addWidget(self.edit_button)
        bottom.addWidget(self.more_button)
        bottom.addStretch(1)

        self.restart_button = QPushButton("Reiniciar")
        self.restart_button.setObjectName("GhostButton")
        self.restart_button.setCursor(Qt.PointingHandCursor)
        self.restart_button.clicked.connect(
            lambda: self.restart_requested.emit(self.profile.directory)
        )

        self.open_button = QPushButton("Abrir")
        self.open_button.setObjectName("PrimaryButton")
        self.open_button.setCursor(Qt.PointingHandCursor)
        self.open_button.clicked.connect(
            lambda: self.open_requested.emit(self.profile.directory)
        )

        self.close_button = QPushButton("Fechar")
        self.close_button.setObjectName("GhostButton")
        self.close_button.setCursor(Qt.PointingHandCursor)
        self.close_button.clicked.connect(
            lambda: self.close_requested.emit(self.profile.directory)
        )

        bottom.addWidget(self.restart_button)
        bottom.addWidget(self.open_button)
        bottom.addWidget(self.close_button)

        self._root_layout.addLayout(top)
        self._root_layout.addLayout(bottom)

        self.is_open_state = False
        self.is_managed_state = False
        self.set_open(False, is_managed=False)

    def _build_more_menu(self):
        menu = QMenu(self)
        act_sites = menu.addAction("Abrir com sites selecionados")
        act_sites.triggered.connect(
            lambda: self.open_with_sites_requested.emit(self.profile.directory)
        )
        act_rename = menu.addAction("Renomear / Apelido rapido")
        act_rename.triggered.connect(
            lambda: self.rename_requested.emit(self.profile.directory)
        )
        act_img = menu.addAction("Trocar imagem / icone")
        act_img.triggered.connect(
            lambda: self.change_image_requested.emit(self.profile.directory)
        )
        act_group = menu.addAction("Adicionar a grupo")
        act_group.triggered.connect(
            lambda: self.add_to_group_requested.emit(self.profile.directory)
        )
        menu.addSeparator()
        act_reset = menu.addAction("Restaurar aparencia padrao")
        act_reset.triggered.connect(
            lambda: self.restore_default_requested.emit(self.profile.directory)
        )
        self.more_button.setMenu(menu)

    def set_compact(self, compact):
        if compact:
            self.setMinimumHeight(82)
            self._root_layout.setContentsMargins(10, 7, 10, 7)
            self._root_layout.setSpacing(4)
            self.dir_label.setWordWrap(False)
        else:
            self.setMinimumHeight(134)
            self._root_layout.setContentsMargins(14, 12, 14, 12)
            self._root_layout.setSpacing(8)
            self.dir_label.setWordWrap(True)

    def set_open(self, is_open, is_managed=False):
        self.is_open_state = bool(is_open)
        self.is_managed_state = bool(is_open and is_managed)
        self.badge.set_state(
            is_open,
            self.profile.is_locked and not is_open,
            is_managed=self.is_managed_state,
            is_available=bool(self.profile.is_available),
            is_incomplete=bool(self.profile.is_incomplete),
        )
        can_manage_close = self.is_open_state and self.is_managed_state
        self.close_button.setVisible(can_manage_close)
        self.close_button.setEnabled(can_manage_close)
        self.restart_button.setEnabled(can_manage_close)
        if self.is_open_state and not self.is_managed_state:
            self.close_button.setToolTip(
                "Janela aberta externamente fora do programa; nao pode ser fechada automaticamente."
            )
            self.restart_button.setToolTip("Disponivel apenas para janelas abertas pelo programa.")
        else:
            self.close_button.setToolTip("Fechar janela aberta pelo programa")
            self.restart_button.setToolTip("Reiniciar janela aberta pelo programa")

    def is_checked(self):
        return self.checkbox.isChecked()

    def set_checked(self, value):
        self.checkbox.setChecked(value)

    def matches(self, text, status_filter="all", group_filter="all"):
        if status_filter == "open" and not self.is_open_state:
            return False
        if status_filter == "closed" and self.is_open_state:
            return False
        if status_filter == "favorites" and not self.profile.is_favorite:
            return False
        if status_filter == "busy" and not (self.profile.is_locked or self.is_open_state):
            return False
        if group_filter and group_filter != "all" and group_filter not in (self.profile.groups or []):
            return False

        term = (text or "").strip().lower()
        if not term:
            return True
        haystack = "%s %s %s %s %s" % (
            self.profile.name or "",
            self.profile.nickname or "",
            self.profile.directory,
            self.profile.account or "",
            " ".join(self.profile.groups or []),
        )
        return term in haystack.lower()


class SiteChip(QPushButton):
    def __init__(self, site, parent=None):
        label = site.get("name") or site.get("url", "")
        if site.get("is_favorite"):
            label = "★ " + label
        super().__init__(label, parent)
        self.site = site
        self.setCheckable(True)
        self.setChecked(True)
        self.setCursor(Qt.PointingHandCursor)
        self.setObjectName("SiteChip")
        self.setToolTip(f"{site.get('url', '')} ({site.get('category_name', 'Geral')})")

    @property
    def site_id(self):
        return self.site.get("id")


class Toast(QLabel):
    """Aviso flutuante com aparecimento suave."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setObjectName("Toast")
        self.setAlignment(Qt.AlignCenter)
        self.setVisible(False)
        self._effect = QGraphicsOpacityEffect(self)
        self.setGraphicsEffect(self._effect)
        self._animation = QPropertyAnimation(self._effect, b"opacity", self)
        self._animation.setDuration(240)
        self._animation.setEasingCurve(QEasingCurve.OutCubic)
        self._timer = QTimer(self)
        self._timer.setSingleShot(True)
        self._timer.timeout.connect(self._hide)

    def show_message(self, text, kind="info", msec=2600):
        colors = {
            "info": "#2F6FEB",
            "success": "#15803D",
            "warning": "#B45309",
            "error": "#A82A22",
        }
        self.setStyleSheet(
            "background-color: %s; color: #FFFFFF; border-radius: 10px;"
            "padding: 10px 18px; font-weight: 600;" % colors.get(kind, colors["info"])
        )
        self.setText(text)
        self.adjustSize()
        self._reposition()
        self.raise_()
        self.setVisible(True)
        self._effect.setOpacity(0.0)
        self._animation.stop()
        self._animation.setStartValue(0.0)
        self._animation.setEndValue(1.0)
        self._animation.start()
        self._timer.start(msec)

    def _hide(self):
        self._animation.stop()
        self._animation.setStartValue(self._effect.opacity())
        self._animation.setEndValue(0.0)
        self._animation.finished.connect(self._finish_hide)
        self._animation.start()

    def _finish_hide(self):
        try:
            self._animation.finished.disconnect(self._finish_hide)
        except (RuntimeError, TypeError):
            pass
        self.setVisible(False)

    def reposition(self):
        self._reposition()

    def _reposition(self):
        parent = self.parentWidget()
        if not parent:
            return
        self.move(
            max(12, (parent.width() - self.width()) // 2),
            max(12, parent.height() - self.height() - 26),
        )