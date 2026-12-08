import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Database,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Download,
  FileCode2,
  PlugZap,
  Unplug,
  RefreshCw,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { generateCompleteSql, REQUIRED_TABLES, SCHEMA_VERSION } from "@/lib/sql-generator";
import {
  loadSavedSupabaseConfig,
  saveSupabaseConfig,
  clearSupabaseConfig,
  testSupabaseConnection,
  verifySupabaseDatabase,
  isForbiddenServiceRoleKey,
} from "@/lib/supabase";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/banco-dados")({
  component: DatabasePage,
});

const WIZARD_STEPS = [
  {
    step: 1,
    title: "Acesse o Supabase",
    text: "Crie uma conta gratuita em https://supabase.com e clique em 'New Project'.",
  },
  {
    step: 2,
    title: "Copie URL e Chave Pública",
    text: "No painel do projeto, vá em Project Settings -> API. Copie a Project URL e apenas a chave anon / publishable.",
  },
  {
    step: 3,
    title: "Cole os dados abaixo e conecte",
    text: "Nunca cole a chave service_role ou sb_secret_. O gerenciador bloqueia chaves administrativas automaticamente.",
  },
  {
    step: 4,
    title: "Teste a conexão",
    text: "Clique em 'Testar conexão' para confirmar que o computador alcança seu projeto Supabase.",
  },
  {
    step: 5,
    title: "Gere e execute o SQL oficial",
    text: "Na aba 'Gerador SQL', gere ou baixe CHROME_PROFILE_MANAGER_DATABASE.sql e rode no SQL Editor do Supabase.",
  },
  {
    step: 6,
    title: "Verifique a estrutura do banco",
    text: "Volte aqui ou no app desktop e clique em 'Verificar banco de dados' para validar as 14 tabelas e o RLS.",
  },
  {
    step: 7,
    title: "Pronto — funciona também offline",
    text: "Se a internet cair, o SQLite local continua salvando tudo sem travar nenhum perfil do Chrome.",
  },
];

const TABLE_DETAILS = [
  { name: "system_settings", desc: "Configurações não sensíveis sincronizáveis do aplicativo." },
  { name: "app_users", desc: "Operadores vinculados ao gerenciador (acesso restrito por auth.uid())." },
  { name: "site_categories", desc: "Categorias personalizadas de sites com cor e ordenação." },
  { name: "sites", desc: "Cadastro ilimitado de sites com validação http/https." },
  { name: "chrome_profiles", desc: "Apelidos, favoritos e site padrão (sem senhas ou cookies do Chrome)." },
  { name: "profile_groups", desc: "Grupos personalizados de perfis com opção de auto-inicialização." },
  { name: "profile_group_members", desc: "Relacionamento N:N entre grupos e perfis." },
  { name: "site_sets", desc: "Conjuntos nomeados de sites e última seleção salva." },
  { name: "routines", desc: "Rotinas e sessões personalizadas de abertura." },
  { name: "schedules", desc: "Agendamentos automáticos vinculados ao Windows Task Scheduler." },
  { name: "operation_history", desc: "Histórico auditável de aberturas, fechamentos e rotinas." },
  { name: "sync_logs", desc: "Registros de sincronização entre SQLite local e Supabase." },
  { name: "user_preferences", desc: "Preferências de visualização e filtros da interface." },
  { name: "app_versions", desc: "Versão do esquema e checagem segura de atualizações." },
];

function DatabasePage() {
  const [activeTab, setActiveTab] = useState("wizard");
  const [url, setUrl] = useState("");
  const [anonKey, setAnonKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState({ type: "idle", text: "Desconectado (SQLite offline ativo)" });
  const [busy, setBusy] = useState(false);
  const [verifyInfo, setVerifyInfo] = useState(null);

  const [generatedSql, setGeneratedSql] = useState("");
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    const saved = loadSavedSupabaseConfig();
    if (saved.url || saved.anonKey) {
      setUrl(saved.url);
      setAnonKey(saved.anonKey);
      setStatus({ type: "saved", text: "Credenciais públicas salvas localmente (pronto para testar)" });
    }
    setGeneratedSql(generateCompleteSql());
  }, []);

  const forbiddenKeyDetected = isForbiddenServiceRoleKey(anonKey);

  function handleSaveConnect(e) {
    e.preventDefault();
    try {
      const saved = saveSupabaseConfig(url, anonKey);
      setUrl(saved.url);
      setAnonKey(saved.anonKey);
      setStatus({ type: "ok", text: "Conectado localmente com chave pública validada." });
    } catch (err) {
      setStatus({ type: "error", text: err?.message || "Erro ao validar credenciais." });
    }
  }

  async function handleTest() {
    setBusy(true);
    try {
      const res = await testSupabaseConnection(url, anonKey);
      setStatus({
        type: res.ok ? "ok" : "error",
        text: res.message,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    setBusy(true);
    try {
      const res = await verifySupabaseDatabase(url, anonKey);
      setVerifyInfo(res);
      setStatus({
        type: res.ok ? "ok" : "error",
        text: res.message,
      });
    } catch (err) {
      setStatus({ type: "error", text: err?.message || "Erro ao verificar estrutura." });
    } finally {
      setBusy(false);
    }
  }

  function handleDisconnect() {
    clearSupabaseConfig();
    setUrl("");
    setAnonKey("");
    setVerifyInfo(null);
    setStatus({ type: "idle", text: "Desconectado do Supabase. Modo offline SQLite mantido." });
  }

  function handleGenerateSql() {
    const sql = generateCompleteSql();
    setGeneratedSql(sql);
    setActiveTab("sql");
  }

  async function handleCopySql() {
    if (!generatedSql) return;
    await navigator.clipboard.writeText(generatedSql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1800);
  }

  function handleDownloadSql() {
    const sql = generatedSql || generateCompleteSql();
    const blob = new Blob([sql], { type: "application/sql;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "CHROME_PROFILE_MANAGER_DATABASE.sql";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="fade-up">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.24em] text-[#5C7288]">
        Infraestrutura própria · SQLite + Supabase
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-[28px] font-semibold tracking-tight text-foreground md:text-[34px]">
            Supabase & Gerador SQL
          </h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
            Configuração guiada em 7 passos para usuários não programadores, bloqueio automático de
            chaves administrativas e geração reproduzível do banco oficial v{SCHEMA_VERSION}.
          </p>
        </div>

        <Button
          type="button"
          onClick={handleGenerateSql}
          className="h-11 bg-[#2F6FEB] px-5 text-[13px] font-semibold text-white hover:bg-[#3D7CF7]"
        >
          <Sparkles className="mr-2 h-4 w-4" />
          GERAR SQL COMPLETO DO SISTEMA
        </Button>
      </div>

      {/* Abas */}
      <div className="mt-7 flex flex-wrap gap-2 border-b border-border pb-3">
        {[
          { id: "wizard", label: "Assistente Supabase (7 Passos)", icon: PlugZap },
          { id: "sql", label: "Gerador SQL (.sql)", icon: FileCode2 },
          { id: "schema", label: `Estrutura (${REQUIRED_TABLES.length} Tabelas)`, icon: Database },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] font-medium transition-colors",
              activeTab === tab.id
                ? "bg-[#132132] text-foreground shadow-[inset_0_0_0_1px_hsl(210_26%_24%)]"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "wizard" && (
        <div className="mt-6 space-y-6">
          {/* Barra de status */}
          <div
            className={cn(
              "flex items-center gap-3 rounded-xl border p-4",
              status.type === "ok"
                ? "border-[#1D4E32] bg-[#0B1D13] text-[#86EFAC]"
                : status.type === "error"
                  ? "border-[#5B1F24] bg-[#220C0F] text-[#FCA5A5]"
                  : "border-border bg-card text-muted-foreground"
            )}
          >
            {status.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
            ) : status.type === "error" ? (
              <XCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
            ) : (
              <Database className="h-4 w-4 shrink-0 text-[#5EA0FF]" />
            )}
            <p className="text-[12.5px] font-medium">{status.text}</p>
          </div>

          {/* Guia visual 7 passos */}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {WIZARD_STEPS.map((item) => (
              <div key={item.step} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#12202F] font-mono text-[11px] font-semibold text-[#5EA0FF]">
                    {item.step}
                  </span>
                  <h3 className="text-[13px] font-semibold text-foreground">{item.title}</h3>
                </div>
                <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{item.text}</p>
              </div>
            ))}
          </div>

          {/* Formulario */}
          <form
            onSubmit={handleSaveConnect}
            className="rounded-2xl border border-border bg-card p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-[16px] font-semibold text-foreground">
                SUPABASE — CONEXÃO DO BANCO DE DADOS
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E3A5F] bg-[#0B1A2A] px-2.5 py-1 text-[11px] text-[#8CC0FF]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Somente chave pública (anon / publishable)
              </span>
            </div>

            {forbiddenKeyDetected && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#7F1D1D] bg-[#240B0B] p-3 text-[12px] text-[#FCA5A5]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                <span>
                  Chave administrativa <strong>service_role / sb_secret_</strong> detectada e bloqueada
                  por segurança. Nunca use a service_role no aplicativo desktop ou no navegador.
                </span>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-foreground">
                  URL do Projeto Supabase
                </label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://seuprojeto.supabase.co"
                  className="w-full rounded-lg border border-border bg-[#0B1117] px-3 py-2 font-mono text-[12px] text-foreground outline-none focus:border-[#2F6FEB]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-foreground">
                  Chave Pública (anon / publishable key)
                </label>
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    value={anonKey}
                    onChange={(e) => setAnonKey(e.target.value)}
                    placeholder="eyJ... ou sb_publishable_..."
                    className="w-full rounded-lg border border-border bg-[#0B1117] py-2 pl-3 pr-10 font-mono text-[12px] text-foreground outline-none focus:border-[#2F6FEB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label="Mostrar ou ocultar chave"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <Button type="submit" disabled={busy || forbiddenKeyDetected}>
                <PlugZap className="mr-2 h-4 w-4" />
                Conectar e salvar
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={handleTest}>
                <RefreshCw className={cn("mr-2 h-4 w-4", busy && "animate-spin")} />
                Testar conexão
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={handleVerify}>
                <Database className="mr-2 h-4 w-4" />
                Verificar banco de dados
              </Button>
              <Button type="button" variant="outline" disabled={busy} onClick={handleDisconnect}>
                <Unplug className="mr-2 h-4 w-4" />
                Desconectar
              </Button>
            </div>

            {verifyInfo && (
              <div className="mt-3 rounded-xl border border-border bg-[#080C11] p-4 text-[12px]">
                <p className="font-semibold text-foreground">
                  Resultado da verificação ({verifyInfo.present.length}/{REQUIRED_TABLES.length}{" "}
                  tabelas · RLS em {verifyInfo.rlsCount} · Versão {verifyInfo.schemaVersion})
                </p>
                {verifyInfo.missing.length > 0 && (
                  <p className="mt-1.5 text-[#FCA5A5]">
                    Tabelas ausentes: {verifyInfo.missing.join(", ")}
                  </p>
                )}
              </div>
            )}
          </form>
        </div>
      )}

      {activeTab === "sql" && (
        <div className="mt-6 space-y-5">
          <div className="rounded-xl border border-[#1E3A5F] bg-[#0B1A2A] p-4">
            <h2 className="text-[13.5px] font-semibold text-foreground">
              Como executar o SQL no Supabase (sem saber programar)
            </h2>
            <ol className="mt-2.5 grid gap-1.5 text-[12px] text-[#B7CEE6] md:grid-cols-2">
              <li>1. Clique em "GERAR SQL COMPLETO DO SISTEMA" ou "Baixar arquivo .sql".</li>
              <li>2. Abra seu projeto em supabase.com/dashboard.</li>
              <li>3. No menu lateral esquerdo, clique em "SQL Editor".</li>
              <li>4. Clique em "New query", cole todo o SQL e clique em "Run".</li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button type="button" onClick={handleGenerateSql}>
              <Sparkles className="mr-2 h-4 w-4" />
              Gerar SQL completo
            </Button>
            <Button type="button" variant="secondary" onClick={handleCopySql}>
              {copiedSql ? <Check className="mr-2 h-4 w-4 text-[#22C55E]" /> : <Copy className="mr-2 h-4 w-4" />}
              {copiedSql ? "SQL copiado" : "Copiar SQL"}
            </Button>
            <Button type="button" variant="secondary" onClick={handleDownloadSql}>
              <Download className="mr-2 h-4 w-4" />
              Baixar CHROME_PROFILE_MANAGER_DATABASE.sql
            </Button>
            <span className="ml-auto font-mono text-[11px] text-muted-foreground">
              {generatedSql.split("\n").length} linhas · 9 seções · {REQUIRED_TABLES.length} tabelas
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-[#080C11]">
            <div className="flex items-center justify-between border-b border-border bg-[#0C1118] px-4 py-2.5">
              <span className="font-mono text-[12px] text-[#DCE9F7]">
                CHROME_PROFILE_MANAGER_DATABASE.sql
              </span>
              <span className="font-mono text-[11px] text-[#5C7288]">PostgreSQL / Supabase</span>
            </div>
            <pre className="scroll-thin max-h-[560px] overflow-auto p-4 font-mono text-[11.5px] leading-[1.65] text-[#C8D6E5]">
              {generatedSql}
            </pre>
          </div>
        </div>
      )}

      {activeTab === "schema" && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 md:grid-cols-2">
            {TABLE_DETAILS.map((tbl, idx) => (
              <div key={tbl.name} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12.5px] font-semibold text-[#5EA0FF]">
                    {tbl.name}
                  </span>
                  <span className="font-mono text-[10px] text-[#54677A]">
                    #{String(idx + 1).padStart(2, "0")} · RLS
                  </span>
                </div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{tbl.desc}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-[13px] font-semibold text-foreground">
              15ª tabela exclusiva offline (SQLite local)
            </h3>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
              O aplicativo desktop também mantém a tabela local{" "}
              <span className="font-mono text-[#DCE9F7]">sync_queue</span> no arquivo{" "}
              <span className="font-mono text-[#DCE9F7]">%APPDATA%\ChromeProfileManager\cpm_local.db</span>{" "}
              para enfileirar alterações quando estiver offline e sincronizá-las de forma controlada
              quando a conexão retornar.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
