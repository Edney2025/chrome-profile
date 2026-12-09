"""Tela de monitoramento em tempo real: RAM, CPU, consumo por processo Chrome e alertas."""

from PySide6.QtCore import Qt, QTimer
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QProgressBar,
    QPushButton,
    QScrollArea,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from ..database import get_db
from ..detector import ProfileError, detect_profiles
from ..monitor import chrome_process_details, system_metrics
from .widgets import StatCard


class MonitorPage(QWidget):
    def __init__(self, config, launcher, parent=None):
        super().__init__(parent)
        self.config = config
        self.launcher = launcher
        self.db = get_db()
        self._build()

        self.timer = QTimer(self)
        self.timer.timeout.connect(self.refresh)
        self.timer.start(3000)
        self.refresh()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 16)
        root.setSpacing(12)

        head = QHBoxLayout()
        titles = QVBoxLayout()
        title = QLabel("Monitoramento e Seguranca")
        title.setObjectName("PageTitle")
        subtitle = QLabel(
            "Uso real de RAM, CPU, processos individuais do Chrome, janelas gerenciadas vs externas e locks"
        )
        subtitle.setObjectName("PageSubtitle")
        titles.addWidget(title)
        titles.addWidget(subtitle)
        head.addLayout(titles)
        head.addStretch(1)

        refresh_btn = QPushButton("Atualizar agora")
        refresh_btn.setCursor(Qt.PointingHandCursor)
        refresh_btn.clicked.connect(self.refresh)
        head.addWidget(refresh_btn)
        root.addLayout(head)

        self.alert_banner = QLabel("Sistema estavel.")
        self.alert_banner.setObjectName("Card")
        self.alert_banner.setStyleSheet("padding: 12px; border-radius: 10px; font-weight: 600;")
        root.addWidget(self.alert_banner)

        stats = QHBoxLayout()
        stats.setSpacing(10)
        self.card_ram = StatCard("RAM em uso", "0%", "#2F6FEB")
        self.card_cpu = StatCard("CPU global", "0%", "#22D3EE")
        self.card_chrome_ram = StatCard("RAM do Chrome", "0 MB", "#A78BFA")
        self.card_windows = StatCard("Janelas Chrome", "0", "#4ADE80")
        stats.addWidget(self.card_ram)
        stats.addWidget(self.card_cpu)
        stats.addWidget(self.card_chrome_ram)
        stats.addWidget(self.card_windows)
        root.addLayout(stats)

        bars = QFrame()
        bars.setObjectName("Card")
        bl = QVBoxLayout(bars)
        bl.setContentsMargins(14, 12, 14, 12)
        bl.setSpacing(8)
        self.ram_label = QLabel("Memoria RAM")
        self.ram_bar = QProgressBar()
        self.ram_bar.setRange(0, 100)
        self.cpu_label = QLabel("Processador (CPU)")
        self.cpu_bar = QProgressBar()
        self.cpu_bar.setRange(0, 100)
        self.win_detail = QLabel("Janelas gerenciadas: 0 · Janelas externas: 0 · Processos Chrome: 0")
        self.win_detail.setObjectName("Muted")
        bl.addWidget(self.ram_label)
        bl.addWidget(self.ram_bar)
        bl.addWidget(self.cpu_label)
        bl.addWidget(self.cpu_bar)
        bl.addWidget(self.win_detail)
        root.addWidget(bars)

        proc_lbl = QLabel("Consumo individual dos processos Chrome ativos")
        proc_lbl.setObjectName("SectionTitle")
        root.addWidget(proc_lbl)

        self.proc_table = QTableWidget(0, 6)
        self.proc_table.setHorizontalHeaderLabels(
            ["PID", "Perfil", "Funcao", "Origem", "RAM (MB)", "CPU (%)"]
        )
        self.proc_table.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch)
        self.proc_table.verticalHeader().setVisible(False)
        self.proc_table.setEditTriggers(QTableWidget.NoEditTriggers)
        self.proc_table.setMinimumHeight(180)
        root.addWidget(self.proc_table, 1)

        lbl = QLabel("Perfis ocupados / bloqueados detectados")
        lbl.setObjectName("SectionTitle")
        root.addWidget(lbl)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setMaximumHeight(160)
        container = QWidget()
        self.busy_layout = QVBoxLayout(container)
        self.busy_layout.setSpacing(6)
        scroll.setWidget(container)
        root.addWidget(scroll)

    def refresh(self):
        m = system_metrics(
            self.launcher,
            ram_alert_mb=self.config.get("ram_alert_mb") or 4096,
            cpu_alert_percent=self.config.get("cpu_alert_percent") or 85,
        )
        self.card_ram.set_value(f"{m['ram_percent']}%")
        self.card_cpu.set_value(f"{m['cpu_percent']}%")
        self.card_chrome_ram.set_value(f"{m['chrome_ram_mb']} MB")
        self.card_windows.set_value(f"{m['windows_managed']}/{m['windows_total']}")

        self.ram_label.setText(
            f"Memoria RAM: {m['ram_percent']}% em uso ({m['ram_available_mb']} MB livres de {m['ram_total_mb']} MB)"
        )
        self.ram_bar.setValue(int(m["ram_percent"]))
        self.cpu_label.setText(
            f"CPU Global: {m['cpu_percent']}% (Chrome: {m['chrome_cpu_percent']}%)"
        )
        self.cpu_bar.setValue(min(100, int(m["cpu_percent"])))
        self.win_detail.setText(
            f"Janelas gerenciadas: {m['windows_managed']} · Janelas externas preservadas: {m['windows_external']} · "
            f"Processos Chrome ativos: {m['chrome_processes']}"
        )

        if m["low_ram_alert"] or m["high_cpu_alert"]:
            self.alert_banner.setText("ALERTA: " + m["alert_message"])
            self.alert_banner.setStyleSheet(
                "background-color: #33240B; border: 1px solid #8A5A10; color: #FBBF24; padding: 12px; border-radius: 10px; font-weight: 600;"
            )
        else:
            self.alert_banner.setText("Status de recursos: " + m["alert_message"])
            self.alert_banner.setStyleSheet(
                "background-color: #102A1E; border: 1px solid #1F6B45; color: #4ADE80; padding: 12px; border-radius: 10px; font-weight: 600;"
            )

        procs = chrome_process_details(self.launcher, limit=50)
        self.proc_table.setRowCount(len(procs))
        for r_idx, p in enumerate(procs):
            vals = [
                str(p["pid"]),
                p["profile_dir"],
                p["role"],
                "Gerenciado" if p["managed"] else "Externo",
                f"{p['ram_mb']:.1f}",
                f"{p['cpu_percent']:.1f}",
            ]
            for c_idx, val in enumerate(vals):
                self.proc_table.setItem(r_idx, c_idx, QTableWidgetItem(val))

        while self.busy_layout.count():
            w = self.busy_layout.takeAt(0).widget()
            if w:
                w.deleteLater()

        open_dirs = self.launcher.open_directories()
        try:
            profiles = detect_profiles(self.config.get("user_data_dir"), db=self.db)
        except ProfileError:
            profiles = []

        busy = [p for p in profiles if p.is_locked or p.directory.lower() in open_dirs]
        if not busy:
            empty = QLabel("Nenhum perfil ocupado ou bloqueado no momento.")
            empty.setObjectName("Muted")
            self.busy_layout.addWidget(empty)
        else:
            for p in busy:
                card = QFrame()
                card.setObjectName("Card")
                row = QHBoxLayout(card)
                row.setContentsMargins(12, 8, 12, 8)
                origin = "Gerenciado" if self.launcher.is_managed(p.directory) else "Externo / Lockfile"
                row.addWidget(QLabel(f"{p.display_title} ({p.directory}) — {origin}"))
                self.busy_layout.addWidget(card)
        self.busy_layout.addStretch(1)
