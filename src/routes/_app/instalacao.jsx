import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, Terminal, FolderCog, PlayCircle, AlertTriangle, ArrowRight } from "lucide-react";
import { getFile } from "@/lib/project-files";
import CodeBlock from "@/components/CodeBlock";

export const Route = createFileRoute("/_app/instalacao")({
  component: InstallPage,
});

const STEPS = [
  {
    icon: Download,
    title: "1. Baixe os arquivos",
    text: "Use o botão Baixar em cada arquivo da aba Arquivos. Crie a pasta ChromeProfileManager e respeite as subpastas app e app/ui.",
  },
  {
    icon: FolderCog,
    title: "2. Confira a estrutura",
    text: "O main.py precisa ficar na raiz, ao lado do requirements.txt e dos três .bat. Os módulos ficam dentro de app e app/ui.",
  },
  {
    icon: Terminal,
    title: "3. Rode o install.bat",
    text: "Duplo clique. Ele cria a pasta .venv, instala PySide6 e psutil e não altera nada do Python do sistema.",
  },
  {
    icon: PlayCircle,
    title: "4. Rode o run.bat",
    text: "A janela abre já com a detecção automática dos perfis. Se o Chrome não for encontrado, ajuste o caminho em Configurações.",
  },
];

const TROUBLES = [
  {
    title: "Python não encontrado",
    text: "Instale o Python 3.10 ou superior em python.org e marque Add python.exe to PATH. Depois feche e abra o terminal novamente.",
  },
  {
    title: "PySide6 falhou ao instalar",
    text: "Confirme que está no Windows 11 64 bits e use o Python de 64 bits. Rode o install.bat como administrador se a pasta estiver protegida.",
  },
  {
    title: "Nenhum perfil encontrado",
    text: "Em Configurações, aponte a pasta de perfis para %LOCALAPPDATA%\\Google\\Chrome\\User Data e clique em Atualizar perfis.",
  },
  {
    title: "Perfil aparece bloqueado",
    text: "Feche a janela do Chrome que usa esse perfil ou reinicie o computador. O programa avisa no log e não força a abertura.",
  },
];

function InstallPage() {
  const installBat = getFile("install.bat");
  const requirements = getFile("requirements.txt");

  return (
    <div className="fade-up">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.24em] text-[#5C7288]">
        Ambiente local
      </p>
      <h1 className="mt-3 font-heading text-[28px] font-semibold tracking-tight text-foreground md:text-[34px]">
        Instalação
      </h1>
      <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
        Estes são os passos manuais, para quem já usa Python. Para instalar sem digitar nada, use o
        instalador automático.
      </p>

      <Link
        to="/executavel"
        className="mt-6 flex flex-col gap-3 rounded-xl border border-[#1E3A5F] bg-[#0B1A2A] p-4 transition-colors hover:border-[#2C5A8C] sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="text-[12.5px] leading-relaxed text-[#B7CEE6]">
          <strong className="font-semibold text-foreground">Instalação automática:</strong> um único
          arquivo baixa o Python, gera o .exe e cria os atalhos.
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-semibold text-[#5EA0FF]">
          Ir para o instalador
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </Link>

      <h2 className="mt-9 font-heading text-[15px] font-semibold tracking-tight text-foreground">
        Modo manual
      </h2>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {STEPS.map((step) => (
          <div key={step.title} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#12202F] text-[#5EA0FF]">
                <step.icon className="h-4 w-4" strokeWidth={1.8} />
              </span>
              <h3 className="text-[13px] font-semibold text-foreground">{step.title}</h3>
            </div>
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">{step.text}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-11 font-heading text-[17px] font-semibold tracking-tight text-foreground">
        Dependências
      </h2>
      <div className="mt-4">
        <CodeBlock
          code={requirements.code}
          filename="requirements.txt"
          language="text"
          maxHeight="180px"
        />
      </div>

      <h2 className="mt-10 font-heading text-[17px] font-semibold tracking-tight text-foreground">
        install.bat
      </h2>
      <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
        Cria o ambiente virtual, atualiza o pip e instala as dependências. O programa nunca é
        instalado dentro da pasta do Chrome.
      </p>
      <div className="mt-4">
        <CodeBlock code={installBat.code} filename="install.bat" language="bat" maxHeight="420px" />
      </div>

      <h2 className="mt-11 font-heading text-[17px] font-semibold tracking-tight text-foreground">
        Onde o programa grava dados
      </h2>
      <div className="mt-4 rounded-xl border border-border bg-[#080C11] p-4 font-mono text-[11.5px] leading-[1.9] text-[#9DB0C2]">
        <p>%APPDATA%\ChromeProfileManager\config.json</p>
        <p>%APPDATA%\ChromeProfileManager\sites.json</p>
        <p>%APPDATA%\ChromeProfileManager\cpm_local.db</p>
        <p>%APPDATA%\ChromeProfileManager\backups\</p>
        <p>%APPDATA%\ChromeProfileManager\logs\app.log</p>
      </div>

      <h2 className="mt-11 font-heading text-[17px] font-semibold tracking-tight text-foreground">
        Se algo der errado
      </h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {TROUBLES.map((item) => (
          <div key={item.title} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" strokeWidth={2} />
              <h3 className="text-[12.5px] font-semibold text-foreground">{item.title}</h3>
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{item.text}</p>
          </div>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
        <p className="text-[12.5px] text-muted-foreground">Já instalou e quer o executável?</p>
        <Link
          to="/executavel"
          className="rounded-lg bg-[#16283F] px-3 py-2 text-[12px] font-medium text-[#DCE9F7] transition-colors hover:bg-[#1C3554]"
        >
          Gerar ChromeProfileManager.exe
        </Link>
      </div>
    </div>
  );
}