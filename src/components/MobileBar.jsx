import { Link, useRouterState } from "@tanstack/react-router";
import { DASHBOARD_VIEWS, PORTAL_TOOLS } from "@/lib/nav";
import { cn } from "@/lib/utils";

export default function MobileBar() {
  const location = useRouterState({ select: (s) => s.location });
  const pathname = location.pathname;
  const activeView = pathname === "/" ? location.search?.view || "dashboard" : null;

  return (
    <div className="sticky top-0 z-30 border-b border-border bg-[#0A0E13]/95 backdrop-blur md:hidden">
      <div className="flex items-center justify-between px-4 py-2.5">
        <Link to="/" search={{ view: "dashboard" }} className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2F6FEB] font-heading text-[11px] font-bold text-white">
            CM
          </span>
          <span className="font-heading text-[13px] font-semibold text-foreground">
            Chrome Profile Manager
          </span>
        </Link>
        <Link
          to="/executavel"
          className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-[#5EA0FF]"
        >
          .exe Windows
        </Link>
      </div>
      <div className="scroll-thin flex gap-1 overflow-x-auto px-3 pb-2.5">
        {DASHBOARD_VIEWS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <Link
              key={item.id}
              to="/"
              search={{ view: item.id }}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors",
                isActive && "bg-[#142336] text-foreground"
              )}
            >
              <item.icon className="h-3.5 w-3.5" strokeWidth={1.8} />
              {item.label}
            </Link>
          );
        })}
        {PORTAL_TOOLS.map((tool) => (
          <Link
            key={tool.to}
            to={tool.to}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors",
              pathname === tool.to && "bg-[#142336] text-foreground"
            )}
          >
            <tool.icon className="h-3.5 w-3.5" strokeWidth={1.8} />
            {tool.label}
          </Link>
        ))}
      </div>
    </div>
  );
}