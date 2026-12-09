import CODE from "./code";

export const GROUPS = ["Raiz", "Núcleo", "Dados & Supabase", "Interface", "Scripts"];

export const FILE_META = [
  { path: "main.py", group: "Raiz", lang: "python", note: "Ponto de entrada: GUI principal e execucao agendada headless (--run-routine)." },

  { path: "app/__init__.py", group: "Núcleo", lang: "python", note: "Pacote principal, versao 2.0.0 e versao do esquema." },
  { path: "app/paths.py", group: "Núcleo", lang: "python", note: "Localiza chrome.exe, User Data, SQLite, backups, avatares e logs." },
  { path: "app/config.py", group: "Núcleo", lang: "python", note: "Configuracoes em JSON com bloqueio estrito contra chave service_role." },
  { path: "app/logger.py", group: "Núcleo", lang: "python", note: "Log rotativo com filtros por nivel e busca textual." },
  { path: "app/detector.py", group: "Núcleo", lang: "python", note: "Deteccao automatica de perfis, avatares, lockfile e metadados locais." },
  { path: "app/sites.py", group: "Núcleo", lang: "python", note: "Cadastro ilimitado de sites, categorias, favoritos e conjuntos." },
  { path: "app/groups.py", group: "Núcleo", lang: "python", note: "Grupos personalizados de perfis com auto-inicializacao." },
  { path: "app/launcher.py", group: "Núcleo", lang: "python", note: "Abertura multi-abas, reinicio e fechamento seguro restrito aos PIDs gerenciados." },
  { path: "app/automations.py", group: "Núcleo", lang: "python", note: "Rotinas, sessoes, repeticao e agendamentos no Windows Task Scheduler." },
  { path: "app/icon_builder.py", group: "Núcleo", lang: "python", note: "Gerador de icone .ico multi-resolucao em Python puro para exe e tray." },
  { path: "app/monitor.py", group: "Núcleo", lang: "python", note: "Monitoramento real de RAM, CPU, janelas e alertas de memoria." },
  { path: "app/backup.py", group: "Núcleo", lang: "python", note: "Backup ZIP, restauracao validada, atualizacao segura e desinstalacao limpa." },
  { path: "app/theme.py", group: "Núcleo", lang: "python", note: "Tema escuro profissional em QSS (Topbar, 2 sidebars, abas e cartoes)." },
  { path: "app/local_api.py", group: "Núcleo", lang: "python", note: "Servidor HTTP localhost (127.0.0.1) autenticado e controlador de fila concorrente." },

  { path: "app/database.py", group: "Dados & Supabase", lang: "python", note: "Banco SQLite local offline (15 tabelas + fila de sincronizacao)." },
  { path: "app/supabase_client.py", group: "Dados & Supabase", lang: "python", note: "Cliente REST Supabase proprio (sem service_role) com verificacao e sync." },
  { path: "app/sql_generator.py", group: "Dados & Supabase", lang: "python", note: "Gerador oficial do script CHROME_PROFILE_MANAGER_DATABASE.sql em 9 secoes." },

  { path: "app/ui/__init__.py", group: "Interface", lang: "python", note: "Pacote da interface." },
  { path: "app/ui/widgets.py", group: "Interface", lang: "python", note: "Cartoes de perfil personalizaveis, icone/imagem/cor, badges e toast." },
  { path: "app/ui/workers.py", group: "Interface", lang: "python", note: "Threads com pausar, retomar, cancelar e tarefas assincronas Supabase." },
  { path: "app/ui/dashboard_page.py", group: "Interface", lang: "python", note: "Dashboard principal com 10 indicadores reais, recentes, favoritos, grupos, locks e historico." },
  { path: "app/ui/bulk_launch_page.py", group: "Interface", lang: "python", note: "Tela ABRIR TODOS OS PERFIS com modo Global/Personalizado, ordem de abas e fila pausavel." },
  { path: "app/ui/home_page.py", group: "Interface", lang: "python", note: "Tela de perfis: filtros, personalizacao de cartoes, grupos, conjuntos e acoes." },
  { path: "app/ui/sites_page.py", group: "Interface", lang: "python", note: "Tela de sites, categorias e conjuntos com abertura em 1 clique." },
  { path: "app/ui/groups_page.py", group: "Interface", lang: "python", note: "Tela de grupos personalizados de perfis e inicializacao automatica." },
  { path: "app/ui/automations_page.py", group: "Interface", lang: "python", note: "Tela de rotinas, agendamentos Windows e historico de operacoes." },
  { path: "app/ui/monitor_page.py", group: "Interface", lang: "python", note: "Tela de monitoramento em tempo real de RAM, CPU, janelas e locks." },
  { path: "app/ui/settings_page.py", group: "Interface", lang: "python", note: "Configuracoes, servidor localhost, assistente Supabase (7 passos), gerador SQL e backup." },
  { path: "app/ui/logs_page.py", group: "Interface", lang: "python", note: "Visualizador de logs do sistema e logs de sincronizacao Supabase." },
  { path: "app/ui/main_window.py", group: "Interface", lang: "python", note: "Janela principal com Topbar, Sidebar Principal (13 itens) e Segunda Sidebar Contextual." },

  { path: "requirements.txt", group: "Scripts", lang: "text", note: "PySide6 e psutil." },
  { path: "install.bat", group: "Scripts", lang: "bat", note: "Cria o ambiente virtual e instala as dependencias." },
  { path: "run.bat", group: "Scripts", lang: "bat", note: "Abre o programa usando o ambiente virtual." },
  { path: "build.bat", group: "Scripts", lang: "bat", note: "Gera dist\\ChromeProfileManager.exe com PyInstaller." },
  { path: "uninstall.bat", group: "Scripts", lang: "bat", note: "Desinstalacao segura preservando 100% dos perfis do Chrome." },
  { path: "README.md", group: "Scripts", lang: "markdown", note: "Instalacao, estrutura, seguranca, Supabase e testes." },
];

export function getFile(path) {
  const meta =
    FILE_META.find((item) => item.path === path) ||
    FILE_META.find((item) => item.path === "main.py");
  return { ...meta, code: CODE[path] || "" };
}

export const FILE_COUNT = FILE_META.length;

export const TOTAL_LINES = FILE_META.reduce(
  (total, item) => total + (CODE[item.path] ? CODE[item.path].split("\n").length : 0),
  0
);