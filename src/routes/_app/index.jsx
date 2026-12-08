import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Radar,
  Layers,
  ShieldCheck,
  Globe2,
  SlidersHorizontal,
  ScrollText,
  Terminal,
  Package,
  AlertTriangle,
  Check,
} from "lucide-react";
import { FILE_COUNT, TOTAL_LINES } from "@/lib/project-files";

export const Route = createFileRoute("/_app/")({
  component: OverviewPage,
});

const FEATURES = [
  {
    icon: Radar,
    title: "Detecção automática",
    text: "Lê o Local State do Chrome, o info_cache e varre a pasta User Data. Encontra Default, Profile 1, Profile 2 e todos os demais, sem cadastro manual.",
  },
  {
    icon: Layers,
    title: "Abertura em massa",
    text: "Selecione vários perfis e vários sites. Cada perfil abre em sua própria janela, com a sessão original, em sequência ou em paralelo.",
  },
  {
    icon: ShieldCheck,
    title: "Fechamento seguro",
    text: "Só encerra processos que o próprio gerenciador iniciou. Nunca toca em janelas abertas por você fora do programa.",
  },
  {
    icon: Globe2,
    title: "Sites editáveis",
    text: "Google, YouTube, Facebook, Instagram, TikTok, WhatsApp e qualquer URL válida, com edição e exclusão.",
  },
  {
    icon: SlidersHorizontal,
    title: "Configurações reais",
    text: "Caminho do Chrome, pasta de perfis, detecção ao iniciar, atraso entre aberturas e limite de paralelismo, salvos em JSON.",
  },
  {
    icon: ScrollText,
    title: "Log e estabilidade",
    text: "Todo erro vai para um log rotativo com tela própria de leitura. Perfis bloqueados ou indisponíveis são tratados.",
  },
];

const STEPS = [
  "Localiza o chrome.exe nos três caminhos padrão do Windows e aceita um caminho manual.",
  "Lê o arquivo Local State da pasta User Data, onde o Chrome guarda a lista de perfis.",
  "Cruza o info_cache (nome amigável e conta Google) com a varredura de pastas Default e Profile N.",
  "Confirma cada pasta pela presença de Preferences, ignorando diretórios vazios ou quebrados.",
  "Ordena pelo último uso e entrega os cartões na tela, com nome, diretório e status.",
];

const TREE = `ChromeProfileManager/
├─ main.py
├─ requirements.txt
├─ install.bat
├─ run.bat
├─ build.bat
├─ uninstall.bat
├─ README.md
└─ app/
   ├─ paths.py / config.py / logger.py
   ├─ database.py / supabase_client.py / sql_generator.py
   ├─ detector.py / sites.py / groups.py
   ├─ launcher.py / automations.py / monitor.py
   ├─ backup.py / theme.py
   └─ ui/
      ├─ widgets.py / workers.py
      ├─ home_page.py / sites_page.py / groups_page.py
      ├─ automations_page.py / monitor_page.py
      └─ settings_page.py / logs_page.py / main_window.py`;

const SAFETY = [
  "Nenhum arquivo do Chrome é escrito, movido ou apagado.",
  "Senhas, cookies e sessões nunca são copiadas nem exportadas.",
  "Um perfil já aberto não é aberto de novo, evitando janelas duplicadas.",
  "O fechamento usa apenas os PIDs registrados na abertura.",
  "Chave service_role / sb_secret_ é bloqueada no código e na interface.",
  "Configurações e banco offline ficam em %APPDATA%\\ChromeProfileManager.",
];

function OverviewPage() {
  return (
    <div className="fade-up">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.24em] text-[#5C7288]">
        Chrome Profile Manager v2.0.0 · Windows 11
      </p>
      <h1 className="mt-3 font-heading text-[34px] font-semibold leading-[1.1] tracking-tight text-foreground md:text-[44px]">
        Chrome Profile Manager
      </h1>
      <p className="mt-4 max-w-2xl text-[14.5px] leading-relaxed text-muted-foreground">
        Aplicativo desktop em Python 3, PySide6, SQLite offline e integração opcional com Supabase
        próprio. Detecta perfis do Chrome, organiza grupos, conjuntos de sites, rotinas e
        agendamentos, monitora RAM/CPU e fecha apenas os processos iniciados pelo gerenciador.
      </p>

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Link
          to="/arquivos"
          className="group inline-flex items-center gap-2 rounded-xl bg-[#2F6FEB] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#3D7CF7]"
        >
          Ver os {FILE_COUNT} arquivos
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
        <Link
          to="/banco-dados"
          className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-[13px] font-medium text-foreground transition-colors hover:border-[#2C4257] hover:bg-secondary"
        >
          Supabase & Gerador SQL
        </Link>
        <Link
          to="/progresso"
          className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-[13px] font-medium text-foreground transition-colors hover:border-[#2C4257] hover:bg-secondary"
        >
          Progresso & 50 Melhorias
        </Link>
      </div>

      <div className="mt-8 flex items-start gap-3 rounded-xl border border-[#4A3A18] bg-[#1A1408] p-4">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
        <p className="text-[12.5px] leading-relaxed text-[#D9C9A6]">
          O executável .exe e a interface PySide6 devem ser validados em máquina Windows 11 com{" "}
          <span className="font-mono text-[11.5px] text-[#F2D9A6]">build.bat</span> ou{" "}
          <span className="font-mono text-[11.5px] text-[#F2D9A6]">01_INSTALAR_CHROME_MANAGER.bat</span>.
          O núcleo lógico em Python 3.11 foi verificado neste ambiente.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: "Arquivos", value: String(FILE_COUNT) },
          { label: "Linhas de código", value: TOTAL_LINES ? String(TOTAL_LINES) : "—" },
          { label: "Tabelas (SQLite/Supa)", value: "15 / 14" },
          { label: "Melhorias A-E", value: "50" },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-border bg-card px-4 py-3.5">
            <p className="font-heading text-[20px] font-semibold text-foreground">{item.value}</p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#5C7288]">
              {item.label}
            </p>
          </div>
        ))}
      </div>

      <h2 className="mt-12 font-heading text-[17px] font-semibold tracking-tight text-foreground">
        O que já está resolvido
      </h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {FEATURES.map((feature) => (
          <div
            key={feature.title}
            className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-[#2C4257]"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#12202F] text-[#5EA0FF]">
                <feature.icon className="h-4 w-4" strokeWidth={1.8} />
              </span>
              <h3 className="text-[13px] font-semibold text-foreground">{feature.title}</h3>
            </div>
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
              {feature.text}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-12 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div>
          <h2 className="font-heading text-[17px] font-semibold tracking-tight text-foreground">
            Como a detecção funciona
          </h2>
          <ol className="mt-4 space-y-3">
            {STEPS.map((step, index) => (
              <li key={index} className="flex gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#12202F] font-mono text-[10px] text-[#5EA0FF]">
                  {index + 1}
                </span>
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">{step}</p>
              </li>
            ))}
          </ol>
        </div>

        <div>
          <h2 className="font-heading text-[17px] font-semibold tracking-tight text-foreground">
            Estrutura do projeto
          </h2>
          <pre className="scroll-thin mt-4 overflow-auto rounded-xl border border-border bg-[#080C11] p-4 font-mono text-[11.5px] leading-[1.75] text-[#9DB0C2]">
            {TREE}
          </pre>
        </div>
      </div>

      <div className="mt-12 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[#22C55E]" strokeWidth={1.8} />
            <h3 className="text-[13px] font-semibold text-foreground">Segurança por padrão</h3>
          </div>
          <ul className="mt-3 space-y-2">
            {SAFETY.map((item) => (
              <li key={item} className="flex gap-2 text-[12.5px] leading-relaxed text-muted-foreground">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22C55E]" strokeWidth={2.2} />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-border bg-gradient-to-br from-[#0F1B2A] to-[#0A0E13] p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <Package className="h-4 w-4 text-[#5EA0FF]" strokeWidth={1.8} />
              <h3 className="text-[13px] font-semibold text-foreground">Próximo passo</h3>
            </div>
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
              Baixe um único arquivo, dê dois cliques e aguarde: o instalador baixa o Python, gera o
              ChromeProfileManager.exe e cria os atalhos na Área de Trabalho e no Menu Iniciar.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to="/executavel"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16283F] px-3 py-2 text-[12px] font-medium text-[#DCE9F7] transition-colors hover:bg-[#1C3554]"
            >
              Baixar instalador
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/instalacao"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-[12px] font-medium text-foreground transition-colors hover:bg-secondary"
            >
              Modo manual
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}