import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";

function CodeLines({ lines }) {
  if (lines.length === 0) {
    return <p className="p-5 text-[12px] text-muted-foreground">Conteudo indisponivel.</p>;
  }
  return (
    <pre className="min-w-full py-3 font-mono text-[12.5px] leading-[1.7]">
      {lines.map((line, index) => (
        <div key={index} className="flex px-3 hover:bg-white/[0.02]">
          <span className="mr-3 inline-block w-7 shrink-0 select-none text-right text-[11px] text-[#3A4857]">
            {index + 1}
          </span>
          <span className="whitespace-pre text-[#C7D6E5]">{line || " "}</span>
        </div>
      ))}
    </pre>
  );
}

export default function CodeBlock({
  code = "",
  filename = "arquivo.txt",
  language = "python",
  maxHeight = "70vh",
}) {
  const [copied, setCopied] = useState(false);
  const lines = code ? code.replace(/\n+$/, "").split("\n") : [];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename.split("/").pop();
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-[#080C11]">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-[#0B1117] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-mono text-[11.5px] text-[#9DB0C2]">{filename}</span>
          <span className="shrink-0 rounded-md border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {lines.length} linhas
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-[#2C4257] hover:text-foreground"
          >
            {copied ? <Check className="h-3 w-3 text-[#22D3EE]" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copiado" : "Copiar"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#16283F] px-2 py-1 text-[11px] font-medium text-[#DCE9F7] transition-colors hover:bg-[#1C3554]"
          >
            <Download className="h-3 w-3" />
            Baixar
          </button>
        </div>
        <span className="hidden shrink-0 font-mono text-[10.5px] uppercase tracking-wider text-[#54677A] sm:block">
          {language}
        </span>
      </div>

      <div className="scroll-thin overflow-auto" style={{ maxHeight }}>
        <CodeLines lines={lines} />
      </div>
    </div>
  );
}