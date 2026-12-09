import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Chrome,
  Cloud,
  CloudOff,
  Database,
  FolderCode,
  Moon,
  Package,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Terminal,
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import MobileBar from "@/components/MobileBar";
import { FILE_COUNT } from "@/lib/project-files";
import { loadSavedSupabaseConfig } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import {
  THEME_STORAGE_KEY,
  WORKSPACE_EVENT,
  createEmptyWorkspace,
  loadWorkspace,
  parseChromeLocalState,
  saveWorkspace,
} from "@/lib/workspace-store";

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

const CONTEXT_MAP = {
  "/arquivos": {
    title: "Código-fonte Desktop",
    subtitle: `${FILE_COUNT} arquivos Python, PySide6, Dados e Scripts`,
    links: [
      { to: "/banco-dados", label: "Gerar SQL oficial (.sql)", icon: Database },
      { to: "/executavel", label: "Baixar instalador .bat", icon: Package },
    ],
  },
  "/banco-dados": {
    title: "Banco & Supabase",
    subtitle: "15 tabelas SQLite · 14 tabelas Supabase + RLS",
    links: [
      { to: "/progresso", label: "Ver status de validação", icon: Activity },
      { to: "/arquivos", label: "Explorar código-fonte", icon: FolderCode },
    ],
  },
  "/progresso": {
    title: "Auditoria & Matriz",
    subtitle: "16 etapas, 50 melhorias e validação Windows 11",
    links: [
      { to: "/banco-dados", label: "Conectar Supabase", icon: Database },
      { to: "/executavel", label: "Ir para o instalador", icon: Package },
    ],
  },
  "/executavel": {
    title: "Instalador Windows 11",
    subtitle: "01_INSTALAR_CHROME_MANAGER.bat + ZIP completo",
    links: [
      { to: "/instalacao", label: "Guia de instalação manual", icon: Terminal },
      { to: "/progresso", label: "Checklist de validação", icon: Activity },
    ],
  },
  "/instalacao": {
    title: "Guia Manual",
    subtitle: "Execução com Python 3.11+ e PyInstaller",
    links: [
      { to: "/executavel", label: "Instalador automático", icon: Package },
      { to: "/arquivos", label: "Explorar módulos app/", icon: FolderCode },
    ],
  },
};

function AppLayout() {
  const location = useRouterState({ select: (s) => s.location });
  const navigate = useNavigate();
  const pathname = location.pathname;
  const isDashboardRoute = pathname === "/";
  const context = CONTEXT_MAP[pathname] || CONTEXT_MAP["/arquivos"];

  const topbarFileRef = useRef(null);
  const [workspace, setWorkspace] = useState(() => createEmptyWorkspace());
  const [supabaseConnected, setSupabaseConnected] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [themeMode, setThemeMode] = useState("dark");

  useEffect(() => {
    const syncState = () => {
      setWorkspace(loadWorkspace());
      const cfg = loadSavedSupabaseConfig();
      setSupabaseConnected(Boolean(cfg.url && cfg.anonKey));
    };
    syncState();

    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      const nextTheme = savedTheme === "light" ? "light" : "dark";
      setThemeMode(nextTheme);
      document.documentElement.classList.toggle("dark", nextTheme !== "light");
      document.documentElement.classList.toggle("light", nextTheme === "light");
    } catch {
      // ignora erro de localStorage
    }

    window.addEventListener(WORKSPACE_EVENT, syncState);
    return () => window.removeEventListener(WORKSPACE_EVENT, syncState);
  }, []);

  const toggleThemeMode = () => {
    const nextTheme = themeMode === "light" ? "dark" : "light";
    setThemeMode(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // ignora erro de localStorage
    }
    document.documentElement.classList.toggle("dark", nextTheme !== "light");
    document.documentElement.classList.toggle("light", nextTheme === "light");
  };

  useEffect(() => {
    if (pathname === "/" && typeof location.search?.q === "string") {
      setSearchText(location.search.q);
    }
  }, [pathname, location.search]);

  const availableProfilesCount = (workspace.profiles || []).filter(
    (p) => p.isAvailable !== false
  ).length;
  const totalProfilesCount = (workspace.profiles || []).length;

  const handleGlobalSearchChange = (value) => {
    setSearchText(value);
    if (pathname === "/") {
      const currentView = location.search?.view || "dashboard";
      const nextView =
        value.trim() && currentView === "dashboard" ? "profiles" : currentView;
      navigate({
        to: "/",
        search: { view: nextView, q: value },
        replace: true,
      });
    }
  };

  const handleGlobalSearchSubmit = (event) => {
    event.preventDefault();
    navigate({
      to: "/",
      search: { view: "profiles", q: searchText },
    });
  };

  const handleTopbarLocalState = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const current = loadWorkspace();
      const merged = parseChromeLocalState(text, current.profiles || []);
      const now = new Date().toISOString();
      const next = {
        ...current,
        profiles: merged,
        chromeSourceLabel: file.name || "Local State",
        lastLocalStateImportAt: now,
        history: [
          {
            id: `hist_${Math.random().toString(36).slice(2, 10)}`,
            operationType: "detect_profiles",
            targetSummary: `${merged.length} perfil(is) importado(s) de ${file.name}`,
            status: "success",
            openedCount: merged.filter((p) => p.isAvailable !== false).length,
            closedCount: 0,
            failedCount: 0,
            createdAt: now,
          },
          ...(current.history || []),
        ].slice(0, 100),
      };
      saveWorkspace(next);
      if (pathname !== "/") {
        navigate({ to: "/", search: { view: "profiles", q: "" } });
      }
    } catch {
      if (pathname !== "/") {
        navigate({ to: "/", search: { view: "dashboard", q: "" } });
      }
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <MobileBar />
      <input
        ref={topbarFileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleTopbarLocalState}
      />

      <div className="flex">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Topbar Profissional */}
          <header className="sticky top-0 z-20 hidden items-center justify-between gap-4 border-b border-border bg-background/95 px-6 py-3 backdrop-blur md:flex">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Link
                to="/"
                search={{ view: "dashboard" }}
                className="flex shrink-0 items-center gap-2 lg:hidden"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2F6FEB] font-heading text-[11px] font-bold text-white">
                  CM
                </span>
              </Link>

              {/* Busca Global */}
              <form onSubmit={handleGlobalSearchSubmit} className="relative w-full max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => handleGlobalSearchChange(e.target.value)}
                  placeholder="Busca global de perfis, apelidos, pastas ou e-mail..."
                  className="w-full rounded-xl border border-border bg-card py-1.5 pl-9 pr-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-[#2F6FEB] focus:outline-none"
                />
              </form>

              <button
                type="button"
                onClick={() => topbarFileRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:border-[#2F6FEB]"
                title="Importar arquivo Local State do Google Chrome"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#2F6FEB] dark:text-[#5EA0FF]" />
                Atualizar perfis
              </button>
            </div>

            {/* Indicadores e Ações à Direita */}
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium",
                  totalProfilesCount > 0
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-[#86EFAC]"
                    : "border-border bg-card text-muted-foreground"
                )}
              >
                <Chrome className="h-3.5 w-3.5" />
                {totalProfilesCount > 0
                  ? `Chrome (${availableProfilesCount}/${totalProfilesCount})`
                  : "Chrome · Local State"}
              </span>

              <Link
                to="/banco-dados"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  supabaseConnected
                    ? "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-[#93C5FD] hover:border-[#2F6FEB]"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {supabaseConnected ? (
                  <Cloud className="h-3.5 w-3.5" />
                ) : (
                  <CloudOff className="h-3.5 w-3.5" />
                )}
                {supabaseConnected ? "Supabase ativo" : "Modo offline"}
              </Link>

              <button
                type="button"
                onClick={toggleThemeMode}
                className="inline-flex items-center justify-center rounded-lg border border-border bg-card p-1.5 text-muted-foreground transition-colors hover:border-[#2F6FEB] hover:text-foreground"
                title={themeMode === "light" ? "Alternar para tema escuro" : "Alternar para tema claro"}
                aria-label={themeMode === "light" ? "Alternar para tema escuro" : "Alternar para tema claro"}
              >
                {themeMode === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>

              <Link
                to="/"
                search={{ view: "settings" }}
                className="inline-flex items-center justify-center rounded-lg border border-border bg-card p-1.5 text-muted-foreground transition-colors hover:border-[#2F6FEB] hover:text-foreground"
                title="Configurações"
                aria-label="Configurações"
              >
                <Settings className="h-4 w-4" />
              </Link>

              <Link
                to="/executavel"
                title="Chrome Profile Manager v2.0.0 — Instalador Windows"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2F6FEB]/50 bg-secondary font-mono text-[11px] font-bold text-foreground"
              >
                v2
              </Link>
            </div>
          </header>

          <div className="flex min-w-0 flex-1">
            <main
              className={cn(
                "min-w-0 flex-1",
                isDashboardRoute
                  ? "px-5 py-6 md:px-8 md:py-8"
                  : "px-5 py-8 md:px-10 md:py-10 lg:px-12"
              )}
            >
              <div className={cn("mx-auto w-full", isDashboardRoute ? "max-w-7xl" : "max-w-5xl")}>
                <Outlet />
              </div>
            </main>

            {/* Segunda Sidebar Contextual apenas nas rotas técnicas de entrega/código/banco */}
            {!isDashboardRoute && (
              <aside className="hidden w-[228px] shrink-0 border-l border-border bg-sidebar px-4 py-8 xl:block">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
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
                    Sem chave <span className="font-mono">service_role</span> no cliente. Perfis
                    originais do Chrome intactos.
                  </p>
                </div>
              </aside>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}