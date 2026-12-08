@echo off
setlocal
title Chrome Profile Manager - Instalacao
cd /d "%~dp0"

echo ==================================================
echo   Chrome Profile Manager - Instalacao
echo ==================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERRO] Python nao encontrado no PATH.
    echo Instale o Python 3.10 ou superior em python.org/downloads/windows
    echo Marque a opcao "Add python.exe to PATH" durante a instalacao.
    pause
    exit /b 1
)

echo Criando ambiente virtual em .venv ...
python -m venv .venv
if errorlevel 1 goto :error

call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
if errorlevel 1 goto :error

echo.
echo [OK] Dependencias instaladas com sucesso.
echo Para abrir o programa, execute: run.bat
echo.
pause
exit /b 0

:error
echo.
echo [ERRO] Falha na instalacao. Verifique sua conexao com a internet.
echo.
pause
exit /b 1