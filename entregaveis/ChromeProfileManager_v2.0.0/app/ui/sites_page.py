"""Tela de sites: cadastro ilimitado, categorias, favoritos e conjuntos de sites."""

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPushButton,
    QScrollArea,
    QTabWidget,
    QVBoxLayout,
    QWidget,
)

from ..database import get_db
from ..logger import get_logger
from ..sites import (
    SiteError,
    add_category,
    add_site,
    delete_category,
    delete_site,
    delete_site_set,
    list_categories,
    list_site_sets,
    load_sites,
    save_site_set,
    toggle_site_favorite,
    update_site,
)
from .widgets import Toast

log = get_logger("sites_page")


class SiteRow(QFrame):
    edit_requested = Signal(dict)
    delete_requested = Signal(dict)
    favorite_requested = Signal(dict)
    quick_open_requested = Signal(dict)

    def __init__(self, site, parent=None):
        super().__init__(parent)
        self.site = site
        self.setObjectName("Card")

        layout = QHBoxLayout(self)
        layout.setContentsMargins(14, 10, 14, 10)
        layout.setSpacing(10)

        fav_btn = QPushButton("★" if site.get("is_favorite") else "☆")
        fav_btn.setObjectName("GhostButton")
        fav_btn.setFixedSize(30, 30)
        fav_btn.setCursor(Qt.PointingHandCursor)
        if site.get("is_favorite"):
            fav_btn.setStyleSheet("color: #F59E0B; border-color: #4A3A18;")
        fav_btn.clicked.connect(lambda: self.favorite_requested.emit(self.site))

        texts = QVBoxLayout()
        texts.setSpacing(2)
        name = QLabel(f"{site.get('name') or 'Sem nome'}  ·  [{site.get('category_name', 'Geral')}]")
        name.setStyleSheet("font-size: 13px; font-weight: 600; color: #F2F7FF;")
        url = QLabel(site.get("url", ""))
        url.setObjectName("Muted")
        texts.addWidget(name)
        texts.addWidget(url)

        open_now = QPushButton("Abrir")
        open_now.setObjectName("PrimaryButton")
        open_now.setCursor(Qt.PointingHandCursor)
        open_now.setToolTip("Abrir este site imediatamente nos perfis selecionados")
        open_now.clicked.connect(lambda: self.quick_open_requested.emit(self.site))

        edit = QPushButton("Editar")
        edit.setObjectName("GhostButton")
        edit.setCursor(Qt.PointingHandCursor)
        edit.clicked.connect(lambda: self.edit_requested.emit(self.site))

        remove = QPushButton("Excluir")
        remove.setObjectName("DangerButton")
        remove.setCursor(Qt.PointingHandCursor)
        remove.clicked.connect(lambda: self.delete_requested.emit(self.site))

        layout.addWidget(fav_btn)
        layout.addLayout(texts, 1)
        layout.addWidget(open_now)
        layout.addWidget(edit)
        layout.addWidget(remove)


class SitesPage(QWidget):
    sites_changed = Signal()
    open_site_set_requested = Signal(list)
    quick_open_site_requested = Signal(dict)

    def __init__(self, parent=None):
        super().__init__(parent)
        self.db = get_db()
        self.editing_id = None
        self.set_checkboxes = []
        self._build()
        self.reload()
        self.toast = Toast(self)

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 16)
        root.setSpacing(12)

        title = QLabel("Sites, Categorias e Conjuntos")
        title.setObjectName("PageTitle")
        subtitle = QLabel("Cadastro ilimitado com validacao estrita de URLs, favoritos e abertura em 1 clique")
        subtitle.setObjectName("PageSubtitle")
        root.addWidget(title)
        root.addWidget(subtitle)

        self.tabs = QTabWidget()
        self.tabs.addTab(self._build_sites_tab(), "Sites")
        self.tabs.addTab(self._build_categories_tab(), "Categorias")
        self.tabs.addTab(self._build_sets_tab(), "Conjuntos de Sites")
        root.addWidget(self.tabs, 1)

    def _build_sites_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        form = QFrame()
        form.setObjectName("Card")
        form_layout = QVBoxLayout(form)
        form_layout.setContentsMargins(14, 12, 14, 12)
        form_layout.setSpacing(8)

        self.name_input = QLineEdit()
        self.name_input.setPlaceholderText("Nome do site (ex: YouTube)")

        self.url_input = QLineEdit()
        self.url_input.setPlaceholderText("https://www.exemplo.com")
        self.url_input.returnPressed.connect(self.submit)

        self.cat_combo = QComboBox()
        self.fav_check = QCheckBox("Favorito")

        self.save_button = QPushButton("Adicionar site")
        self.save_button.setObjectName("PrimaryButton")
        self.save_button.setCursor(Qt.PointingHandCursor)
        self.save_button.clicked.connect(self.submit)

        self.cancel_button = QPushButton("Cancelar")
        self.cancel_button.setObjectName("GhostButton")
        self.cancel_button.setCursor(Qt.PointingHandCursor)
        self.cancel_button.clicked.connect(self.reset_form)
        self.cancel_button.setVisible(False)

        row = QHBoxLayout()
        row.setSpacing(8)
        row.addWidget(self.name_input, 1)
        row.addWidget(self.url_input, 2)
        row.addWidget(self.cat_combo)
        row.addWidget(self.fav_check)
        row.addWidget(self.save_button)
        row.addWidget(self.cancel_button)
        form_layout.addLayout(row)

        self.error_label = QLabel("")
        self.error_label.setStyleSheet("color: #F87171; font-size: 11px;")
        self.error_label.setVisible(False)
        form_layout.addWidget(self.error_label)
        layout.addWidget(form)

        filter_row = QHBoxLayout()
        self.filter_cat = QComboBox()
        self.filter_cat.currentIndexChanged.connect(self.reload_sites_only)
        self.filter_fav = QCheckBox("Somente favoritos")
        self.filter_fav.stateChanged.connect(self.reload_sites_only)
        filter_row.addWidget(QLabel("Filtrar categoria:"))
        filter_row.addWidget(self.filter_cat)
        filter_row.addWidget(self.filter_fav)
        filter_row.addStretch(1)
        layout.addLayout(filter_row)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.list_layout = QVBoxLayout(container)
        self.list_layout.setContentsMargins(0, 0, 0, 0)
        self.list_layout.setSpacing(8)
        scroll.setWidget(container)
        layout.addWidget(scroll, 1)
        return tab

    def _build_categories_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        row = QHBoxLayout()
        self.new_cat_input = QLineEdit()
        self.new_cat_input.setPlaceholderText("Nome da nova categoria (ex: Clientes, Ads)")
        add_btn = QPushButton("Criar categoria")
        add_btn.setObjectName("PrimaryButton")
        add_btn.clicked.connect(self.create_category)
        row.addWidget(self.new_cat_input, 1)
        row.addWidget(add_btn)
        layout.addLayout(row)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.cats_layout = QVBoxLayout(container)
        self.cats_layout.setSpacing(8)
        scroll.setWidget(container)
        layout.addWidget(scroll, 1)
        return tab

    def _build_sets_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        form = QFrame()
        form.setObjectName("Card")
        fl = QVBoxLayout(form)
        fl.setContentsMargins(14, 12, 14, 12)
        fl.setSpacing(8)

        top = QHBoxLayout()
        self.set_name_input = QLineEdit()
        self.set_name_input.setPlaceholderText("Nome do conjunto (ex: Trabalho Matinal)")
        save_set_btn = QPushButton("Salvar conjunto")
        save_set_btn.setObjectName("PrimaryButton")
        save_set_btn.clicked.connect(self.create_site_set)
        top.addWidget(self.set_name_input, 1)
        top.addWidget(save_set_btn)
        fl.addLayout(top)

        set_sites_scroll = QScrollArea()
        set_sites_scroll.setWidgetResizable(True)
        set_sites_scroll.setMaximumHeight(130)
        set_sites_box = QWidget()
        self.set_sites_grid = QGridLayout(set_sites_box)
        self.set_sites_grid.setContentsMargins(0, 0, 0, 0)
        self.set_sites_grid.setSpacing(6)
        set_sites_scroll.setWidget(set_sites_box)
        fl.addWidget(set_sites_scroll)
        layout.addWidget(form)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.sets_layout = QVBoxLayout(container)
        self.sets_layout.setSpacing(8)
        scroll.setWidget(container)
        layout.addWidget(scroll, 1)
        return tab

    def reload(self):
        cats = list_categories(self.db)
        self.cat_combo.clear()
        self.filter_cat.blockSignals(True)
        self.filter_cat.clear()
        self.filter_cat.addItem("Todas", "all")
        for c in cats:
            self.cat_combo.addItem(c["name"], c["id"])
            self.filter_cat.addItem(c["name"], c["id"])
        self.filter_cat.blockSignals(False)

        self.reload_sites_only()
        self._reload_categories_list(cats)
        self._reload_sets_list()

    def reload_sites_only(self):
        while self.list_layout.count():
            item = self.list_layout.takeAt(0)
            w = item.widget()
            if w is not None:
                w.deleteLater()

        sites = load_sites(
            category_id=self.filter_cat.currentData(),
            favorites_only=self.filter_fav.isChecked(),
            db=self.db,
        )
        for site in sites:
            row = SiteRow(site)
            row.edit_requested.connect(self.start_edit)
            row.delete_requested.connect(self.remove_site)
            row.favorite_requested.connect(self.toggle_fav)
            row.quick_open_requested.connect(self.quick_open_site_requested.emit)
            self.list_layout.addWidget(row)
        self.list_layout.addStretch(1)

    def _reload_categories_list(self, cats):
        while self.cats_layout.count():
            w = self.cats_layout.takeAt(0).widget()
            if w:
                w.deleteLater()
        for cat in cats:
            card = QFrame()
            card.setObjectName("Card")
            row = QHBoxLayout(card)
            row.addWidget(QLabel(cat["name"]))
            row.addStretch(1)
            if cat["id"] != "cat_geral":
                del_btn = QPushButton("Excluir")
                del_btn.setObjectName("DangerButton")
                del_btn.clicked.connect(lambda _=False, cid=cat["id"]: self.remove_category(cid))
                row.addWidget(del_btn)
            self.cats_layout.addWidget(card)
        self.cats_layout.addStretch(1)

    def _reload_sets_list(self):
        while self.set_sites_grid.count():
            w = self.set_sites_grid.takeAt(0).widget()
            if w:
                w.deleteLater()
        self.set_checkboxes = []
        all_sites = load_sites(db=self.db)
        for idx, s in enumerate(all_sites):
            cb = QCheckBox(s["name"])
            cb.setProperty("site_id", s["id"])
            self.set_sites_grid.addWidget(cb, idx // 4, idx % 4)
            self.set_checkboxes.append(cb)

        while self.sets_layout.count():
            w = self.sets_layout.takeAt(0).widget()
            if w:
                w.deleteLater()
        for ss in list_site_sets(self.db):
            card = QFrame()
            card.setObjectName("Card")
            row = QHBoxLayout(card)
            row.addWidget(QLabel(f"{ss['name']} ({len(ss['site_ids'])} sites)"))
            row.addStretch(1)
            open_btn = QPushButton("Abrir nos perfis selecionados")
            open_btn.setObjectName("PrimaryButton")
            open_btn.clicked.connect(lambda _=False, ids=ss["site_ids"]: self.open_site_set_requested.emit(ids))
            del_btn = QPushButton("Excluir")
            del_btn.setObjectName("DangerButton")
            del_btn.clicked.connect(lambda _=False, sid=ss["id"]: self.remove_site_set(sid))
            row.addWidget(open_btn)
            row.addWidget(del_btn)
            self.sets_layout.addWidget(card)
        self.sets_layout.addStretch(1)

    def submit(self):
        try:
            cat_id = self.cat_combo.currentData() or "cat_geral"
            fav = self.fav_check.isChecked()
            if self.editing_id:
                update_site(self.editing_id, self.name_input.text(), self.url_input.text(), category_id=cat_id, is_favorite=fav, db=self.db)
                message = "Site atualizado"
            else:
                add_site(self.name_input.text(), self.url_input.text(), category_id=cat_id, is_favorite=fav, db=self.db)
                message = "Site adicionado"
        except SiteError as exc:
            self.error_label.setText(str(exc))
            self.error_label.setVisible(True)
            return

        self.reset_form()
        self.reload()
        self.sites_changed.emit()
        self.toast.show_message(message, "success")

    def toggle_fav(self, site):
        toggle_site_favorite(site["id"], db=self.db)
        self.reload()
        self.sites_changed.emit()

    def start_edit(self, site):
        self.editing_id = site.get("id")
        self.name_input.setText(site.get("name", ""))
        self.url_input.setText(site.get("url", ""))
        idx = self.cat_combo.findData(site.get("category_id"))
        if idx >= 0:
            self.cat_combo.setCurrentIndex(idx)
        self.fav_check.setChecked(bool(site.get("is_favorite")))
        self.save_button.setText("Salvar alteracoes")
        self.cancel_button.setVisible(True)
        self.name_input.setFocus()

    def remove_site(self, site):
        answer = QMessageBox.question(
            self,
            "Excluir site",
            "Remover %s da lista?" % (site.get("name") or site.get("url")),
            QMessageBox.Yes | QMessageBox.No,
            QMessageBox.No,
        )
        if answer != QMessageBox.Yes:
            return
        delete_site(site.get("id"), db=self.db)
        if self.editing_id == site.get("id"):
            self.reset_form()
        self.reload()
        self.sites_changed.emit()
        self.toast.show_message("Site removido", "success")

    def create_category(self):
        try:
            add_category(self.new_cat_input.text(), db=self.db)
            self.new_cat_input.clear()
            self.reload()
            self.sites_changed.emit()
            self.toast.show_message("Categoria criada", "success")
        except SiteError as exc:
            self.toast.show_message(str(exc), "error")

    def remove_category(self, cat_id):
        delete_category(cat_id, db=self.db)
        self.reload()
        self.sites_changed.emit()

    def create_site_set(self):
        ids = [cb.property("site_id") for cb in self.set_checkboxes if cb.isChecked()]
        try:
            save_site_set(self.set_name_input.text(), ids, db=self.db)
            self.set_name_input.clear()
            self.reload()
            self.sites_changed.emit()
            self.toast.show_message("Conjunto salvo", "success")
        except SiteError as exc:
            self.toast.show_message(str(exc), "error")

    def remove_site_set(self, set_id):
        delete_site_set(set_id, db=self.db)
        self.reload()
        self.sites_changed.emit()

    def reset_form(self):
        self.editing_id = None
        self.name_input.clear()
        self.url_input.clear()
        self.fav_check.setChecked(False)
        self.save_button.setText("Adicionar site")
        self.cancel_button.setVisible(False)
        self.error_label.setVisible(False)