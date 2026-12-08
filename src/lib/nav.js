import {
  LayoutDashboard,
  FolderCode,
  Database,
  Activity,
  Terminal,
  Package,
} from "lucide-react";

export const NAV_ITEMS = [
  { to: "/", label: "Visão geral", icon: LayoutDashboard },
  { to: "/arquivos", label: "Arquivos", icon: FolderCode },
  { to: "/banco-dados", label: "Supabase & SQL", icon: Database },
  { to: "/progresso", label: "Progresso & Matriz", icon: Activity },
  { to: "/instalacao", label: "Instalação", icon: Terminal },
  { to: "/executavel", label: "Instalador", icon: Package },
];