import CODE from "./code";

export const GROUPS = ["Raiz", "Núcleo", "Interface", "Scripts"];

export const FILE_META = [
  { path: "main.py", group: "Raiz", lang: "python", note: "Ponto de entrada: cria a janela, aplica o tema e inicia a aplicação." },

  { path: "app/__init__.py", group: "Núcleo", lang: "python", note: "Pacote principal, versão do programa." },
  { path: "app/paths.py", group: "Núcleo", lang: "python", note: "Localiza o chrome.exe, a pasta User Data e as pastas do app." },
  { path: "app/config.py", group: "Núcleo", lang: "python", note: "Configurações em JSON: caminho do Chrome, modo de abertura, atraso." },
  { path: "app/logger.py", group: "Núcleo", lang: "python", note: "Log rotativo em arquivo, usado por todas as telas." },
  { path: "app/detector.py", group: "Núcleo", lang: "python", note: "Le o Local State, lê o info_cache e varre as pastas de perfil." },
  { path: "app/sites.py", group: "Núcleo", lang: "python", note: "Cadastro de sites em JSON, com validação de URL." },
  { path: "app/launcher.py", group: "Núcleo", lang: "python", note: "Abre e fecha perfis com psutil, rastreando só o que ele iniciou." },
  { path: "app/theme.py", group: "Núcleo", lang: "python", note: "Tema escuro completo em QSS, paleta e fontes." },

  { path: "app/ui/__init__.py", group: "Interface", lang: "python", note: "Pacote da interface." },
  { path: "app/ui/widgets.py", group: "Interface", lang: "python", note: "Cartão de perfil, badge de status, chips de site, cartões de estatística." },
  { path: "app/ui/workers.py", group: "Interface", lang: "python", note: "Threads de abertura e fechamento para não travar a interface." },
  { path: "app/ui/home_page.py", group: "Interface", lang: "python", note: "Tela inicial: perfis, busca, sites, abrir e fechar." },
  { path: "app/ui/sites_page.py", group: "Interface", lang: "python", note: "Tela de sites: adicionar, editar e excluir." },
  { path: "app/ui/settings_page.py", group: "Interface", lang: "python", note: "Tela de configurações e testes de caminho." },
  { path: "app/ui/logs_page.py", group: "Interface", lang: "python", note: "Visualizador do log com atualização." },
  { path: "app/ui/main_window.py", group: "Interface", lang: "python", note: "Janela principal com menu lateral e troca de telas." },

  { path: "requirements.txt", group: "Scripts", lang: "text", note: "PySide6 e psutil." },
  { path: "install.bat", group: "Scripts", lang: "bat", note: "Cria o ambiente virtual e instala as dependências." },
  { path: "run.bat", group: "Scripts", lang: "bat", note: "Abre o programa usando o ambiente virtual." },
  { path: "build.bat", group: "Scripts", lang: "bat", note: "Gera dist\\ChromeProfileManager.exe com PyInstaller." },
  { path: "README.md", group: "Scripts", lang: "markdown", note: "Instalação, estrutura, segurança e testes." },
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