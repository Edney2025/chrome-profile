import {
  LayoutDashboard,
  Users,
  Star,
  FolderKanban,
  Globe2,
  Layers,
  Workflow,
  CalendarClock,
  Activity,
  History,
  Archive,
  Settings,
  FolderCode,
  Database,
  CheckSquare,
  Terminal,
  Package,
  Rocket,
} from "lucide-react";

export const DASHBOARD_VIEWS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "bulk_open", label: "Abrir todos os perfis", icon: Rocket },
  { id: "profiles", label: "Todos os perfis", icon: Users },
  { id: "favorites", label: "Favoritos", icon: Star },
  { id: "groups", label: "Grupos", icon: FolderKanban },
  { id: "sites", label: "Sites", icon: Globe2 },
  { id: "site_sets", label: "Conjuntos de sites", icon: Layers },
  { id: "routines", label: "Rotinas", icon: Workflow },
  { id: "schedules", label: "Agendamentos", icon: CalendarClock },
  { id: "monitor", label: "Monitoramento", icon: Activity },
  { id: "history", label: "Histórico", icon: History },
  { id: "backup", label: "Backup", icon: Archive },
  { id: "settings", label: "Configurações", icon: Settings },
];

export const PORTAL_TOOLS = [
  { to: "/executavel", label: "Instalador Windows", icon: Package },
  { to: "/banco-dados", label: "Supabase & SQL", icon: Database },
  { to: "/arquivos", label: "Código Python", icon: FolderCode },
  { to: "/progresso", label: "Matriz & Testes", icon: CheckSquare },
  { to: "/instalacao", label: "Guia Manual", icon: Terminal },
];

export const NAV_ITEMS = PORTAL_TOOLS;