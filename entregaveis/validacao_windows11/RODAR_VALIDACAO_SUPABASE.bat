@echo off
chcp 65001 >nul 2>&1
title Chrome Profile Manager - Validacao Segura Supabase
setlocal
set "HERE=%~dp0"
set "VPY=%LOCALAPPDATA%\ChromeProfileManager\.venv\Scripts\python.exe"
if exist "%VPY%" (
  "%VPY%" "%HERE%02_VALIDAR_SUPABASE.py"
) else (
  python "%HERE%02_VALIDAR_SUPABASE.py"
)
echo.
echo Relatorio gerado em: %HERE%saida_validacao\RELATORIO_VALIDACAO_SUPABASE.md
pause
