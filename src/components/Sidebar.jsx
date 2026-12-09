import { Link, useRouterState } from "@tanstack/react-router";
import { DASHBOARD_VIEWS, PORTAL_TOOLS } from "@/lib/nav";
import { cn } from "@/lib/utils";

export default function Sidebar() {
  const location = useRouterState({ select: (s) => s.location });
  const pathname = location.pathname;
  const activeView =
    pathname === "/" ? location.search?.view || "dashboard" : null;

  return (
    <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3.5 py-5 md:flex">
      <Link to="/" search={{ view: "dashboard" }} className="mb-5 flex items-center gap-2.5 px-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2F6FEB] font-heading text-[12px] font-bold text-white">
          CM
        </span>
        <span className="leading-tight">
          <span className="block font-heading text-[13px] font-semibold tracking-tight text-foreground">
            Chrome Profile
          </span>
          <span className="block text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Manager v2.0
          </span>
        </span>
      </Link>

      <div className="scroll-thin flex-1 overflow-y-auto pr-1">
        <p className="mb-1.5 px-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground/80">
          Gerenciador
        </p>
        <nav className="flex flex-col gap-0.5">
          {DASHBOARD_VIEWS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <Link
                key={item.id}
                to="/"
                search={{ view: item.id }}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
                  isActive &&
                    "bg-[#E3EEFC] text-foreground shadow-[inset_0_0_0_1px_hsl(217_91%_55%/0.3)] dark:bg-[#142336]"
                )}
              >
                <item.icon className={cn("h-4 w-4 shrink-0", isActive && "text-[#2F6FEB] dark:text-[#5EA0FF]")} strokeWidth={1.8} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <p className="mb-1.5 mt-5 px-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground/80">
          Instalador & Entrega
        </p>
        <nav className="flex flex-col gap-0.5">
          {PORTAL_TOOLS.map((tool) => {
            const isActive = pathname === tool.to;
            return (
              <Link
                key={tool.to}
                to={tool.to}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
                  isActive && "bg-[#E3EEFC] text-foreground dark:bg-[#142336]"
                )}
              >
                <tool.icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                <span className="truncate">{tool.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}