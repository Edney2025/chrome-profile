# MANUAL DE INSTALACAO — CHROME PROFILE MANAGER v2.0.0

## Requisitos
- Windows 11 64 bits
- Google Chrome instalado
- Conexao com internet apenas na primeira instalacao (para baixar Python/PySide6/psutil, caso nao existam)

## Opcao A — Instalacao Automatica em 1 Clique (Recomendada)
1. Baixe `01_INSTALAR_CHROME_MANAGER.bat` (direto no portal ou dentro do `ChromeProfileManager_v2.0.0.zip`).
2. De dois cliques no arquivo `.bat`. Se o Windows SmartScreen exibir aviso, clique em **Mais informacoes -> Executar assim mesmo**.
3. O instalador verifica Windows 64 bits, extrai os 53 arquivos, instala Python 3.12 (se faltar), cria `.venv`, instala `PySide6` e `psutil`, gera `assets\icon.ico`, compila `ChromeProfileManager.exe` com `--icon assets\icon.ico --add-data "assets;assets" --collect-submodules app --hidden-import sqlite3` e cria os atalhos na Area de Trabalho e Menu Iniciar.

## Opcao B — Execucao Manual com Python
1. Extraia o ZIP completo para uma pasta local (ex: `C:\ChromeProfileManager`).
2. Execute `install.bat` para criar `.venv` e instalar dependencias.
3. Execute `run.bat` para abrir o aplicativo ou `build.bat` para gerar `dist\ChromeProfileManager.exe`.

## Pastas Utilizadas e Seguranca do Chrome
- Instalacao: `%LOCALAPPDATA%\ChromeProfileManager`
- Dados do programa (`config.json`, `sites.json`, `cpm_local.db`, `backups/`, `logs/`): `%APPDATA%\ChromeProfileManager`
- Os perfis originais em `%LOCALAPPDATA%\Google\Chrome\User Data` **nunca** sao copiados, alterados ou removidos (nem na desinstalacao via `uninstall.bat`).
