import { CODE } from "@/lib/code";
import {
  DOCUMENT_EXPORTS,
  generateSupabaseValidationReportMarkdown,
  generateWin11ValidationReportMarkdown,
} from "@/lib/docs-generator";
import { generateCompleteSql } from "@/lib/sql-generator";
import { VALIDATION_KIT_FILES } from "@/lib/validation-kit";

const PAYLOAD_START = "###PAYLOAD###";
const PAYLOAD_END = "###END###";

const PROJECT_FILES = [
  "main.py",
  "requirements.txt",
  "install.bat",
  "run.bat",
  "build.bat",
  "uninstall.bat",
  "README.md",
  "app/__init__.py",
  "app/paths.py",
  "app/config.py",
  "app/logger.py",
  "app/database.py",
  "app/supabase_client.py",
  "app/sql_generator.py",
  "app/detector.py",
  "app/sites.py",
  "app/groups.py",
  "app/launcher.py",
  "app/local_api.py",
  "app/automations.py",
  "app/icon_builder.py",
  "app/monitor.py",
  "app/backup.py",
  "app/theme.py",
  "app/ui/__init__.py",
  "app/ui/widgets.py",
  "app/ui/workers.py",
  "app/ui/dashboard_page.py",
  "app/ui/bulk_launch_page.py",
  "app/ui/home_page.py",
  "app/ui/sites_page.py",
  "app/ui/groups_page.py",
  "app/ui/automations_page.py",
  "app/ui/monitor_page.py",
  "app/ui/settings_page.py",
  "app/ui/logs_page.py",
  "app/ui/main_window.py",
];

const LEIA_ME = [
  "CHROME PROFILE MANAGER v2.0.0",
  "",
  "COMO ABRIR",
  "1. Procure o atalho 'Chrome Profile Manager' na Area de Trabalho.",
  "2. De dois cliques. O programa abre como qualquer outro programa do Windows.",
  "3. Tambem existe um atalho no Menu Iniciar.",
  "",
  "O QUE ELE FAZ",
  "- Detecta sozinho todos os perfis do Google Chrome que ja existem no computador.",
  "- Abre os sites escolhidos em cada perfil selecionado.",
  "- Fecha apenas as janelas que ele mesmo abriu.",
  "- Funciona 100% offline com SQLite local e sincroniza com seu Supabase quando conectado.",
  "- Nunca altera, copia ou apaga os dados dos perfis do Chrome.",
  "",
  "ONDE FICAM OS ARQUIVOS",
  "- Programa: %LOCALAPPDATA%\\ChromeProfileManager",
  "- Fontes, kit de validacao e documentacao: %LOCALAPPDATA%\\ChromeProfileManager\\src",
  "- Configuracoes, sites e banco SQLite: %APPDATA%\\ChromeProfileManager",
  "- Logs do programa: %APPDATA%\\ChromeProfileManager\\logs",
  "- Logs do instalador: %LOCALAPPDATA%\\ChromeProfileManager\\logs",
  "",
  "SE PRECISAR INSTALAR NOVAMENTE",
  "Execute o mesmo arquivo 01_INSTALAR_CHROME_MANAGER.bat. Ele refaz a instalacao",
  "por cima, sem perder seus sites, grupos, rotinas ou configuracoes.",
  "",
  "COMO DESINSTALAR",
  "Execute %LOCALAPPDATA%\\ChromeProfileManager\\src\\uninstall.bat ou use o",
  "painel Configuracoes -> Desinstalacao segura. Os perfis do Chrome nunca sao tocados.",
  "",
].join("\r\n");

const BAT_TEMPLATE = String.raw`@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul 2>&1
title Chrome Profile Manager - Instalador Automatico
color 0B

set "ROOT=%LOCALAPPDATA%\ChromeProfileManager"
set "SRC=%ROOT%\src"
set "VENV=%ROOT%\.venv"
set "VPY=%VENV%\Scripts\python.exe"
set "EXE=%ROOT%\ChromeProfileManager.exe"
set "LOGDIR=%ROOT%\logs"
set "LOG=%LOGDIR%\instalador.log"
set "PY_TMP=%TEMP%\cpm_python_setup.exe"
set "PYEXE="
set "ATTEMPT=0"

if not exist "%LOGDIR%" mkdir "%LOGDIR%" >nul 2>&1

cls
echo.
echo   ================================================================
echo     C H R O M E   P R O F I L E   M A N A G E R   v 2 . 0
echo     Instalador automatico - Windows 11 64 bits
echo   ================================================================
echo.
echo   Este instalador prepara tudo sozinho:
echo     - Python oficial, se ainda nao estiver instalado
echo     - As bibliotecas do programa
echo     - O arquivo ChromeProfileManager.exe
echo     - Atalhos na Area de Trabalho e no Menu Iniciar
echo.
echo   Nao e preciso digitar nada. Apenas aguarde.
echo.
call :log "==== Instalacao iniciada ===="
timeout /t 2 >nul 2>&1

call :step 1 "Verificando o Windows"
call :log "Arquitetura: %PROCESSOR_ARCHITECTURE%"
if /i "%PROCESSOR_ARCHITECTURE%"=="AMD64" goto :arch_ok
if /i "%PROCESSOR_ARCHITEW6432%"=="AMD64" goto :arch_ok
echo.
echo   [ERRO] Este instalador precisa do Windows 11 64 bits.
echo          Arquitetura detectada: %PROCESSOR_ARCHITECTURE%
call :log "ERRO: arquitetura nao suportada"
goto :fail
:arch_ok
echo          [OK] Windows 64 bits confirmado.

call :step 2 "Criando as pastas do programa"
if not exist "%ROOT%" mkdir "%ROOT%" >nul 2>&1
if not exist "%SRC%" mkdir "%SRC%" >nul 2>&1
if not exist "%LOGDIR%" mkdir "%LOGDIR%" >nul 2>&1
if not exist "%ROOT%" goto :err_folders
echo          [OK] Pasta criada em %ROOT%

call :step 3 "Preparando os arquivos do programa"
set "CPM_SRC=%SRC%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $t=[IO.File]::ReadAllText('%~f0'); $i=$t.LastIndexOf('###PAYLOAD###'); $j=$t.LastIndexOf('###END###'); if($i -lt 0 -or $j -le $i){exit 2}; $b=$t.Substring($i+13,$j-$i-13) -replace '\s',''; $json=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)); $o=$json | ConvertFrom-Json; foreach($p in $o.PSObject.Properties){ $f=Join-Path $env:CPM_SRC ($p.Name -replace '/','\'); $d=Split-Path -Parent $f; if(-not(Test-Path -LiteralPath $d)){ New-Item -ItemType Directory -Force -Path $d | Out-Null }; [IO.File]::WriteAllText($f,[string]$p.Value,(New-Object System.Text.UTF8Encoding($false))) }; exit 0" >> "%LOG%" 2>&1
if errorlevel 1 goto :err_extract
if not exist "%SRC%\main.py" goto :err_extract
echo          [OK] Arquivos do programa copiados.

call :step 4 "Verificando o Python"
call :find_python
if defined PYEXE goto :py_ok
echo          Python nao encontrado. Baixando a versao oficial do site python.org
call :install_python_from "https://www.python.org/ftp/python/3.12.7/python-3.12.7-amd64.exe"
if not defined PYEXE call :install_python_from "https://www.python.org/ftp/python/3.12.6/python-3.12.6-amd64.exe"
if not defined PYEXE call :install_python_from "https://www.python.org/ftp/python/3.11.9/python-3.11.9-amd64.exe"
if not defined PYEXE goto :err_python
:py_ok
echo          [OK] Python pronto: %PYEXE%
call :log "Python: %PYEXE%"

call :step 5 "Criando o ambiente do programa"
if exist "%VPY%" goto :venv_ok
"%PYEXE%" -m venv "%VENV%" >> "%LOG%" 2>&1
if not exist "%VPY%" goto :err_venv
:venv_ok
echo          [OK] Ambiente pronto.

call :step 6 "Instalando as bibliotecas, isso pode demorar"
:dep_retry
set /a ATTEMPT+=1
echo          Tentativa !ATTEMPT! de 3 ...
"%VPY%" -m pip install --disable-pip-version-check --no-input --upgrade pip >> "%LOG%" 2>&1
"%VPY%" -m pip install --disable-pip-version-check --no-input -r "%SRC%\requirements.txt" >> "%LOG%" 2>&1
if not errorlevel 1 goto :deps_ok
if !ATTEMPT! GEQ 3 goto :err_pip
echo          Falha no download. Nova tentativa em 5 segundos...
timeout /t 5 >nul 2>&1
goto :dep_retry
:deps_ok
"%VPY%" -m pip install --disable-pip-version-check --no-input pyinstaller >> "%LOG%" 2>&1
if errorlevel 1 goto :err_pip
echo          [OK] Bibliotecas instaladas.

call :step 7 "Verificando o programa"
pushd "%SRC%"
"%VPY%" -c "import PySide6, psutil, app.config, app.database, app.supabase_client, app.sql_generator, app.detector, app.groups, app.launcher, app.local_api, app.automations, app.icon_builder, app.monitor, app.backup, app.ui.bulk_launch_page, app.ui.main_window; print('verificacao ok')" >> "%LOG%" 2>&1
set "CHECK_RC=%ERRORLEVEL%"
popd
if not "%CHECK_RC%"=="0" goto :err_imports
echo          [OK] Tudo verificado.

call :step 8 "Gerando o executavel, isso pode demorar"
pushd "%SRC%"
"%VPY%" -c "from app.icon_builder import ensure_app_icon; ensure_app_icon('assets\\icon.ico')" >> "%LOG%" 2>&1
"%VPY%" -m PyInstaller --noconfirm --clean --onefile --windowed --icon assets\icon.ico --add-data "assets;assets" --name ChromeProfileManager --hidden-import psutil --hidden-import sqlite3 --collect-submodules app main.py >> "%LOG%" 2>&1
set "BUILD_RC=%ERRORLEVEL%"
popd
if not exist "%SRC%\dist\ChromeProfileManager.exe" goto :err_build
copy /y "%SRC%\dist\ChromeProfileManager.exe" "%EXE%" >nul 2>&1
if not exist "%EXE%" goto :err_build
echo          [OK] ChromeProfileManager.exe gerado.

call :step 9 "Criando atalhos e configuracoes iniciais"
pushd "%SRC%"
"%VPY%" -c "from app.config import Config; c=Config.load(); c.save(); print('configuracao inicial criada')" >> "%LOG%" 2>&1
popd
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='SilentlyContinue'; $s=New-Object -ComObject WScript.Shell; $d=[Environment]::GetFolderPath('Desktop'); $l=$s.CreateShortcut((Join-Path $d 'Chrome Profile Manager.lnk')); $l.TargetPath='%EXE%'; $l.WorkingDirectory='%ROOT%'; $l.IconLocation='%EXE%,0'; $l.Description='Chrome Profile Manager'; $l.Save(); $m=Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Chrome Profile Manager.lnk'; $l2=$s.CreateShortcut($m); $l2.TargetPath='%EXE%'; $l2.WorkingDirectory='%ROOT%'; $l2.IconLocation='%EXE%,0'; $l2.Description='Chrome Profile Manager'; $l2.Save(); exit 0" >> "%LOG%" 2>&1
echo          [OK] Atalhos criados.

echo.
echo   ================================================================
echo     INSTALACAO CONCLUIDA COM SUCESSO
echo   ================================================================
echo.
echo     Programa .... %EXE%
echo     Atalhos ..... Area de Trabalho e Menu Iniciar
echo     Log ......... %LOG%
echo.
echo   Abrindo o Chrome Profile Manager...
call :log "==== Instalacao concluida ===="
timeout /t 3 >nul 2>&1
start "" "%EXE%"
timeout /t 2 >nul 2>&1
exit /b 0

:find_python
set "PYEXE="
for %%V in (313 312 311 310) do (
  if not defined PYEXE if exist "%LOCALAPPDATA%\Programs\Python\Python%%V\python.exe" set "PYEXE=%LOCALAPPDATA%\Programs\Python\Python%%V\python.exe"
)
if defined PYEXE goto :find_python_verify
where py >nul 2>&1
if not errorlevel 1 (
  for /f "delims=" %%P in ('py -3 -c "import sys;print(sys.executable)" 2^>nul') do set "PYEXE=%%P"
)
:find_python_verify
if not defined PYEXE exit /b 1
"%PYEXE%" -c "import sys; raise SystemExit(0 if sys.version_info>=(3,9) else 1)" >nul 2>&1
if errorlevel 1 (
  set "PYEXE="
  exit /b 1
)
exit /b 0

:install_python_from
echo          Baixando: %~1
call :log "Baixando Python de %~1"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri '%~1' -OutFile $env:PY_TMP -UseBasicParsing; exit 0 } catch { exit 1 }" >> "%LOG%" 2>&1
if errorlevel 1 exit /b 1
if not exist "%PY_TMP%" exit /b 1
echo          Instalando o Python, pode levar alguns minutos...
start /wait "" "%PY_TMP%" /quiet InstallAllUsers=0 PrependPath=1 Include_test=0 Include_doc=0 Include_launcher=1 Include_pip=1 Shortcuts=0
call :log "Instalador do Python executado"
del /q "%PY_TMP%" >nul 2>&1
call :find_python
exit /b 0

:step
set /a "filled=%~1*20/9"
set "bar="
for /l %%i in (1,1,20) do (
  if %%i leq !filled! (set "bar=!bar!#") else (set "bar=!bar!-")
)
echo.
echo   [%~1/9] %~2
echo          [!bar!]
call :log "Passo %~1: %~2"
exit /b 0

:log
echo [%DATE% %TIME%] %~1>>"%LOG%"
exit /b 0

:err_folders
echo.
echo   [ERRO] Nao foi possivel criar a pasta do programa em:
echo          %ROOT%
echo          Verifique se o antivirus esta bloqueando a pasta e tente novamente.
call :log "ERRO: falha ao criar pastas"
goto :fail

:err_extract
echo.
echo   [ERRO] Nao foi possivel preparar os arquivos do programa.
echo          Baixe o instalador novamente e execute de uma pasta local,
echo          por exemplo Downloads ou Area de Trabalho.
call :log "ERRO: falha ao extrair arquivos"
goto :fail

:err_python
echo.
echo   [ERRO] Nao foi possivel instalar o Python automaticamente.
echo          Verifique sua conexao com a internet e execute o instalador
echo          novamente. Se o problema continuar, instale o Python em
echo          python.org e rode este instalador de novo.
call :log "ERRO: Python indisponivel"
goto :fail

:err_venv
echo.
echo   [ERRO] Nao foi possivel criar o ambiente do programa.
echo          Feche o programa se ele estiver aberto e tente novamente.
call :log "ERRO: falha ao criar ambiente"
goto :fail

:err_pip
echo.
echo   [ERRO] Nao foi possivel baixar as bibliotecas do programa.
echo          Verifique a internet ou a rede, aguarde um minuto e
echo          execute o instalador novamente.
call :log "ERRO: falha ao instalar bibliotecas"
goto :fail

:err_imports
echo.
echo   [ERRO] As bibliotecas foram instaladas mas o programa nao abriu.
echo          Execute o instalador novamente. Se continuar, envie o arquivo
echo          de log para o suporte: %LOG%
call :log "ERRO: verificacao de modulos falhou"
goto :fail

:err_build
echo.
echo   [ERRO] Nao foi possivel gerar o ChromeProfileManager.exe.
echo          O antivirus pode ter bloqueado a criacao do arquivo.
echo          Libere a pasta %ROOT% no antivirus e tente novamente.
call :log "ERRO: falha ao Gerar executavel"
goto :fail

:fail
echo.
echo   ----------------------------------------------------------------
echo     A instalacao nao foi concluida.
echo   ----------------------------------------------------------------
echo.
echo     Detalhes tecnicos foram salvos em:
echo     %LOG%
echo.
echo     Pressione qualquer tecla para fechar esta janela.
echo.
pause
exit /b 1

:PAYLOAD_START
###PAYLOAD###
@@PAYLOAD@@
###END###
`;

function wrapLines(text, width) {
  const lines = [];
  for (let i = 0; i < text.length; i += width) {
    lines.push(text.slice(i, i + width));
  }
  return lines.join("\r\n");
}

export function buildInstaller() {
  const files = {};
  for (const path of PROJECT_FILES) {
    files[path] = CODE[path] ?? "";
  }
  const win11Report = generateWin11ValidationReportMarkdown();
  const supaReport = generateSupabaseValidationReportMarkdown();
  files["CHROME_PROFILE_MANAGER_DATABASE.sql"] = generateCompleteSql();
  files["LEIA-ME.txt"] = LEIA_ME;
  files["RELATORIO_VALIDACAO_WINDOWS11.md"] = win11Report;
  files["RELATORIO_VALIDACAO_SUPABASE.md"] = supaReport;
  for (const doc of DOCUMENT_EXPORTS) {
    files[`documentacao/${doc.filename}`] = doc.generate();
  }
  for (const vk of VALIDATION_KIT_FILES) {
    files[vk.zipPath] = vk.content;
  }

  const bytes = new TextEncoder().encode(JSON.stringify(files));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  const encoded = wrapLines(btoa(binary), 76);

  const bat = BAT_TEMPLATE.replace("@@PAYLOAD@@", () => encoded);
  const normalized = bat.replace(/\r?\n/g, "\r\n");

  return {
    bat: normalized,
    stats: {
      files: Object.keys(files).length,
      payloadBytes: bytes.length,
      batBytes: normalized.length,
      lines: normalized.split("\r\n").length,
      markersOk: normalized.includes(PAYLOAD_START) && normalized.includes(PAYLOAD_END),
      payloadOk: !normalized.includes("@@PAYLOAD@@"),
      emptyFiles: PROJECT_FILES.filter((path) => !CODE[path]),
    },
  };
}

export const INSTALLER_FILENAME = "01_INSTALAR_CHROME_MANAGER.bat";