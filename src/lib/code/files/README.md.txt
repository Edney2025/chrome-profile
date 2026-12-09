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

1. Rode `build.bat` (gera automaticamente `assets\icon.ico` via `app.icon_builder` se ausente).
2. O arquivo final fica em `dist\ChromeProfileManager.exe`.

Para personalizar o icone, substitua `assets\icon.ico` antes de rodar `build.bat`.

## Estrutura

```
main.py                    ponto de entrada (GUI + --serve-api + --run-routine + --repeat-last + --list-profiles)
requirements.txt           dependencias (PySide6, psutil)
install.bat                instalacao das dependencias
run.bat                    executa o programa
build.bat                  gera assets\icon.ico e compila o executavel
uninstall.bat              desinstalacao segura (preserva perfis Chrome)
app\__init__.py            versao 2.0.0 e versao do esquema
app\icon_builder.py        gerador automatico de icone .ico multi-resolucao (16..256px)
app\paths.py               caminhos do Chrome, SQLite, backups e logs
app\config.py              configuracoes JSON (tema, multi-caminhos, bloqueia service_role)
app\logger.py              log rotativo com filtro e limpeza
app\database.py            banco SQLite offline (15 tabelas + sync_queue)
app\supabase_client.py     cliente REST proprio para Supabase
app\sql_generator.py       gerador do arquivo CHROME_PROFILE_MANAGER_DATABASE.sql
app\detector.py            deteccao multi-caminho read-only, validacao de avatar e lockfile
app\sites.py               cadastro ilimitado de sites, categorias, conjuntos e ordenacao de abas
app\groups.py              grupos personalizados de perfis
app\launcher.py            abertura multi-abas isolada por perfil, reinicio e fechamento seguro
app\local_api.py           servidor HTTP localhost autenticado (127.0.0.1:47832) para o portal React
app\automations.py         rotinas, configuracao global/personalizada em massa, autostart e schtasks
app\monitor.py             monitoramento de RAM, CPU e alertas
app\backup.py              backup ZIP, restauracao, update check e uninstall
app\theme.py               tema escuro grafite + tema claro profissional em QSS
app\ui\widgets.py          cartoes de perfil personalizaveis e badges
app\ui\workers.py          threads QThread (deteccao + abertura/fechamento c/ concorrencia, pausar e cancelar)
app\ui\dashboard_page.py   dashboard executiva (10 KPIs + secao interativa MEUS PERFIS CHROME)
app\ui\bulk_launch_page.py tela ABRIR TODOS OS PERFIS (Global/Personalizado, fila, pausar, cancelar e status)
app\ui\home_page.py        tela de perfis, personalizacao de cartoes, grupos e conjuntos
app\ui\sites_page.py       tela de sites, categorias e conjuntos
app\ui\groups_page.py      tela de grupos personalizados
app\ui\automations_page.py rotinas, agendamentos e historico
app\ui\monitor_page.py     monitoramento em tempo real (sistema + por processo)
app\ui\settings_page.py    configuracoes, API localhost, multi-caminhos Chrome, assistente Supabase, SQL e backup
app\ui\logs_page.py        logs do sistema e logs de sincronizacao
app\ui\main_window.py      janela principal (Topbar c/ tema + Sidebar 13 itens + Tray)
```

## Onde ficam os dados do programa

```
%APPDATA%\ChromeProfileManager\config.json
%APPDATA%\ChromeProfileManager\sites.json
%APPDATA%\ChromeProfileManager\cpm_local.db
%APPDATA%\ChromeProfileManager\avatars\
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