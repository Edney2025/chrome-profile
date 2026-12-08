import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { Outlet } from "@tanstack/react-router";
import { Database, Activity, FolderCode, Package, ShieldCheck } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import MobileBar from "@/components/MobileBar";
import { FILE_COUNT } from "@/lib/project-files";
import { computeProgressSummary } from "@/lib/progress-data";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

const CONTEXT_MAP = {
  "/": {
    title: "Visão Geral",
    subtitle: "Desktop Python + PySide6 + SQLite + Supabase",
    links: [
      { to: "/arquivos", label: "Explorar código-fonte", icon: FolderCode },
      { to: "/banco-dados", label: "Assistente Supabase & SQL", icon: Database },
      { to: "/progresso", label: "Matriz das 50 melhorias", icon: Activity },
      { to: "/executavel", label: "Baixar instalador .bat", icon: Package },
    ],
  },
  "/arquivos": {
    title: "Código-fonte",
    subtitle: `${FILE_COUNT} arquivos Python, UI, Dados e Scripts`,
    links: [
      { to: "/banco-dados", label: "Gerar SQL oficial (.sql)", icon: Database },
      { to: "/instalacao", label: "Guia de instalação manual", icon: Package },
    ],
  },
  "/banco-dados": {
    title: "Banco & Supabase",
    subtitle: "14 tabelas Supabase + SQLite offline + RLS",
    links: [
      { to: "/progresso", label: "Ver status de validação", icon: Activity },
      { to: "/arquivos", label: "Ver app/supabase_client.py", icon: FolderCode },
    ],
  },
  "/progresso": {
    title: "Auditoria & Matriz",
    subtitle: "Etapas reais, 50 melhorias e remoção Base44",
    links: [
      { to: "/banco-dados", label: "Conectar Supabase", icon: Database },
      { to: "/executavel", label: "Ir para o instalador", icon: Package },
    ],
  },
};

function AppLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const context = CONTEXT_MAP[pathname] || CONTEXT_MAP["/"];
  const summary = computeProgressSummary();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <MobileBar />
      <div className="flex">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Topbar */}
          <header className="sticky top-0 z-20 hidden items-center justify-between border-b border-border bg-[#0A0E13]/90 px-8 py-3 backdrop-blur md:flex">
            <div className="flex items-center gap-3">
              <span className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-[#DCE9F7]">
                v2.0.0
              </span>
              <span className="text-[12px] text-muted-foreground">
                {FILE_COUNT} arquivos · Etapas {summary.completedStages}/{summary.totalStages} (
                {summary.stagePercent}%)
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D4E32] bg-[#0B1D13] px-2.5 py-1 text-[11px] text-[#86EFAC]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Independente · SQLite Offline + Supabase
              </span>
              <Link
                to="/banco-dados"
                className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:bg-secondary"
              >
                Supabase & SQL
              </Link>
              <Link
                to="/progresso"
                className="rounded-lg bg-[#132132] px-2.5 py-1 text-[11.5px] font-medium text-[#DCE9F7] transition-colors hover:bg-[#192D45]"
              >
                50 Melhorias
              </Link>
            </div>
          </header>

          <div className="flex min-w-0 flex-1">
            <main className="min-w-0 flex-1 px-5 py-8 md:px-10 md:py-10 lg:px-12">
              <div className="mx-auto w-full max-w-5xl">
                <Outlet />
              </div>
            </main>

            {/* Segunda Sidebar Contextual */}
            <aside className="hidden w-[228px] shrink-0 border-l border-border bg-[#090D12] px-4 py-8 xl:block">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#54677A]">
                Contexto atual
              </p>
              <p className="mt-2 text-[13px] font-semibold text-foreground">{context.title}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                {context.subtitle}
              </p>

              <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.2em] text-[#54677A]">
                Atalhos rápidos
              </p>
              <div className="mt-2.5 flex flex-col gap-1.5">
                {context.links.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="flex items-center gap-2 rounded-lg border border-transparent px-2.5 py-2 text-[12px] text-muted-foreground transition-colors hover:border-border hover:bg-card hover:text-foreground"
                  >
                    <item.icon className="h-3.5 w-3.5 text-[#5EA0FF]" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                ))}
              </div>

              <div className="mt-8 rounded-xl border border-border bg-card p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                  Segurança
                </p>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  Zero dependências Base44. Sem chave <span className="font-mono">service_role</span>{" "}
                  no cliente. Perfis Chrome intactos.
                </p>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}