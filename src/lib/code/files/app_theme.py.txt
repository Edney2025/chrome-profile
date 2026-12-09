"""Tema escuro grafite profissional e tema claro opcional do Chrome Profile Manager."""

from PySide6.QtGui import QColor, QFont, QPalette

COLORS = {
    "bg": "#0B0E14",
    "surface": "#10151E",
    "card": "#141B26",
    "border": "#212B3B",
    "text": "#E8EEF7",
    "muted": "#8392A6",
    "accent": "#2F6FEB",
    "cyan": "#22D3EE",
    "success": "#22C55E",
    "danger": "#B3261E",
    "warning": "#F59E0B",
}

LIGHT_COLORS = {
    "bg": "#F4F6FA",
    "surface": "#FFFFFF",
    "card": "#FFFFFF",
    "border": "#DCE3EE",
    "text": "#131C2B",
    "muted": "#5A6A80",
    "accent": "#2563EB",
    "cyan": "#0284C7",
    "success": "#16A34A",
    "danger": "#DC2626",
    "warning": "#D97706",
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

DARK_QSS = """
QWidget {
    background-color: #0B0E14;
    color: #E8EEF7;
    font-size: 13px;
}

QFrame#Topbar {
    background-color: #0E131B;
    border-bottom: 1px solid #1E2736;
}

QFrame#Sidebar {
    background-color: #0E131B;
    border-right: 1px solid #1E2736;
}

QFrame#SecondarySidebar {
    background-color: #111722;
    border-right: 1px solid #1E2736;
}

QLineEdit#GlobalSearch {
    background-color: #141B26;
    border: 1px solid #243044;
    border-radius: 10px;
    padding: 6px 12px;
    color: #E8EEF7;
    min-width: 240px;
}
QLineEdit#GlobalSearch:focus {
    border-color: #3B82F6;
}

QLabel#AppAvatar {
    background-color: #2F6FEB;
    color: #FFFFFF;
    border-radius: 16px;
    font-size: 11px;
    font-weight: 700;
}

QFrame#WarningBanner {
    background-color: #261C0B;
    border: 1px solid #7C5212;
    border-radius: 10px;
}

QLabel#BrandTitle {
    font-size: 15px;
    font-weight: 700;
    color: #F4F7FC;
}
QLabel#BrandSubtitle {
    font-size: 10px;
    font-weight: 600;
    color: #6B7D96;
    letter-spacing: 2px;
}
QLabel#PageTitle {
    font-size: 22px;
    font-weight: 700;
    color: #F4F8FF;
}
QLabel#PageSubtitle {
    font-size: 12px;
    color: #8A99AE;
}
QLabel#SectionTitle {
    font-size: 13px;
    font-weight: 600;
    color: #D2DCEB;
}
QLabel#Muted {
    font-size: 11px;
    color: #8392A6;
}

QPushButton {
    background-color: #18212F;
    color: #DFE8F4;
    border: 1px solid #263347;
    border-radius: 8px;
    padding: 7px 13px;
}
QPushButton:hover {
    background-color: #1F2B3D;
    border-color: #354762;
}
QPushButton:pressed {
    background-color: #141B26;
}
QPushButton:disabled {
    background-color: #10151F;
    color: #546378;
    border-color: #1A2332;
}

QPushButton#PrimaryButton {
    background-color: #2F6FEB;
    border-color: #2F6FEB;
    color: #FFFFFF;
    font-weight: 600;
    padding: 8px 16px;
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
    border: 1px solid #253245;
    color: #A4B4C8;
}
QPushButton#GhostButton:hover {
    background-color: #161F2C;
    border-color: #3B5270;
    color: #E8EEF7;
}

QPushButton#NavButton {
    background-color: transparent;
    border: none;
    border-radius: 8px;
    padding: 8px 12px;
    text-align: left;
    color: #93A4B6;
    font-size: 13px;
}
QPushButton#NavButton:hover {
    background-color: #17202D;
    color: #E8EEF7;
}
QPushButton#NavButton:checked {
    background-color: #1B2B45;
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
    background-color: #182231;
    color: #E8EEF7;
}
QPushButton#SubNavButton:checked {
    background-color: #1B2B45;
    color: #6EA8FF;
    font-weight: 600;
}

QPushButton#SiteChip {
    background-color: #131B26;
    border: 1px solid #243144;
    border-radius: 15px;
    padding: 6px 13px;
    color: #A4B4C8;
    font-size: 12px;
}
QPushButton#SiteChip:hover {
    border-color: #3B5270;
    color: #E8EEF7;
}
QPushButton#SiteChip:checked {
    background-color: #1B2B45;
    border-color: #2F6FEB;
    color: #FFFFFF;
}

QLineEdit, QComboBox, QSpinBox, QTextEdit {
    background-color: #111722;
    border: 1px solid #243044;
    border-radius: 8px;
    padding: 7px 10px;
    color: #E8EEF7;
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
    background-color: #111722;
    border: 1px solid #243044;
    selection-background-color: #1B2B45;
    color: #E8EEF7;
}

QTabWidget::pane {
    border: 1px solid #212B3B;
    border-radius: 12px;
    background-color: #10151E;
    top: -1px;
}
QTabBar::tab {
    background-color: #0E131B;
    color: #8A99AE;
    border: 1px solid #212B3B;
    border-bottom: none;
    border-top-left-radius: 8px;
    border-top-right-radius: 8px;
    padding: 8px 16px;
    margin-right: 4px;
    font-weight: 500;
}
QTabBar::tab:selected {
    background-color: #172233;
    color: #FFFFFF;
    border-color: #31435C;
    font-weight: 600;
}

QFrame#Card, QFrame#ProfileCard {
    background-color: #141B26;
    border: 1px solid #212B3B;
    border-radius: 12px;
}
QFrame#ProfileCard:hover {
    border-color: #354A66;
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
    background-color: #17202D;
    border: 1px solid #253245;
    color: #8A99AE;
}
QLabel#StatusBadge[state="busy"] {
    background-color: #33240B;
    border: 1px solid #8A5A10;
    color: #FBBF24;
}
QLabel#StatusBadge[state="unavailable"] {
    background-color: #2E1517;
    border: 1px solid #7C2D2D;
    color: #F87171;
}
QLabel#StatusBadge[state="incomplete"] {
    background-color: #281F12;
    border: 1px solid #78501A;
    color: #FCD34D;
}

QCheckBox::indicator {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    border: 1px solid #354A66;
    background-color: #111722;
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
    background: #273447;
    border-radius: 5px;
    min-height: 30px;
}
QScrollBar::handle:vertical:hover {
    background: #384B66;
}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {
    height: 0;
}
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {
    background: transparent;
}

QProgressBar {
    background-color: #111722;
    border: 1px solid #212B3B;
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
    background-color: #0D121A;
    border: 1px solid #212B3B;
    border-radius: 10px;
    color: #C2D0E0;
    font-family: "Consolas", "Courier New", monospace;
    font-size: 12px;
    padding: 8px;
}

QTableWidget {
    background-color: #101620;
    border: 1px solid #212B3B;
    border-radius: 8px;
    gridline-color: #1C2534;
}
QHeaderView::section {
    background-color: #141B26;
    color: #A4B4C8;
    padding: 6px 10px;
    border: none;
    border-bottom: 1px solid #212B3B;
    font-weight: 600;
}

QToolTip {
    background-color: #17202D;
    color: #E8EEF7;
    border: 1px solid #263347;
    padding: 5px;
}

QLabel#Toast {
    border-radius: 10px;
    padding: 10px 18px;
    font-weight: 600;
    color: #FFFFFF;
}
"""

LIGHT_QSS = """
QWidget {
    background-color: #F4F6FA;
    color: #131C2B;
    font-size: 13px;
}

QFrame#Topbar {
    background-color: #FFFFFF;
    border-bottom: 1px solid #DCE3EE;
}

QFrame#Sidebar {
    background-color: #FFFFFF;
    border-right: 1px solid #DCE3EE;
}

QFrame#SecondarySidebar {
    background-color: #F8FAFD;
    border-right: 1px solid #DCE3EE;
}

QLineEdit#GlobalSearch {
    background-color: #F4F6FA;
    border: 1px solid #CFD8E6;
    border-radius: 10px;
    padding: 6px 12px;
    color: #131C2B;
    min-width: 240px;
}
QLineEdit#GlobalSearch:focus {
    border-color: #2563EB;
}

QLabel#AppAvatar {
    background-color: #2563EB;
    color: #FFFFFF;
    border-radius: 16px;
    font-size: 11px;
    font-weight: 700;
}

QFrame#WarningBanner {
    background-color: #FEF3C7;
    border: 1px solid #F59E0B;
    border-radius: 10px;
}

QLabel#BrandTitle {
    font-size: 15px;
    font-weight: 700;
    color: #0F172A;
}
QLabel#BrandSubtitle {
    font-size: 10px;
    font-weight: 600;
    color: #64748B;
    letter-spacing: 2px;
}
QLabel#PageTitle {
    font-size: 22px;
    font-weight: 700;
    color: #0F172A;
}
QLabel#PageSubtitle {
    font-size: 12px;
    color: #5A6A80;
}
QLabel#SectionTitle {
    font-size: 13px;
    font-weight: 600;
    color: #1E293B;
}
QLabel#Muted {
    font-size: 11px;
    color: #64748B;
}

QPushButton {
    background-color: #F1F5F9;
    color: #1E293B;
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 7px 13px;
}
QPushButton:hover {
    background-color: #E2E8F0;
    border-color: #94A3B8;
}
QPushButton:disabled {
    background-color: #F8FAFC;
    color: #94A3B8;
    border-color: #E2E8F0;
}

QPushButton#PrimaryButton {
    background-color: #2563EB;
    border-color: #2563EB;
    color: #FFFFFF;
    font-weight: 600;
    padding: 8px 16px;
}
QPushButton#PrimaryButton:hover {
    background-color: #1D4ED8;
}

QPushButton#DangerButton {
    background-color: #DC2626;
    border-color: #DC2626;
    color: #FFFFFF;
    font-weight: 600;
}
QPushButton#DangerButton:hover {
    background-color: #B91C1C;
}

QPushButton#GhostButton {
    background-color: transparent;
    border: 1px solid #CBD5E1;
    color: #334155;
}
QPushButton#GhostButton:hover {
    background-color: #F1F5F9;
    color: #0F172A;
}

QPushButton#NavButton {
    background-color: transparent;
    border: none;
    border-radius: 8px;
    padding: 8px 12px;
    text-align: left;
    color: #475569;
    font-size: 13px;
}
QPushButton#NavButton:hover {
    background-color: #F1F5F9;
    color: #0F172A;
}
QPushButton#NavButton:checked {
    background-color: #DBEAFE;
    color: #1D4ED8;
    font-weight: 600;
}

QPushButton#SubNavButton {
    background-color: transparent;
    border: none;
    border-radius: 7px;
    padding: 7px 10px;
    text-align: left;
    color: #475569;
    font-size: 12px;
}
QPushButton#SubNavButton:hover {
    background-color: #E2E8F0;
    color: #0F172A;
}
QPushButton#SubNavButton:checked {
    background-color: #DBEAFE;
    color: #1D4ED8;
    font-weight: 600;
}

QPushButton#SiteChip {
    background-color: #F1F5F9;
    border: 1px solid #CBD5E1;
    border-radius: 15px;
    padding: 6px 13px;
    color: #334155;
    font-size: 12px;
}
QPushButton#SiteChip:checked {
    background-color: #DBEAFE;
    border-color: #2563EB;
    color: #1D4ED8;
}

QLineEdit, QComboBox, QSpinBox, QTextEdit {
    background-color: #FFFFFF;
    border: 1px solid #CBD5E1;
    border-radius: 8px;
    padding: 7px 10px;
    color: #0F172A;
}
QLineEdit:focus, QComboBox:focus, QSpinBox:focus, QTextEdit:focus {
    border-color: #2563EB;
}
QComboBox QAbstractItemView {
    background-color: #FFFFFF;
    border: 1px solid #CBD5E1;
    selection-background-color: #DBEAFE;
    color: #0F172A;
}

QTabWidget::pane {
    border: 1px solid #DCE3EE;
    border-radius: 12px;
    background-color: #FFFFFF;
    top: -1px;
}
QTabBar::tab {
    background-color: #EEF2F7;
    color: #475569;
    border: 1px solid #DCE3EE;
    border-bottom: none;
    border-top-left-radius: 8px;
    border-top-right-radius: 8px;
    padding: 8px 16px;
    margin-right: 4px;
    font-weight: 500;
}
QTabBar::tab:selected {
    background-color: #FFFFFF;
    color: #1D4ED8;
    font-weight: 600;
}

QFrame#Card, QFrame#ProfileCard {
    background-color: #FFFFFF;
    border: 1px solid #DCE3EE;
    border-radius: 12px;
}
QFrame#ProfileCard:hover {
    border-color: #93C5FD;
}

QLabel#StatusBadge {
    border-radius: 9px;
    padding: 3px 10px;
    font-size: 10px;
    font-weight: 700;
}
QLabel#StatusBadge[state="open"] {
    background-color: #DCFCE7;
    border: 1px solid #86EFAC;
    color: #15803D;
}
QLabel#StatusBadge[state="closed"] {
    background-color: #F1F5F9;
    border: 1px solid #CBD5E1;
    color: #475569;
}
QLabel#StatusBadge[state="busy"] {
    background-color: #FEF3C7;
    border: 1px solid #FCD34D;
    color: #B45309;
}
QLabel#StatusBadge[state="unavailable"] {
    background-color: #FEE2E2;
    border: 1px solid #FCA5A5;
    color: #B91C1C;
}
QLabel#StatusBadge[state="incomplete"] {
    background-color: #FEF3C7;
    border: 1px solid #FBBF24;
    color: #92400E;
}

QPlainTextEdit {
    background-color: #F8FAFC;
    border: 1px solid #DCE3EE;
    border-radius: 10px;
    color: #1E293B;
    font-family: "Consolas", "Courier New", monospace;
    font-size: 12px;
    padding: 8px;
}

QTableWidget {
    background-color: #FFFFFF;
    border: 1px solid #DCE3EE;
    border-radius: 8px;
    gridline-color: #E2E8F0;
}
QHeaderView::section {
    background-color: #F1F5F9;
    color: #334155;
    padding: 6px 10px;
    border: none;
    border-bottom: 1px solid #DCE3EE;
    font-weight: 600;
}

QLabel#Toast {
    border-radius: 10px;
    padding: 10px 18px;
    font-weight: 600;
    color: #FFFFFF;
}
"""

QSS = DARK_QSS


def apply_theme(app, theme="dark"):
    is_light = str(theme or "dark").strip().lower() == "light"
    palette_colors = LIGHT_COLORS if is_light else COLORS
    app.setStyle("Fusion")
    app.setFont(QFont("Segoe UI", 10))
    app.setStyleSheet(LIGHT_QSS if is_light else DARK_QSS)

    palette = QPalette()
    palette.setColor(QPalette.Window, QColor(palette_colors["bg"]))
    palette.setColor(QPalette.WindowText, QColor(palette_colors["text"]))
    palette.setColor(QPalette.Base, QColor(palette_colors["surface"]))
    palette.setColor(QPalette.Text, QColor(palette_colors["text"]))
    palette.setColor(QPalette.Highlight, QColor(palette_colors["accent"]))
    palette.setColor(QPalette.HighlightedText, QColor("#FFFFFF"))
    app.setPalette(palette)