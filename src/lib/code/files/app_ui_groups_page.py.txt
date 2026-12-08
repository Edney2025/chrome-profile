"""Tela de grupos personalizados de perfis com abertura direta e auto-inicializacao."""

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from ..database import get_db
from ..detector import ProfileError, detect_profiles
from ..groups import GroupError, create_group, delete_group, list_groups, update_group
from .widgets import Toast


class GroupsPage(QWidget):
    groups_changed = Signal()
    open_group_requested = Signal(list, str)

    def __init__(self, config, parent=None):
        super().__init__(parent)
        self.config = config
        self.db = get_db()
        self.editing_id = None
        self.member_checks = []
        self._build()
        self.reload()
        self.toast = Toast(self)

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 16)
        root.setSpacing(12)

        title = QLabel("Grupos de Perfis")
        title.setObjectName("PageTitle")
        subtitle = QLabel("Organize perfis em grupos, abra com 1 clique ou defina inicializacao automatica")
        subtitle.setObjectName("PageSubtitle")
        root.addWidget(title)
        root.addWidget(subtitle)

        form = QFrame()
        form.setObjectName("Card")
        fl = QVBoxLayout(form)
        fl.setContentsMargins(14, 12, 14, 12)
        fl.setSpacing(8)

        row = QHBoxLayout()
        self.name_input = QLineEdit()
        self.name_input.setPlaceholderText("Nome do grupo (ex: Contas Principais, Equipe Ads)")
        self.desc_input = QLineEdit()
        self.desc_input.setPlaceholderText("Descricao opcional")
        self.auto_check = QCheckBox("Abrir automaticamente ao iniciar o app")
        self.save_btn = QPushButton("Criar grupo")
        self.save_btn.setObjectName("PrimaryButton")
        self.save_btn.clicked.connect(self.submit)
        self.cancel_btn = QPushButton("Cancelar")
        self.cancel_btn.setObjectName("GhostButton")
        self.cancel_btn.setVisible(False)
        self.cancel_btn.clicked.connect(self.reset_form)

        row.addWidget(self.name_input, 1)
        row.addWidget(self.desc_input, 1)
        row.addWidget(self.auto_check)
        row.addWidget(self.save_btn)
        row.addWidget(self.cancel_btn)
        fl.addLayout(row)

        fl.addWidget(QLabel("Perfis pertencentes a este grupo:"))
        members_wrap = QWidget()
        self.members_grid = QGridLayout(members_wrap)
        self.members_grid.setContentsMargins(0, 0, 0, 0)
        members_scroll = QScrollArea()
        members_scroll.setWidgetResizable(True)
        members_scroll.setMaximumHeight(120)
        members_scroll.setWidget(members_wrap)
        fl.addWidget(members_scroll)
        root.addWidget(form)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.list_layout = QVBoxLayout(container)
        self.list_layout.setSpacing(8)
        scroll.setWidget(container)
        root.addWidget(scroll, 1)

    def reload(self):
        while self.members_grid.count():
            w = self.members_grid.takeAt(0).widget()
            if w:
                w.deleteLater()
        self.member_checks = []

        try:
            profiles = detect_profiles(self.config.get("user_data_dir"), db=self.db)
        except ProfileError:
            profiles = []

        for idx, p in enumerate(profiles):
            cb = QCheckBox(f"{p.display_title} ({p.directory})")
            cb.setProperty("directory", p.directory)
            self.members_grid.addWidget(cb, idx // 3, idx % 3)
            self.member_checks.append(cb)

        while self.list_layout.count():
            w = self.list_layout.takeAt(0).widget()
            if w:
                w.deleteLater()

        for g in list_groups(self.db):
            card = QFrame()
            card.setObjectName("Card")
            row = QHBoxLayout(card)
            row.setContentsMargins(14, 10, 14, 10)

            info = QVBoxLayout()
            badge = " · [Auto-inicio]" if g["auto_launch_on_start"] else ""
            lbl = QLabel(f"{g['name']} ({len(g['member_directories'])} perfis){badge}")
            lbl.setStyleSheet("font-size: 13.5px; font-weight: 600; color: #F2F7FF;")
            sub = QLabel(
                (g.get("description") or "Sem descricao")
                + "  ·  "
                + (", ".join(g["member_directories"]) or "Sem membros")
            )
            sub.setObjectName("Muted")
            info.addWidget(lbl)
            info.addWidget(sub)

            open_btn = QPushButton("Abrir grupo")
            open_btn.setObjectName("PrimaryButton")
            open_btn.clicked.connect(
                lambda _=False, dirs=g["member_directories"], name=g["name"]: self.open_group_requested.emit(dirs, name)
            )

            edit_btn = QPushButton("Editar")
            edit_btn.setObjectName("GhostButton")
            edit_btn.clicked.connect(lambda _=False, grp=g: self.start_edit(grp))

            del_btn = QPushButton("Excluir")
            del_btn.setObjectName("DangerButton")
            del_btn.clicked.connect(lambda _=False, grp=g: self.remove_group(grp))

            row.addLayout(info, 1)
            row.addWidget(open_btn)
            row.addWidget(edit_btn)
            row.addWidget(del_btn)
            self.list_layout.addWidget(card)
        self.list_layout.addStretch(1)

    def submit(self):
        dirs = [cb.property("directory") for cb in self.member_checks if cb.isChecked()]
        try:
            if self.editing_id:
                update_group(
                    self.editing_id,
                    self.name_input.text(),
                    description=self.desc_input.text(),
                    auto_launch_on_start=self.auto_check.isChecked(),
                    member_directories=dirs,
                    db=self.db,
                )
                msg = "Grupo atualizado"
            else:
                create_group(
                    self.name_input.text(),
                    description=self.desc_input.text(),
                    auto_launch_on_start=self.auto_check.isChecked(),
                    member_directories=dirs,
                    db=self.db,
                )
                msg = "Grupo criado"
        except GroupError as exc:
            self.toast.show_message(str(exc), "error")
            return

        self.reset_form()
        self.reload()
        self.groups_changed.emit()
        self.toast.show_message(msg, "success")

    def start_edit(self, group):
        self.editing_id = group["id"]
        self.name_input.setText(group["name"])
        self.desc_input.setText(group.get("description") or "")
        self.auto_check.setChecked(bool(group.get("auto_launch_on_start")))
        members = set(group.get("member_directories") or [])
        for cb in self.member_checks:
            cb.setChecked(cb.property("directory") in members)
        self.save_btn.setText("Salvar grupo")
        self.cancel_btn.setVisible(True)

    def remove_group(self, group):
        ans = QMessageBox.question(
            self, "Excluir grupo", f"Excluir grupo '{group['name']}'?", QMessageBox.Yes | QMessageBox.No, QMessageBox.No
        )
        if ans != QMessageBox.Yes:
            return
        delete_group(group["id"], db=self.db)
        self.reload()
        self.groups_changed.emit()
        self.toast.show_message("Grupo removido", "success")

    def reset_form(self):
        self.editing_id = None
        self.name_input.clear()
        self.desc_input.clear()
        self.auto_check.setChecked(False)
        for cb in self.member_checks:
            cb.setChecked(False)
        self.save_btn.setText("Criar grupo")
        self.cancel_btn.setVisible(False)
