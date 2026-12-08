import { LayoutDashboard, FolderCode, Terminal, Package } from "lucide-react";

export const NAV_ITEMS = [
  { to: "/", label: "Visão geral", icon: LayoutDashboard },
  { to: "/arquivos", label: "Arquivos", icon: FolderCode },
  { to: "/instalacao", label: "Instalação", icon: Terminal },
  { to: "/executavel", label: "Instalador", icon: Package },
];