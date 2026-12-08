@echo off
chcp 65001 >nul 2>&1
title Chrome Profile Manager - Validacao Real Windows 11
setlocal
set "HERE=%~dp0"
set "VPY=%LOCALAPPDATA%\ChromeProfileManager\.venv\Scripts\python.exe"
if exist "%VPY%" (
  echo Usando Python da instalacao: %VPY%
  "%VPY%" "%HERE%01_DIAGNOSTICO_WINDOWS11.py" --allow-chrome-test --allow-schtasks-test
) else (
  echo .venv nao encontrado em %LOCALAPPDATA%\ChromeProfileManager. Usando python do PATH...
  python "%HERE%01_DIAGNOSTICO_WINDOWS11.py" --allow-chrome-test --allow-schtasks-test
)
echo.
echo Relatorio gerado em: %HERE%saida_validacao\RELATORIO_VALIDACAO_WINDOWS11.md
pause
