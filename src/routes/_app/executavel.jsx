import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Download,
  MousePointerClick,
  Timer,
  CheckCircle2,
  ShieldCheck,
  FolderCheck,
  MonitorCheck,
} from "lucide-react";
import { FILE_COUNT } from "@/lib/project-files";

export const Route = createFileRoute("/_app/executavel")({
  component: InstallerPage,
});

const STEPS = [
  {
    icon: Download,
    title: "Baixe o instalador",
    text: "Um único arquivo: 01_INSTALAR_CHROME_MANAGER.bat",
  },
  {
    icon: MousePointerClick,
    title: "Dê dois cliques nele",
    text: "Se o Windows perguntar, escolha Mais informações e Executar assim mesmo.",
  },
  {
    icon: Timer,
    title: "Aguarde até o fim",
    text: "Ele instala tudo e abre o programa sozinho. Não é preciso digitar nada.",
  },
];

const AUTOMATIC = [
  "Confere se o Windows é 64 bits",
  "Cria a pasta do programa em %LOCALAPPDATA%",
  "Baixa o Python oficial do python.org, se faltar",
  "Cria o ambiente isolado do programa",
  "Instala PySide6 e psutil sozinho",
  "Confere se tudo foi instalado corretamente",
  "Gera o ChromeProfileManager.exe",
  "Cria os atalhos na Área de Trabalho e no Menu Iniciar",
  "Cria as configurações iniciais e abre o programa",
];

const NEEDS = [
  { icon: MonitorCheck, label: "Windows 11 64 bits" },
  { icon: Timer, label: "5 a 10 minutos" },
  { icon: ShieldCheck, label: "Sem senha de administrador" },
  { icon: FolderCheck, label: "Não altera seus perfis do Chrome" },
];

function InstallerPage() {
  return (
    <div className="fade-up">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.24em] text-[#5C7288]">
        Instalação automática
      </p>
      <h1 className="mt-3 font-heading text-[28px] font-semibold tracking-tight text-foreground md:text-[34px]">
        Baixar e instalar
      </h1>
      <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
        Um único arquivo faz tudo: instala o Python, as bibliotecas, gera o
        ChromeProfileManager.exe, cria os atalhos e abre o programa.
      </p>

      <div className="mt-7 flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate font-mono text-[13px] text-foreground">
            01_INSTALAR_CHROME_MANAGER.bat
          </p>
          <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">
            Já vem com os {FILE_COUNT} arquivos do projeto + SQL oficial + LEIA-ME embutidos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="lg" className="h-12 shrink-0 px-6 text-[13.5px] font-semibold">
            <a href="/api/public-routes/instalador" download>
              <Download className="mr-2 h-4 w-4" />
              Baixar instalador (.bat)
            </a>
          </Button>
          <Button
            asChild
            size="lg"
            variant="secondary"
            className="h-12 shrink-0 px-5 text-[13px] font-semibold"
          >
            <a href="/api/public-routes/pacote-zip" download>
              <Download className="mr-2 h-4 w-4" />
              Pacote completo (.zip)
            </a>
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <div key={step.title} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <step.icon className="h-4 w-4 text-[#5EA0FF]" strokeWidth={1.8} />
              <span className="font-mono text-[10px] text-[#54677A]">0{index + 1}</span>
            </div>
            <p className="mt-3 text-[12.5px] font-semibold text-foreground">{step.title}</p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
              {step.text}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {NEEDS.map((item) => (
          <span
            key={item.label}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-[#0B1117] px-2.5 py-1.5 text-[11.5px] text-muted-foreground"
          >
            <item.icon className="h-3.5 w-3.5 text-[#5C7288]" strokeWidth={1.8} />
            {item.label}
          </span>
        ))}
      </div>

      <h2 className="mt-11 font-heading text-[17px] font-semibold tracking-tight text-foreground">
        O que o instalador faz sozinho
      </h2>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {AUTOMATIC.map((item) => (
          <div key={item} className="flex items-start gap-2.5 rounded-lg bg-card px-3 py-2.5">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22C55E]" strokeWidth={2} />
            <p className="text-[12px] leading-relaxed text-muted-foreground">{item}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-xl border border-[#3A2E14] bg-[#1A1409] p-4">
        <p className="text-[12.5px] font-semibold text-[#F5C86B]">Antes de baixar, saiba</p>
        <p className="mt-2 text-[12px] leading-relaxed text-[#C9B88F]">
          O ChromeProfileManager.exe é gerado dentro do seu computador durante a instalação, porque
          um programa do Windows só pode ser compilado em uma máquina Windows. O instalador faz essa
          parte por você, sem terminal e sem comandos. Se algo falhar, ele mostra a explicação em
          português e grava um log em{" "}
          <span className="font-mono text-[11px]">
            %LOCALAPPDATA%\ChromeProfileManager\logs
          </span>
          .
        </p>
      </div>
    </div>
  );
}