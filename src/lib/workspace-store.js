import { fetchSupabaseRows, loadSavedSupabaseConfig, upsertSupabaseRows } from "./supabase";

export const WORKSPACE_STORAGE_KEY = "cpm_web_workspace_v2";
export const THEME_STORAGE_KEY = "cpm_web_theme_v2";
export const WORKSPACE_EVENT = "cpm:workspace-updated";

export const ALLOWED_AVATAR_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export function validateAvatarFile(file) {
  if (!file) throw new Error("Nenhum arquivo selecionado.");
  const name = String(file.name || "").toLowerCase();
  const hasExt = ALLOWED_AVATAR_EXTENSIONS.some((ext) => name.endsWith(ext));
  const mime = String(file.type || "").toLowerCase();
  const validMime = ["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(mime);
  if (!hasExt && !validMime) {
    throw new Error("Formato não suportado. Use PNG, JPG, JPEG ou WEBP.");
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error("A imagem excede o limite de 5 MB.");
  }
  return true;
}

export const CARD_COLORS = [
  { hex: "", label: "Padrão", bgClass: "bg-slate-600", borderClass: "border-border", ringClass: "ring-border" },
  { hex: "#2F6FEB", label: "Azul", bgClass: "bg-[#2F6FEB]", borderClass: "border-[#2F6FEB]/70", ringClass: "ring-[#2F6FEB]/70" },
  { hex: "#10B981", label: "Esmeralda", bgClass: "bg-[#10B981]", borderClass: "border-[#10B981]/70", ringClass: "ring-[#10B981]/70" },
  { hex: "#8B5CF6", label: "Violeta", bgClass: "bg-[#8B5CF6]", borderClass: "border-[#8B5CF6]/70", ringClass: "ring-[#8B5CF6]/70" },
  { hex: "#0EA5E9", label: "Ciano", bgClass: "bg-[#0EA5E9]", borderClass: "border-[#0EA5E9]/70", ringClass: "ring-[#0EA5E9]/70" },
  { hex: "#F59E0B", label: "Âmbar", bgClass: "bg-[#F59E0B]", borderClass: "border-[#F59E0B]/70", ringClass: "ring-[#F59E0B]/70" },
  { hex: "#EF4444", label: "Coral", bgClass: "bg-[#EF4444]", borderClass: "border-[#EF4444]/70", ringClass: "ring-[#EF4444]/70" },
  { hex: "#EC4899", label: "Rosa", bgClass: "bg-[#EC4899]", borderClass: "border-[#EC4899]/70", ringClass: "ring-[#EC4899]/70" },
  { hex: "#14B8A6", label: "Turquesa", bgClass: "bg-[#14B8A6]", borderClass: "border-[#14B8A6]/70", ringClass: "ring-[#14B8A6]/70" },
];

export function getCardColorClasses(hex) {
  return (
    CARD_COLORS.find((item) => item.hex.toLowerCase() === String(hex || "").toLowerCase()) ||
    CARD_COLORS[0]
  );
}

export const PROFILE_ICONS = [
  { symbol: "", label: "Inicial" },
  { symbol: "💼", label: "Trabalho" },
  { symbol: "👤", label: "Pessoal" },
  { symbol: "⚡", label: "Dev" },
  { symbol: "🛒", label: "Loja" },
  { symbol: "🏦", label: "Banco" },
  { symbol: "🎬", label: "Mídia" },
  { symbol: "✉️", label: "E-mail" },
  { symbol: "🛡️", label: "Privado" },
  { symbol: "🚀", label: "Ads" },
  { symbol: "🌐", label: "Geral" },
  { symbol: "⭐", label: "VIP" },
  { symbol: "📁", label: "Pastas" },
];

export const PRESET_AVATARS = [
  { symbol: "🔵", label: "Azul" },
  { symbol: "🟢", label: "Verde" },
  { symbol: "🟣", label: "Roxo" },
  { symbol: "🟡", label: "Âmbar" },
  { symbol: "🔴", label: "Vermelho" },
  { symbol: "🔷", label: "Ciano" },
];

export const DEFAULT_CATEGORIES = [
  { id: "cat_geral", name: "Geral", color: "#2F6FEB" },
  { id: "cat_trabalho", name: "Trabalho", color: "#10B981" },
  { id: "cat_social", name: "Redes Sociais", color: "#8B5CF6" },
  { id: "cat_email", name: "E-mail", color: "#0EA5E9" },
  { id: "cat_streaming", name: "Streaming", color: "#F59E0B" },
];

export const DEFAULT_SITES = [
  { id: "site_google", name: "Google", url: "https://www.google.com", categoryId: "cat_geral", isFavorite: true },
  { id: "site_youtube", name: "YouTube", url: "https://www.youtube.com", categoryId: "cat_streaming", isFavorite: false },
  { id: "site_whatsapp", name: "WhatsApp", url: "https://web.whatsapp.com", categoryId: "cat_social", isFavorite: true },
  { id: "site_gmail", name: "Gmail", url: "https://mail.google.com", categoryId: "cat_email", isFavorite: true },
  { id: "site_instagram", name: "Instagram", url: "https://www.instagram.com", categoryId: "cat_social", isFavorite: false },
];

const CHROME_EPOCH_MS = Date.UTC(1601, 0, 1, 0, 0, 0, 0);

export function chromeTimeToIso(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return "";
  try {
    const ms = CHROME_EPOCH_MS + Math.floor(num / 1000);
    const dt = new Date(ms);
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
  } catch {
    return "";
  }
}

export function formatLastUsed(iso) {
  if (!iso) return "Sem registro";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "Sem registro";
    return d.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Sem registro";
  }
}

export function normalizeWebUrl(value) {
  let url = String(value || "").trim();
  if (!url) throw new Error("Informe a URL do site.");
  if (/\s/.test(url)) throw new Error("A URL não pode conter espaços.");
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const parsed = new URL(url);
  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    throw new Error("URL inválida. Use algo como https://www.exemplo.com");
  }
  return parsed.toString();
}

export function createEmptyWorkspace() {
  return {
    profiles: [],
    groups: [],
    categories: DEFAULT_CATEGORIES,
    sites: DEFAULT_SITES,
    siteSets: [],
    routines: [],
    schedules: [],
    history: [],
    selectedProfileDirs: [],
    selectedSiteIds: ["site_google", "site_whatsapp", "site_gmail"],
    bulkConfig: {
      mode: "global",
      globalSiteIds: ["site_google", "site_whatsapp", "site_gmail"],
      perProfileSiteIds: {},
      maxParallel: 3,
      delayMs: 600,
    },
    viewMode: "grid",
    sortBy: "favorites",
    chromeSourceLabel: "",
    lastLocalStateImportAt: "",
    lastSyncAt: "",
    config: {
      chromePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      userDataDir: "%LOCALAPPDATA%\\Google\\Chrome\\User Data",
      openMode: "sequential",
      delayMs: 700,
      maxParallel: 3,
      ramAlertMb: 4096,
      cpuAlertPercent: 85,
    },
  };
}

export function loadWorkspace() {
  const base = createEmptyWorkspace();
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      ...parsed,
      categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : base.categories,
      sites: Array.isArray(parsed.sites) ? parsed.sites : base.sites,
      profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      groups: Array.isArray(parsed.groups) ? parsed.groups : [],
      siteSets: Array.isArray(parsed.siteSets) ? parsed.siteSets : [],
      routines: Array.isArray(parsed.routines) ? parsed.routines : [],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      selectedProfileDirs: Array.isArray(parsed.selectedProfileDirs) ? parsed.selectedProfileDirs : [],
      selectedSiteIds: Array.isArray(parsed.selectedSiteIds) ? parsed.selectedSiteIds : base.selectedSiteIds,
      bulkConfig: {
        ...base.bulkConfig,
        ...(parsed.bulkConfig || {}),
        globalSiteIds: Array.isArray(parsed?.bulkConfig?.globalSiteIds)
          ? parsed.bulkConfig.globalSiteIds
          : base.bulkConfig.globalSiteIds,
        perProfileSiteIds:
          parsed?.bulkConfig?.perProfileSiteIds && typeof parsed.bulkConfig.perProfileSiteIds === "object"
            ? parsed.bulkConfig.perProfileSiteIds
            : {},
      },
      config: { ...base.config, ...(parsed.config || {}) },
    };
  } catch {
    return base;
  }
}

export function saveWorkspace(next) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(WORKSPACE_EVENT, { detail: next }));
  } catch {
    // ignora quota excedida em modo privado
  }
}

export function parseChromeLocalState(rawText, existingProfiles = []) {
  let json;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error("O arquivo selecionado não é um JSON 'Local State' válido do Chrome.");
  }
  const infoCache = json?.profile?.info_cache;
  if (!infoCache || typeof infoCache !== "object") {
    throw new Error(
      "Estrutura 'profile.info_cache' não encontrada. Selecione o arquivo Local State dentro da pasta User Data do Google Chrome."
    );
  }

  const byDir = new Map(
    existingProfiles.map((p) => [String(p.directory || "").toLowerCase(), p])
  );
  const foundKeys = new Set();
  const merged = [];

  for (const [directory, info] of Object.entries(infoCache)) {
    if (!info || typeof info !== "object") continue;
    const key = directory.toLowerCase();
    foundKeys.add(key);
    const prev = byDir.get(key);
    const name = String(info.name || directory).trim() || directory;
    const account = String(info.gaia_name || info.user_name || "").trim();
    const lastUsed = chromeTimeToIso(info.active_time || info.last_used);

    merged.push({
      id: prev?.id || `prof_${crypto.randomUUID?.() || Math.random().toString(36).slice(2, 10)}`,
      directory,
      name,
      nickname: prev?.nickname || "",
      account,
      avatar: String(info.avatar_icon || ""),
      customIcon: prev?.customIcon || "",
      customImageDataUrl: prev?.customImageDataUrl || "",
      cardColor: prev?.cardColor || "",
      isFavorite: Boolean(prev?.isFavorite),
      defaultSiteId: prev?.defaultSiteId || "",
      isOpen: Boolean(prev?.isOpen),
      isManaged: Boolean(prev?.isManaged),
      isLocked: false,
      isAvailable: true,
      lastUsed: lastUsed || prev?.lastUsed || "",
    });
  }

  // Preserva perfis personalizados que não vieram no arquivo atual sem apagar apelidos/favoritos
  for (const prev of existingProfiles) {
    const key = String(prev.directory || "").toLowerCase();
    if (!foundKeys.has(key)) {
      merged.push({ ...prev, isAvailable: false });
    }
  }

  merged.sort((a, b) => {
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    return (b.lastUsed || "").localeCompare(a.lastUsed || "");
  });

  return merged;
}

export async function pullWorkspaceFromSupabase(currentWorkspace) {
  const { url, anonKey } = loadSavedSupabaseConfig();
  if (!url || !anonKey) {
    throw new Error("Configure URL e chave pública anon na página Banco & SQL ou Configurações.");
  }

  const [
    remoteProfiles,
    remoteGroups,
    remoteMembers,
    remoteCategories,
    remoteSites,
    remoteSets,
    remoteRoutines,
    remoteSchedules,
    remoteHistory,
  ] = await Promise.all([
    fetchSupabaseRows(url, anonKey, "chrome_profiles"),
    fetchSupabaseRows(url, anonKey, "profile_groups"),
    fetchSupabaseRows(url, anonKey, "profile_group_members"),
    fetchSupabaseRows(url, anonKey, "site_categories"),
    fetchSupabaseRows(url, anonKey, "sites"),
    fetchSupabaseRows(url, anonKey, "site_sets"),
    fetchSupabaseRows(url, anonKey, "routines"),
    fetchSupabaseRows(url, anonKey, "schedules"),
    fetchSupabaseRows(url, anonKey, "operation_history", 100),
  ]);

  const localByDir = new Map(
    (currentWorkspace.profiles || []).map((p) => [p.directory.toLowerCase(), p])
  );

  const profiles = remoteProfiles.map((rp) => {
    const prev = localByDir.get(String(rp.directory || "").toLowerCase());
    return {
      id: rp.id,
      directory: rp.directory,
      name: rp.display_name || rp.directory,
      nickname: rp.nickname || prev?.nickname || "",
      account: rp.account_hint || prev?.account || "",
      avatar: rp.avatar_name || prev?.avatar || "",
      customIcon: rp.custom_icon || prev?.customIcon || "",
      customImageDataUrl: prev?.customImageDataUrl || "",
      cardColor: rp.card_color || prev?.cardColor || "",
      isFavorite: Boolean(rp.is_favorite),
      defaultSiteId: rp.default_site_id || "",
      isOpen: Boolean(prev?.isOpen),
      isManaged: Boolean(prev?.isManaged),
      isLocked: false,
      isAvailable: rp.is_available !== false,
      lastUsed: rp.last_seen_at || prev?.lastUsed || "",
    };
  });

  const dirById = new Map(profiles.map((p) => [p.id, p.directory]));
  const membersByGroup = new Map();
  for (const m of remoteMembers) {
    const dir = dirById.get(m.profile_id);
    if (!dir) continue;
    const arr = membersByGroup.get(m.group_id) || [];
    arr.push(dir);
    membersByGroup.set(m.group_id, arr);
  }

  return {
    ...currentWorkspace,
    profiles: profiles.length ? profiles : currentWorkspace.profiles,
    groups: remoteGroups.length
      ? remoteGroups.map((g) => ({
          id: g.id,
          name: g.name,
          description: g.description || "",
          color: g.color || "#2F6FEB",
          autoLaunchOnStart: Boolean(g.auto_launch_on_start),
          memberDirectories: membersByGroup.get(g.id) || [],
        }))
      : currentWorkspace.groups,
    categories: remoteCategories.length ? remoteCategories : currentWorkspace.categories,
    sites: remoteSites.length
      ? remoteSites.map((s) => ({
          id: s.id,
          name: s.name,
          url: s.url,
          categoryId: s.category_id || "cat_geral",
          isFavorite: Boolean(s.is_favorite),
        }))
      : currentWorkspace.sites,
    siteSets: remoteSets.length
      ? remoteSets.map((ss) => ({
          id: ss.id,
          name: ss.name,
          description: ss.description || "",
          siteIds: Array.isArray(ss.site_ids) ? ss.site_ids : [],
        }))
      : currentWorkspace.siteSets,
    routines: remoteRoutines.length
      ? remoteRoutines.map((r) => ({
          id: r.id,
          name: r.name,
          profileDirs: Array.isArray(r.profile_dirs) ? r.profile_dirs : [],
          siteIds: Array.isArray(r.site_ids) ? r.site_ids : [],
          groupId: r.group_id || "",
          siteSetId: r.site_set_id || "",
          openMode: r.open_mode || "sequential",
        }))
      : currentWorkspace.routines,
    schedules: remoteSchedules.length
      ? remoteSchedules.map((sc) => ({
          id: sc.id,
          routineId: sc.routine_id,
          name: sc.name,
          scheduleType: sc.schedule_type || "daily",
          runTime: sc.run_time || "09:00",
          daysOfWeek: sc.days_of_week || "mon,tue,wed,thu,fri",
          isEnabled: Boolean(sc.is_enabled),
        }))
      : currentWorkspace.schedules,
    history: remoteHistory.length
      ? remoteHistory.map((h) => ({
          id: h.id,
          operationType: h.operation_type,
          targetSummary: h.target_summary,
          status: h.status,
          openedCount: h.opened_count || 0,
          closedCount: h.closed_count || 0,
          failedCount: h.failed_count || 0,
          createdAt: h.created_at,
        }))
      : currentWorkspace.history,
    lastSyncAt: new Date().toISOString(),
  };
}

export async function pushWorkspaceToSupabase(workspace) {
  const { url, anonKey } = loadSavedSupabaseConfig();
  if (!url || !anonKey) {
    throw new Error("Configure URL e chave pública anon antes de sincronizar.");
  }

  const now = new Date().toISOString();
  const profileRows = (workspace.profiles || []).map((p) => ({
    id: p.id,
    directory: p.directory,
    display_name: p.name || p.directory,
    nickname: p.nickname || "",
    account_hint: p.account || "",
    avatar_name: p.avatar || "",
    custom_icon: p.customIcon || "",
    custom_image_path: "",
    card_color: p.cardColor || "",
    is_available: p.isAvailable !== false,
    is_favorite: Boolean(p.isFavorite),
    default_site_id: p.defaultSiteId || null,
    last_seen_at: p.lastUsed || now,
    updated_at: now,
  }));

  if (profileRows.length) {
    await upsertSupabaseRows(url, anonKey, "chrome_profiles", profileRows, "directory");
  }

  const siteRows = (workspace.sites || []).map((s, idx) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    category_id: s.categoryId || "cat_geral",
    is_favorite: Boolean(s.isFavorite),
    sort_order: idx,
    updated_at: now,
  }));
  if (siteRows.length) {
    await upsertSupabaseRows(url, anonKey, "sites", siteRows, "id");
  }

  const groupRows = (workspace.groups || []).map((g, idx) => ({
    id: g.id,
    name: g.name,
    description: g.description || "",
    color: g.color || "#2F6FEB",
    auto_launch_on_start: Boolean(g.autoLaunchOnStart),
    sort_order: idx,
    updated_at: now,
  }));
  if (groupRows.length) {
    await upsertSupabaseRows(url, anonKey, "profile_groups", groupRows, "id");
  }

  return {
    pushedProfiles: profileRows.length,
    pushedSites: siteRows.length,
    pushedGroups: groupRows.length,
    syncedAt: now,
  };
}
