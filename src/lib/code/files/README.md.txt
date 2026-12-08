# Chrome Profile Manager v2.0.0

Gerenciador desktop de perfis do Google Chrome para Windows 11 64 bits.
Detecta automaticamente todos os perfis instalados, abre os sites escolhidos em
cada perfil, organiza grupos, conjuntos, rotinas, agendamentos e monitoramento, e
fecha apenas as janelas que ele mesmo iniciou.

Funciona 100% offline com SQLite local e oferece sincronizacao opcional com um
banco proprio no Supabase (sem dependencia de plataformas externas).

## Requisitos

- Windows 11 64 bits
- Python 3.10 ou superior (marque "Add python.exe to PATH" na instalacao)
- Google Chrome instalado

## Instalacao

1. Extraia a pasta do projeto (ou execute `01_INSTALAR_CHROME_MANAGER.bat`).
2. Clique duas vezes em `install.bat` (cria `.venv` e instala PySide6 e psutil).
3. Clique duas vezes em `run.bat` para abrir o programa.

## Gerar o executavel

1. Rode `build.bat`.
2. O arquivo final fica em `dist\ChromeProfileManager.exe`.

Para usar um icone proprio, coloque `assets\icon.ico` e acrescente ao comando do
`build.bat` o parametro `--icon assets\icon.ico`.

## Estrutura

```
main.py                    ponto de entrada (GUI + --run-routine)
requirements.txt           dependencias (PySide6, psutil)
install.bat                instalacao das dependencias
run.bat                    executa o programa
build.bat                  gera o executavel
uninstall.bat              desinstalacao segura (preserva perfis Chrome)
app\__init__.py            versao 2.0.0 e versao do esquema
app\paths.py               caminhos do Chrome, SQLite, backups e logs
app\config.py              configuracoes JSON (bloqueia service_role)
app\logger.py              log rotativo com filtro e limpeza
app\database.py            banco SQLite offline (15 tabelas + sync_queue)
app\supabase_client.py     cliente REST proprio para Supabase
app\sql_generator.py       gerador do arquivo CHROME_PROFILE_MANAGER_DATABASE.sql
app\detector.py            deteccao automatica, avatares e lockfile
app\sites.py               cadastro ilimitado de sites, categorias e conjuntos
app\groups.py              grupos personalizados de perfis
app\launcher.py            abertura multi-abas, reinicio e fechamento seguro
app\automations.py         rotinas, sessoes e agendamentos Windows (schtasks)
app\monitor.py             monitoramento de RAM, CPU e alertas
app\backup.py              backup ZIP, restauracao, update check e uninstall
app\theme.py               tema escuro profissional em QSS
app\ui\widgets.py          cartoes de perfil e badges
app\ui\workers.py          threads com pausar, retomar e cancelar
app\ui\home_page.py        tela inicial com perfis, grupos e conjuntos
app\ui\sites_page.py       tela de sites, categorias e conjuntos
app\ui\groups_page.py      tela de grupos personalizados
app\ui\automations_page.py rotinas, agendamentos e historico
app\ui\monitor_page.py     monitoramento em tempo real
app\ui\settings_page.py    configuracoes, assistente Supabase, SQL e backup
app\ui\logs_page.py        logs do sistema e logs de sincronizacao
app\ui\main_window.py      janela principal (Topbar + 2 sidebars + tray)
```

## Onde ficam os dados do programa

```
%APPDATA%\ChromeProfileManager\config.json
%APPDATA%\ChromeProfileManager\sites.json
%APPDATA%\ChromeProfileManager\cpm_local.db
%APPDATA%\ChromeProfileManager\backups\
%APPDATA%\ChromeProfileManager\logs\app.log
```

Nada e gravado dentro da pasta do Chrome.

## Seguranca e Supabase

- O programa nunca escreve, move ou apaga arquivos do Chrome.
- Nenhuma senha, cookie ou sessao e copiada, exportada ou enviada ao Supabase.
- O fechamento atinge apenas os processos iniciados pelo gerenciador.
- Chaves administrativas (`service_role` / `sb_secret_`) sao bloqueadas por padrao.
- Se a internet cair ou o Supabase estiver fora, o app continua operando via SQLite.