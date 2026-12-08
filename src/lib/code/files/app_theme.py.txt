"""Tema escuro profissional do Chrome Profile Manager."""

from PySide6.QtGui import QColor, QFont, QPalette

COLORS = {
    "bg": "#080C11",
    "surface": "#0B1117",
    "card": "#101822",
    "border": "#1C2836",
    "text": "#E6EDF5",
    "muted": "#7C8B9C",
    "accent": "#2F6FEB",
    "cyan": "#22D3EE",
    "success": "#22C55E",
    "danger": "#B3261E",
    "warning": "#F59E0B",
}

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

QSS = """
QWidget {
    background-color: #080C11;
    color: #E6EDF5;
    font-size: 13px;
}

QFrame#Topbar {
    background-color: #0A0F15;
    border-bottom: 1px solid #1A2634;
}

QFrame#Sidebar {
    background-color: #0B1017;
    border-right: 1px solid #1A2634;
}

QFrame#SecondarySidebar {
    background-color: #0D141D;
    border-right: 1px solid #1A2634;
}

QLabel#BrandTitle {
    font-size: 15px;
    font-weight: 700;
    color: #F2F7FF;
}
QLabel#BrandSubtitle {
    font-size: 10px;
    font-weight: 600;
    color: #5C7288;
    letter-spacing: 2px;
}
QLabel#PageTitle {
    font-size: 22px;
    font-weight: 700;
    color: #F4F8FF;
}
QLabel#PageSubtitle {
    font-size: 12px;
    color: #8B9AAB;
}
QLabel#SectionTitle {
    font-size: 13px;
    font-weight: 600;
    color: #C9D6E4;
}
QLabel#Muted {
    font-size: 11px;
    color: #7C8B9C;
}

QPushButton {
    background-color: #15202C;
    color: #DCE7F2;
    border: 1px solid #22303F;
    border-radius: 8px;
    padding: 7px 13px;
}
QPushButton:hover {
    background-color: #1B2836;
    border-color: #2E4257;
}
QPushButton:pressed {
    background-color: #121A24;
}
QPushButton:disabled {
    background-color: #0E151E;
    color: #566573;
    border-color: #18232E;
}

QPushButton#PrimaryButton {
    background-color: #2F6FEB;
    border-color: #2F6FEB;
    color: #FFFFFF;
    font-weight: 600;
    padding: 9px 18px;
}
QPushButton#PrimaryButton:hover {
    background-color: #3D7CF7;
    border-color: #3D7CF7;
}
QPushButton#PrimaryButton:disabled {
    background-color: #1B2E4D;
    border-color: #1B2E4D;
    color: #6B7F99;
}

QPushButton#DangerButton {
    background-color: #A82A22;
    border-color: #A82A22;
    color: #FFFFFF;
    font-weight: 600;
}
QPushButton#DangerButton:hover {
    background-color: #C0342B;
    border-color: #C0342B;
}
QPushButton#DangerButton:disabled {
    background-color: #3A1A18;
    border-color: #3A1A18;
    color: #8A6A68;
}

QPushButton#GhostButton {
    background-color: transparent;
    border: 1px solid #22303F;
    color: #9FB0C2;
}
QPushButton#GhostButton:hover {
    background-color: #121B25;
    border-color: #33506B;
    color: #E6EDF5;
}

QPushButton#NavButton {
    background-color: transparent;
    border: none;
    border-radius: 8px;
    padding: 9px 12px;
    text-align: left;
    color: #93A4B6;
    font-size: 13px;
}
QPushButton#NavButton:hover {
    background-color: #141F29;
    color: #E6EDF5;
}
QPushButton#NavButton:checked {
    background-color: #16283F;
    color: #FFFFFF;
    font-weight: 600;
}

QPushButton#SubNavButton {
    background-color: transparent;
    border: none;
    border-radius: 7px;
    padding: 7px 10px;
    text-align: left;
    color: #8799AC;
    font-size: 12px;
}
QPushButton#SubNavButton:hover {
    background-color: #15212E;
    color: #E6EDF5;
}
QPushButton#SubNavButton:checked {
    background-color: #172B44;
    color: #5EA0FF;
    font-weight: 600;
}

QPushButton#SiteChip {
    background-color: #101A24;
    border: 1px solid #22303F;
    border-radius: 15px;
    padding: 6px 13px;
    color: #9FB0C2;
    font-size: 12px;
}
QPushButton#SiteChip:hover {
    border-color: #33506B;
    color: #E6EDF5;
}
QPushButton#SiteChip:checked {
    background-color: #16283F;
    border-color: #2F6FEB;
    color: #FFFFFF;
}

QLineEdit, QComboBox, QSpinBox, QTextEdit {
    background-color: #0E1620;
    border: 1px solid #22303F;
    border-radius: 8px;
    padding: 7px 10px;
    color: #E6EDF5;
    selection-background-color: #2F6FEB;
}
QLineEdit:focus, QComboBox:focus, QSpinBox:focus, QTextEdit:focus {
    border-color: #2F6FEB;
}
QComboBox::drop-down {
    border: none;
    width: 22px;
}
QComboBox QAbstractItemView {
    background-color: #0E1620;
    border: 1px solid #22303F;
    selection-background-color: #16283F;
    color: #E6EDF5;
}

QTabWidget::pane {
    border: 1px solid #1C2836;
    border-radius: 12px;
    background-color: #0B1117;
    top: -1px;
}
QTabBar::tab {
    background-color: #0E151E;
    color: #8B9AAB;
    border: 1px solid #1C2836;
    border-bottom: none;
    border-top-left-radius: 8px;
    border-top-right-radius: 8px;
    padding: 8px 16px;
    margin-right: 4px;
    font-weight: 500;
}
QTabBar::tab:selected {
    background-color: #142234;
    color: #FFFFFF;
    border-color: #2C4257;
    font-weight: 600;
}

QFrame#Card, QFrame#ProfileCard {
    background-color: #101822;
    border: 1px solid #1C2836;
    border-radius: 12px;
}
QFrame#ProfileCard:hover {
    border-color: #2C4257;
}

QLabel#StatusBadge {
    border-radius: 9px;
    padding: 3px 10px;
    font-size: 10px;
    font-weight: 700;
}
QLabel#StatusBadge[state="open"] {
    background-color: #10301F;
    border: 1px solid #1F6B45;
    color: #4ADE80;
}
QLabel#StatusBadge[state="closed"] {
    background-color: #16202B;
    border: 1px solid #22303F;
    color: #7C8B9C;
}
QLabel#StatusBadge[state="busy"] {
    background-color: #33240B;
    border: 1px solid #8A5A10;
    color: #FBBF24;
}

QCheckBox::indicator {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    border: 1px solid #33506B;
    background-color: #0F1822;
}
QCheckBox::indicator:checked {
    background-color: #2F6FEB;
    border-color: #2F6FEB;
}

QScrollArea {
    border: none;
    background-color: transparent;
}
QScrollArea > QWidget > QWidget {
    background-color: transparent;
}
QScrollBar:vertical {
    background: transparent;
    width: 10px;
    margin: 2px;
}
QScrollBar::handle:vertical {
    background: #263645;
    border-radius: 5px;
    min-height: 30px;
}
QScrollBar::handle:vertical:hover {
    background: #33506B;
}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {
    height: 0;
}
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {
    background: transparent;
}

QProgressBar {
    background-color: #0F1822;
    border: 1px solid #1E2B38;
    border-radius: 5px;
    height: 8px;
    text-align: center;
    color: transparent;
}
QProgressBar::chunk {
    background-color: #2F6FEB;
    border-radius: 5px;
}

QPlainTextEdit {
    background-color: #0A1017;
    border: 1px solid #1C2836;
    border-radius: 10px;
    color: #B9C9D8;
    font-family: "Consolas", "Courier New", monospace;
    font-size: 12px;
    padding: 8px;
}

QTableWidget {
    background-color: #0C131B;
    border: 1px solid #1C2836;
    border-radius: 8px;
    gridline-color: #18232E;
}
QHeaderView::section {
    background-color: #111A24;
    color: #9FB0C2;
    padding: 6px 10px;
    border: none;
    border-bottom: 1px solid #1C2836;
    font-weight: 600;
}

QToolTip {
    background-color: #16202B;
    color: #E6EDF5;
    border: 1px solid #22303F;
    padding: 5px;
}

QLabel#Toast {
    border-radius: 10px;
    padding: 10px 18px;
    font-weight: 600;
    color: #FFFFFF;
}
"""


def apply_theme(app):
    app.setStyle("Fusion")
    app.setFont(QFont("Segoe UI", 10))
    app.setStyleSheet(QSS)

    palette = QPalette()
    palette.setColor(QPalette.Window, QColor(COLORS["bg"]))
    palette.setColor(QPalette.WindowText, QColor(COLORS["text"]))
    palette.setColor(QPalette.Base, QColor(COLORS["surface"]))
    palette.setColor(QPalette.Text, QColor(COLORS["text"]))
    palette.setColor(QPalette.Highlight, QColor(COLORS["accent"]))
    palette.setColor(QPalette.HighlightedText, QColor("#FFFFFF"))
    app.setPalette(palette)