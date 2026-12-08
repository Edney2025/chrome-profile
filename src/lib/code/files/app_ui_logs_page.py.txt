"""Visualizador de logs detalhados com filtro por nivel, busca e logs de sincronizacao Supabase."""

import os

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QComboBox,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPlainTextEdit,
    QPushButton,
    QTabWidget,
    QVBoxLayout,
    QWidget,
)

from ..database import get_db
from ..logger import clear_logs, get_logger, log_file_path, read_recent_logs
from ..paths import logs_dir

log = get_logger("logs_page")


class LogsPage(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.db = get_db()
        self._build()
        self.refresh()

    def _build(self):
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 16)
        root.setSpacing(12)

        title = QLabel("Logs e Auditoria")
        title.setObjectName("PageTitle")
        subtitle = QLabel("Registro rotativo de operacoes, erros detalhados e sincronizacoes Supabase")
        subtitle.setObjectName("PageSubtitle")
        root.addWidget(title)
        root.addWidget(subtitle)

        self.tabs = QTabWidget()
        self.tabs.addTab(self._build_app_logs_tab(), "Log do Sistema (app.log)")
        self.tabs.addTab(self._build_sync_logs_tab(), "Logs de Sincronizacao Supabase")
        root.addWidget(self.tabs, 1)

    def _build_app_logs_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        actions = QHBoxLayout()
        self.level_filter = QComboBox()
        self.level_filter.addItems(["TODOS", "INFO", "WARNING", "ERROR"])
        self.level_filter.currentIndexChanged.connect(self.refresh)

        self.search_input = QLineEdit()
        self.search_input.setPlaceholderText("Filtrar logs por texto...")
        self.search_input.textChanged.connect(self.refresh)

        refresh_button = QPushButton("Atualizar")
        refresh_button.setCursor(Qt.PointingHandCursor)
        refresh_button.clicked.connect(self.refresh)

        export_button = QPushButton("Exportar")
        export_button.setObjectName("GhostButton")
        export_button.clicked.connect(self.export_logs)

        clear_button = QPushButton("Limpar")
        clear_button.setObjectName("DangerButton")
        clear_button.clicked.connect(self.clear_all)

        folder_button = QPushButton("Abrir pasta")
        folder_button.setObjectName("GhostButton")
        folder_button.clicked.connect(self.open_folder)

        actions.addWidget(self.level_filter)
        actions.addWidget(self.search_input, 1)
        actions.addWidget(refresh_button)
        actions.addWidget(export_button)
        actions.addWidget(clear_button)
        actions.addWidget(folder_button)
        layout.addLayout(actions)

        self.viewer = QPlainTextEdit()
        self.viewer.setReadOnly(True)
        self.viewer.setLineWrapMode(QPlainTextEdit.NoWrap)
        layout.addWidget(self.viewer, 1)
        return tab

    def _build_sync_logs_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setContentsMargins(14, 14, 14, 14)
        layout.setSpacing(10)

        head = QHBoxLayout()
        btn = QPushButton("Atualizar logs de sincronizacao")
        btn.clicked.connect(self.refresh_sync_logs)
        head.addWidget(QLabel("Historico de envios e verificacoes no Supabase"))
        head.addStretch(1)
        head.addWidget(btn)
        layout.addLayout(head)

        self.sync_viewer = QPlainTextEdit()
        self.sync_viewer.setReadOnly(True)
        layout.addWidget(self.sync_viewer, 1)
        return tab

    def refresh(self):
        lines = read_recent_logs(
            limit=800,
            level=self.level_filter.currentText(),
            search=self.search_input.text(),
        )
        self.viewer.setPlainText("".join(lines) if lines else "Nenhum registro correspondente.")
        self.viewer.verticalScrollBar().setValue(self.viewer.verticalScrollBar().maximum())
        self.refresh_sync_logs()

    def refresh_sync_logs(self):
        rows = self.db.list_sync_logs(limit=150)
        if not rows:
            self.sync_viewer.setPlainText("Nenhuma sincronizacao registrada ainda.")
            return
        text = "\n".join(
            f"{r['created_at'][:19]} | {r['direction'].upper():<6} | {r['entity_name']:<22} | "
            f"{r['records_count']} reg(s) | {r['status'].upper()} | {r['message']}"
            for r in rows
        )
        self.sync_viewer.setPlainText(text)

    def export_logs(self):
        dest, _ = QFileDialog.getSaveFileName(self, "Exportar logs", "cpm_logs.txt", "Texto (*.txt)")
        if not dest:
            return
        with open(dest, "w", encoding="utf-8") as handle:
            handle.write(self.viewer.toPlainText())

    def clear_all(self):
        clear_logs()
        self.refresh()

    def open_folder(self):
        target = logs_dir()
        try:
            os.startfile(target)
        except (AttributeError, OSError):
            pass