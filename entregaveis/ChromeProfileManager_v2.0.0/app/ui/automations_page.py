"""Tela de automacoes: rotinas, sessoes, agendamentos no Windows e historico de operacoes."""

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QScrollArea,
    QTabWidget,
    QVBoxLayout,
    QWidget,
)

from ..automations import (
    AutomationError,
    create_schedule,
    delete_routine,
    delete_schedule,
    get_routine_execution_plan,
    list_routines,
    list_schedules,
    save_routine,
    toggle_schedule,
)
from ..database import get_db
from ..detector import ProfileError, detect_profiles
from ..groups import list_groups
from ..sites import list_site_sets, load_sites
from .widgets import Toast


class AutomationsPage(QWidget):
    execute_routine_requested = Signal(dict)

    def __init__(self, config, parent=None):
        super().__init__(parent)
        self.config = config
        self.db = get_db()
        self.profile_checks = []
        self.site_checks = []
        self._build()
        self.reload()
        self.toast = Toast(self)

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 16)
        root.setSpacing(12)

        title = QLabel("Automacoes, Agendamentos e Historico")
        title.setObjectName("PageTitle")
        subtitle = QLabel(
            "Crie rotinas, agende horarios no Windows (funciona com o programa fechado) e consulte o historico"
        )
        subtitle.setObjectName("PageSubtitle")
        root.addWidget(title)
        root.addWidget(subtitle)

        self.tabs = QTabWidget()
        self.tabs.addTab(self._build_routines_tab(), "Rotinas e Sessoes")
        self.tabs.addTab(self._build_schedules_tab(), "Agendamentos")
        self.tabs.addTab(self._build_history_tab(), "Historico de Operacoes")
        root.addWidget(self.tabs, 1)

    def _build_routines_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        form = QFrame()
        form.setObjectName("Card")
        fl = QVBoxLayout(form)
        fl.setContentsMargins(14, 12, 14, 12)
        fl.setSpacing(8)

        row1 = QHBoxLayout()
        self.routine_name = QLineEdit()
        self.routine_name.setPlaceholderText("Nome da rotina ou sessao (ex: Manha Equipe)")
        self.routine_group = QComboBox()
        self.routine_set = QComboBox()
        self.routine_mode = QComboBox()
        self.routine_mode.addItem("Sequencial", "sequential")
        self.routine_mode.addItem("Paralelo", "parallel")
        save_btn = QPushButton("Salvar rotina")
        save_btn.setObjectName("PrimaryButton")
        save_btn.clicked.connect(self.create_routine)

        row1.addWidget(self.routine_name, 2)
        row1.addWidget(self.routine_group, 1)
        row1.addWidget(self.routine_set, 1)
        row1.addWidget(self.routine_mode)
        row1.addWidget(save_btn)
        fl.addLayout(row1)

        fl.addWidget(QLabel("Perfis avulsos (opcional se escolher grupo):"))
        prof_scroll = QScrollArea()
        prof_scroll.setWidgetResizable(True)
        prof_scroll.setMaximumHeight(110)
        prof_box = QWidget()
        self.profiles_grid = QGridLayout(prof_box)
        self.profiles_grid.setContentsMargins(0, 0, 0, 0)
        prof_scroll.setWidget(prof_box)
        fl.addWidget(prof_scroll)

        fl.addWidget(QLabel("Sites avulsos (opcional se escolher conjunto):"))
        site_scroll = QScrollArea()
        site_scroll.setWidgetResizable(True)
        site_scroll.setMaximumHeight(110)
        site_box = QWidget()
        self.sites_grid = QGridLayout(site_box)
        self.sites_grid.setContentsMargins(0, 0, 0, 0)
        site_scroll.setWidget(site_box)
        fl.addWidget(site_scroll)
        layout.addWidget(form)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.routines_layout = QVBoxLayout(container)
        self.routines_layout.setSpacing(8)
        scroll.setWidget(container)
        layout.addWidget(scroll, 1)
        return tab

    def _build_schedules_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        form = QFrame()
        form.setObjectName("Card")
        fl = QVBoxLayout(form)
        fl.setContentsMargins(14, 12, 14, 12)
        fl.setSpacing(8)

        row = QHBoxLayout()
        self.sched_name = QLineEdit()
        self.sched_name.setPlaceholderText("Nome do agendamento (ex: Abertura 08h)")
        self.sched_routine = QComboBox()
        self.sched_type = QComboBox()
        self.sched_type.addItem("Diario", "daily")
        self.sched_type.addItem("Semanal", "weekly")
        self.sched_type.addItem("Ao iniciar Windows", "startup")
        self.sched_type.addItem("Uma vez hoje", "once")
        self.sched_time = QLineEdit("09:00")
        self.sched_time.setFixedWidth(75)
        self.sched_days = QLineEdit("mon,tue,wed,thu,fri")
        self.sched_days.setPlaceholderText("mon,tue,wed,thu,fri")

        add_btn = QPushButton("Criar agendamento")
        add_btn.setObjectName("PrimaryButton")
        add_btn.clicked.connect(self.add_schedule)

        row.addWidget(self.sched_name, 2)
        row.addWidget(self.sched_routine, 1)
        row.addWidget(self.sched_type)
        row.addWidget(QLabel("Hora:"))
        row.addWidget(self.sched_time)
        row.addWidget(self.sched_days, 1)
        row.addWidget(add_btn)
        fl.addLayout(row)

        hint = QLabel(
            "Os agendamentos criam tarefas no Agendador de Tarefas do Windows (schtasks) e executam a rotina mesmo com a interface fechada."
        )
        hint.setObjectName("Muted")
        fl.addWidget(hint)
        layout.addWidget(form)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.schedules_layout = QVBoxLayout(container)
        self.schedules_layout.setSpacing(8)
        scroll.setWidget(container)
        layout.addWidget(scroll, 1)
        return tab

    def _build_history_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        head = QHBoxLayout()
        refresh_btn = QPushButton("Atualizar historico")
        refresh_btn.clicked.connect(self.reload_history)
        head.addWidget(QLabel("Operacoes registradas no banco local e sincronizaveis"))
        head.addStretch(1)
        head.addWidget(refresh_btn)
        layout.addLayout(head)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.history_layout = QVBoxLayout(container)
        self.history_layout.setSpacing(6)
        scroll.setWidget(container)
        layout.addWidget(scroll, 1)
        return tab

    def reload(self):
        self.routine_group.clear()
        self.routine_group.addItem("Sem grupo (usar perfis)", None)
        for g in list_groups(self.db):
            self.routine_group.addItem(f"Grupo: {g['name']}", g["id"])

        self.routine_set.clear()
        self.routine_set.addItem("Sem conjunto (usar sites)", None)
        for ss in list_site_sets(self.db):
            self.routine_set.addItem(f"Conjunto: {ss['name']}", ss["id"])

        for grid, lst in ((self.profiles_grid, self.profile_checks), (self.sites_grid, self.site_checks)):
            while grid.count():
                w = grid.takeAt(0).widget()
                if w:
                    w.deleteLater()
            lst.clear()

        try:
            profiles = detect_profiles(self.config.get("user_data_dir"), db=self.db)
        except ProfileError:
            profiles = []
        for idx, p in enumerate(profiles):
            cb = QCheckBox(p.display_title)
            cb.setProperty("val", p.directory)
            self.profiles_grid.addWidget(cb, idx // 4, idx % 4)
            self.profile_checks.append(cb)

        for idx, s in enumerate(load_sites(db=self.db)):
            cb = QCheckBox(s["name"])
            cb.setProperty("val", s["id"])
            self.sites_grid.addWidget(cb, idx // 4, idx % 4)
            self.site_checks.append(cb)

        self._reload_routines_list()
        self._reload_schedules_list()
        self.reload_history()

    def _reload_routines_list(self):
        self.sched_routine.clear()
        while self.routines_layout.count():
            w = self.routines_layout.takeAt(0).widget()
            if w:
                w.deleteLater()

        for r in list_routines(self.db):
            self.sched_routine.addItem(r["name"], r["id"])
            card = QFrame()
            card.setObjectName("Card")
            row = QHBoxLayout(card)
            row.setContentsMargins(14, 10, 14, 10)
            info = QVBoxLayout()
            lbl = QLabel(f"{r['name']}  ·  [{r['open_mode']}]")
            lbl.setStyleSheet("font-size: 13px; font-weight: 600; color: #F2F7FF;")
            sub = QLabel(
                f"Perfis: {len(r['profile_dirs'])} · Grupo: {'Sim' if r.get('group_id') else 'Nao'} · "
                f"Sites: {len(r['site_ids'])}"
            )
            sub.setObjectName("Muted")
            info.addWidget(lbl)
            info.addWidget(sub)

            run_btn = QPushButton("Executar agora")
            run_btn.setObjectName("PrimaryButton")
            run_btn.clicked.connect(lambda _=False, rid=r["id"]: self.run_routine_now(rid))

            del_btn = QPushButton("Excluir")
            del_btn.setObjectName("DangerButton")
            del_btn.clicked.connect(lambda _=False, rid=r["id"]: self.remove_routine(rid))

            row.addLayout(info, 1)
            row.addWidget(run_btn)
            row.addWidget(del_btn)
            self.routines_layout.addWidget(card)
        self.routines_layout.addStretch(1)

    def _reload_schedules_list(self):
        while self.schedules_layout.count():
            w = self.schedules_layout.takeAt(0).widget()
            if w:
                w.deleteLater()

        for s in list_schedules(self.db):
            card = QFrame()
            card.setObjectName("Card")
            row = QHBoxLayout(card)
            row.setContentsMargins(14, 10, 14, 10)
            info = QVBoxLayout()
            state = "Ativo" if s["is_enabled"] else "Pausado"
            lbl = QLabel(f"{s['name']} · [{state}]")
            lbl.setStyleSheet("font-size: 13px; font-weight: 600; color: #F2F7FF;")
            sub = QLabel(
                f"Rotina: {s.get('routine_name') or s['routine_id']} · Tipo: {s['schedule_type']} · "
                f"Hora: {s['run_time']} · Tarefa Windows: {s['windows_task_name']}"
            )
            sub.setObjectName("Muted")
            info.addWidget(lbl)
            info.addWidget(sub)

            toggle_btn = QPushButton("Desativar" if s["is_enabled"] else "Ativar")
            toggle_btn.setObjectName("GhostButton")
            toggle_btn.clicked.connect(
                lambda _=False, sid=s["id"], en=not s["is_enabled"]: self.toggle_sched(sid, en)
            )
            del_btn = QPushButton("Excluir")
            del_btn.setObjectName("DangerButton")
            del_btn.clicked.connect(lambda _=False, sid=s["id"]: self.remove_schedule(sid))

            row.addLayout(info, 1)
            row.addWidget(toggle_btn)
            row.addWidget(del_btn)
            self.schedules_layout.addWidget(card)
        self.schedules_layout.addStretch(1)

    def reload_history(self):
        while self.history_layout.count():
            w = self.history_layout.takeAt(0).widget()
            if w:
                w.deleteLater()
        for item in self.db.list_operation_history(limit=80):
            card = QFrame()
            card.setObjectName("Card")
            row = QHBoxLayout(card)
            row.setContentsMargins(12, 8, 12, 8)
            lbl = QLabel(
                f"[{item['operation_type']}] {item['target_summary']} · Status: {item['status']} · "
                f"Abertos: {item['opened_count']} · Fechados: {item['closed_count']} · Falhas: {item['failed_count']}"
            )
            ts = QLabel(item["created_at"][:19].replace("T", " "))
            ts.setObjectName("Muted")
            row.addWidget(lbl, 1)
            row.addWidget(ts)
            self.history_layout.addWidget(card)
        self.history_layout.addStretch(1)

    def create_routine(self):
        dirs = [c.property("val") for c in self.profile_checks if c.isChecked()]
        sids = [c.property("val") for c in self.site_checks if c.isChecked()]
        try:
            save_routine(
                name=self.routine_name.text(),
                profile_dirs=dirs,
                group_id=self.routine_group.currentData(),
                site_ids=sids,
                site_set_id=self.routine_set.currentData(),
                open_mode=self.routine_mode.currentData(),
                delay_ms=self.config.get("open_delay_ms") or 700,
                db=self.db,
            )
            self.routine_name.clear()
            self._reload_routines_list()
            self.toast.show_message("Rotina salva com sucesso", "success")
        except AutomationError as exc:
            self.toast.show_message(str(exc), "error")

    def run_routine_now(self, routine_id):
        try:
            plan = get_routine_execution_plan(routine_id, self.db)
            self.execute_routine_requested.emit(plan)
        except AutomationError as exc:
            self.toast.show_message(str(exc), "error")

    def remove_routine(self, routine_id):
        delete_routine(routine_id, self.db)
        self._reload_routines_list()
        self._reload_schedules_list()
        self.toast.show_message("Rotina removida", "success")

    def add_schedule(self):
        rid = self.sched_routine.currentData()
        if not rid:
            self.toast.show_message("Crie uma rotina antes de agendar", "warning")
            return
        try:
            saved = create_schedule(
                routine_id=rid,
                name=self.sched_name.text(),
                schedule_type=self.sched_type.currentData(),
                run_time=self.sched_time.text().strip(),
                days_of_week=self.sched_days.text().strip(),
                db=self.db,
            )
            self.sched_name.clear()
            self._reload_schedules_list()
            self.toast.show_message(saved.get("system_message", "Agendamento criado"), "success", 3600)
        except AutomationError as exc:
            self.toast.show_message(str(exc), "error")

    def toggle_sched(self, sched_id, enabled):
        toggle_schedule(sched_id, enabled, self.db)
        self._reload_schedules_list()

    def remove_schedule(self, sched_id):
        delete_schedule(sched_id, self.db)
        self._reload_schedules_list()
