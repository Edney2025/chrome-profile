import { Link } from "@tanstack/react-router";
import { NAV_ITEMS } from "@/lib/nav";
import { cn } from "@/lib/utils";

export default function MobileBar() {
  return (
    <div className="sticky top-0 z-30 border-b border-border bg-[#0A0E13]/95 backdrop-blur md:hidden">
      <div className="flex items-center gap-2 px-4 py-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#22D3EE] font-heading text-[11px] font-bold text-[#07090C]">
          CP
        </span>
        <span className="font-heading text-[13px] font-semibold text-foreground">
          Chrome Profile Manager
        </span>
      </div>
      <div className="scroll-thin flex gap-1 overflow-x-auto px-3 pb-3">
        {NAV_ITEMS.map((item) => (
          <Link key={item.to} to={item.to} activeOptions={{ exact: item.to === "/" }}>
            {({ isActive }) => (
              <span
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground transition-colors",
                  isActive && "bg-[#132132] text-foreground"
                )}
              >
                <item.icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                {item.label}
              </span>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}