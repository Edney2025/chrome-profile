@echo off
setlocal
title Chrome Profile Manager - Gerar executavel
cd /d "%~dp0"

if exist ".venv\Scripts\python.exe" (
    set "PY=.venv\Scripts\python.exe"
) else (
    set "PY=python"
)

echo ==================================================
echo   Gerando ChromeProfileManager.exe
echo ==================================================
echo.

echo [1/3] Instalando o PyInstaller...
%PY% -m pip install --upgrade pyinstaller
if errorlevel 1 goto :error

echo [2/3] Compilando o programa...
%PY% -m PyInstaller --noconfirm --clean --onefile --windowed --name ChromeProfileManager --hidden-import psutil --hidden-import sqlite3 --collect-submodules app main.py
if errorlevel 1 goto :error

echo [3/3] Limpando arquivos temporarios...
if exist build rmdir /s /q build

echo.
echo [OK] Executavel criado em: dist\ChromeProfileManager.exe
echo Copie o arquivo para a Area de Trabalho e execute com duplo clique.
echo.
pause
exit /b 0

:error
echo.
echo [ERRO] Falha ao gerar o executavel.
echo.
pause
exit /b 1