import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Search, Download } from "lucide-react";
import { FILE_META, GROUPS, getFile } from "@/lib/project-files";
import CodeBlock from "@/components/CodeBlock";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/arquivos")({
  validateSearch: (search) => (typeof search.file === "string" ? { file: search.file } : {}),
  component: FilesPage,
});

function FilesPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  const selectedPath = search.file || "main.py";
  const current = getFile(selectedPath);

  const term = query.trim().toLowerCase();
  const filtered = FILE_META.filter(
    (item) => !term || item.path.toLowerCase().includes(term) || item.note.toLowerCase().includes(term)
  );

  return (
    <div className="fade-up">
      <p className="font-mono text-[10.5px] uppercase tracking-[0.24em] text-[#5C7288]">
        Código-fonte
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-[28px] font-semibold tracking-tight text-foreground md:text-[34px]">
            Arquivos do projeto
          </h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
            Baixe ou copie cada arquivo mantendo exatamente o caminho indicado, ou baixe o pacote ZIP
            completo com toda a estrutura pronta.
          </p>
        </div>
        <a
          href="/api/public-routes/pacote-zip"
          download
          className="inline-flex items-center gap-2 rounded-xl bg-[#2F6FEB] px-4 py-2.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#3D7CF7]"
        >
          <Download className="h-4 w-4" />
          Baixar projeto completo (.zip)
        </a>
      </div>

      <div className="mt-7 grid gap-5 lg:grid-cols-[268px_1fr]">
        <div className="lg:sticky lg:top-6 lg:self-start">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5C7288]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar arquivo"
              className="w-full rounded-lg border border-border bg-[#0B1117] py-2 pl-9 pr-3 text-[12.5px] text-foreground outline-none transition-colors placeholder:text-[#54677A] focus:border-[#2F6FEB]"
            />
          </div>

          <div className="scroll-thin mt-3 max-h-[62vh] overflow-auto rounded-xl border border-border bg-card p-2">
            {GROUPS.map((group) => {
              const items = filtered.filter((item) => item.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="mb-2 last:mb-0">
                  <p className="px-2 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-[#54677A]">
                    {group}
                  </p>
                  {items.map((item) => {
                    const isActive = item.path === selectedPath;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => navigate({ search: { file: item.path } })}
                        className={cn(
                          "flex w-full items-center rounded-md px-2 py-1.5 text-left font-mono text-[11.5px] transition-colors",
                          isActive
                            ? "bg-[#16283F] text-[#DCE9F7]"
                            : "text-[#8FA3B7] hover:bg-secondary hover:text-foreground"
                        )}
                      >
                        <span className="truncate">{item.path.split("/").pop()}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {filtered.length === 0 && (
              <p className="px-2 py-4 text-[12px] text-muted-foreground">Nenhum arquivo encontrado.</p>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-3 rounded-xl border border-border bg-card px-4 py-3">
            <p className="font-mono text-[12px] text-[#DCE9F7]">{current.path}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{current.note}</p>
          </div>
          <CodeBlock
            code={current.code}
            filename={current.path}
            language={current.lang}
            maxHeight="66vh"
          />
        </div>
      </div>
    </div>
  );
}