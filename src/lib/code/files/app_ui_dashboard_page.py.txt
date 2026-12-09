"""Dashboard principal: visao executiva + secao interativa MEUS PERFIS CHROME na tela inicial."""

import os

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from ..automations import list_routines
from ..database import get_db
from ..detector import format_last_used
from ..groups import list_groups
from ..monitor import system_metrics
from ..paths import detect_chrome_path
from ..sites import list_site_sets, load_sites
from .widgets import ProfileCard, StatCard


class DashboardPage(QWidget):
    open_profile_requested = Signal(str)
    open_profiles_requested = Signal(list)
    close_profile_requested = Signal(str)
    restart_profile_requested = Signal(str)
    favorite_toggled = Signal(str, bool)
    edit_profile_requested = Signal(str)
    rename_requested = Signal(str)
    change_image_requested = Signal(str)
    add_to_group_requested = Signal(str)
    restore_default_requested = Signal(str)
    open_group_requested = Signal(list, str)
    execute_routine_requested = Signal(str)
    open_site_set_requested = Signal(list)
    navigate_requested = Signal(str)
    refresh_detection_requested = Signal()
    reopen_last_requested = Signal()
    pick_chrome_requested = Signal()
    pick_user_data_requested = Signal()

    def __init__(self, config, launcher, parent=None):
        super().__init__(parent)
        self.config = config
        self.launcher = launcher
        self.db = get_db()
        self._profiles = []
        self._cards = []
        self._filter_key = "all"
        self._search_text = ""
        self._view_mode = self.config.get("profile_view_mode") or "grid"
        if self._view_mode not in ("grid", "list"):
            self._view_mode = "grid"
        self._columns = 3
        self._detect_state = "ready"
        self._detect_msg = ""
        self._build()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 18, 24, 16)
        root.setSpacing(12)

        head = QHBoxLayout()
        titles = QVBoxLayout()
        titles.setSpacing(2)
        title = QLabel("Dashboard Operacional")
        title.setObjectName("PageTitle")
        subtitle = QLabel(
            "Meus Perfis Chrome em cartoes personalizaveis, monitoramento em tempo real e acesso rapido"
        )
        subtitle.setObjectName("PageSubtitle")
        titles.addWidget(title)
        titles.addWidget(subtitle)
        head.addLayout(titles)
        head.addStretch(1)

        btn_reopen = QPushButton("Reabrir ultimos")
        btn_reopen.setObjectName("GhostButton")
        btn_reopen.setCursor(Qt.PointingHandCursor)
        btn_reopen.clicked.connect(self.reopen_last_requested.emit)

        btn_open_all = QPushButton("Abrir todos os perfis")
        btn_open_all.setObjectName("GhostButton")
        btn_open_all.setCursor(Qt.PointingHandCursor)
        btn_open_all.clicked.connect(lambda: self.navigate_requested.emit("bulk_open"))

        btn_refresh = QPushButton("Atualizar deteccao")
        btn_refresh.setObjectName("PrimaryButton")
        btn_refresh.setCursor(Qt.PointingHandCursor)
        btn_refresh.clicked.connect(self.refresh_detection_requested.emit)

        head.addWidget(btn_reopen)
        head.addWidget(btn_open_all)
        head.addWidget(btn_refresh)
        root.addLayout(head)

        # Estado visual da deteccao automatica + alerta de Chrome/User Data ausentes
        self.chrome_banner = QFrame()
        self.chrome_banner.setObjectName("WarningBanner")
        cb_layout = QHBoxLayout(self.chrome_banner)
        cb_layout.setContentsMargins(14, 10, 14, 10)
        cb_layout.setSpacing(8)
        self.chrome_banner_label = QLabel(
            "Google Chrome ou pasta User Data nao encontrados automaticamente."
        )
        self.chrome_banner_label.setWordWrap(True)
        self.chrome_banner_label.setStyleSheet("color: #FBBF24; font-weight: 600;")
        btn_pick_chrome = QPushButton("Selecionar chrome.exe")
        btn_pick_chrome.clicked.connect(self.pick_chrome_requested.emit)
        btn_pick_data = QPushButton("Selecionar pasta User Data")
        btn_pick_data.clicked.connect(self.pick_user_data_requested.emit)
        cb_layout.addWidget(self.chrome_banner_label, 1)
        cb_layout.addWidget(btn_pick_chrome)
        cb_layout.addWidget(btn_pick_data)
        self.chrome_banner.setVisible(False)
        root.addWidget(self.chrome_banner)

        # 10 indicadores reais do banco e sistema
        kpi_grid = QGridLayout()
        kpi_grid.setHorizontalSpacing(10)
        kpi_grid.setVerticalSpacing(10)
        self.kpi_total = StatCard("Perfis detectados", "0", "#4F8EF7")
        self.kpi_open = StatCard("Perfis abertos", "0", "#4ADE80")
        self.kpi_closed = StatCard("Perfis fechados", "0", "#9FB0C2")
        self.kpi_favs = StatCard("Perfis favoritos", "0", "#F59E0B")
        self.kpi_groups = StatCard("Grupos cadastrados", "0", "#A78BFA")
        self.kpi_routines = StatCard("Rotinas configuradas", "0", "#EC4899")
        self.kpi_ram = StatCard("Consumo de RAM", "--", "#22D3EE")
        self.kpi_cpu = StatCard("Consumo de CPU", "--", "#38BDF8")
        self.kpi_windows = StatCard("Processos Chrome ativos", "0", "#10B981")
        self.kpi_last = StatCard("Ultima atividade", "--", "#94A3B8")

        cards = [
            self.kpi_total,
            self.kpi_open,
            self.kpi_closed,
            self.kpi_favs,
            self.kpi_groups,
            self.kpi_routines,
            self.kpi_ram,
            self.kpi_cpu,
            self.kpi_windows,
            self.kpi_last,
        ]
        for idx, card in enumerate(cards):
            kpi_grid.addWidget(card, idx // 5, idx % 5)
        root.addLayout(kpi_grid)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        body = QWidget()
        body_layout = QVBoxLayout(body)
        body_layout.setContentsMargins(0, 4, 0, 8)
        body_layout.setSpacing(14)

        # Secao Principal: MEUS PERFIS CHROME
        profiles_panel = QFrame()
        profiles_panel.setObjectName("Card")
        pp_layout = QVBoxLayout(profiles_panel)
        pp_layout.setContentsMargins(16, 14, 16, 14)
        pp_layout.setSpacing(10)

        pp_head = QHBoxLayout()
        pp_titles = QVBoxLayout()
        pp_titles.setSpacing(2)
        pp_title = QLabel("MEUS PERFIS CHROME")
        pp_title.setObjectName("SectionTitle")
        self.detect_state_label = QLabel("Pronto para deteccao automatica")
        self.detect_state_label.setObjectName("Muted")
        pp_titles.addWidget(pp_title)
        pp_titles.addWidget(self.detect_state_label)
        pp_head.addLayout(pp_titles)
        pp_head.addStretch(1)

        self.filter_buttons = {}
        for key, lbl in (
            ("all", "Todos"),
            ("open", "Abertos"),
            ("closed", "Fechados"),
            ("favorites", "Favoritos"),
            ("busy", "Bloqueados"),
        ):
            fb = QPushButton(lbl)
            fb.setObjectName("GhostButton")
            fb.setCheckable(True)
            fb.setChecked(key == "all")
            fb.setCursor(Qt.PointingHandCursor)
            fb.clicked.connect(lambda _=False, k=key: self._set_filter(k))
            self.filter_buttons[key] = fb
            pp_head.addWidget(fb)

        self.view_mode_btn = QPushButton(
            "Grade (cartoes)" if self._view_mode == "list" else "Lista compacta"
        )
        self.view_mode_btn.setObjectName("GhostButton")
        self.view_mode_btn.setCursor(Qt.PointingHandCursor)
        self.view_mode_btn.clicked.connect(self.toggle_view_mode)
        pp_head.addWidget(self.view_mode_btn)

        btn_manage_all = QPushButton("Abrir todos os perfis")
        btn_manage_all.setObjectName("PrimaryButton")
        btn_manage_all.setCursor(Qt.PointingHandCursor)
        btn_manage_all.clicked.connect(lambda: self.navigate_requested.emit("bulk_open"))
        pp_head.addWidget(btn_manage_all)

        pp_layout.addLayout(pp_head)

        self.cards_empty_label = QLabel(
            "Nenhum perfil detectado ainda. Clique em 'Atualizar deteccao' ou configure a pasta User Data."
        )
        self.cards_empty_label.setObjectName("Muted")
        self.cards_empty_label.setWordWrap(True)
        self.cards_empty_label.setVisible(False)
        pp_layout.addWidget(self.cards_empty_label)

        self.cards_grid = QGridLayout()
        self.cards_grid.setHorizontalSpacing(10)
        self.cards_grid.setVerticalSpacing(10)
        pp_layout.addLayout(self.cards_grid)
        body_layout.addWidget(profiles_panel)

        # Secao Secundaria: Painel Operacional (6 cards)
        self.body_grid = QGridLayout()
        self.body_grid.setContentsMargins(0, 0, 0, 0)
        self.body_grid.setHorizontalSpacing(12)
        self.body_grid.setVerticalSpacing(12)

        self.recent_box = self._make_section_card(
            "Perfis utilizados recentemente", "Ver todos", lambda: self.navigate_requested.emit("profiles")
        )
        self.fav_box = self._make_section_card(
            "Perfis favoritos", "Abrir favoritos", lambda: self.navigate_requested.emit("favorites")
        )
        self.groups_box = self._make_section_card(
            "Grupos de perfis", "Gerenciar grupos", lambda: self.navigate_requested.emit("groups")
        )
        self.shortcuts_box = self._make_section_card(
            "Atalhos para abrir varios perfis", "Rotinas e conjuntos", lambda: self.navigate_requested.emit("routines")
        )
        self.locks_box = self._make_section_card(
            "Alertas de perfis bloqueados / externos", "Monitoramento", lambda: self.navigate_requested.emit("monitor")
        )
        self.history_box = self._make_section_card(
            "Historico das ultimas operacoes", "Ver historico", lambda: self.navigate_requested.emit("history")
        )

        self.body_grid.addWidget(self.recent_box["frame"], 0, 0)
        self.body_grid.addWidget(self.fav_box["frame"], 0, 1)
        self.body_grid.addWidget(self.groups_box["frame"], 1, 0)
        self.body_grid.addWidget(self.shortcuts_box["frame"], 1, 1)
        self.body_grid.addWidget(self.locks_box["frame"], 2, 0)
        self.body_grid.addWidget(self.history_box["frame"], 2, 1)
        body_layout.addLayout(self.body_grid)

        scroll.setWidget(body)
        root.addWidget(scroll, 1)

    def _make_section_card(self, title, action_label, action_cb):
        frame = QFrame()
        frame.setObjectName("Card")
        outer = QVBoxLayout(frame)
        outer.setContentsMargins(14, 12, 14, 12)
        outer.setSpacing(8)

        head = QHBoxLayout()
        lbl = QLabel(title)
        lbl.setObjectName("SectionTitle")
        btn = QPushButton(action_label)
        btn.setObjectName("GhostButton")
        btn.setCursor(Qt.PointingHandCursor)
        btn.clicked.connect(action_cb)
        head.addWidget(lbl)
        head.addStretch(1)
        head.addWidget(btn)
        outer.addLayout(head)

        content = QVBoxLayout()
        content.setSpacing(6)
        outer.addLayout(content)
        outer.addStretch(1)
        return {"frame": frame, "content": content}

    @staticmethod
    def _clear_layout(layout):
        while layout.count():
            item = layout.takeAt(0)
            widget = item.widget()
            if widget is not None:
                widget.deleteLater()

    def set_detection_state(self, state, message=""):
        self._detect_state = state
        self._detect_msg = message
        if state == "detecting":
            self.detect_state_label.setText(message or "Detectando perfis do Google Chrome...")
        elif state == "error":
            self.detect_state_label.setText(message or "Erro de leitura nos perfis do Chrome")
        elif state == "empty":
            self.detect_state_label.setText(message or "Nenhum perfil encontrado")
        else:
            self.detect_state_label.setText(
                message or f"{len(self._profiles)} perfil(is) encontrados em modo somente leitura"
            )

    def set_search_text(self, text):
        self._search_text = text or ""
        self._apply_card_filter()

    def _set_filter(self, key):
        self._filter_key = key
        for k, btn in self.filter_buttons.items():
            btn.setChecked(k == key)
        self._apply_card_filter()

    def toggle_view_mode(self):
        self._view_mode = "list" if self._view_mode == "grid" else "grid"
        self.view_mode_btn.setText(
            "Grade (cartoes)" if self._view_mode == "list" else "Lista compacta"
        )
        self.config.set("profile_view_mode", self._view_mode)
        self.config.save()
        self.db.set_preference("profile_view_mode", self._view_mode)
        self._apply_card_filter()

    def _render_profile_cards(self):
        for card in self._cards:
            card.setParent(None)
            card.deleteLater()
        self._cards = []
        while self.cards_grid.count():
            self.cards_grid.takeAt(0)

        sites_by_id = {s["id"]: s for s in load_sites(db=self.db)}
        open_dirs = self.launcher.open_directories()

        for profile in self._profiles:
            card = ProfileCard(profile, sites_by_id=sites_by_id, show_checkbox=False)
            is_open = profile.directory.lower() in open_dirs
            card.set_open(is_open, is_managed=self.launcher.is_managed(profile.directory))
            card.open_requested.connect(self.open_profile_requested.emit)
            card.open_with_sites_requested.connect(self.open_profile_requested.emit)
            card.close_requested.connect(self.close_profile_requested.emit)
            card.restart_requested.connect(self.restart_profile_requested.emit)
            card.favorite_toggled.connect(self.favorite_toggled.emit)
            card.edit_profile_requested.connect(self.edit_profile_requested.emit)
            card.rename_requested.connect(self.rename_requested.emit)
            card.change_image_requested.connect(self.change_image_requested.emit)
            card.add_to_group_requested.connect(self.add_to_group_requested.emit)
            card.restore_default_requested.connect(self.restore_default_requested.emit)
            self._cards.append(card)

        self._apply_card_filter()

    def _apply_card_filter(self):
        while self.cards_grid.count():
            self.cards_grid.takeAt(0)

        visible = []
        compact = self._view_mode == "list"
        for card in self._cards:
            card.set_compact(compact)
            matches = card.matches(self._search_text, status_filter=self._filter_key)
            card.setVisible(matches)
            if matches:
                visible.append(card)

        if not visible:
            self.cards_empty_label.setVisible(True)
            if self._detect_state == "error":
                self.cards_empty_label.setText(self._detect_msg or "Erro de leitura dos perfis.")
            elif self._profiles:
                self.cards_empty_label.setText("Nenhum perfil corresponde ao filtro atual.")
            else:
                self.cards_empty_label.setText(
                    "Nenhum perfil detectado ainda. Clique em 'Atualizar deteccao' ou selecione a pasta User Data."
                )
        else:
            self.cards_empty_label.setVisible(False)
            cols = 1 if compact else self._columns
            for index, card in enumerate(visible):
                self.cards_grid.addWidget(card, index // cols, index % cols)

    def refresh(self, profiles=None):
        if profiles is not None:
            self._profiles = list(profiles)
        profiles = self._profiles

        chrome_cfg = (self.config.get("chrome_path") or "").strip() or detect_chrome_path()
        udd = (self.config.get("user_data_dir") or "").strip()
        chrome_ok = bool(chrome_cfg and os.path.isfile(chrome_cfg))
        udd_ok = bool(udd and os.path.isdir(udd))
        if not chrome_ok or not udd_ok:
            reasons = []
            if not chrome_ok:
                reasons.append("Executavel chrome.exe nao encontrado")
            if not udd_ok:
                reasons.append("Pasta User Data do Chrome nao encontrada")
            self.chrome_banner_label.setText(
                " · ".join(reasons) + ". Selecione manualmente para habilitar a deteccao."
            )
            self.chrome_banner.setVisible(True)
        else:
            self.chrome_banner.setVisible(False)

        open_dirs = self.launcher.open_directories()
        open_count = sum(1 for p in profiles if p.directory.lower() in open_dirs)
        total_count = len(profiles)
        closed_count = max(0, total_count - open_count)
        fav_profiles = [p for p in profiles if p.is_favorite]
        groups = list_groups(self.db)
        routines = list_routines(self.db)
        ops = self.db.list_operation_history(limit=6)

        m = system_metrics(
            self.launcher,
            ram_alert_mb=self.config.get("ram_alert_mb") or 4096,
            cpu_alert_percent=self.config.get("cpu_alert_percent") or 85,
        )

        self.kpi_total.set_value(total_count)
        self.kpi_open.set_value(open_count)
        self.kpi_closed.set_value(closed_count)
        self.kpi_favs.set_value(len(fav_profiles))
        self.kpi_groups.set_value(len(groups))
        self.kpi_routines.set_value(len(routines))
        if m["psutil_available"]:
            self.kpi_ram.set_value(
                f"{m['chrome_ram_mb']} MB" if m["chrome_ram_mb"] else f"{m['ram_percent']}%",
                f"RAM (Chrome {m['chrome_ram_mb']} MB · Sys {m['ram_percent']}%)",
            )
            self.kpi_cpu.set_value(
                f"{m['cpu_percent']}%",
                f"CPU (Chrome: {m['chrome_cpu_percent']}%)",
            )
        else:
            self.kpi_ram.set_value("--", "RAM (psutil indisponivel)")
            self.kpi_cpu.set_value("--", "CPU (psutil indisponivel)")
        self.kpi_windows.set_value(
            m["chrome_processes"],
            f"Processos ({m['windows_managed']} app / {m['windows_external']} ext)",
        )
        if ops:
            last_op = ops[0]
            self.kpi_last.set_value(
                last_op.get("operation_type") or "--",
                f"Ultima: {last_op.get('status', '')}",
            )
        else:
            self.kpi_last.set_value("Pronto", "Ultima atividade")

        if profiles and self._detect_state != "detecting":
            self.set_detection_state("ready", f"{len(profiles)} perfis encontrados · somente leitura")

        self._render_profile_cards()

        # 1. Perfis recentes
        self._clear_layout(self.recent_box["content"])
        recent = sorted(
            profiles,
            key=lambda p: (p.last_used is None, -(p.last_used.timestamp() if p.last_used else 0)),
        )[:5]
        if not recent:
            lbl = QLabel("Nenhum perfil detectado ainda. Clique em 'Atualizar deteccao'.")
            lbl.setObjectName("Muted")
            self.recent_box["content"].addWidget(lbl)
        else:
            for p in recent:
                row_w = QWidget()
                rl = QHBoxLayout(row_w)
                rl.setContentsMargins(0, 2, 0, 2)
                rl.setSpacing(8)
                icon_txt = (p.custom_icon or "").strip() or (p.display_title or "?")[0].upper()
                badge_lbl = QLabel(icon_txt)
                badge_lbl.setFixedSize(26, 26)
                badge_lbl.setAlignment(Qt.AlignCenter)
                badge_lbl.setStyleSheet(
                    "background-color: %s; color: #FFFFFF; border-radius: 13px; font-weight: 700;"
                    % (p.card_color or "#2F6FEB")
                )
                txt = QLabel(f"{p.display_title} ({p.directory})")
                meta = QLabel(format_last_used(p.last_used))
                meta.setObjectName("Muted")
                btn = QPushButton("Abrir")
                btn.setObjectName("GhostButton")
                btn.clicked.connect(lambda _=False, d=p.directory: self.open_profile_requested.emit(d))
                rl.addWidget(badge_lbl)
                rl.addWidget(txt, 1)
                rl.addWidget(meta)
                rl.addWidget(btn)
                self.recent_box["content"].addWidget(row_w)

        # 2. Favoritos
        self._clear_layout(self.fav_box["content"])
        if not fav_profiles:
            lbl = QLabel("Marque perfis com ★ para acesso rapido no Dashboard.")
            lbl.setObjectName("Muted")
            self.fav_box["content"].addWidget(lbl)
        else:
            for p in fav_profiles[:5]:
                row_w = QWidget()
                rl = QHBoxLayout(row_w)
                rl.setContentsMargins(0, 2, 0, 2)
                txt = QLabel(f"★ {p.display_title} ({p.directory})")
                btn = QPushButton("Abrir")
                btn.setObjectName("PrimaryButton")
                btn.clicked.connect(lambda _=False, d=p.directory: self.open_profile_requested.emit(d))
                rl.addWidget(txt, 1)
                rl.addWidget(btn)
                self.fav_box["content"].addWidget(row_w)
            if len(fav_profiles) > 1:
                fav_dirs = [p.directory for p in fav_profiles]
                btn_all_fav = QPushButton(f"Abrir todos os {len(fav_dirs)} favoritos")
                btn_all_fav.setObjectName("GhostButton")
                btn_all_fav.clicked.connect(
                    lambda _=False, dirs=fav_dirs: self.open_profiles_requested.emit(dirs)
                )
                self.fav_box["content"].addWidget(btn_all_fav)

        # 3. Grupos
        self._clear_layout(self.groups_box["content"])
        if not groups:
            lbl = QLabel("Nenhum grupo cadastrado ainda.")
            lbl.setObjectName("Muted")
            self.groups_box["content"].addWidget(lbl)
        else:
            for g in groups[:5]:
                row_w = QWidget()
                rl = QHBoxLayout(row_w)
                rl.setContentsMargins(0, 2, 0, 2)
                dirs = g.get("member_directories") or []
                txt = QLabel(f"{g['name']} · {len(dirs)} perfil(is)")
                btn = QPushButton("Abrir grupo")
                btn.setObjectName("GhostButton")
                btn.setEnabled(bool(dirs))
                btn.clicked.connect(
                    lambda _=False, d=dirs, n=g["name"]: self.open_group_requested.emit(d, n)
                )
                rl.addWidget(txt, 1)
                rl.addWidget(btn)
                self.groups_box["content"].addWidget(row_w)

        # 4. Atalhos multiplos (Rotinas e Conjuntos de sites)
        self._clear_layout(self.shortcuts_box["content"])
        sets = list_site_sets(self.db)
        if not routines and not sets:
            lbl = QLabel("Salve rotinas ou conjuntos de sites para disparar varios perfis em 1 clique.")
            lbl.setObjectName("Muted")
            lbl.setWordWrap(True)
            self.shortcuts_box["content"].addWidget(lbl)
        else:
            for r in routines[:3]:
                row_w = QWidget()
                rl = QHBoxLayout(row_w)
                rl.setContentsMargins(0, 2, 0, 2)
                rl.addWidget(QLabel(f"Rotina: {r['name']} ({len(r['profile_dirs'])} perfis)"), 1)
                btn = QPushButton("Executar")
                btn.setObjectName("PrimaryButton")
                btn.clicked.connect(lambda _=False, rid=r["id"]: self.execute_routine_requested.emit(rid))
                rl.addWidget(btn)
                self.shortcuts_box["content"].addWidget(row_w)
            for ss in sets[:3]:
                row_w = QWidget()
                rl = QHBoxLayout(row_w)
                rl.setContentsMargins(0, 2, 0, 2)
                rl.addWidget(QLabel(f"Conjunto: {ss['name']} ({len(ss['site_ids'])} sites)"), 1)
                btn = QPushButton("Usar conjunto")
                btn.setObjectName("GhostButton")
                btn.clicked.connect(
                    lambda _=False, sids=ss["site_ids"]: self.open_site_set_requested.emit(sids)
                )
                rl.addWidget(btn)
                self.shortcuts_box["content"].addWidget(row_w)

        # 5. Alertas de perfis bloqueados / ocupados
        self._clear_layout(self.locks_box["content"])
        locked_profiles = [
            p for p in profiles if p.is_locked or p.directory.lower() in open_dirs or p.is_incomplete
        ]
        if not locked_profiles:
            lbl = QLabel("Nenhum perfil bloqueado ou ocupado no momento.")
            lbl.setObjectName("Muted")
            self.locks_box["content"].addWidget(lbl)
        else:
            for p in locked_profiles[:6]:
                origin = (
                    "Incompleto/Temporario"
                    if p.is_incomplete
                    else ("Gerenciado pelo app" if self.launcher.is_managed(p.directory) else "Lockfile / Chrome externo")
                )
                lbl = QLabel(f"• {p.display_title} ({p.directory}) — {origin}")
                lbl.setStyleSheet("color: #FBBF24;" if not self.launcher.is_managed(p.directory) else "color: #4ADE80;")
                self.locks_box["content"].addWidget(lbl)

        # 6. Historico das ultimas operacoes
        self._clear_layout(self.history_box["content"])
        if not ops:
            lbl = QLabel("Nenhuma operacao registrada ate o momento.")
            lbl.setObjectName("Muted")
            self.history_box["content"].addWidget(lbl)
        else:
            for op in ops:
                ts = (op.get("created_at") or "")[:19].replace("T", " ")
                lbl = QLabel(
                    f"[{op['operation_type']}] {op['target_summary']} · {op['status']} ({ts})"
                )
                lbl.setObjectName("Muted")
                self.history_box["content"].addWidget(lbl)

    def resizeEvent(self, event):
        super().resizeEvent(event)
        w = self.width()
        cols = 1 if w < 820 else (2 if w < 1180 else 3)
        if cols != self._columns:
            self._columns = cols
            self._apply_card_filter()
