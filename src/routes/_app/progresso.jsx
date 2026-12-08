import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Search,
  Layers,
  GitCompare,
  Download,
  FileText,
  ListChecks,
  Terminal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  STAGES_16,
  DEVELOPMENT_STAGES,
  BASE44_MIGRATION_MATRIX,
  IMPROVEMENTS_50,
  VALIDATION_CHECKLIST_24,
  VALIDATION_ALLOWED_STATUSES,
  computeProgressSummary,
  computeValidationSummary,
} from "@/lib/progress-data";
import { DOCUMENT_EXPORTS } from "@/lib/docs-generator";
import { generateCompleteSql } from "@/lib/sql-generator";
import { VALIDATION_KIT_FILES } from "@/lib/validation-kit";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/progresso")({
  component: ProgressPage,
});

const BLOCK_LABELS = {
  ALL: "Todos (50)",
  A: "Bloco A · Perfis",
  B: "Bloco B · Abertura",
  C: "Bloco C · Sites",
  D: "Bloco D · Rotinas",
  E: "Bloco E · Monitor & Seg.",
};

const STATUS_FILTER_OPTIONS = [
  { key: "ALL", label: "Todos os status" },
  { key: "TESTADO COM SUCESSO", label: "Testado com sucesso" },
  { key: "IMPLEMENTADO, MAS NAO TESTADO", label: "Implementado, não testado (Limitação)" },
  { key: "TESTADO COM FALHA", label: "Testado com falha" },
  { key: "NAO IMPLEMENTADO", label: "Não implementado" },
];

function triggerDownload(filename, content, mime = "text/markdown;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function ProgressPage() {
  const [tab, setTab] = useState("stages16");
  const [blockFilter, setBlockFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [valGroupFilter, setValGroupFilter] = useState("ALL");
  const [valStatusFilter, setValStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const summary = computeProgressSummary();
  const valSummary = computeValidationSummary();

  const filteredValidation = VALIDATION_CHECKLIST_24.filter((item) => {
    if (valGroupFilter !== "ALL" && item.group !== valGroupFilter) return false;
    if (valStatusFilter !== "ALL" && item.status !== valStatusFilter) return false;
    return true;
  });

  const filtered50 = IMPROVEMENTS_50.filter((item) => {
    if (blockFilter !== "ALL" && item.block !== blockFilter) return false;
    if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      item.title.toLowerCase().includes(term) ||
      item.file.toLowerCase().includes(term) ||
      item.method.toLowerCase().includes(term) ||
      item.cls.toLowerCase().includes(term) ||
      String(item.num) === term
    );
  });

  return (
    <div className="fade-up">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.24em] text-[#5C7288]">
        Auditoria rigorosa · Evidências separadas por escopo real vs simulado
      </p>
      <h1 className="mt-3 font-heading text-[28px] font-semibold tracking-tight text-foreground md:text-[34px]">
        Progresso Real, 16 Etapas & 50 Melhorias
      </h1>
      <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
        Nenhuma funcionalidade dependente de Windows 11, GUI PySide6, Chrome real, schtasks ou
        Supabase ao vivo é marcada como concluída neste container Linux. Simulações e limitações
        aparecem separadas com transparência.
      </p>

      {/* Painel honesto com métricas separadas */}
      <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-heading text-[22px] font-semibold text-foreground">
            {summary.stage16Percent}%
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#5C7288]">
            16 Etapas ({summary.completed16} ok · {summary.partial16} parc.)
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-heading text-[22px] font-semibold text-foreground">
            {summary.implemented}/{summary.totalImprovements}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#5C7288]">
            Implementado
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-heading text-[22px] font-semibold text-[#22C55E]">
            {summary.testedRealLocal}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#5C7288]">
            Testado núcleo local
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-heading text-[22px] font-semibold text-[#60A5FA]">
            {summary.testedSimulated}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#5C7288]">
            Testado em simulação
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-heading text-[22px] font-semibold text-[#F59E0B]">
            {summary.notTestedEnv}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#5C7288]">
            Não testado (Win11 / GUI)
          </p>
        </div>
      </div>

      {/* Abas */}
      <div className="mt-7 flex flex-wrap gap-2 border-b border-border pb-3">
        {[
          { id: "stages16", label: "16 Etapas Originais", icon: ListChecks },
          { id: "validation", label: "Validação Win11 & Supabase", icon: Terminal },
          { id: "stages", label: "9 Etapas Macro", icon: Activity },
          { id: "matrix50", label: "Matriz das 50 Melhorias", icon: Layers },
          { id: "base44", label: "Migração Base44", icon: GitCompare },
          { id: "deliverables", label: "Entregáveis & Downloads", icon: Download },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] font-medium transition-colors",
              tab === item.id
                ? "bg-[#132132] text-foreground shadow-[inset_0_0_0_1px_hsl(210_26%_24%)]"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </button>
        ))}
      </div>

      {tab === "stages16" && (
        <div className="mt-6 space-y-3">
          {STAGES_16.map((stage) => {
            const done = stage.status === "concluida";
            return (
              <div
                key={stage.id}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-[#2C4257]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                    )}
                    <h2 className="text-[13.5px] font-semibold text-foreground">{stage.name}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md border border-border bg-[#0B1117] px-2 py-0.5 font-mono text-[10px] text-[#9DB0C2]">
                      {stage.macroStage}
                    </span>
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider",
                        done
                          ? "bg-[#0D2A19] text-[#86EFAC]"
                          : "bg-[#16283F] text-[#93C5FD]"
                      )}
                    >
                      {done ? "Concluída" : "Parcial · Pendente Win11/Live"}
                    </span>
                  </div>
                </div>
                <div className="mt-3 grid gap-2 text-[12px] md:grid-cols-2">
                  <div>
                    <span className="font-semibold text-[#DCE9F7]">Requisitos: </span>
                    <span className="text-muted-foreground">{stage.requirements}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#DCE9F7]">Arquivos: </span>
                    <span className="font-mono text-[11px] text-[#9DB0C2]">{stage.files}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#DCE9F7]">Implementações: </span>
                    <span className="text-muted-foreground">{stage.implementations}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-[#DCE9F7]">Testes / Evidências: </span>
                    <span className="text-muted-foreground">
                      {stage.tests} — {stage.evidences}
                    </span>
                  </div>
                </div>
                <p className="mt-2 text-[11.5px] text-[#FCD34D]">
                  <strong>Pendências:</strong> {stage.pending}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {tab === "validation" && (
        <div className="mt-6 space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="font-heading text-[20px] font-semibold text-[#22C55E]">
                {valSummary.APROVADO}/{valSummary.total}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                APROVADO (Núcleo Local)
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="font-heading text-[20px] font-semibold text-[#F59E0B]">
                {valSummary["BLOQUEADO POR AMBIENTE"]}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                BLOQUEADO POR AMBIENTE
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="font-heading text-[20px] font-semibold text-[#9DB0C2]">
                {valSummary["NÃO EXECUTADO"]}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                NÃO EXECUTADO
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3.5">
              <p className="font-heading text-[20px] font-semibold text-[#EF4444]">
                {valSummary.REPROVADO}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                REPROVADO
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: "ALL", label: `Todos (${valSummary.total})` },
                { key: "Windows 11", label: `Windows 11 (${valSummary.win11Total})` },
                { key: "Supabase", label: `Supabase (${valSummary.supabaseTotal})` },
              ].map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setValGroupFilter(g.key)}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors",
                    valGroupFilter === g.key
                      ? "bg-[#16283F] text-[#DCE9F7]"
                      : "border border-border bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <select
              value={valStatusFilter}
              onChange={(e) => setValStatusFilter(e.target.value)}
              className="rounded-lg border border-border bg-[#0B1117] px-3 py-2 text-[12px] text-foreground outline-none focus:border-[#2F6FEB]"
            >
              <option value="ALL">Todos os status</option>
              {VALIDATION_ALLOWED_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-border bg-[#0B1117] font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                  <th className="px-3 py-2.5">Nome / Pré-requisito</th>
                  <th className="px-3 py-2.5">Comando / Ação</th>
                  <th className="px-3 py-2.5">Resultado Esperado</th>
                  <th className="px-3 py-2.5">Resultado Obtido & Evidência</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredValidation.map((row) => {
                  const ok = row.status === "APROVADO";
                  const fail = row.status === "REPROVADO";
                  return (
                    <tr key={row.id} className="border-b border-border/60 align-top last:border-b-0">
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-[10px] text-[#5EA0FF]">{row.group}</div>
                        <div className="font-medium text-foreground">{row.name}</div>
                        <div className="mt-1 text-[11px] text-muted-foreground">{row.prerequisite}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[#9DB0C2]">
                        {row.command}
                      </td>
                      <td className="px-3 py-2.5 text-[11.5px] text-muted-foreground">
                        {row.expected}
                      </td>
                      <td className="px-3 py-2.5 text-[11.5px]">
                        <div className="text-foreground">{row.obtained}</div>
                        <div className="mt-1 text-[#9DB0C2]">{row.evidence}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            "inline-block rounded-md px-2 py-0.5 font-mono text-[10.5px] font-medium",
                            ok
                              ? "bg-[#0D2A19] text-[#86EFAC]"
                              : fail
                                ? "bg-[#2C0B0E] text-[#FCA5A5]"
                                : "bg-[#2A1F0A] text-[#FCD34D]"
                          )}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-[13.5px] font-semibold text-foreground">
              Kit Executável para Rodar Esta Validação no Seu Windows 11 + Supabase
            </h3>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Todos estes scripts e relatórios base estão inclusos na pasta{" "}
              <span className="font-mono text-[#9DB0C2]">validacao_windows11/</span> e na raiz do{" "}
              <span className="font-mono text-[#9DB0C2]">ChromeProfileManager_v2.0.0.zip</span>.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {VALIDATION_KIT_FILES.map((vk) => (
                <Button
                  key={vk.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => triggerDownload(vk.filename, vk.content, vk.mime)}
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  {vk.filename}
                </Button>
              ))}
              {DOCUMENT_EXPORTS.filter(
                (d) => d.id === "relatorio_win11" || d.id === "relatorio_supabase"
              ).map((doc) => (
                <Button
                  key={doc.id}
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => triggerDownload(doc.filename, doc.generate())}
                >
                  <FileText className="mr-1.5 h-3.5 w-3.5" />
                  {doc.filename}
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "stages" && (
        <div className="mt-6 space-y-3">
          {DEVELOPMENT_STAGES.map((stage) => {
            const done = stage.status === "concluida";
            return (
              <div
                key={stage.id}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-[#2C4257]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                    )}
                    <h2 className="text-[13.5px] font-semibold text-foreground">{stage.name}</h2>
                  </div>
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider",
                      done ? "bg-[#0D2A19] text-[#86EFAC]" : "bg-[#16283F] text-[#93C5FD]"
                    )}
                  >
                    {done ? "Concluída" : "Código pronto · Pendente Win11"}
                  </span>
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
                  {stage.summary}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {stage.deliverables.map((d) => (
                    <span
                      key={d}
                      className="rounded-md border border-border bg-[#0B1117] px-2.5 py-1 text-[11px] text-[#9DB0C2]"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "matrix50" && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C7288]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar melhoria, arquivo, classe ou método..."
                className="w-full rounded-lg border border-border bg-[#0B1117] py-2 pl-9 pr-3 text-[12.5px] text-foreground outline-none focus:border-[#2F6FEB]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-border bg-[#0B1117] px-3 py-2 text-[12px] text-foreground outline-none focus:border-[#2F6FEB]"
            >
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {Object.entries(BLOCK_LABELS).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setBlockFilter(key)}
                className={cn(
                  "rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition-colors",
                  blockFilter === key
                    ? "bg-[#16283F] text-[#DCE9F7]"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-border bg-[#0B1117] font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Funcionalidade</th>
                  <th className="px-3 py-2.5">Arquivo / Classe / Método</th>
                  <th className="px-3 py-2.5">UI & Persistência</th>
                  <th className="px-3 py-2.5">Teste & Evidência</th>
                  <th className="px-3 py-2.5">Status Permitido</th>
                </tr>
              </thead>
              <tbody>
                {filtered50.map((row) => {
                  const ok = row.status === "TESTADO COM SUCESSO";
                  const fail = row.status === "TESTADO COM FALHA" || row.status === "NAO IMPLEMENTADO";
                  return (
                    <tr key={row.num} className="border-b border-border/60 align-top last:border-b-0">
                      <td className="px-3 py-2.5 font-mono text-[#5EA0FF]">
                        {String(row.num).padStart(2, "0")} ({row.block})
                      </td>
                      <td className="px-3 py-2.5 font-medium text-foreground">{row.title}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[#9DB0C2]">
                        <div>{row.file}</div>
                        <div className="text-[#5C7288]">
                          {row.cls} · {row.method}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-[11.5px] text-muted-foreground">
                        <div className="text-foreground">{row.ui}</div>
                        <div>{row.persistence}</div>
                      </td>
                      <td className="px-3 py-2.5 text-[11.5px] text-muted-foreground">
                        <div>{row.test}</div>
                        <div className="mt-1 text-[#9DB0C2]">{row.evidence}</div>
                        <div className="mt-1 text-[#FCD34D]">{row.pending}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            "inline-block rounded-md px-2 py-0.5 font-mono text-[10.5px] font-medium",
                            ok
                              ? "bg-[#0D2A19] text-[#86EFAC]"
                              : fail
                                ? "bg-[#2C0B0E] text-[#FCA5A5]"
                                : "bg-[#2A1F0A] text-[#FCD34D]"
                          )}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "base44" && (
        <div className="mt-6 space-y-4">
          <div className="flex items-center gap-2.5 rounded-xl border border-[#1D4E32] bg-[#0B1D13] p-4 text-[12.5px] text-[#86EFAC]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#22C55E]" />
            <span>
              Auditoria concluída: nenhuma dependência da Base44 permanece em{" "}
              <span className="font-mono">package.json</span>,{" "}
              <span className="font-mono">vite.config.js</span>,{" "}
              <span className="font-mono">src/</span> ou arquivos de lock.
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-border bg-[#0B1117] font-mono text-[10px] uppercase tracking-wider text-[#5C7288]">
                  <th className="px-3 py-2.5">Serviço Anterior</th>
                  <th className="px-3 py-2.5">Arquivos Afetados</th>
                  <th className="px-3 py-2.5">Dependência Removida</th>
                  <th className="px-3 py-2.5">Substituição Própria</th>
                  <th className="px-3 py-2.5">Teste</th>
                  <th className="px-3 py-2.5">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {BASE44_MIGRATION_MATRIX.map((row) => (
                  <tr key={row.service} className="border-b border-border/60 last:border-b-0">
                    <td className="px-3 py-3 font-medium text-foreground">{row.service}</td>
                    <td className="px-3 py-3 font-mono text-[11px] text-[#9DB0C2]">{row.files}</td>
                    <td className="px-3 py-3 text-muted-foreground">{row.dependency}</td>
                    <td className="px-3 py-3 text-muted-foreground">{row.replacement}</td>
                    <td className="px-3 py-3 text-muted-foreground">{row.test}</td>
                    <td className="px-3 py-3">
                      <span className="rounded-md bg-[#0D2A19] px-2 py-0.5 text-[11px] font-medium text-[#86EFAC]">
                        {row.result}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "deliverables" && (
        <div className="mt-6 space-y-5">
          <div className="grid gap-3 md:grid-cols-3">
            <Button asChild size="lg" className="h-12 justify-start px-4">
              <a href="/api/public-routes/pacote-zip" download>
                <Download className="mr-2 h-4 w-4" />
                ChromeProfileManager_v2.0.0.zip
              </a>
            </Button>
            <Button asChild size="lg" variant="secondary" className="h-12 justify-start px-4">
              <a href="/api/public-routes/instalador" download>
                <Download className="mr-2 h-4 w-4" />
                01_INSTALAR_CHROME_MANAGER.bat
              </a>
            </Button>
            <Button
              type="button"
              size="lg"
              variant="secondary"
              className="h-12 justify-start px-4"
              onClick={() =>
                triggerDownload(
                  "CHROME_PROFILE_MANAGER_DATABASE.sql",
                  generateCompleteSql(),
                  "application/sql;charset=utf-8"
                )
              }
            >
              <Download className="mr-2 h-4 w-4" />
              CHROME_PROFILE_MANAGER_DATABASE.sql
            </Button>
          </div>

          <div>
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-[#5C7288]">
              Kit de Validação Windows 11 & Supabase (incluso no ZIP)
            </h3>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {VALIDATION_KIT_FILES.map((vk) => (
                <div key={vk.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-[#22C55E]" />
                    <h3 className="text-[13px] font-semibold text-foreground">{vk.title}</h3>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[#5C7288]">{vk.zipPath}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => triggerDownload(vk.filename, vk.content, vk.mime)}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Baixar {vk.filename}
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-[#5C7288]">
              Matrizes, Manuais & Relatórios Markdown
            </h3>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {DOCUMENT_EXPORTS.map((doc) => (
                <div key={doc.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#5EA0FF]" />
                    <h3 className="text-[13px] font-semibold text-foreground">{doc.title}</h3>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[#5C7288]">{doc.filename}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => triggerDownload(doc.filename, doc.generate())}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Baixar arquivo
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
