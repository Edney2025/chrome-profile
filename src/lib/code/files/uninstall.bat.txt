@echo off
setlocal
title Chrome Profile Manager - Desinstalacao Segura

echo ==================================================
echo   Chrome Profile Manager - Desinstalacao Segura
echo ==================================================
echo.
echo Seus perfis originais do Google Chrome NAO serao tocados.
echo.

set "ROOT=%LOCALAPPDATA%\ChromeProfileManager"
set "APPD=%APPDATA%\ChromeProfileManager"
set "DESK=%USERPROFILE%\Desktop\Chrome Profile Manager.lnk"
set "STARTMENU=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Chrome Profile Manager.lnk"

if exist "%DESK%" del /q "%DESK%" >nul 2>&1
if exist "%STARTMENU%" del /q "%STARTMENU%" >nul 2>&1
if exist "%ROOT%" rmdir /s /q "%ROOT%" >nul 2>&1

set /p REMOVE_CFG="Deseja remover tambem configuracoes, sites e rotinas salvos em AppData? (S/N): "
if /i "%REMOVE_CFG%"=="S" (
    if exist "%APPD%" rmdir /s /q "%APPD%" >nul 2>&1
    echo Configuracoes do gerenciador removidas.
) else (
    echo Configuracoes do gerenciador mantidas em %APPD%.
)

echo.
echo [OK] Desinstalacao concluida com seguranca.
echo      A pasta do Google Chrome permanece 100%% intacta.
echo.
pause
exit /b 0
