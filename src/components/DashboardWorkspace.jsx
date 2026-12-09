import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckSquare,
  Chrome,
  Clock,
  Cpu,
  Database,
  Download,
  ExternalLink,
  FolderKanban,
  HardDrive,
  ImagePlus,
  LayoutGrid,
  List,
  Lock,
  Monitor,
  MoreHorizontal,
  Package,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Square,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import BulkLaunchPanel from "@/components/BulkLaunchPanel";
import ProfileEditModal from "@/components/ProfileEditModal";
import { loadSavedSupabaseConfig } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import {
  CARD_COLORS,
  WORKSPACE_EVENT,
  createEmptyWorkspace,
  formatLastUsed,
  getCardColorClasses,
  loadWorkspace,
  normalizeWebUrl,
  parseChromeLocalState,
  pullWorkspaceFromSupabase,
  pushWorkspaceToSupabase,
  saveWorkspace,
  validateAvatarFile,
} from "@/lib/workspace-store";

function resizeImageQuick(file, maxSize = 160) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL("image/webp", 0.86));
        } catch {
          resolve(canvas.toDataURL("image/png"));
        }
      };
      img.onerror = () => reject(new Error("Imagem inválida."));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("Erro ao ler arquivo."));
    reader.readAsDataURL(file);
  });
}

function makeId(prefix) {
  const rnd =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rnd}`;
}

function appendHistory(ws, entry) {
  const nextItem = {
    id: makeId("hist"),
    createdAt: new Date().toISOString(),
    openedCount: 0,
    closedCount: 0,
    failedCount: 0,
    ...entry,
  };
  return [nextItem, ...(ws.history || [])].slice(0, 100);
}

function StatusBadge({ profile }) {
  if (!profile.isAvailable) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-[#FCD34D]">
        INDISPONÍVEL
      </span>
    );
  }
  if (profile.isLocked) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10.5px] font-medium text-rose-700 dark:text-[#FCA5A5]">
        BLOQUEADO
      </span>
    );
  }
  if (profile.isOpen && profile.isManaged) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-[#86EFAC]">
        EM EXECUÇÃO · APP
      </span>
    );
  }
  if (profile.isOpen) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 text-[10.5px] font-medium text-blue-700 dark:text-[#93C5FD]">
        EM EXECUÇÃO · EXT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
      FECHADO
    </span>
  );
}

export default function DashboardWorkspace({
  activeView = "dashboard",
  searchQuery = "",
  onSearchChange,
  onNavigateView,
}) {
  const localStateInputRef = useRef(null);
  const quickImageInputRef = useRef(null);
  const backupImportRef = useRef(null);

  const [workspace, setWorkspace] = useState(() => createEmptyWorkspace());
  const [hydrated, setHydrated] = useState(false);
  const [supabaseReady, setSupabaseReady] = useState(false);

  const [notice, setNotice] = useState(null);
  const [quickImageTargetDir, setQuickImageTargetDir] = useState("");
  const [editingProfile, setEditingProfile] = useState(null);
  const [openMenuDir, setOpenMenuDir] = useState("");
  const [renamingDir, setRenamingDir] = useState("");
  const [renameDraft, setRenameDraft] = useState("");
  const [groupAssignDir, setGroupAssignDir] = useState("");

  // Profiles filters
  const [dashboardFilter, setDashboardFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedSetId, setSelectedSetId] = useState("");
  const [syncing, setSyncing] = useState(false);

  // Forms for Groups, Sites, Sets, Routines, Schedules
  const [groupForm, setGroupForm] = useState({
    id: "",
    name: "",
    description: "",
    color: "#2F6FEB",
    autoLaunchOnStart: false,
    memberDirectories: [],
  });
  const [siteForm, setSiteForm] = useState({
    id: "",
    name: "",
    url: "",
    categoryId: "cat_geral",
    isFavorite: false,
  });
  const [newCategoryName, setNewCategoryName] = useState("");
  const [siteSetForm, setSiteSetForm] = useState({
    name: "",
    description: "",
    siteIds: [],
  });
  const [routineForm, setRoutineForm] = useState({
    name: "",
    groupId: "",
    siteSetId: "",
    openMode: "sequential",
    profileDirs: [],
    siteIds: [],
  });
  const [scheduleForm, setScheduleForm] = useState({
    routineId: "",
    name: "",
    scheduleType: "daily",
    runTime: "09:00",
    daysOfWeek: "mon,tue,wed,thu,fri",
    isEnabled: true,
  });
  const [confirmReset, setConfirmReset] = useState(false);
  const [inlineRoutineName, setInlineRoutineName] = useState("");
  const [showInlineRoutineForm, setShowInlineRoutineForm] = useState(false);

  const pushNotice = (type, text) => {
    setNotice({ type, text });
  };

  useEffect(() => {
    setWorkspace(loadWorkspace());
    const cfg = loadSavedSupabaseConfig();
    setSupabaseReady(Boolean(cfg.url && cfg.anonKey));
    setHydrated(true);

    const onSync = (ev) => {
      if (ev?.detail) {
        setWorkspace(ev.detail);
      } else {
        setWorkspace(loadWorkspace());
      }
      const latestCfg = loadSavedSupabaseConfig();
      setSupabaseReady(Boolean(latestCfg.url && latestCfg.anonKey));
    };

    const onTriggerImport = () => {
      localStateInputRef.current?.click();
    };

    window.addEventListener(WORKSPACE_EVENT, onSync);
    window.addEventListener("cpm:trigger-local-state-import", onTriggerImport);
    return () => {
      window.removeEventListener(WORKSPACE_EVENT, onSync);
      window.removeEventListener("cpm:trigger-local-state-import", onTriggerImport);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const commit = (updater) => {
    setWorkspace((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      saveWorkspace(next);
      return next;
    });
  };

  // Derived data
  const profiles = workspace.profiles || [];
  const groups = workspace.groups || [];
  const categories = workspace.categories || [];
  const sites = workspace.sites || [];
  const siteSets = workspace.siteSets || [];
  const routines = workspace.routines || [];
  const schedules = workspace.schedules || [];
  const history = workspace.history || [];

  const groupMapByDir = useMemo(() => {
    const map = new Map();
    for (const g of groups) {
      for (const d of g.memberDirectories || []) {
        const key = String(d).toLowerCase();
        const arr = map.get(key) || [];
        arr.push(g);
        map.set(key, arr);
      }
    }
    return map;
  }, [groups]);

  const siteById = useMemo(() => {
    const map = new Map();
    for (const s of sites) map.set(s.id, s);
    return map;
  }, [sites]);

  const kpis = useMemo(() => {
    const available = profiles.filter((p) => p.isAvailable !== false);
    const open = profiles.filter((p) => p.isOpen);
    const managedOpen = open.filter((p) => p.isManaged);
    const externalOpen = open.filter((p) => !p.isManaged);
    const closed = profiles.filter((p) => !p.isOpen);
    const favorites = profiles.filter((p) => p.isFavorite);
    const blocked = profiles.filter((p) => p.isLocked || p.isAvailable === false);
    return {
      total: profiles.length,
      available: available.length,
      open: open.length,
      managedOpen: managedOpen.length,
      externalOpen: externalOpen.length,
      closed: closed.length,
      favorites: favorites.length,
      groups: groups.length,
      routines: routines.length,
      schedulesEnabled: schedules.filter((s) => s.isEnabled !== false).length,
      schedulesTotal: schedules.length,
      blocked,
    };
  }, [profiles, groups, routines, schedules]);

  const dashboardProfiles = useMemo(() => {
    const query = String(searchQuery || "").trim().toLowerCase();
    return profiles.filter((p) => {
      if (dashboardFilter === "open" && !p.isOpen) return false;
      if (dashboardFilter === "closed" && p.isOpen) return false;
      if (dashboardFilter === "favorites" && !p.isFavorite) return false;
      if (dashboardFilter === "unavailable" && p.isAvailable !== false && !p.isLocked) return false;
      if (query) {
        const hay = [p.nickname, p.name, p.directory, p.account]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [profiles, dashboardFilter, searchQuery]);

  const recentProfiles = useMemo(() => {
    return [...profiles]
      .sort((a, b) => (b.lastUsed || "").localeCompare(a.lastUsed || ""))
      .slice(0, 6);
  }, [profiles]);

  const favoriteProfiles = useMemo(() => {
    return profiles.filter((p) => p.isFavorite);
  }, [profiles]);

  const filteredProfiles = useMemo(() => {
    const query = String(searchQuery || "").trim().toLowerCase();
    const effectiveStatus = activeView === "favorites" ? "favorites" : statusFilter;

    let list = profiles.filter((p) => {
      if (effectiveStatus === "open" && !p.isOpen) return false;
      if (effectiveStatus === "closed" && p.isOpen) return false;
      if (effectiveStatus === "favorites" && !p.isFavorite) return false;
      if (effectiveStatus === "unavailable" && p.isAvailable !== false && !p.isLocked) return false;

      if (groupFilter !== "all") {
        const memberDirs =
          groups.find((g) => g.id === groupFilter)?.memberDirectories || [];
        const hasMember = memberDirs.some(
          (d) => d.toLowerCase() === String(p.directory).toLowerCase()
        );
        if (!hasMember) return false;
      }

      if (query) {
        const hay = [p.nickname, p.name, p.directory, p.account]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const sortBy = workspace.sortBy || "favorites";
    list = [...list].sort((a, b) => {
      if (sortBy === "favorites") {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return (b.lastUsed || "").localeCompare(a.lastUsed || "");
      }
      if (sortBy === "last_used") {
        return (b.lastUsed || "").localeCompare(a.lastUsed || "");
      }
      if (sortBy === "name") {
        return (a.nickname || a.name || a.directory).localeCompare(
          b.nickname || b.name || b.directory,
          "pt-BR"
        );
      }
      return String(a.directory).localeCompare(String(b.directory), "pt-BR");
    });

    return list;
  }, [profiles, searchQuery, activeView, statusFilter, groupFilter, groups, workspace.sortBy]);

  // Handlers
  const handleLocalStateFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const merged = parseChromeLocalState(text, workspace.profiles || []);
      const now = new Date().toISOString();
      commit((prev) => ({
        ...prev,
        profiles: merged,
        chromeSourceLabel: file.name || "Local State",
        lastLocalStateImportAt: now,
        history: appendHistory(prev, {
          operationType: "detect_profiles",
          targetSummary: `${merged.length} perfil(is) importado(s) de ${file.name}`,
          status: "success",
          openedCount: merged.filter((p) => p.isAvailable !== false).length,
        }),
      }));
      pushNotice(
        "success",
        `${merged.length} perfil(is) detectado(s) e mesclado(s) preservando suas personalizações.`
      );
    } catch (err) {
      pushNotice("error", err?.message || "Erro ao ler arquivo Local State.");
    }
  };

  const handleQuickImagePick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const targetDir = quickImageTargetDir;
    setQuickImageTargetDir("");
    if (!file || !targetDir) return;
    try {
      validateAvatarFile(file);
      const dataUrl = await resizeImageQuick(file, 160);
      commit((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.directory === targetDir ? { ...p, customImageDataUrl: dataUrl } : p
        ),
      }));
      pushNotice("success", `Imagem atualizada no cartão ${targetDir}.`);
    } catch (err) {
      pushNotice("error", err?.message || "Erro ao processar imagem.");
    }
  };

  const handlePullSupabase = async () => {
    setSyncing(true);
    try {
      const next = await pullWorkspaceFromSupabase(workspace);
      commit({
        ...next,
        history: appendHistory(next, {
          operationType: "supabase_pull",
          targetSummary: `Sincronizado do Supabase (${next.profiles.length} perfis, ${next.sites.length} sites)`,
          status: "success",
        }),
      });
      pushNotice("success", "Dados carregados do Supabase com sucesso.");
    } catch (err) {
      pushNotice("error", err?.message || "Falha ao carregar dados do Supabase.");
    } finally {
      setSyncing(false);
    }
  };

  const handlePushSupabase = async () => {
    setSyncing(true);
    try {
      const res = await pushWorkspaceToSupabase(workspace);
      commit((prev) => ({
        ...prev,
        lastSyncAt: res.syncedAt,
        history: appendHistory(prev, {
          operationType: "supabase_push",
          targetSummary: `Enviado ao Supabase: ${res.pushedProfiles} perfis, ${res.pushedSites} sites, ${res.pushedGroups} grupos`,
          status: "success",
        }),
      }));
      pushNotice(
        "success",
        `Sincronização concluída: ${res.pushedProfiles} perfis, ${res.pushedSites} sites e ${res.pushedGroups} grupos.`
      );
    } catch (err) {
      pushNotice("error", err?.message || "Falha ao enviar dados para o Supabase.");
    } finally {
      setSyncing(false);
    }
  };

  const toggleProfileSelection = (directory) => {
    commit((prev) => {
      const current = prev.selectedProfileDirs || [];
      const exists = current.includes(directory);
      return {
        ...prev,
        selectedProfileDirs: exists
          ? current.filter((d) => d !== directory)
          : [...current, directory],
      };
    });
  };

  const toggleFavorite = (directory) => {
    commit((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.directory === directory ? { ...p, isFavorite: !p.isFavorite } : p
      ),
    }));
  };

  const openManagedProfiles = (dirs, useDefaultPerProfile = false) => {
    if (!dirs.length) {
      pushNotice("error", "Selecione ao menos um perfil para abrir.");
      return;
    }
    const targetSet = new Set(dirs.map((d) => d.toLowerCase()));
    let opened = 0;
    let skipped = 0;
    const now = new Date().toISOString();

    commit((prev) => {
      const updatedProfiles = prev.profiles.map((p) => {
        if (!targetSet.has(p.directory.toLowerCase())) return p;
        if (p.isOpen || p.isLocked || p.isAvailable === false) {
          skipped += 1;
          return p;
        }
        opened += 1;
        return {
          ...p,
          isOpen: true,
          isManaged: true,
          lastUsed: now,
        };
      });

      const modeLabel = useDefaultPerProfile
        ? "site padrão individual"
        : `${(prev.selectedSiteIds || []).length} site(s) selecionado(s)`;

      return {
        ...prev,
        profiles: updatedProfiles,
        history: appendHistory(prev, {
          operationType: "open_profiles",
          targetSummary: `Sessão marcada para ${dirs.slice(0, 4).join(", ")}${dirs.length > 4 ? ` (+${dirs.length - 4})` : ""} · ${modeLabel}`,
          status: opened > 0 ? "success" : "skipped",
          openedCount: opened,
        }),
      };
    });

    if (opened > 0) {
      pushNotice(
        "success",
        `${opened} perfil(is) marcado(s) como aberto(s) pelo gerenciador${skipped ? ` (${skipped} ignorado(s) por já estarem abertos/bloqueados)` : ""}. No Windows, o ChromeProfileManager.exe abre cada janela Chrome isolada.`
      );
    } else {
      pushNotice("error", "Nenhum perfil disponível pôde ser iniciado (já abertos ou indisponíveis).");
    }
  };

  const closeManagedProfiles = (dirs) => {
    const targetSet = new Set(dirs.map((d) => d.toLowerCase()));
    let closed = 0;
    let protectedExternal = 0;

    commit((prev) => {
      const updated = prev.profiles.map((p) => {
        if (!targetSet.has(p.directory.toLowerCase())) return p;
        if (!p.isOpen) return p;
        if (!p.isManaged) {
          protectedExternal += 1;
          return p;
        }
        closed += 1;
        return { ...p, isOpen: false, isManaged: false };
      });
      return {
        ...prev,
        profiles: updated,
        history: appendHistory(prev, {
          operationType: "close_profiles",
          targetSummary: `Fechamento seguro (${closed} gerenciado(s), ${protectedExternal} externo(s) protegido(s))`,
          status: closed > 0 ? "success" : "protected",
          closedCount: closed,
        }),
      };
    });

    if (closed > 0 && protectedExternal === 0) {
      pushNotice("success", `${closed} sessão(ões) gerenciada(s) encerrada(s) com segurança.`);
    } else if (protectedExternal > 0) {
      pushNotice(
        "error",
        `${protectedExternal} janela(s) externa(s) não foram tocadas (somente sessões iniciadas pelo aplicativo podem ser fechadas).`
      );
    } else {
      pushNotice("error", "Nenhuma sessão aberta pelo gerenciador entre os perfis escolhidos.");
    }
  };

  const handleSaveProfileModal = (payload) => {
    commit((prev) => {
      const nextProfiles = prev.profiles.map((p) =>
        p.directory === payload.directory
          ? {
              ...p,
              nickname: payload.nickname,
              customIcon: payload.customIcon,
              customImageDataUrl: payload.customImageDataUrl,
              cardColor: payload.cardColor,
              defaultSiteId: payload.defaultSiteId,
              isFavorite: payload.isFavorite,
            }
          : p
      );

      const groupSet = new Set(payload.groupIds || []);
      const nextGroups = prev.groups.map((g) => {
        const cleanMembers = (g.memberDirectories || []).filter(
          (d) => d.toLowerCase() !== payload.directory.toLowerCase()
        );
        if (groupSet.has(g.id)) {
          cleanMembers.push(payload.directory);
        }
        return { ...g, memberDirectories: cleanMembers };
      });

      return {
        ...prev,
        profiles: nextProfiles,
        groups: nextGroups,
        history: appendHistory(prev, {
          operationType: "customize_profile",
          targetSummary: `Personalizado cartão ${payload.directory}${payload.nickname ? ` ("${payload.nickname}")` : ""}`,
          status: "success",
        }),
      };
    });
    setEditingProfile(null);
    pushNotice("success", "Personalização do cartão salva.");
  };

  const handleRestoreProfileDefault = (directory) => {
    commit((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.directory === directory
          ? {
              ...p,
              nickname: "",
              customIcon: "",
              customImageDataUrl: "",
              cardColor: "",
            }
          : p
      ),
      history: appendHistory(prev, {
        operationType: "restore_profile_card",
        targetSummary: `Aparência padrão restaurada em ${directory}`,
        status: "success",
      }),
    }));
    pushNotice("success", `Aparência padrão restaurada para ${directory}.`);
  };

  const handleSaveRenameQuick = (directory) => {
    commit((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.directory === directory ? { ...p, nickname: renameDraft.trim() } : p
      ),
    }));
    setRenamingDir("");
    setRenameDraft("");
    pushNotice("success", "Apelido atualizado.");
  };

  const handleAddToGroupQuick = (directory, groupId) => {
    if (!groupId) return;
    commit((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => {
        if (g.id !== groupId) return g;
        const exists = (g.memberDirectories || []).some(
          (d) => d.toLowerCase() === directory.toLowerCase()
        );
        if (exists) return g;
        return { ...g, memberDirectories: [...(g.memberDirectories || []), directory] };
      }),
    }));
    setGroupAssignDir("");
    setOpenMenuDir("");
    pushNotice("success", `Perfil ${directory} adicionado ao grupo.`);
  };

  const toggleSiteChip = (siteId) => {
    commit((prev) => {
      const current = prev.selectedSiteIds || [];
      const exists = current.includes(siteId);
      return {
        ...prev,
        selectedSiteIds: exists
          ? current.filter((id) => id !== siteId)
          : [...current, siteId],
      };
    });
  };

  const handleApplySiteSet = (setId) => {
    setSelectedSetId(setId);
    const chosen = siteSets.find((s) => s.id === setId);
    if (!chosen) return;
    commit((prev) => ({
      ...prev,
      selectedSiteIds: [...(chosen.siteIds || [])],
    }));
    pushNotice("success", `Conjunto "${chosen.name}" aplicado aos sites selecionados.`);
  };

  const handleSaveInlineRoutine = () => {
    const name = inlineRoutineName.trim();
    if (!name) {
      pushNotice("error", "Informe um nome para a rotina.");
      return;
    }
    const dirs = workspace.selectedProfileDirs || [];
    const sIds = workspace.selectedSiteIds || [];
    if (!dirs.length) {
      pushNotice("error", "Selecione ao menos 1 perfil antes de salvar a rotina.");
      return;
    }
    commit((prev) => ({
      ...prev,
      routines: [
        ...(prev.routines || []),
        {
          id: makeId("rout"),
          name,
          profileDirs: dirs,
          siteIds: sIds,
          groupId: groupFilter !== "all" ? groupFilter : "",
          siteSetId: selectedSetId || "",
          openMode: prev.config?.openMode || "sequential",
        },
      ],
      history: appendHistory(prev, {
        operationType: "save_routine",
        targetSummary: `Rotina "${name}" (${dirs.length} perfis, ${sIds.length} sites)`,
        status: "success",
      }),
    }));
    setInlineRoutineName("");
    setShowInlineRoutineForm(false);
    pushNotice("success", `Rotina "${name}" salva.`);
  };

  // Group CRUD
  const handleSaveGroup = (event) => {
    event.preventDefault();
    const name = groupForm.name.trim();
    if (!name) {
      pushNotice("error", "Informe o nome do grupo.");
      return;
    }
    commit((prev) => {
      const exists = groupForm.id && prev.groups.some((g) => g.id === groupForm.id);
      const nextGroup = {
        id: groupForm.id || makeId("grp"),
        name,
        description: groupForm.description.trim(),
        color: groupForm.color || "#2F6FEB",
        autoLaunchOnStart: Boolean(groupForm.autoLaunchOnStart),
        memberDirectories: groupForm.memberDirectories || [],
      };
      return {
        ...prev,
        groups: exists
          ? prev.groups.map((g) => (g.id === nextGroup.id ? nextGroup : g))
          : [...prev.groups, nextGroup],
      };
    });
    setGroupForm({
      id: "",
      name: "",
      description: "",
      color: "#2F6FEB",
      autoLaunchOnStart: false,
      memberDirectories: [],
    });
    pushNotice("success", `Grupo "${name}" salvo.`);
  };

  // Site CRUD
  const handleSaveSite = (event) => {
    event.preventDefault();
    const name = siteForm.name.trim();
    if (!name) {
      pushNotice("error", "Informe o nome do site.");
      return;
    }
    let normalizedUrl = "";
    try {
      normalizedUrl = normalizeWebUrl(siteForm.url);
    } catch (err) {
      pushNotice("error", err?.message || "URL inválida.");
      return;
    }
    commit((prev) => {
      const exists = siteForm.id && prev.sites.some((s) => s.id === siteForm.id);
      const nextSite = {
        id: siteForm.id || makeId("site"),
        name,
        url: normalizedUrl,
        categoryId: siteForm.categoryId || "cat_geral",
        isFavorite: Boolean(siteForm.isFavorite),
      };
      return {
        ...prev,
        sites: exists
          ? prev.sites.map((s) => (s.id === nextSite.id ? nextSite : s))
          : [...prev.sites, nextSite],
      };
    });
    setSiteForm({ id: "", name: "", url: "", categoryId: "cat_geral", isFavorite: false });
    pushNotice("success", `Site "${name}" salvo com URL validada.`);
  };

  const handleAddCategory = () => {
    const name = newCategoryName.trim();
    if (!name) return;
    if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      pushNotice("error", "Já existe uma categoria com esse nome.");
      return;
    }
    commit((prev) => ({
      ...prev,
      categories: [
        ...(prev.categories || []),
        { id: makeId("cat"), name, color: "#2F6FEB" },
      ],
    }));
    setNewCategoryName("");
    pushNotice("success", `Categoria "${name}" criada.`);
  };

  // Site Set CRUD
  const handleSaveSiteSet = (event) => {
    event.preventDefault();
    const name = siteSetForm.name.trim();
    if (!name) {
      pushNotice("error", "Informe o nome do conjunto.");
      return;
    }
    if (!siteSetForm.siteIds.length) {
      pushNotice("error", "Marque ao menos 1 site para o conjunto.");
      return;
    }
    commit((prev) => ({
      ...prev,
      siteSets: [
        ...(prev.siteSets || []),
        {
          id: makeId("set"),
          name,
          description: siteSetForm.description.trim(),
          siteIds: siteSetForm.siteIds,
        },
      ],
    }));
    setSiteSetForm({ name: "", description: "", siteIds: [] });
    pushNotice("success", `Conjunto "${name}" criado.`);
  };

  // Routine CRUD
  const handleSaveRoutine = (event) => {
    event.preventDefault();
    const name = routineForm.name.trim();
    if (!name) {
      pushNotice("error", "Informe o nome da rotina.");
      return;
    }
    if (!routineForm.groupId && !routineForm.profileDirs.length) {
      pushNotice("error", "Escolha um grupo ou selecione ao menos 1 perfil.");
      return;
    }
    commit((prev) => ({
      ...prev,
      routines: [
        ...(prev.routines || []),
        {
          id: makeId("rout"),
          name,
          groupId: routineForm.groupId,
          siteSetId: routineForm.siteSetId,
          openMode: routineForm.openMode || "sequential",
          profileDirs: routineForm.profileDirs,
          siteIds: routineForm.siteIds,
        },
      ],
    }));
    setRoutineForm({
      name: "",
      groupId: "",
      siteSetId: "",
      openMode: "sequential",
      profileDirs: [],
      siteIds: [],
    });
    pushNotice("success", `Rotina "${name}" salva.`);
  };

  const handleRunRoutine = (routine) => {
    const groupDirs = routine.groupId
      ? groups.find((g) => g.id === routine.groupId)?.memberDirectories || []
      : [];
    const targetDirs = Array.from(new Set([...(routine.profileDirs || []), ...groupDirs]));
    if (!targetDirs.length) {
      pushNotice("error", "A rotina não possui perfis associados.");
      return;
    }
    openManagedProfiles(targetDirs);
  };

  // Schedule CRUD
  const handleSaveSchedule = (event) => {
    event.preventDefault();
    if (!scheduleForm.routineId) {
      pushNotice("error", "Selecione uma rotina para agendar.");
      return;
    }
    const name = scheduleForm.name.trim() || "Agendamento";
    commit((prev) => ({
      ...prev,
      schedules: [
        ...(prev.schedules || []),
        {
          id: makeId("sched"),
          ...scheduleForm,
          name,
        },
      ],
    }));
    setScheduleForm({
      routineId: "",
      name: "",
      scheduleType: "daily",
      runTime: "09:00",
      daysOfWeek: "mon,tue,wed,thu,fri",
      isEnabled: true,
    });
    pushNotice("success", `Agendamento "${name}" salvo.`);
  };

  // JSON Backup Export / Import
  const backupDownloadUrl = useMemo(() => {
    if (!hydrated) return "";
    const json = JSON.stringify(
      {
        version: "2.0.0",
        exportedAt: new Date().toISOString(),
        workspace,
      },
      null,
      2
    );
    return `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
  }, [workspace, hydrated]);

  const handleImportBackupJson = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data = parsed?.workspace || parsed;
      if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.sites)) {
        throw new Error("Arquivo de backup inválido. Esperado JSON exportado pelo painel.");
      }
      const base = createEmptyWorkspace();
      const restored = {
        ...base,
        ...data,
        history: appendHistory(data, {
          operationType: "restore_backup",
          targetSummary: `Backup restaurado de ${file.name} (${data.profiles.length} perfis)`,
          status: "success",
        }),
      };
      commit(restored);
      pushNotice("success", `Backup restaurado (${data.profiles.length} perfis, ${data.sites.length} sites).`);
    } catch (err) {
      pushNotice("error", err?.message || "Erro ao importar backup JSON.");
    }
  };

  const renderProfileCard = (profile, compact = false) => {
    const isSelected = (workspace.selectedProfileDirs || []).includes(profile.directory);
    const profGroups = groupMapByDir.get(String(profile.directory).toLowerCase()) || [];
    const defaultSite = profile.defaultSiteId ? siteById.get(profile.defaultSiteId) : null;
    const displayName = profile.nickname || profile.name || profile.directory;
    const colorCls = getCardColorClasses(profile.cardColor);
    const menuOpen = openMenuDir === profile.directory;
    const isRenaming = renamingDir === profile.directory;
    const isAssigningGroup = groupAssignDir === profile.directory;

    return (
      <div
        key={profile.directory}
        className={cn(
          "relative flex flex-col justify-between rounded-xl border bg-card p-4 transition-colors",
          colorCls.borderClass,
          isSelected && "ring-1 ring-[#2F6FEB]",
          !profile.isAvailable && "opacity-75"
        )}
      >
        <div>
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => toggleProfileSelection(profile.directory)}
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[11px] transition-colors",
                  isSelected
                    ? "border-[#2F6FEB] bg-[#2F6FEB] text-white"
                    : "border-border bg-muted/60 text-transparent hover:border-[#5EA0FF]"
                )}
                aria-label={`Selecionar ${displayName}`}
              >
                <Check className="h-3.5 w-3.5" />
              </button>

              <div
                className={cn(
                  "flex shrink-0 items-center justify-center overflow-hidden rounded-full border bg-secondary font-semibold text-foreground ring-2",
                  compact ? "h-9 w-9 text-[15px]" : "h-11 w-11 text-[18px]",
                  colorCls.ringClass,
                  colorCls.borderClass
                )}
              >
                {profile.customImageDataUrl ? (
                  <img
                    src={profile.customImageDataUrl}
                    alt={displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{profile.customIcon || displayName.charAt(0).toUpperCase()}</span>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-[13.5px] font-semibold text-foreground">
                    {displayName}
                  </p>
                </div>
                <p className="truncate font-mono text-[11px] text-muted-foreground">
                  {profile.directory}
                  {profile.nickname && profile.name && profile.nickname !== profile.name
                    ? ` · ${profile.name}`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => toggleFavorite(profile.directory)}
                className={cn(
                  "rounded-lg p-1.5 text-[14px] transition-colors hover:bg-secondary",
                  profile.isFavorite ? "text-[#FBBF24]" : "text-[#5C7288]"
                )}
                title={profile.isFavorite ? "Remover dos favoritos" : "Marcar como favorito"}
              >
                {profile.isFavorite ? "★" : "☆"}
              </button>
              <StatusBadge profile={profile} />
            </div>
          </div>

          {/* Rename inline */}
          {isRenaming && (
            <div className="mt-3 flex items-center gap-1.5">
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                placeholder="Novo apelido..."
                className="min-w-0 flex-1 rounded-lg border border-[#2F6FEB] bg-[#090D12] px-2.5 py-1 text-[12px] text-foreground focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleSaveRenameQuick(profile.directory)}
                className="rounded-lg bg-[#2F6FEB] px-2.5 py-1 text-[11.5px] font-semibold text-white"
              >
                OK
              </button>
              <button
                type="button"
                onClick={() => setRenamingDir("")}
                className="rounded-lg border border-border px-2 py-1 text-[11.5px] text-muted-foreground"
              >
                Cancelar
              </button>
            </div>
          )}

          {/* Quick Add to Group */}
          {isAssigningGroup && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-[#090D12] p-2">
              <span className="text-[11px] text-muted-foreground">Adicionar ao grupo:</span>
              {groups.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setGroupAssignDir("");
                    onNavigateView?.("groups");
                  }}
                  className="text-[11px] font-medium text-[#5EA0FF] hover:underline"
                >
                  Criar primeiro grupo
                </button>
              ) : (
                groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => handleAddToGroupQuick(profile.directory, g.id)}
                    className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] text-foreground hover:border-[#2F6FEB]"
                  >
                    + {g.name}
                  </button>
                ))
              )}
              <button
                type="button"
                onClick={() => setGroupAssignDir("")}
                className="ml-auto text-[11px] text-muted-foreground hover:text-foreground"
              >
                Fechar
              </button>
            </div>
          )}

          {!compact && (
            <div className="mt-3 space-y-1 text-[11.5px] text-muted-foreground">
              {profile.account && <p className="truncate">Conta: {profile.account}</p>}
              <p className="truncate">Último uso: {formatLastUsed(profile.lastUsed)}</p>
              {defaultSite && (
                <p className="truncate text-[#93C5FD]">Site padrão: {defaultSite.name}</p>
              )}
              {profGroups.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {profGroups.map((g) => (
                    <span
                      key={g.id}
                      className="rounded-md border border-border bg-[#090D12] px-1.5 py-0.5 text-[10.5px] text-[#DCE9F7]"
                    >
                      {g.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Actions Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => openManagedProfiles([profile.directory])}
              disabled={profile.isOpen || profile.isLocked || !profile.isAvailable}
              className="inline-flex items-center gap-1 rounded-lg bg-[#2F6FEB] px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#3D7CF7] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3 w-3" />
              Abrir
            </button>

            <button
              type="button"
              onClick={() => closeManagedProfiles([profile.directory])}
              disabled={!profile.isOpen}
              title={
                profile.isOpen && !profile.isManaged
                  ? "Janela externa não gerenciada pelo app"
                  : "Fechar sessão iniciada pelo gerenciador"
              }
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                profile.isOpen && profile.isManaged
                  ? "border-[#5B2121] bg-[#220D0D] text-[#FCA5A5] hover:bg-[#301212]"
                  : "border-border bg-[#090D12] text-muted-foreground"
              )}
            >
              <Square className="h-3 w-3" />
              Fechar
            </button>
          </div>

          <div className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={() => setEditingProfile(profile)}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:border-[#2F6FEB]"
            >
              <Pencil className="h-3 w-3 text-[#2F6FEB] dark:text-[#5EA0FF]" />
              Editar
            </button>

            <button
              type="button"
              onClick={() => setOpenMenuDir(menuOpen ? "" : profile.directory)}
              className="inline-flex items-center justify-center rounded-lg border border-border bg-muted/60 p-1.5 text-muted-foreground transition-colors hover:text-foreground"
              aria-label={`Mais opções para ${displayName}`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>

            {menuOpen && (
              <div className="absolute bottom-9 right-0 z-30 w-52 rounded-xl border border-border bg-popover p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuDir("");
                    setRenamingDir(profile.directory);
                    setRenameDraft(profile.nickname || profile.name || "");
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-foreground hover:bg-secondary"
                >
                  <Pencil className="h-3.5 w-3.5 text-[#5EA0FF]" />
                  Renomear rápido
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuDir("");
                    setQuickImageTargetDir(profile.directory);
                    quickImageInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-foreground hover:bg-secondary"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#5EA0FF]" />
                  Alterar imagem
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuDir("");
                    setGroupAssignDir(profile.directory);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-foreground hover:bg-secondary"
                >
                  <FolderKanban className="h-3.5 w-3.5 text-[#5EA0FF]" />
                  Adicionar a um grupo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuDir("");
                    handleRestoreProfileDefault(profile.directory);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-amber-600 dark:text-[#FCD34D] hover:bg-secondary"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar aparência padrão
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenuDir("");
                    setEditingProfile(profile);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Editar completo
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fade-up space-y-6">
      {/* Hidden file inputs */}
      <input
        ref={localStateInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleLocalStateFile}
      />
      <input
        ref={quickImageInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleQuickImagePick}
      />
      <input
        ref={backupImportRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportBackupJson}
      />

      {/* Profile Customization Modal */}
      <ProfileEditModal
        profile={editingProfile}
        sites={sites}
        groups={groups}
        memberGroupIds={
          editingProfile
            ? (groupMapByDir.get(String(editingProfile.directory).toLowerCase()) || []).map(
                (g) => g.id
              )
            : []
        }
        onClose={() => setEditingProfile(null)}
        onSave={handleSaveProfileModal}
        onRestoreDefault={handleRestoreProfileDefault}
      />

      {/* Feedback Banner */}
      {notice && (
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[12.5px]",
            notice.type === "error"
              ? "border-[#5B2121] bg-[#220D0D] text-[#FCA5A5]"
              : "border-[#1D4E32] bg-[#0B1D13] text-[#86EFAC]"
          )}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded p-1 hover:bg-white/10"
            aria-label="Fechar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ==================== VIEW 1: DASHBOARD ==================== */}
      {activeView === "dashboard" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#5C7288]">
                Painel de controle · Chrome Profile Manager v2.0
              </p>
              <h1 className="mt-1 font-heading text-[26px] font-semibold tracking-tight text-foreground md:text-[30px]">
                Dashboard de Perfis
              </h1>
              <p className="mt-1 text-[13px] text-muted-foreground">
                Indicadores reais do seu workspace sincronizado e perfis detectados no Google Chrome.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateView?.("bulk_open")}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2F6FEB] px-3.5 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#3D7CF7]"
              >
                <Rocket className="h-3.5 w-3.5" />
                Abrir todos os perfis
              </button>
              <button
                type="button"
                onClick={() => localStateInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:border-[#2C4257]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#5EA0FF]" />
                Importar Local State do Chrome
              </button>
              {supabaseReady ? (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handlePullSupabase}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:border-[#2C4257]"
                >
                  <Database className="h-3.5 w-3.5 text-[#5EA0FF]" />
                  {syncing ? "Sincronizando..." : "Sincronizar Supabase"}
                </button>
              ) : (
                <Link
                  to="/banco-dados"
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:border-[#2C4257]"
                >
                  <Database className="h-3.5 w-3.5 text-[#5EA0FF]" />
                  Conectar Supabase
                </Link>
              )}
              <Link
                to="/executavel"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-[#090D12] px-3.5 py-2 text-[12.5px] font-medium text-[#93C5FD] transition-colors hover:border-[#2F6FEB]"
              >
                <Package className="h-3.5 w-3.5" />
                App Desktop (.exe)
              </Link>
            </div>
          </div>

          {/* Chrome Detection Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium",
                  profiles.length > 0
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-[#86EFAC]"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-[#FCD34D]"
                )}
              >
                <Chrome className="h-3.5 w-3.5" />
                {profiles.length > 0
                  ? `${profiles.length} perfil(is) carregado(s) em modo somente leitura`
                  : "Aguardando arquivo Local State do Chrome"}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                Fonte: {workspace.chromeSourceLabel || workspace.config.userDataDir}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => localStateInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:border-[#2F6FEB]"
              >
                <Upload className="h-3.5 w-3.5 text-[#2F6FEB] dark:text-[#5EA0FF]" />
                {profiles.length > 0 ? "Reimportar Local State" : "Selecionar Local State"}
              </button>
              <button
                type="button"
                onClick={() => onNavigateView?.("profiles")}
                className="text-[11.5px] font-medium text-[#2F6FEB] dark:text-[#5EA0FF] hover:underline"
              >
                Abrir gerenciamento completo
              </button>
            </div>
          </div>

          {/* Empty-state Guidance when zero profiles */}
          {profiles.length === 0 && (
            <div className="rounded-xl border border-[#2C4257]/70 bg-secondary/40 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-2xl">
                  <h2 className="text-[14.5px] font-semibold text-foreground">
                    Nenhum perfil do Chrome carregado neste navegador ainda
                  </h2>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    Por segurança dos navegadores, o portal web não lê sua pasta do Windows sozinho.
                    Importe o arquivo{" "}
                    <span className="font-mono text-foreground">
                      %LOCALAPPDATA%\Google\Chrome\User Data\Local State
                    </span>{" "}
                    (somente leitura) ou puxe os dados sincronizados do Supabase. No Windows, o{" "}
                    <span className="font-mono text-foreground">ChromeProfileManager.exe</span> faz a
                    varredura automática completa de todos os discos ao abrir.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => localStateInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2F6FEB] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3D7CF7]"
                >
                  <Upload className="h-4 w-4" />
                  Selecionar Local State
                </button>
              </div>
            </div>
          )}

          {/* 10 Real KPIs */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {[
              {
                label: "Perfis encontrados",
                value: String(kpis.total),
                sub: `${kpis.available} disponíveis · ${profiles.length - kpis.available} ausentes`,
                icon: Users,
                accent: "text-[#5EA0FF]",
              },
              {
                label: "Perfis abertos",
                value: String(kpis.open),
                sub: `${kpis.managedOpen} gerenciados · ${kpis.externalOpen} externos`,
                icon: Play,
                accent: "text-[#10B981] dark:text-[#86EFAC]",
              },
              {
                label: "Perfis fechados",
                value: String(kpis.closed),
                sub: "Prontos para inicialização",
                icon: Square,
                accent: "text-muted-foreground",
              },
              {
                label: "Perfis favoritos",
                value: String(kpis.favorites),
                sub: "Acesso prioritário no painel",
                icon: Star,
                accent: "text-[#F59E0B] dark:text-[#FBBF24]",
              },
              {
                label: "Grupos cadastrados",
                value: String(kpis.groups),
                sub: `${sites.length} sites · ${siteSets.length} conjuntos`,
                icon: FolderKanban,
                accent: "text-[#2F6FEB] dark:text-[#93C5FD]",
              },
              {
                label: "Rotinas salvas",
                value: String(kpis.routines),
                sub: "Execuções por grupo e abas",
                icon: Clock,
                accent: "text-[#0EA5E9]",
              },
              {
                label: "Agendamentos ativos",
                value: `${kpis.schedulesEnabled}/${kpis.schedulesTotal}`,
                sub: "Task Scheduler no Windows 11",
                icon: Calendar,
                accent: "text-[#8B5CF6]",
              },
              {
                label: "Consumo de RAM",
                value: "App .exe",
                sub: "Leitura psutil ao vivo no Windows",
                icon: HardDrive,
                accent: "text-[#38BDF8]",
              },
              {
                label: "Consumo de CPU",
                value: "App .exe",
                sub: "Telemetria por PID chrome.exe",
                icon: Cpu,
                accent: "text-[#A78BFA]",
              },
              {
                label: "Janelas Chrome ativas",
                value: String(kpis.open),
                sub: "Controladas sem tocar nas externas",
                icon: Monitor,
                accent: "text-[#5EA0FF]",
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-[#2F6FEB]/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-muted-foreground">
                    {kpi.label}
                  </span>
                  <kpi.icon className={cn("h-4 w-4 shrink-0", kpi.accent)} strokeWidth={1.8} />
                </div>
                <p className="mt-2 font-heading text-[24px] font-semibold tabular-nums text-foreground">
                  {kpi.value}
                </p>
                <p className="mt-1 truncate text-[11px] text-muted-foreground">{kpi.sub}</p>
              </div>
            ))}
          </div>

          {/* Primary Showcase: MEUS PERFIS CHROME */}
          <section className="space-y-4 rounded-2xl border border-border bg-card/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#2F6FEB] dark:text-[#5EA0FF]">
                  Gerenciador visual
                </p>
                <h2 className="mt-0.5 font-heading text-[18px] font-semibold tracking-tight text-foreground">
                  MEUS PERFIS CHROME
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: `Todos (${profiles.length})` },
                  { id: "open", label: `Abertos (${kpis.open})` },
                  { id: "closed", label: `Fechados (${kpis.closed})` },
                  { id: "favorites", label: `Favoritos (${kpis.favorites})` },
                  { id: "unavailable", label: `Bloqueados (${kpis.blocked.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDashboardFilter(tab.id)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      dashboardFilter === tab.id
                        ? "border-[#2F6FEB] bg-[#2F6FEB] text-white"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    commit((prev) => ({
                      ...prev,
                      viewMode: prev.viewMode === "list" ? "grid" : "list",
                    }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:border-[#2F6FEB]"
                >
                  {workspace.viewMode === "list" ? (
                    <>
                      <LayoutGrid className="h-3.5 w-3.5 text-[#5EA0FF]" />
                      Grade
                    </>
                  ) : (
                    <>
                      <List className="h-3.5 w-3.5 text-[#5EA0FF]" />
                      Lista
                    </>
                  )}
                </button>
              </div>
            </div>

            {dashboardProfiles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center">
                <p className="text-[13px] font-medium text-foreground">
                  {profiles.length === 0
                    ? "Importe o arquivo Local State do Chrome para exibir os cartões visuais dos seus perfis aqui."
                    : "Nenhum perfil corresponde ao filtro selecionado."}
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                  <span>
                    Exibindo {dashboardProfiles.length} de {profiles.length} perfil(is) ·{" "}
                    {(workspace.selectedProfileDirs || []).length} selecionado(s)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={(workspace.selectedProfileDirs || []).length === 0}
                      onClick={() => openManagedProfiles(workspace.selectedProfileDirs || [])}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-[#3D7CF7] disabled:opacity-40"
                    >
                      <Play className="h-3 w-3" />
                      Abrir selecionados ({(workspace.selectedProfileDirs || []).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateView?.("profiles")}
                      className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:border-[#2F6FEB]"
                    >
                      Gerenciar abas & conjuntos
                    </button>
                  </div>
                </div>

                <div
                  className={cn(
                    "grid gap-3",
                    workspace.viewMode === "list"
                      ? "grid-cols-1"
                      : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
                  )}
                >
                  {dashboardProfiles.map((p) =>
                    renderProfileCard(p, workspace.viewMode === "list")
                  )}
                </div>
              </>
            )}
          </section>

          {/* Dashboard Operational Grid */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Perfis recentes */}
            <section className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-foreground">
                  Perfis utilizados recentemente
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateView?.("profiles")}
                  className="text-[11.5px] font-medium text-[#5EA0FF] hover:underline"
                >
                  Ver todos
                </button>
              </div>
              {recentProfiles.length === 0 ? (
                <p className="mt-4 text-[12.5px] text-muted-foreground">
                  Nenhum perfil importado ainda. Use &ldquo;Importar Local State&rdquo; acima.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {recentProfiles.map((p) => (
                    <div
                      key={p.directory}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-[#090D12] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-foreground">
                          {p.nickname || p.name || p.directory}
                        </p>
                        <p className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {p.directory} · {formatLastUsed(p.lastUsed)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <StatusBadge profile={p} />
                        <button
                          type="button"
                          onClick={() => setEditingProfile(p)}
                          className="rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          Editar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Perfis favoritos */}
            <section className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-foreground">Perfis favoritos</h2>
                <button
                  type="button"
                  onClick={() => onNavigateView?.("favorites")}
                  className="text-[11.5px] font-medium text-[#5EA0FF] hover:underline"
                >
                  Gerenciar
                </button>
              </div>
              {favoriteProfiles.length === 0 ? (
                <p className="mt-4 text-[12.5px] text-muted-foreground">
                  Marque a estrela ★ em qualquer perfil para fixá-lo aqui.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {favoriteProfiles.slice(0, 6).map((p) => (
                    <div
                      key={p.directory}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-[#090D12] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-foreground">
                          ★ {p.nickname || p.name || p.directory}
                        </p>
                        <p className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {p.directory}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openManagedProfiles([p.directory])}
                        disabled={p.isOpen || !p.isAvailable}
                        className="rounded-md bg-[#132132] px-2.5 py-1 text-[11px] font-medium text-[#DCE9F7] hover:bg-[#192D45] disabled:opacity-40"
                      >
                        Abrir
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Grupos & Atalhos Multi-perfil */}
            <section className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-foreground">
                  Grupos e atalhos rápidos
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateView?.("groups")}
                  className="text-[11.5px] font-medium text-[#5EA0FF] hover:underline"
                >
                  Configurar grupos
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={favoriteProfiles.length === 0}
                  onClick={() =>
                    openManagedProfiles(favoriteProfiles.map((p) => p.directory))
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#3D7CF7] disabled:opacity-40"
                >
                  <Star className="h-3.5 w-3.5" />
                  Abrir todos os favoritos ({favoriteProfiles.length})
                </button>
                <button
                  type="button"
                  disabled={(workspace.selectedProfileDirs || []).length === 0}
                  onClick={() =>
                    openManagedProfiles(workspace.selectedProfileDirs || [], true)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] font-medium text-foreground hover:border-[#2C4257] disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 text-[#86EFAC]" />
                  Abrir selecionados ({(workspace.selectedProfileDirs || []).length})
                </button>
                <button
                  type="button"
                  disabled={kpis.managedOpen === 0}
                  onClick={() =>
                    closeManagedProfiles(
                      profiles.filter((p) => p.isManaged).map((p) => p.directory)
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#5B2121] bg-[#220D0D] px-3 py-1.5 text-[12px] font-medium text-[#FCA5A5] disabled:opacity-40"
                >
                  <Square className="h-3.5 w-3.5" />
                  Fechar gerenciados ({kpis.managedOpen})
                </button>
              </div>

              <div className="mt-4 space-y-2">
                {groups.length === 0 ? (
                  <p className="text-[12px] text-muted-foreground">
                    Nenhum grupo criado ainda. Crie grupos para abrir blocos inteiros com 1 clique.
                  </p>
                ) : (
                  groups.slice(0, 5).map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-[#090D12] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-foreground">{g.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {(g.memberDirectories || []).length} perfil(is)
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={(g.memberDirectories || []).length === 0}
                        onClick={() => openManagedProfiles(g.memberDirectories || [])}
                        className="rounded-md bg-[#132132] px-2.5 py-1 text-[11px] font-medium text-[#DCE9F7] hover:bg-[#192D45] disabled:opacity-40"
                      >
                        Abrir grupo
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Alertas & Últimas operações */}
            <section className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-foreground">
                  Alertas e histórico recente
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateView?.("history")}
                  className="text-[11.5px] font-medium text-[#5EA0FF] hover:underline"
                >
                  Histórico completo
                </button>
              </div>

              {kpis.blocked.length > 0 && (
                <div className="mt-3 rounded-lg border border-[#4A3A18] bg-[#1A1408] p-3">
                  <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#FCD34D]">
                    <Lock className="h-3.5 w-3.5" />
                    {kpis.blocked.length} perfil(is) bloqueado(s) ou indisponível(is)
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#D9C9A6]">
                    {kpis.blocked.map((b) => b.nickname || b.directory).join(", ")}
                  </p>
                </div>
              )}

              <div className="mt-3 space-y-2">
                {history.length === 0 ? (
                  <p className="text-[12.5px] text-muted-foreground">
                    Nenhuma operação registrada nesta sessão ainda.
                  </p>
                ) : (
                  history.slice(0, 5).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-border bg-[#090D12] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-foreground">
                          {item.targetSummary}
                        </p>
                        <p className="font-mono text-[10.5px] text-muted-foreground">
                          {item.operationType} · {formatLastUsed(item.createdAt)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-[#86EFAC]">
                        {item.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== VIEW 1B: ABRIR TODOS OS PERFIS (MASSA + LOCALHOST) ==================== */}
      {activeView === "bulk_open" && (
        <BulkLaunchPanel
          workspace={workspace}
          commitWorkspace={commit}
          onOpenLocalStatePicker={() => localStateInputRef.current?.click()}
          pushNotice={pushNotice}
        />
      )}

      {/* ==================== VIEW 2 & 3: TODOS OS PERFIS / FAVORITOS ==================== */}
      {(activeView === "profiles" || activeView === "favorites") && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-heading text-[24px] font-semibold text-foreground">
                {activeView === "favorites" ? "Perfis Favoritos" : "Todos os Perfis do Chrome"}
              </h1>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                {filteredProfiles.length} exibido(s) de {profiles.length} detectado(s) ·{" "}
                {(workspace.selectedProfileDirs || []).length} selecionado(s)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => localStateInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-[12px] font-medium text-foreground hover:border-[#2F6FEB]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#5EA0FF]" />
                Importar Local State
              </button>
              <button
                type="button"
                onClick={() =>
                  commit((prev) => ({
                    ...prev,
                    viewMode: prev.viewMode === "list" ? "grid" : "list",
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-[12px] font-medium text-foreground hover:border-[#2C4257]"
              >
                {workspace.viewMode === "list" ? (
                  <>
                    <LayoutGrid className="h-3.5 w-3.5 text-[#5EA0FF]" />
                    Grade
                  </>
                ) : (
                  <>
                    <List className="h-3.5 w-3.5 text-[#5EA0FF]" />
                    Lista
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Filter & Selection Toolbar */}
          <div className="grid gap-2.5 rounded-xl border border-border bg-card p-3.5 md:grid-cols-[1fr_auto_auto_auto]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5C7288]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange?.(e.target.value)}
                placeholder="Buscar por apelido, nome, pasta ou conta Google..."
                className="w-full rounded-lg border border-border bg-[#090D12] py-1.5 pl-9 pr-3 text-[12.5px] text-foreground placeholder:text-[#5C7288] focus:border-[#2F6FEB] focus:outline-none"
              />
            </div>

            {activeView !== "favorites" && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] text-foreground"
              >
                <option value="all">Todos os status</option>
                <option value="open">Abertos</option>
                <option value="closed">Fechados</option>
                <option value="favorites">Somente favoritos</option>
                <option value="unavailable">Bloqueados / Indisponíveis</option>
              </select>
            )}

            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] text-foreground"
            >
              <option value="all">Todos os grupos</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  Grupo: {g.name}
                </option>
              ))}
            </select>

            <select
              value={workspace.sortBy || "favorites"}
              onChange={(e) =>
                commit((prev) => ({ ...prev, sortBy: e.target.value }))
              }
              className="rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] text-foreground"
            >
              <option value="favorites">Ordenar: Favoritos</option>
              <option value="last_used">Ordenar: Último uso</option>
              <option value="name">Ordenar: Nome / Apelido</option>
              <option value="directory">Ordenar: Pasta Chrome</option>
            </select>
          </div>

          {/* Sites + Batch Action Bar */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-semibold text-foreground">
                  Sites para abertura:
                </span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-lg border border-border bg-[#090D12] px-2.5 py-1 text-[11.5px] text-foreground"
                >
                  <option value="all">Todas categorias</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {siteSets.length > 0 && (
                  <select
                    value={selectedSetId}
                    onChange={(e) => handleApplySiteSet(e.target.value)}
                    className="rounded-lg border border-border bg-[#090D12] px-2.5 py-1 text-[11.5px] text-foreground"
                  >
                    <option value="">Aplicar conjunto de sites...</option>
                    {siteSets.map((ss) => (
                      <option key={ss.id} value={ss.id}>
                        Conjunto: {ss.name} ({ss.siteIds.length})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    commit((prev) => ({
                      ...prev,
                      selectedProfileDirs: filteredProfiles.map((p) => p.directory),
                    }))
                  }
                  className="rounded-lg border border-border px-2.5 py-1 text-[11.5px] text-muted-foreground hover:text-foreground"
                >
                  Selecionar todos
                </button>
                <button
                  type="button"
                  onClick={() => commit((prev) => ({ ...prev, selectedProfileDirs: [] }))}
                  className="rounded-lg border border-border px-2.5 py-1 text-[11.5px] text-muted-foreground hover:text-foreground"
                >
                  Limpar seleção
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {sites
                .filter((s) => categoryFilter === "all" || s.categoryId === categoryFilter)
                .map((s) => {
                  const active = (workspace.selectedSiteIds || []).includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleSiteChip(s.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] transition-colors",
                        active
                          ? "border-[#2F6FEB] bg-[#142336] text-[#DCE9F7]"
                          : "border-border bg-[#090D12] text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span>{s.isFavorite ? "★" : "•"}</span>
                      <span>{s.name}</span>
                    </button>
                  );
                })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openManagedProfiles(workspace.selectedProfileDirs || [])}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F6FEB] px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-[#3D7CF7]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Abrir selecionados ({(workspace.selectedProfileDirs || []).length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openManagedProfiles(workspace.selectedProfileDirs || [], true)
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-[#090D12] px-3 py-2 text-[12px] font-medium text-foreground hover:border-[#2C4257]"
                >
                  Abrir c/ site padrão individual
                </button>
                <button
                  type="button"
                  onClick={() => closeManagedProfiles(workspace.selectedProfileDirs || [])}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#5B2121] bg-[#220D0D] px-3 py-2 text-[12px] font-medium text-[#FCA5A5]"
                >
                  <Square className="h-3.5 w-3.5" />
                  Fechar gerenciados
                </button>
              </div>

              {!showInlineRoutineForm ? (
                <button
                  type="button"
                  onClick={() => setShowInlineRoutineForm(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-[12px] font-medium text-[#93C5FD] hover:border-[#2F6FEB]"
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar como rotina
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={inlineRoutineName}
                    onChange={(e) => setInlineRoutineName(e.target.value)}
                    placeholder="Nome da rotina..."
                    className="rounded-lg border border-border bg-[#090D12] px-2.5 py-1.5 text-[12px] text-foreground"
                  />
                  <button
                    type="button"
                    onClick={handleSaveInlineRoutine}
                    className="rounded-lg bg-[#2F6FEB] px-3 py-1.5 text-[12px] font-semibold text-white"
                  >
                    Salvar
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInlineRoutineForm(false)}
                    className="rounded-lg border border-border px-2.5 py-1.5 text-[12px] text-muted-foreground"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Profile Cards */}
          {filteredProfiles.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-8 text-center">
              <p className="text-[13.5px] font-medium text-foreground">
                Nenhum perfil encontrado com os filtros atuais.
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Importe o arquivo Local State do Chrome ou ajuste a busca/filtros.
              </p>
            </div>
          ) : (
            <div
              className={cn(
                "grid gap-3",
                workspace.viewMode === "list"
                  ? "grid-cols-1"
                  : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
              )}
            >
              {filteredProfiles.map((p) =>
                renderProfileCard(p, workspace.viewMode === "list")
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== VIEW 4: GRUPOS ==================== */}
      {activeView === "groups" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Grupos de Perfis
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Agrupe perfis por cliente, operação ou equipe para abrir ou configurar em 1 clique.
            </p>
          </div>

          <form
            onSubmit={handleSaveGroup}
            className="rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <h2 className="text-[14px] font-semibold text-foreground">
              {groupForm.id ? "Editar grupo" : "Novo grupo de perfis"}
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              <input
                type="text"
                value={groupForm.name}
                onChange={(e) => setGroupForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nome do grupo (ex: Tráfego Pago, Clientes VIP)"
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              />
              <input
                type="text"
                value={groupForm.description}
                onChange={(e) =>
                  setGroupForm((f) => ({ ...f, description: e.target.value }))
                }
                placeholder="Descrição opcional"
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[12px] text-muted-foreground">Cor:</span>
              {CARD_COLORS.filter((c) => c.hex).map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setGroupForm((f) => ({ ...f, color: c.hex }))}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px]",
                    groupForm.color === c.hex
                      ? "border-[#2F6FEB] bg-[#142336] text-foreground"
                      : "border-border bg-[#090D12] text-muted-foreground"
                  )}
                >
                  <span className={cn("h-2.5 w-2.5 rounded-sm", c.bgClass)} />
                  {c.label}
                </button>
              ))}
            </div>

            {profiles.length > 0 && (
              <div>
                <p className="mb-2 text-[12px] font-medium text-foreground">
                  Perfis integrantes ({groupForm.memberDirectories.length}):
                </p>
                <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border bg-[#090D12] p-2.5">
                  {profiles.map((p) => {
                    const checked = groupForm.memberDirectories.includes(p.directory);
                    return (
                      <button
                        key={p.directory}
                        type="button"
                        onClick={() =>
                          setGroupForm((f) => ({
                            ...f,
                            memberDirectories: checked
                              ? f.memberDirectories.filter((d) => d !== p.directory)
                              : [...f.memberDirectories, p.directory],
                          }))
                        }
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-[11.5px] transition-colors",
                          checked
                            ? "border-[#2F6FEB] bg-[#142336] text-[#DCE9F7]"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {p.nickname || p.name || p.directory}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={groupForm.autoLaunchOnStart}
                  onChange={(e) =>
                    setGroupForm((f) => ({ ...f, autoLaunchOnStart: e.target.checked }))
                  }
                />
                Abrir automaticamente ao iniciar o aplicativo desktop
              </label>

              <div className="flex gap-2">
                {groupForm.id && (
                  <button
                    type="button"
                    onClick={() =>
                      setGroupForm({
                        id: "",
                        name: "",
                        description: "",
                        color: "#2F6FEB",
                        autoLaunchOnStart: false,
                        memberDirectories: [],
                      })
                    }
                    className="rounded-lg border border-border px-3 py-1.5 text-[12px] text-muted-foreground"
                  >
                    Cancelar edição
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#3D7CF7]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Salvar grupo
                </button>
              </div>
            </div>
          </form>

          <div className="grid gap-3 md:grid-cols-2">
            {groups.map((g) => (
              <div
                key={g.id}
                className={cn(
                  "rounded-xl border bg-card p-4",
                  getCardColorClasses(g.color).borderClass
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[14px] font-semibold text-foreground">{g.name}</h3>
                    {g.description && (
                      <p className="mt-0.5 text-[12px] text-muted-foreground">{g.description}</p>
                    )}
                    <p className="mt-1 font-mono text-[11px] text-[#5EA0FF]">
                      {(g.memberDirectories || []).length} perfil(is)
                      {g.autoLaunchOnStart ? " · Auto-início ativo" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openManagedProfiles(g.memberDirectories || [])}
                      disabled={(g.memberDirectories || []).length === 0}
                      className="rounded-lg bg-[#2F6FEB] px-2.5 py-1 text-[11.5px] font-semibold text-white disabled:opacity-40"
                    >
                      Abrir
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupForm({ ...g })}
                      className="rounded-lg border border-border px-2.5 py-1 text-[11.5px] text-foreground"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commit((prev) => ({
                          ...prev,
                          groups: prev.groups.filter((item) => item.id !== g.id),
                        }))
                      }
                      className="rounded-lg border border-border px-2 py-1 text-[11.5px] text-[#FCA5A5] hover:border-[#5B2121]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== VIEW 5: SITES ==================== */}
      {activeView === "sites" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Cadastro Ilimitado de Sites
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Gerencie sites, categorias personalizadas e abra URLs diretamente com validação rigorosa.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
            <form
              onSubmit={handleSaveSite}
              className="rounded-xl border border-border bg-card p-5 space-y-3"
            >
              <h2 className="text-[14px] font-semibold text-foreground">
                {siteForm.id ? "Editar site" : "Adicionar novo site"}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={siteForm.name}
                  onChange={(e) => setSiteForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Nome (ex: Painel Financeiro)"
                  className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
                />
                <input
                  type="text"
                  value={siteForm.url}
                  onChange={(e) => setSiteForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder="URL (ex: https://app.empresa.com)"
                  className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <select
                    value={siteForm.categoryId}
                    onChange={(e) =>
                      setSiteForm((f) => ({ ...f, categoryId: e.target.value }))
                    }
                    className="rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] text-foreground"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={siteForm.isFavorite}
                      onChange={(e) =>
                        setSiteForm((f) => ({ ...f, isFavorite: e.target.checked }))
                      }
                    />
                    Favorito
                  </label>
                </div>

                <div className="flex gap-2">
                  {siteForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setSiteForm({
                          id: "",
                          name: "",
                          url: "",
                          categoryId: "cat_geral",
                          isFavorite: false,
                        })
                      }
                      className="rounded-lg border border-border px-3 py-1.5 text-[12px] text-muted-foreground"
                    >
                      Cancelar
                    </button>
                  )}
                  <button
                    type="submit"
                    className="rounded-lg bg-[#2F6FEB] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#3D7CF7]"
                  >
                    {siteForm.id ? "Atualizar" : "Adicionar site"}
                  </button>
                </div>
              </div>
            </form>

            <div className="rounded-xl border border-border bg-card p-5 space-y-3">
              <h2 className="text-[14px] font-semibold text-foreground">Categorias</h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Nova categoria..."
                  className="min-w-0 flex-1 rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] text-foreground"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="rounded-lg bg-[#132132] px-3 py-1.5 text-[12px] font-medium text-[#DCE9F7]"
                >
                  Criar
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((c) => (
                  <span
                    key={c.id}
                    className="rounded-md border border-border bg-[#090D12] px-2 py-0.5 text-[11px] text-muted-foreground"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {sites.map((s) => {
              const cat = categories.find((c) => c.id === s.categoryId);
              return (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          commit((prev) => ({
                            ...prev,
                            sites: prev.sites.map((x) =>
                              x.id === s.id ? { ...x, isFavorite: !x.isFavorite } : x
                            ),
                          }))
                        }
                        className={s.isFavorite ? "text-[#FBBF24]" : "text-[#5C7288]"}
                      >
                        {s.isFavorite ? "★" : "☆"}
                      </button>
                      <span className="text-[13.5px] font-semibold text-foreground">{s.name}</span>
                      {cat && (
                        <span className="rounded border border-border bg-[#090D12] px-2 py-0.5 text-[10.5px] text-muted-foreground">
                          {cat.name}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11.5px] text-muted-foreground">
                      {s.url}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#132132] px-2.5 py-1.5 text-[11.5px] font-medium text-[#DCE9F7] hover:bg-[#192D45]"
                    >
                      Abrir
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setSiteForm({ ...s })}
                      className="rounded-lg border border-border px-2.5 py-1.5 text-[11.5px] text-foreground"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commit((prev) => ({
                          ...prev,
                          sites: prev.sites.filter((x) => x.id !== s.id),
                          selectedSiteIds: prev.selectedSiteIds.filter((id) => id !== s.id),
                        }))
                      }
                      className="rounded-lg border border-border px-2 py-1.5 text-[11.5px] text-[#FCA5A5] hover:border-[#5B2121]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== VIEW 6: CONJUNTOS DE SITES ==================== */}
      {activeView === "site_sets" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Conjuntos de Sites
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Agrupe quantos sites quiser (sem limite artificial) e aplique nos perfis em 1 clique.
            </p>
          </div>

          <form
            onSubmit={handleSaveSiteSet}
            className="rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <h2 className="text-[14px] font-semibold text-foreground">Novo conjunto de sites</h2>
            <div className="grid gap-3 md:grid-cols-2">
              <input
                type="text"
                value={siteSetForm.name}
                onChange={(e) =>
                  setSiteSetForm((f) => ({ ...f, name: e.target.value }))
                }
                placeholder="Nome do conjunto (ex: Rotina Matinal)"
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              />
              <input
                type="text"
                value={siteSetForm.description}
                onChange={(e) =>
                  setSiteSetForm((f) => ({ ...f, description: e.target.value }))
                }
                placeholder="Descrição opcional"
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              />
            </div>

            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border bg-[#090D12] p-3">
              {sites.map((s) => {
                const checked = siteSetForm.siteIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setSiteSetForm((f) => ({
                        ...f,
                        siteIds: checked
                          ? f.siteIds.filter((id) => id !== s.id)
                          : [...f.siteIds, s.id],
                      }))
                    }
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11.5px]",
                      checked
                        ? "border-[#2F6FEB] bg-[#142336] text-[#DCE9F7]"
                        : "border-border bg-card text-muted-foreground"
                    )}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-[#2F6FEB] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3D7CF7]"
              >
                Salvar conjunto
              </button>
            </div>
          </form>

          <div className="grid gap-3 md:grid-cols-2">
            {siteSets.map((ss) => (
              <div
                key={ss.id}
                className="rounded-xl border border-border bg-card p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[14px] font-semibold text-foreground">{ss.name}</h3>
                    {ss.description && (
                      <p className="text-[12px] text-muted-foreground">{ss.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      commit((prev) => ({
                        ...prev,
                        siteSets: prev.siteSets.filter((item) => item.id !== ss.id),
                      }))
                    }
                    className="rounded-lg border border-border p-1.5 text-[#FCA5A5] hover:border-[#5B2121]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(ss.siteIds || []).map((id) => {
                    const site = siteById.get(id);
                    return site ? (
                      <span
                        key={id}
                        className="rounded border border-border bg-[#090D12] px-2 py-0.5 text-[11px] text-muted-foreground"
                      >
                        {site.name}
                      </span>
                    ) : null;
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleApplySiteSet(ss.id);
                    onNavigateView?.("profiles");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#132132] px-3 py-1.5 text-[12px] font-medium text-[#DCE9F7] hover:bg-[#192D45]"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  Aplicar nos perfis selecionados
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== VIEW 7: ROTINAS ==================== */}
      {activeView === "routines" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Rotinas de Inicialização
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Combine perfis ou grupos com conjuntos de sites para disparar tudo em 1 clique.
            </p>
          </div>

          <form
            onSubmit={handleSaveRoutine}
            className="rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <h2 className="text-[14px] font-semibold text-foreground">Nova rotina</h2>
            <div className="grid gap-3 md:grid-cols-3">
              <input
                type="text"
                value={routineForm.name}
                onChange={(e) => setRoutineForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nome da rotina"
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              />
              <select
                value={routineForm.groupId}
                onChange={(e) => setRoutineForm((f) => ({ ...f, groupId: e.target.value }))}
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              >
                <option value="">Sem grupo (usar perfis marcados)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Grupo: {g.name}
                  </option>
                ))}
              </select>
              <select
                value={routineForm.siteSetId}
                onChange={(e) => setRoutineForm((f) => ({ ...f, siteSetId: e.target.value }))}
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              >
                <option value="">Conjunto de sites opcional...</option>
                {siteSets.map((ss) => (
                  <option key={ss.id} value={ss.id}>
                    Conjunto: {ss.name}
                  </option>
                ))}
              </select>
            </div>

            {profiles.length > 0 && (
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border bg-[#090D12] p-2.5">
                {profiles.map((p) => {
                  const checked = routineForm.profileDirs.includes(p.directory);
                  return (
                    <button
                      key={p.directory}
                      type="button"
                      onClick={() =>
                        setRoutineForm((f) => ({
                          ...f,
                          profileDirs: checked
                            ? f.profileDirs.filter((d) => d !== p.directory)
                            : [...f.profileDirs, p.directory],
                        }))
                      }
                      className={cn(
                        "rounded-md border px-2 py-1 text-[11px]",
                        checked
                          ? "border-[#2F6FEB] bg-[#142336] text-[#DCE9F7]"
                          : "border-border bg-card text-muted-foreground"
                      )}
                    >
                      {p.nickname || p.name || p.directory}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-[#2F6FEB] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                Criar rotina
              </button>
            </div>
          </form>

          <div className="space-y-2.5">
            {routines.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
              >
                <div>
                  <p className="text-[13.5px] font-semibold text-foreground">{r.name}</p>
                  <p className="text-[11.5px] text-muted-foreground">
                    {(r.profileDirs || []).length} perfil(is) · modo {r.openMode}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunRoutine(r)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-3 py-1.5 text-[12px] font-semibold text-white"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Executar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commit((prev) => ({
                        ...prev,
                        routines: prev.routines.filter((item) => item.id !== r.id),
                      }))
                    }
                    className="rounded-lg border border-border p-1.5 text-[#FCA5A5]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== VIEW 8: AGENDAMENTOS ==================== */}
      {activeView === "schedules" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Agendamentos
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Configure execuções recorrentes. No Windows 11, o{" "}
              <span className="font-mono text-[#DCE9F7]">ChromeProfileManager.exe</span> registra as
              tarefas nativas no Agendador de Tarefas via{" "}
              <span className="font-mono text-[#DCE9F7]">--run-routine</span>.
            </p>
          </div>

          <form
            onSubmit={handleSaveSchedule}
            className="rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <div className="grid gap-3 md:grid-cols-4">
              <input
                type="text"
                value={scheduleForm.name}
                onChange={(e) => setScheduleForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nome do agendamento"
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              />
              <select
                value={scheduleForm.routineId}
                onChange={(e) =>
                  setScheduleForm((f) => ({ ...f, routineId: e.target.value }))
                }
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              >
                <option value="">Selecionar rotina...</option>
                {routines.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <select
                value={scheduleForm.scheduleType}
                onChange={(e) =>
                  setScheduleForm((f) => ({ ...f, scheduleType: e.target.value }))
                }
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              >
                <option value="daily">Diário</option>
                <option value="weekly">Semanal</option>
                <option value="startup">Ao iniciar</option>
              </select>
              <input
                type="time"
                value={scheduleForm.runTime}
                onChange={(e) => setScheduleForm((f) => ({ ...f, runTime: e.target.value }))}
                className="rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12.5px] text-foreground"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-[#2F6FEB] px-4 py-2 text-[12.5px] font-semibold text-white"
              >
                Criar agendamento
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {schedules.map((sc) => {
              const r = routines.find((x) => x.id === sc.routineId);
              return (
                <div
                  key={sc.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
                >
                  <div>
                    <p className="text-[13.5px] font-semibold text-foreground">{sc.name}</p>
                    <p className="text-[11.5px] text-muted-foreground">
                      Rotina: {r?.name || sc.routineId} · {sc.scheduleType} às {sc.runTime}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        commit((prev) => ({
                          ...prev,
                          schedules: prev.schedules.map((item) =>
                            item.id === sc.id ? { ...item, isEnabled: !item.isEnabled } : item
                          ),
                        }))
                      }
                      className={cn(
                        "rounded-lg border px-3 py-1 text-[11.5px] font-medium",
                        sc.isEnabled
                          ? "border-[#1D4E32] bg-[#0B1D13] text-[#86EFAC]"
                          : "border-border bg-[#090D12] text-muted-foreground"
                      )}
                    >
                      {sc.isEnabled ? "Ativo" : "Pausado"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commit((prev) => ({
                          ...prev,
                          schedules: prev.schedules.filter((item) => item.id !== sc.id),
                        }))
                      }
                      className="rounded-lg border border-border p-1.5 text-[#FCA5A5]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== VIEW 9: MONITORAMENTO ==================== */}
      {activeView === "monitor" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Monitoramento de Sessões e Recursos
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Acompanhamento de perfis abertos/bloqueados e limites configurados para alertas.
            </p>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[#2C4257] bg-[#0D1622] p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#5EA0FF]" />
            <div className="text-[12.5px] leading-relaxed text-muted-foreground">
              Por restrição nativa dos navegadores web, leitura real de PID, memória RAM (MB) e CPU (%)
              por processo <span className="font-mono text-[#DCE9F7]">chrome.exe</span> via{" "}
              <span className="font-mono text-[#DCE9F7]">psutil</span> acontece diretamente no
              aplicativo desktop Windows (<span className="font-mono text-[#DCE9F7]">app/monitor.py</span>).
              Abaixo estão as sessões reais controladas neste workspace e os limites de alerta salvos.
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] text-muted-foreground">Perfis abertos (painel)</p>
              <p className="mt-1 font-heading text-[22px] font-semibold tabular-nums text-foreground">
                {kpis.open}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] text-muted-foreground">Gerenciados pelo app</p>
              <p className="mt-1 font-heading text-[22px] font-semibold tabular-nums text-[#86EFAC]">
                {kpis.managedOpen}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] text-muted-foreground">Limite alerta RAM</p>
              <p className="mt-1 font-heading text-[22px] font-semibold tabular-nums text-foreground">
                {workspace.config.ramAlertMb} MB
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-[11px] text-muted-foreground">Limite alerta CPU</p>
              <p className="mt-1 font-heading text-[22px] font-semibold tabular-nums text-foreground">
                {workspace.config.cpuAlertPercent}%
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-border bg-[#090D12] font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Perfil</th>
                  <th className="px-4 py-3">Pasta</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Origem</th>
                  <th className="px-4 py-3">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {profiles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                      Importe os perfis do Chrome para acompanhar sessões.
                    </td>
                  </tr>
                ) : (
                  profiles.map((p) => (
                    <tr key={p.directory} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        {p.nickname || p.name || p.directory}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-muted-foreground">{p.directory}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge profile={p} />
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {p.isOpen ? (p.isManaged ? "Gerenciado pelo app" : "Externo") : "Inativo"}
                      </td>
                      <td className="px-4 py-2.5">
                        {p.isOpen && p.isManaged ? (
                          <button
                            type="button"
                            onClick={() => closeManagedProfiles([p.directory])}
                            className="rounded border border-[#5B2121] bg-[#220D0D] px-2 py-1 text-[11px] text-[#FCA5A5]"
                          >
                            Encerrar
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#5C7288]">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== VIEW 10: HISTÓRICO ==================== */}
      {activeView === "history" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-heading text-[24px] font-semibold text-foreground">
                Histórico de Operações
              </h1>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                {history.length} registro(s) salvo(s) cronologicamente.
              </p>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => commit((prev) => ({ ...prev, history: [] }))}
                className="rounded-lg border border-border px-3 py-1.5 text-[12px] text-muted-foreground hover:text-[#FCA5A5]"
              >
                Limpar histórico local
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-border bg-[#090D12] font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Data / Hora</th>
                  <th className="px-4 py-3">Operação</th>
                  <th className="px-4 py-3">Detalhes</th>
                  <th className="px-4 py-3">Resultado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                      Nenhuma operação registrada ainda.
                    </td>
                  </tr>
                ) : (
                  history.map((item) => (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {formatLastUsed(item.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#93C5FD]">
                        {item.operationType}
                      </td>
                      <td className="px-4 py-2.5 text-foreground">{item.targetSummary}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#86EFAC]">
                        {item.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== VIEW 11: BACKUP ==================== */}
      {activeView === "backup" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Backup & Restauração
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Exporte ou restaure todos os perfis, imagens personalizadas, grupos, sites, conjuntos e
              rotinas sem tocar no Google Chrome.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-5 space-y-3">
              <h2 className="text-[14px] font-semibold text-foreground">
                Exportar backup completo (.json)
              </h2>
              <p className="text-[12.5px] text-muted-foreground">
                Inclui {profiles.length} perfil(is) com ícones/imagens personalizadas, {groups.length}{" "}
                grupo(s), {sites.length} site(s), {siteSets.length} conjunto(s) e {routines.length}{" "}
                rotina(s).
              </p>
              <a
                href={backupDownloadUrl}
                download={`cpm_workspace_backup_${new Date().toISOString().slice(0, 10)}.json`}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2F6FEB] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#3D7CF7]"
              >
                <Download className="h-4 w-4" />
                Baixar backup JSON
              </a>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 space-y-3">
              <h2 className="text-[14px] font-semibold text-foreground">
                Restaurar backup salvo
              </h2>
              <p className="text-[12.5px] text-muted-foreground">
                Carregue um arquivo `.json` exportado por este painel para restaurar seus cartões e
                configurações.
              </p>
              <button
                type="button"
                onClick={() => backupImportRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-[#090D12] px-4 py-2 text-[12.5px] font-medium text-foreground hover:border-[#2F6FEB]"
              >
                <Upload className="h-4 w-4 text-[#5EA0FF]" />
                Selecionar arquivo de backup
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-[13.5px] font-semibold text-foreground">
                Reiniciar dados do painel web
              </h3>
              <p className="text-[12px] text-muted-foreground">
                Limpa apenas o armazenamento local deste navegador. Os dados do Chrome e do Windows
                permanecem intactos.
              </p>
            </div>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="rounded-xl border border-[#5B2121] bg-[#220D0D] px-3.5 py-2 text-[12px] font-medium text-[#FCA5A5]"
              >
                Limpar workspace local
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    commit(createEmptyWorkspace());
                    setConfirmReset(false);
                    pushNotice("success", "Workspace local reiniciado.");
                  }}
                  className="rounded-xl bg-[#DC2626] px-3.5 py-2 text-[12px] font-semibold text-white"
                >
                  Confirmar limpeza
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-xl border border-border px-3 py-2 text-[12px] text-muted-foreground"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== VIEW 12: CONFIGURAÇÕES ==================== */}
      {activeView === "settings" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-heading text-[24px] font-semibold text-foreground">
              Configurações & Sincronização
            </h1>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Parâmetros do Google Chrome no Windows e sincronização opcional com seu Supabase.
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5 space-y-4">
            <h2 className="text-[14px] font-semibold text-foreground">
              Parâmetros do Desktop Windows
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="text-[11.5px] text-muted-foreground">Caminho chrome.exe</label>
                <input
                  type="text"
                  value={workspace.config.chromePath}
                  onChange={(e) =>
                    commit((prev) => ({
                      ...prev,
                      config: { ...prev.config, chromePath: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-[#090D12] px-3 py-2 font-mono text-[12px] text-foreground"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-muted-foreground">Pasta User Data</label>
                <input
                  type="text"
                  value={workspace.config.userDataDir}
                  onChange={(e) =>
                    commit((prev) => ({
                      ...prev,
                      config: { ...prev.config, userDataDir: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-[#090D12] px-3 py-2 font-mono text-[12px] text-foreground"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="text-[11.5px] text-muted-foreground">Modo abertura</label>
                <select
                  value={workspace.config.openMode}
                  onChange={(e) =>
                    commit((prev) => ({
                      ...prev,
                      config: { ...prev.config, openMode: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12px] text-foreground"
                >
                  <option value="sequential">Sequencial</option>
                  <option value="parallel">Paralelo</option>
                </select>
              </div>
              <div>
                <label className="text-[11.5px] text-muted-foreground">Atraso (ms)</label>
                <input
                  type="number"
                  min={0}
                  max={15000}
                  value={workspace.config.delayMs}
                  onChange={(e) =>
                    commit((prev) => ({
                      ...prev,
                      config: { ...prev.config, delayMs: Number(e.target.value) || 0 },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12px] text-foreground"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-muted-foreground">Alerta RAM (MB)</label>
                <input
                  type="number"
                  min={512}
                  max={65536}
                  value={workspace.config.ramAlertMb}
                  onChange={(e) =>
                    commit((prev) => ({
                      ...prev,
                      config: { ...prev.config, ramAlertMb: Number(e.target.value) || 4096 },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12px] text-foreground"
                />
              </div>
              <div>
                <label className="text-[11.5px] text-muted-foreground">Alerta CPU (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={workspace.config.cpuAlertPercent}
                  onChange={(e) =>
                    commit((prev) => ({
                      ...prev,
                      config: { ...prev.config, cpuAlertPercent: Number(e.target.value) || 85 },
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-[#090D12] px-3 py-2 text-[12px] text-foreground"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold text-foreground">
                  Sincronização Supabase
                </h2>
                <p className="text-[12px] text-muted-foreground">
                  Status:{" "}
                  {supabaseReady
                    ? `Conectado (${workspace.lastSyncAt ? `último sync ${formatLastUsed(workspace.lastSyncAt)}` : "pronto para sincronizar"})`
                    : "Não configurado (operando em modo offline)"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!supabaseReady || syncing}
                  onClick={handlePullSupabase}
                  className="rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] font-medium text-foreground disabled:opacity-40"
                >
                  Baixar do Supabase
                </button>
                <button
                  type="button"
                  disabled={!supabaseReady || syncing}
                  onClick={handlePushSupabase}
                  className="rounded-lg bg-[#2F6FEB] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-40"
                >
                  Enviar ao Supabase
                </button>
                <Link
                  to="/banco-dados"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-[12px] font-medium text-[#93C5FD]"
                >
                  <Database className="h-3.5 w-3.5" />
                  Configurar URL / Chave / SQL
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
