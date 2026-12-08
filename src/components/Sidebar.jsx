import { Link } from "@tanstack/react-router";
import { NAV_ITEMS } from "@/lib/nav";
import { cn } from "@/lib/utils";

export default function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col border-r border-border bg-[#0A0E13] px-4 py-7 md:flex">
      <Link to="/" className="mb-9 flex items-center gap-3 px-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#3B82F6] to-[#22D3EE] font-heading text-[13px] font-bold text-[#07090C]">
          CP
        </span>
        <span className="leading-tight">
          <span className="block font-heading text-[13px] font-semibold tracking-tight text-foreground">
            Chrome Profile
          </span>
          <span className="block text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
            Manager
          </span>
        </span>
      </Link>

      <nav className="flex flex-col gap-1">
        {NAV_ITEMS.map((item) => (
          <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === "/" }}>
            {({ isActive }) => (
              <span
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-muted-foreground transition-colors duration-200 hover:bg-secondary hover:text-foreground",
                  isActive && "bg-[#132132] text-foreground shadow-[inset_0_0_0_1px_hsl(210_26%_20%)]"
                )}
              >
                <item.icon className="h-4 w-4" strokeWidth={1.8} />
                {item.label}
              </span>
            )}
          </Link>
        ))}
      </nav>

      <div className="mt-auto rounded-xl border border-border bg-card p-3.5">
        <p className="text-[11px] font-semibold text-foreground">v2.0.0 · Windows 11 64 bits</p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          Python 3.10+ · PySide6 · SQLite · Supabase
        </p>
      </div>
    </aside>
  );
}