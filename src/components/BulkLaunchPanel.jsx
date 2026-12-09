import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Chrome,
  Link2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { normalizeWebUrl } from "@/lib/workspace-store";

const STATUS_BADGE_MAP = {
  queued: {
    label: "NA FILA",
    cls: "border-border bg-muted/60 text-muted-foreground",
  },
  opening: {
    label: "ABRINDO",
    cls: "border-[#2F6FEB]/50 bg-[#2F6FEB]/15 text-[#5EA0FF]",
  },
  opened: {
    label: "ABERTO",
    cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-[#86EFAC]",
  },
  already_open: {
    label: "JÁ ABERTO",
    cls: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-[#93C5FD]",
  },
  locked: {
    label: "BLOQUEADO",
    cls: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-[#FCA5A5]",
  },
  cancelled: {
    label: "CANCELADO",
    cls: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-[#FCD34D]",
  },
  failed: {
    label: "ERRO",
    cls: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-[#FCA5A5]",
  },
};

function makeLocalId(prefix) {
  const rnd =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rnd}`;
}

export default function BulkLaunchPanel({
  workspace,
  commitWorkspace,
  onOpenLocalStatePicker,
  pushNotice,
}) {
  // Ponte Localhost Python (token fica APENAS na memoria React — nunca em storage)
  const [apiUrl, setApiUrl] = useState("http://127.0.0.1:47832");
  const [apiToken, setApiToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [remoteState, setRemoteState] = useState(null);
  const [bridgeError, setBridgeError] = useState("");

  // Estado local da interface
  const [profileQuery, setProfileQuery] = useState("");
  const [focusedProfileDir, setFocusedProfileDir] = useState("");
  const [selectedSetId, setSelectedSetId] = useState("");
  const [siteForm, setSiteForm] = useState({ id: "", name: "", url: "" });
  const [busyAction, setBusyAction] = useState(false);

  // Fila simulada no navegador (quando desconectado da API Python)
  const [offlineQueue, setOfflineQueue] = useState({
    running: false,
    paused: false,
    cancelled: false,
    total: 0,
    completed: 0,
    opened: 0,
    already_open: 0,
    locked: 0,
    failed: 0,
    cancelled_count: 0,
    rows: [],
  });
  const simPauseRef = useRef(false);
  const simCancelRef = useRef(false);
  const simTimerRef = useRef(null);

  const apiRequest = useCallback(
    async (path, method = "GET", body = null, overrideUrl = null, overrideToken = null) => {
      const base = String(overrideUrl ?? apiUrl).trim().replace(/\/+$/, "");
      const token = String(overrideToken ?? apiToken).trim();
      if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(base)) {
        throw new Error("A ponte local aceita apenas http://127.0.0.1 ou http://localhost.");
      }
      if (!token) {
        throw new Error("Informe o token de pareamento gerado pelo aplicativo desktop.");
      }
      const res = await fetch(`${base}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body !== null ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== null ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || `Falha HTTP ${res.status} em ${path}`);
      }
      return json;
    },
    [apiUrl, apiToken]
  );

  const handleConnect = async (event) => {
    event?.preventDefault();
    setConnecting(true);
    setBridgeError("");
    try {
      const state = await apiRequest("/api/state", "GET");
      setRemoteState(state);
      setConnected(true);
      pushNotice?.(
        "success",
        `Conectado ao backend Python em ${apiUrl} (${(state.profiles || []).length} perfil(is) detectado(s)).`
      );
    } catch (err) {
      setConnected(false);
      setRemoteState(null);
      setBridgeError(err?.message || "Não foi possível conectar ao servidor local.");
      pushNotice?.("error", err?.message || "Falha ao conectar ao backend Python.");
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    setConnected(false);
    setRemoteState(null);
    setBridgeError("");
    pushNotice?.("success", "Desconectado da ponte Python localhost.");
  };

  const refreshRemoteState = useCallback(async () => {
    if (!connected) return;
    try {
      const state = await apiRequest("/api/state", "GET");
      setRemoteState(state);
    } catch (err) {
      setBridgeError(err?.message || "Falha ao atualizar estado do backend.");
    }
  }, [connected, apiRequest]);

  // Polling automatico quando fila Python estiver executando
  const remoteQueueRunning = Boolean(connected && remoteState?.queue?.running);
  useEffect(() => {
    if (!remoteQueueRunning) return undefined;
    const timer = setInterval(async () => {
      try {
        const res = await apiRequest("/api/launch/status", "GET");
        setRemoteState((prev) => (prev ? { ...prev, queue: res.queue } : prev));
        if (!res.queue?.running) {
          const full = await apiRequest("/api/state", "GET");
          setRemoteState(full);
        }
      } catch {
        // mantem ultimo snapshot em caso de fechamento do backend
      }
    }, 500);
    return () => clearInterval(timer);
  }, [remoteQueueRunning, apiRequest]);

  useEffect(() => {
    return () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current);
    };
  }, []);

  // Fonte de dados unificada: Backend Python Real (se conectado) OU Workspace Browser
  const profiles = useMemo(() => {
    if (connected && remoteState) return remoteState.profiles || [];
    return (workspace.profiles || []).map((p) => ({
      directory: p.directory,
      name: p.name,
      nickname: p.nickname,
      display_title: p.nickname || p.name || p.directory,
      account: p.account,
      user_data_dir: p.userDataDir || "",
      is_favorite: Boolean(p.isFavorite),
      is_locked: Boolean(p.isLocked),
      is_open: Boolean(p.isOpen),
      is_managed: Boolean(p.isManaged),
      is_available: p.isAvailable !== false,
    }));
  }, [connected, remoteState, workspace.profiles]);

  const sites = useMemo(() => {
    if (connected && remoteState) return remoteState.sites || [];
    return workspace.sites || [];
  }, [connected, remoteState, workspace.sites]);

  const siteSets = useMemo(() => {
    if (connected && remoteState) return remoteState.site_sets || [];
    return workspace.siteSets || [];
  }, [connected, remoteState, workspace.siteSets]);

  const bulkConfig = useMemo(() => {
    if (connected && remoteState?.bulk_config) {
      return {
        selectedProfiles: remoteState.bulk_config.selected_profiles || [],
        mode: remoteState.bulk_config.mode || "global",
        globalSiteIds: remoteState.bulk_config.global_site_ids || [],
        perProfileSiteIds: remoteState.bulk_config.per_profile_site_ids || {},
        maxParallel: Number(remoteState.bulk_config.max_parallel || 3),
        delayMs: Number(remoteState.bulk_config.delay_ms ?? 600),
      };
    }
    const bc = workspace.bulkConfig || {};
    return {
      selectedProfiles: workspace.selectedProfileDirs || [],
      mode: bc.mode === "custom" ? "custom" : "global",
      globalSiteIds: bc.globalSiteIds || workspace.selectedSiteIds || [],
      perProfileSiteIds: bc.perProfileSiteIds || {},
      maxParallel: Number(bc.maxParallel || 3),
      delayMs: Number(bc.delayMs ?? 600),
    };
  }, [connected, remoteState, workspace]);

  const activeFocusDir = useMemo(() => {
    if (focusedProfileDir && profiles.some((p) => p.directory === focusedProfileDir)) {
      return focusedProfileDir;
    }
    return bulkConfig.selectedProfiles[0] || profiles[0]?.directory || "";
  }, [focusedProfileDir, profiles, bulkConfig.selectedProfiles]);

  const siteById = useMemo(() => {
    const map = new Map();
    for (const s of sites) map.set(s.id, s);
    return map;
  }, [sites]);

  // Calculo dinamico independente de Perfis x Sites
  const plan = useMemo(() => {
    const selectedDirs = bulkConfig.selectedProfiles.filter((d) =>
      profiles.some((p) => p.directory === d)
    );
    const validSiteIds = (ids) => (ids || []).filter((id) => siteById.has(id));
    const perProfileMap = {};
    let totalTabs = 0;

    if (bulkConfig.mode === "global") {
      const globalList = validSiteIds(bulkConfig.globalSiteIds);
      for (const d of selectedDirs) {
        perProfileMap[d] = globalList;
        totalTabs += globalList.length;
      }
      return {
        selectedCount: selectedDirs.length,
        sitesPerProfileLabel: String(globalList.length),
        totalTabs,
        perProfileMap,
      };
    }

    const counts = [];
    for (const d of selectedDirs) {
      const resolved = validSiteIds(bulkConfig.perProfileSiteIds[d]);
      perProfileMap[d] = resolved;
      totalTabs += resolved.length;
      counts.push(resolved.length);
    }
    let label = "0";
    if (counts.length > 0) {
      const min = Math.min(...counts);
      const max = Math.max(...counts);
      label = min === max ? String(min) : `${min}-${max}`;
    }
    return {
      selectedCount: selectedDirs.length,
      sitesPerProfileLabel: label,
      totalTabs,
      perProfileMap,
    };
  }, [bulkConfig, profiles, siteById]);

  const activeSiteListIds = useMemo(() => {
    if (bulkConfig.mode === "custom" && activeFocusDir) {
      return bulkConfig.perProfileSiteIds[activeFocusDir] || [];
    }
    return bulkConfig.globalSiteIds || [];
  }, [bulkConfig, activeFocusDir]);

  const filteredProfiles = useMemo(() => {
    const q = profileQuery.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      const hay = [p.directory, p.nickname, p.name, p.display_title, p.account]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [profiles, profileQuery]);

  const queue = connected && remoteState?.queue ? remoteState.queue : offlineQueue;

  // Persistencia unificada de config (Backend Python OU Workspace Browser)
  const updateBulkConfig = async (patch) => {
    const next = {
      selectedProfiles: patch.selectedProfiles ?? bulkConfig.selectedProfiles,
      mode: patch.mode ?? bulkConfig.mode,
      globalSiteIds: patch.globalSiteIds ?? bulkConfig.globalSiteIds,
      perProfileSiteIds: patch.perProfileSiteIds ?? bulkConfig.perProfileSiteIds,
      maxParallel: patch.maxParallel ?? bulkConfig.maxParallel,
      delayMs: patch.delayMs ?? bulkConfig.delayMs,
    };
    if (connected) {
      try {
        const res = await apiRequest("/api/bulk/config", "PUT", {
          selected_profiles: next.selectedProfiles,
          mode: next.mode,
          global_site_ids: next.globalSiteIds,
          per_profile_site_ids: next.perProfileSiteIds,
          max_parallel: next.maxParallel,
          delay_ms: next.delayMs,
        });
        if (res?.state) setRemoteState(res.state);
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao salvar configuração no backend.");
      }
      return;
    }

    commitWorkspace((prev) => ({
      ...prev,
      selectedProfileDirs: next.selectedProfiles,
      selectedSiteIds: next.globalSiteIds,
      bulkConfig: {
        mode: next.mode,
        globalSiteIds: next.globalSiteIds,
        perProfileSiteIds: next.perProfileSiteIds,
        maxParallel: next.maxParallel,
        delayMs: next.delayMs,
      },
    }));
  };

  const toggleProfileChecked = (dir) => {
    const exists = bulkConfig.selectedProfiles.includes(dir);
    const nextDirs = exists
      ? bulkConfig.selectedProfiles.filter((d) => d !== dir)
      : [...bulkConfig.selectedProfiles, dir];
    updateBulkConfig({ selectedProfiles: nextDirs });
  };

  const selectAllProfiles = () => {
    updateBulkConfig({ selectedProfiles: profiles.map((p) => p.directory) });
  };

  const deselectAllProfiles = () => {
    updateBulkConfig({ selectedProfiles: [] });
  };

  const toggleSiteInActiveList = (siteId) => {
    const selectedSet = new Set(activeSiteListIds);
    if (selectedSet.has(siteId)) {
      selectedSet.delete(siteId);
    } else {
      selectedSet.add(siteId);
    }
    const updated = sites.map((s) => s.id).filter((id) => selectedSet.has(id));

    if (bulkConfig.mode === "custom" && activeFocusDir) {
      updateBulkConfig({
        perProfileSiteIds: {
          ...bulkConfig.perProfileSiteIds,
          [activeFocusDir]: updated,
        },
      });
    } else {
      updateBulkConfig({ globalSiteIds: updated });
    }
  };

  const handleAssignCurrentListToSelected = async () => {
    if (!bulkConfig.selectedProfiles.length) {
      pushNotice?.("error", "Selecione ao menos um perfil à esquerda primeiro.");
      return;
    }
    if (connected) {
      try {
        const res = await apiRequest("/api/bulk/assign", "POST", {
          directories: bulkConfig.selectedProfiles,
          site_ids: activeSiteListIds,
          mode: bulkConfig.mode,
        });
        if (res?.state) setRemoteState(res.state);
        pushNotice?.(
          "success",
          `${activeSiteListIds.length} site(s) associado(s) a ${bulkConfig.selectedProfiles.length} perfil(is).`
        );
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao associar lista aos perfis.");
      }
      return;
    }

    if (bulkConfig.mode === "custom") {
      const nextMap = { ...bulkConfig.perProfileSiteIds };
      for (const dir of bulkConfig.selectedProfiles) {
        nextMap[dir] = [...activeSiteListIds];
      }
      await updateBulkConfig({ perProfileSiteIds: nextMap });
    } else {
      await updateBulkConfig({ globalSiteIds: [...activeSiteListIds] });
    }
    pushNotice?.(
      "success",
      `${activeSiteListIds.length} site(s) associado(s) a ${bulkConfig.selectedProfiles.length} perfil(is).`
    );
  };

  const handleSaveSiteSubmit = async (event) => {
    event.preventDefault();
    const name = siteForm.name.trim();
    if (!name) {
      pushNotice?.("error", "Informe o nome do site.");
      return;
    }
    let cleanUrl = "";
    try {
      cleanUrl = normalizeWebUrl(siteForm.url);
    } catch (err) {
      pushNotice?.("error", err?.message || "URL inválida.");
      return;
    }

    if (connected) {
      try {
        if (siteForm.id) {
          const res = await apiRequest(`/api/sites/${encodeURIComponent(siteForm.id)}`, "PUT", {
            name,
            url: cleanUrl,
          });
          if (res?.state) setRemoteState(res.state);
        } else {
          const res = await apiRequest("/api/sites", "POST", {
            name,
            url: cleanUrl,
          });
          if (res?.state) setRemoteState(res.state);
          if (res?.site?.id) {
            toggleSiteInActiveList(res.site.id);
          }
        }
        setSiteForm({ id: "", name: "", url: "" });
        pushNotice?.("success", `Site "${name}" salvo no SQLite.`);
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao salvar site.");
      }
      return;
    }

    const siteId = siteForm.id || makeLocalId("site");
    const isEdit = Boolean(siteForm.id);
    commitWorkspace((prev) => {
      const nextSites = isEdit
        ? (prev.sites || []).map((s) =>
            s.id === siteId ? { ...s, name, url: cleanUrl } : s
          )
        : [
            ...(prev.sites || []),
            {
              id: siteId,
              name,
              url: cleanUrl,
              categoryId: "cat_geral",
              isFavorite: false,
            },
          ];
      const currentGlobal = prev.bulkConfig?.globalSiteIds || prev.selectedSiteIds || [];
      const nextGlobal = isEdit ? currentGlobal : [...currentGlobal, siteId];
      return {
        ...prev,
        sites: nextSites,
        selectedSiteIds: nextGlobal,
        bulkConfig: {
          ...(prev.bulkConfig || {}),
          globalSiteIds: nextGlobal,
        },
      };
    });
    setSiteForm({ id: "", name: "", url: "" });
    pushNotice?.("success", `Site "${name}" salvo.`);
  };

  const handleMoveSite = async (siteId, delta) => {
    const idx = sites.findIndex((s) => s.id === siteId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= sites.length) return;
    const ordered = [...sites];
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(target, 0, moved);
    const orderedIds = ordered.map((s) => s.id);

    if (connected) {
      try {
        const res = await apiRequest("/api/sites/reorder", "POST", { site_ids: orderedIds });
        if (res?.state) setRemoteState(res.state);
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao reordenar sites.");
      }
      return;
    }

    const rank = new Map(orderedIds.map((id, orderIdx) => [id, orderIdx]));
    const sortByRank = (ids) =>
      [...(ids || [])]
        .filter((id) => rank.has(id))
        .sort((a, b) => rank.get(a) - rank.get(b));

    commitWorkspace((prev) => {
      const nextGlobal = sortByRank(prev.bulkConfig?.globalSiteIds || prev.selectedSiteIds || []);
      const nextPerProfile = {};
      for (const [dir, list] of Object.entries(prev.bulkConfig?.perProfileSiteIds || {})) {
        nextPerProfile[dir] = sortByRank(list);
      }
      return {
        ...prev,
        sites: ordered,
        selectedSiteIds: nextGlobal,
        bulkConfig: {
          ...(prev.bulkConfig || {}),
          globalSiteIds: nextGlobal,
          perProfileSiteIds: nextPerProfile,
        },
      };
    });
  };

  const handleDeleteSite = async (siteId) => {
    if (connected) {
      try {
        const res = await apiRequest(`/api/sites/${encodeURIComponent(siteId)}`, "DELETE");
        if (res?.state) setRemoteState(res.state);
        pushNotice?.("success", "Site removido.");
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao remover site.");
      }
      return;
    }

    commitWorkspace((prev) => {
      const nextPerProfile = {};
      for (const [dir, list] of Object.entries(prev.bulkConfig?.perProfileSiteIds || {})) {
        nextPerProfile[dir] = (list || []).filter((id) => id !== siteId);
      }
      return {
        ...prev,
        sites: (prev.sites || []).filter((s) => s.id !== siteId),
        selectedSiteIds: (prev.selectedSiteIds || []).filter((id) => id !== siteId),
        bulkConfig: {
          ...(prev.bulkConfig || {}),
          globalSiteIds: (prev.bulkConfig?.globalSiteIds || []).filter((id) => id !== siteId),
          perProfileSiteIds: nextPerProfile,
        },
      };
    });
    pushNotice?.("success", "Site removido.");
  };

  const handleApplySiteSet = (setId) => {
    setSelectedSetId(setId);
    if (!setId) return;
    const found = siteSets.find((ss) => ss.id === setId);
    if (!found) return;
    const ids = found.site_ids || found.siteIds || [];
    if (bulkConfig.mode === "custom" && activeFocusDir) {
      updateBulkConfig({
        perProfileSiteIds: {
          ...bulkConfig.perProfileSiteIds,
          [activeFocusDir]: [...ids],
        },
      });
    } else {
      updateBulkConfig({ globalSiteIds: [...ids] });
    }
    pushNotice?.("success", `Conjunto "${found.name}" aplicado.`);
  };

  // Execucao (Ponte Python real OU Simulacao navegador)
  const startOfflineSimulation = (targetDirs) => {
    if (simTimerRef.current) clearInterval(simTimerRef.current);
    simPauseRef.current = false;
    simCancelRef.current = false;

    const initialRows = targetDirs.map((dir, index) => {
      const tabIds = plan.perProfileMap[dir] || [];
      const urls = tabIds.map((id) => siteById.get(id)?.url).filter(Boolean);
      return {
        profile: dir,
        window_label: `Janela #${index + 1}`,
        tabs_count: urls.length,
        urls,
        pid: null,
        status: "queued",
        message: "Na fila (simulação)",
      };
    });

    setOfflineQueue({
      running: true,
      paused: false,
      cancelled: false,
      total: initialRows.length,
      completed: 0,
      opened: 0,
      already_open: 0,
      locked: 0,
      failed: 0,
      cancelled_count: 0,
      rows: initialRows,
    });

    let cursor = 0;
    const stepDelay = Math.max(80, Math.min(450, Math.round((bulkConfig.delayMs || 300) / Math.max(1, bulkConfig.maxParallel))));
    simTimerRef.current = setInterval(() => {
      if (simPauseRef.current && !simCancelRef.current) return;
      if (cursor >= initialRows.length) {
        clearInterval(simTimerRef.current);
        simTimerRef.current = null;
        setOfflineQueue((prev) => ({ ...prev, running: false, paused: false }));
        return;
      }

      const idx = cursor++;
      const dir = initialRows[idx].profile;
      const prof = profiles.find((p) => p.directory === dir);

      let nextStatus = "opened";
      let nextMsg = `Planejado: ${initialRows[idx].tabs_count} aba(s) — conecte o App Desktop para abrir chrome.exe real`;
      if (simCancelRef.current) {
        nextStatus = "cancelled";
        nextMsg = "Cancelado pelo usuário na fila.";
      } else if (prof?.is_locked) {
        nextStatus = "locked";
        nextMsg = "Perfil bloqueado por SingletonLock.";
      } else if (prof?.is_open) {
        nextStatus = "already_open";
        nextMsg = "Perfil já marcado como aberto.";
      } else if (initialRows[idx].tabs_count === 0) {
        nextStatus = "failed";
        nextMsg = "Nenhum site associado a este perfil.";
      }

      setOfflineQueue((prev) => {
        const nextRows = prev.rows.map((r, rIdx) =>
          rIdx === idx ? { ...r, status: nextStatus, message: nextMsg } : r
        );
        return {
          ...prev,
          completed: prev.completed + 1,
          opened: prev.opened + (nextStatus === "opened" ? 1 : 0),
          already_open: prev.already_open + (nextStatus === "already_open" ? 1 : 0),
          locked: prev.locked + (nextStatus === "locked" ? 1 : 0),
          failed: prev.failed + (nextStatus === "failed" ? 1 : 0),
          cancelled_count: prev.cancelled_count + (nextStatus === "cancelled" ? 1 : 0),
          rows: nextRows,
        };
      });
    }, stepDelay);

    commitWorkspace((prev) => ({
      ...prev,
      history: [
        {
          id: makeLocalId("hist"),
          createdAt: new Date().toISOString(),
          operationType: "bulk_launch_plan",
          targetSummary: `Planejamento em massa: ${targetDirs.length} perfil(is) · ${plan.totalTabs} aba(s) (${bulkConfig.mode})`,
          status: "success",
          openedCount: targetDirs.length,
          closedCount: 0,
          failedCount: 0,
        },
        ...(prev.history || []),
      ].slice(0, 100),
    }));
  };

  const launchProfiles = async (allDetected = false) => {
    const targetDirs = allDetected
      ? profiles.map((p) => p.directory)
      : bulkConfig.selectedProfiles;
    if (!targetDirs.length) {
      pushNotice?.("error", "Nenhum perfil disponível ou selecionado para abrir.");
      return;
    }
    const targetTabIdsForDir = (dir) => {
      const raw =
        bulkConfig.mode === "custom"
          ? bulkConfig.perProfileSiteIds[dir] || []
          : bulkConfig.globalSiteIds || [];
      return raw.filter((id) => siteById.has(id));
    };
    const plannedTabsCount = targetDirs.reduce(
      (acc, dir) => acc + targetTabIdsForDir(dir).length,
      0
    );
    if (plannedTabsCount <= 0) {
      pushNotice?.("error", "Associe pelo menos 1 site antes de iniciar a abertura.");
      return;
    }
    if (allDetected && targetDirs.length !== bulkConfig.selectedProfiles.length) {
      await updateBulkConfig({ selectedProfiles: targetDirs });
    }

    if (connected) {
      setBusyAction(true);
      try {
        const res = await apiRequest("/api/launch/bulk", "POST", {
          directories: targetDirs,
          mode: bulkConfig.mode,
          global_site_ids: bulkConfig.globalSiteIds,
          per_profile_site_ids: bulkConfig.perProfileSiteIds,
          max_parallel: bulkConfig.maxParallel,
          delay_ms: bulkConfig.delayMs,
        });
        setRemoteState((prev) => (prev ? { ...prev, queue: res.queue } : prev));
        pushNotice?.(
          "success",
          `Fila real iniciada para ${targetDirs.length} perfil(is) com concorrência ${bulkConfig.maxParallel}.`
        );
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao iniciar abertura em massa.");
      } finally {
        setBusyAction(false);
      }
      return;
    }

    startOfflineSimulation(targetDirs);
    pushNotice?.(
      "success",
      `Plano executado para ${targetDirs.length} perfil(is) (${plannedTabsCount} abas previstas). Para abrir janelas reais do Chrome, conecte o App Desktop acima.`
    );
  };

  const handlePauseOrResume = async () => {
    if (connected) {
      const path = queue.paused ? "/api/launch/resume" : "/api/launch/pause";
      try {
        const res = await apiRequest(path, "POST", {});
        setRemoteState((prev) => (prev ? { ...prev, queue: res.queue } : prev));
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao pausar/retomar fila.");
      }
      return;
    }
    simPauseRef.current = !simPauseRef.current;
    setOfflineQueue((prev) => ({ ...prev, paused: simPauseRef.current }));
  };

  const handleCancelQueue = async () => {
    if (connected) {
      try {
        const res = await apiRequest("/api/launch/cancel", "POST", {});
        setRemoteState((prev) => (prev ? { ...prev, queue: res.queue } : prev));
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao cancelar fila.");
      }
      return;
    }
    simCancelRef.current = true;
    simPauseRef.current = false;
    setOfflineQueue((prev) => ({ ...prev, cancelled: true, paused: false }));
  };

  const handleRepeatLast = async () => {
    if (connected) {
      setBusyAction(true);
      try {
        const res = await apiRequest("/api/launch/repeat-last", "POST", {});
        setRemoteState((prev) => (prev ? { ...prev, queue: res.queue } : prev));
        pushNotice?.("success", "Repetindo última operação no backend Python.");
      } catch (err) {
        pushNotice?.("error", err?.message || "Nenhuma operação anterior registrada.");
      } finally {
        setBusyAction(false);
      }
      return;
    }
    launchProfiles(false);
  };

  const handleCloseManaged = async () => {
    if (connected) {
      setBusyAction(true);
      try {
        const res = await apiRequest("/api/close-managed", "POST", {});
        if (res?.state) setRemoteState(res.state);
        const closedCount = res?.result?.closed || 0;
        pushNotice?.("success", `${closedCount} janela(s) gerenciada(s) encerrada(s) com segurança.`);
      } catch (err) {
        pushNotice?.("error", err?.message || "Erro ao fechar sessões gerenciadas.");
      } finally {
        setBusyAction(false);
      }
      return;
    }
    pushNotice?.(
      "error",
      "O fechamento real de janelas chrome.exe requer conexão com o App Desktop (127.0.0.1)."
    );
  };

  const handleDetectProfilesReal = async () => {
    if (!connected) {
      onOpenLocalStatePicker?.();
      return;
    }
    setBusyAction(true);
    try {
      const state = await apiRequest("/api/profiles/detect", "POST", {});
      setRemoteState(state);
      pushNotice?.(
        "success",
        `${(state.profiles || []).length} perfil(is) do Chrome revalidado(s) no disco.`
      );
    } catch (err) {
      pushNotice?.("error", err?.message || "Erro ao detectar perfis no backend.");
    } finally {
      setBusyAction(false);
    }
  };

  const progressPercent =
    queue.total > 0 ? Math.min(100, Math.round((queue.completed / queue.total) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#2F6FEB] dark:text-[#5EA0FF]">
            Execução simultânea · Multi-janelas & Multi-abas
          </p>
          <h1 className="mt-1 font-heading text-[26px] font-semibold tracking-tight text-foreground md:text-[30px]">
            ABRIR TODOS OS PERFIS
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Cada perfil selecionado abre em uma janela isolada do Google Chrome com suas respectivas abas ordenadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction}
            onClick={handleDetectProfilesReal}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-[12.5px] font-medium text-foreground transition-colors hover:border-[#2F6FEB]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#5EA0FF]" />
            {connected ? "Detectar perfis reais" : "Importar Local State"}
          </button>

          <button
            type="button"
            disabled={queue.running || busyAction || profiles.length === 0}
            onClick={() => launchProfiles(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2F6FEB] px-5 py-2.5 text-[13px] font-bold text-white shadow-lg shadow-[#2F6FEB]/25 transition-colors hover:bg-[#3D7CF7] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Rocket className="h-4 w-4" />
            ABRIR TODOS OS PERFIS AGORA
          </button>
        </div>
      </div>

      {/* Ponte Localhost Python (127.0.0.1:47832) */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {connected ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-[#86EFAC]">
                <ShieldCheck className="h-3.5 w-3.5" />
                CONECTADO AO BACKEND PYTHON REAL (127.0.0.1)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-[#FCD34D]">
                <AlertTriangle className="h-3.5 w-3.5" />
                MODO PLANEJAMENTO OFFLINE (NAVEGADOR)
              </span>
            )}
            <span className="text-[12px] text-muted-foreground">
              {connected
                ? `SQLite & Chrome Launcher ativos · ${(remoteState?.profiles || []).length} perfil(is)`
                : "Para abrir janelas reais do Chrome pelo localhost, inicie o App Desktop ou rode: python main.py --serve-api"}
            </span>
          </div>

          {connected && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={refreshRemoteState}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:border-[#2F6FEB]"
              >
                <RefreshCw className="h-3 w-3" />
                Sincronizar
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#5B2121] bg-[#220D0D] px-2.5 py-1 text-[11.5px] font-medium text-[#FCA5A5]"
              >
                <Unlink className="h-3 w-3" />
                Desconectar
              </button>
            </div>
          )}
        </div>

        {!connected && (
          <form onSubmit={handleConnect} className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="http://127.0.0.1:47832"
              aria-label="URL da API local Python"
              className="w-52 rounded-lg border border-border bg-[#090D12] px-3 py-1.5 font-mono text-[12px] text-foreground focus:border-[#2F6FEB] focus:outline-none"
            />
            <input
              type="password"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              placeholder="Cole o token de pareamento (App Desktop > Configurações)"
              aria-label="Token de pareamento local"
              className="min-w-[260px] flex-1 rounded-lg border border-border bg-[#090D12] px-3 py-1.5 font-mono text-[12px] text-foreground focus:border-[#2F6FEB] focus:outline-none"
            />
            <button
              type="submit"
              disabled={connecting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#3D7CF7] disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              {connecting ? "Conectando..." : "Conectar ao App Desktop"}
            </button>
          </form>
        )}

        {bridgeError && (
          <p className="mt-2 text-[11.5px] text-rose-500 dark:text-[#FCA5A5]">{bridgeError}</p>
        )}
      </div>

      {/* 4 Indicadores Dinamicos */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            PERFIS SELECIONADOS
          </p>
          <p className="mt-1.5 font-heading text-[26px] font-bold tabular-nums text-[#5EA0FF]">
            {plan.selectedCount}
          </p>
          <p className="text-[11px] text-muted-foreground">
            de {profiles.length} perfil(is) disponível(is)
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            SITES POR PERFIL
          </p>
          <p className="mt-1.5 font-heading text-[26px] font-bold tabular-nums text-[#10B981] dark:text-[#86EFAC]">
            {plan.sitesPerProfileLabel}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {bulkConfig.mode === "global" ? "Mesma lista em todas as janelas" : "Listas individuais por perfil"}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            TOTAL DE ABAS PREVISTAS
          </p>
          <p className="mt-1.5 font-heading text-[26px] font-bold tabular-nums text-[#F59E0B] dark:text-[#FBBF24]">
            {plan.totalTabs}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {plan.selectedCount} janela(s) isolada(s) do Chrome
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            CONCORRÊNCIA
          </p>
          <p className="mt-1.5 font-heading text-[26px] font-bold tabular-nums text-[#A78BFA]">
            {bulkConfig.maxParallel}x
          </p>
          <p className="text-[11px] text-muted-foreground">
            {bulkConfig.maxParallel <= 1 ? "Sequencial (1 por vez)" : `${bulkConfig.maxParallel} janelas simultâneas`}
          </p>
        </div>
      </div>

      {/* Barra de Modo, Concorrencia e Controles da Fila */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold text-foreground">Modo:</span>
            <button
              type="button"
              onClick={() => updateBulkConfig({ mode: "global" })}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                bulkConfig.mode === "global"
                  ? "border-[#2F6FEB] bg-[#2F6FEB] text-white"
                  : "border-border bg-muted/60 text-muted-foreground hover:text-foreground"
              )}
            >
              MODO GLOBAL
            </button>
            <button
              type="button"
              onClick={() => updateBulkConfig({ mode: "custom" })}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                bulkConfig.mode === "custom"
                  ? "border-[#2F6FEB] bg-[#2F6FEB] text-white"
                  : "border-border bg-muted/60 text-muted-foreground hover:text-foreground"
              )}
            >
              MODO PERSONALIZADO
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold text-foreground">Concorrência:</span>
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => updateBulkConfig({ maxParallel: n })}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11.5px] font-medium",
                  bulkConfig.maxParallel === n
                    ? "border-[#2F6FEB] bg-[#2F6FEB]/20 text-[#5EA0FF]"
                    : "border-border bg-muted/60 text-muted-foreground hover:text-foreground"
                )}
              >
                {n === 1 ? "1 por vez" : `${n} simultâneos`}
              </button>
            ))}
            <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              Personalizada:
              <input
                type="number"
                min={1}
                max={20}
                value={bulkConfig.maxParallel}
                onChange={(e) =>
                  updateBulkConfig({
                    maxParallel: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                  })
                }
                className="w-16 rounded-lg border border-border bg-[#090D12] px-2 py-1 text-[12px] text-foreground"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              Delay (ms):
              <input
                type="number"
                min={0}
                max={15000}
                step={100}
                value={bulkConfig.delayMs}
                onChange={(e) =>
                  updateBulkConfig({
                    delayMs: Math.max(0, Math.min(15000, Number(e.target.value) || 0)),
                  })
                }
                className="w-20 rounded-lg border border-border bg-[#090D12] px-2 py-1 text-[12px] text-foreground"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            disabled={queue.running || busyAction || plan.selectedCount === 0}
            onClick={() => launchProfiles(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#3D7CF7] disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" />
            Abrir selecionados ({plan.selectedCount})
          </button>

          <button
            type="button"
            disabled={!queue.running}
            onClick={handlePauseOrResume}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-[12px] font-medium text-foreground disabled:opacity-40"
          >
            <Pause className="h-3.5 w-3.5" />
            {queue.paused ? "Retomar fila" : "Pausar fila"}
          </button>

          <button
            type="button"
            disabled={!queue.running}
            onClick={handleCancelQueue}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#5B2121] bg-[#220D0D] px-3 py-1.5 text-[12px] font-medium text-[#FCA5A5] disabled:opacity-40"
          >
            <X className="h-3.5 w-3.5" />
            Cancelar próximos
          </button>

          <button
            type="button"
            disabled={queue.running || busyAction}
            onClick={handleRepeatLast}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-[12px] font-medium text-foreground disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Repetir última
          </button>

          <button
            type="button"
            disabled={busyAction}
            onClick={handleCloseManaged}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[#5B2121] bg-[#220D0D] px-3 py-1.5 text-[12px] font-medium text-[#FCA5A5] disabled:opacity-40"
          >
            <Square className="h-3.5 w-3.5" />
            Fechar gerenciados
          </button>
        </div>
      </div>

      {/* Duas Colunas: Perfis (esquerda) + Sites (direita) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Coluna Esquerda: Lista de Perfis */}
        <section className="lg:col-span-5 rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-foreground">
                Perfis Detectados ({profiles.length})
              </h2>
              <p className="text-[11px] text-muted-foreground">
                {bulkConfig.mode === "custom"
                  ? "Marque para abrir e clique no nome para editar os sites individuais."
                  : "Marque os perfis que receberão a lista global de abas."}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={selectAllProfiles}
                className="rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-[#2F6FEB]"
              >
                Selecionar todos
              </button>
              <button
                type="button"
                onClick={deselectAllProfiles}
                className="rounded-lg border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Desmarcar todos
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={profileQuery}
              onChange={(e) => setProfileQuery(e.target.value)}
              placeholder="Filtrar perfis por nome, apelido ou pasta..."
              className="w-full rounded-lg border border-border bg-[#090D12] py-1.5 pl-8 pr-3 text-[12px] text-foreground focus:border-[#2F6FEB] focus:outline-none"
            />
          </div>

          <div className="max-h-[380px] space-y-1.5 overflow-y-auto pr-1">
            {filteredProfiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-5 text-center text-[12px] text-muted-foreground">
                {profiles.length === 0
                  ? "Nenhum perfil carregado. Clique em 'Importar Local State' ou conecte ao App Desktop."
                  : "Nenhum perfil encontrado para o filtro digitado."}
              </div>
            ) : (
              filteredProfiles.map((p) => {
                const isSelected = bulkConfig.selectedProfiles.includes(p.directory);
                const isFocused = bulkConfig.mode === "custom" && activeFocusDir === p.directory;
                const customCount = (bulkConfig.perProfileSiteIds[p.directory] || []).length;
                return (
                  <div
                    key={p.directory}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors",
                      isFocused
                        ? "border-[#2F6FEB] bg-[#2F6FEB]/15"
                        : isSelected
                          ? "border-[#2F6FEB]/50 bg-secondary/70"
                          : "border-border bg-background/40"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleProfileChecked(p.directory)}
                        aria-label={`Selecionar perfil ${p.display_title || p.directory}`}
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
                          isSelected
                            ? "border-[#2F6FEB] bg-[#2F6FEB] text-white"
                            : "border-border bg-[#090D12] text-transparent"
                        )}
                      >
                        <Check className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setFocusedProfileDir(p.directory)}
                        className="min-w-0 text-left"
                      >
                        <p className="truncate text-[12.5px] font-semibold text-foreground">
                          {p.display_title || p.nickname || p.name || p.directory}
                        </p>
                        <p className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {p.directory}
                          {p.account ? ` · ${p.account}` : ""}
                        </p>
                      </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {bulkConfig.mode === "custom" && (
                        <span className="rounded bg-[#090D12] px-1.5 py-0.5 font-mono text-[10.5px] text-[#93C5FD]">
                          {customCount} aba(s)
                        </span>
                      )}
                      {p.is_locked ? (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-[#FCA5A5]">
                          LOCK
                        </span>
                      ) : p.is_open ? (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-[#86EFAC]">
                          ABERTO
                        </span>
                      ) : (
                        <span className="rounded bg-muted/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          FECHADO
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Coluna Direita: Lista Central de Sites */}
        <section className="lg:col-span-7 rounded-xl border border-border bg-card p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-foreground">
                {bulkConfig.mode === "custom" && activeFocusDir
                  ? `Sites Personalizados — ${activeFocusDir}`
                  : "Lista Central de Sites (Modo Global)"}
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Adicione, edite, exclua e ordene a sequência exata das abas abertas em cada janela do Chrome.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {siteSets.length > 0 && (
                <select
                  value={selectedSetId}
                  onChange={(e) => handleApplySiteSet(e.target.value)}
                  className="rounded-lg border border-border bg-[#090D12] px-2.5 py-1 text-[11.5px] text-foreground"
                >
                  <option value="">Aplicar conjunto...</option>
                  {siteSets.map((ss) => (
                    <option key={ss.id} value={ss.id}>
                      {ss.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleAssignCurrentListToSelected}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F6FEB]/50 bg-[#2F6FEB]/15 px-2.5 py-1 text-[11.5px] font-semibold text-[#5EA0FF] hover:bg-[#2F6FEB]/25"
              >
                <Save className="h-3.5 w-3.5" />
                Associar lista aos selecionados
              </button>
            </div>
          </div>

          {/* Formulario rapido adicionar / editar site */}
          <form onSubmit={handleSaveSiteSubmit} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={siteForm.name}
              onChange={(e) => setSiteForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nome (ex: Facebook, ChatGPT)"
              className="w-40 flex-1 rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] text-foreground focus:border-[#2F6FEB] focus:outline-none"
            />
            <input
              type="text"
              value={siteForm.url}
              onChange={(e) => setSiteForm((f) => ({ ...f, url: e.target.value }))}
              placeholder="https://www.exemplo.com"
              className="w-56 flex-[1.4] rounded-lg border border-border bg-[#090D12] px-3 py-1.5 text-[12px] text-foreground focus:border-[#2F6FEB] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6FEB] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#3D7CF7]"
            >
              <Plus className="h-3.5 w-3.5" />
              {siteForm.id ? "Salvar edição" : "Adicionar site"}
            </button>
            {siteForm.id && (
              <button
                type="button"
                onClick={() => setSiteForm({ id: "", name: "", url: "" })}
                className="rounded-lg border border-border px-2.5 py-1.5 text-[12px] text-muted-foreground"
              >
                Cancelar
              </button>
            )}
          </form>

          {/* Lista ordenada de sites */}
          <div className="max-h-[330px] space-y-1.5 overflow-y-auto pr-1">
            {sites.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-5 text-center text-[12px] text-muted-foreground">
                Nenhum site cadastrado ainda. Adicione URLs acima.
              </div>
            ) : (
              sites.map((site, idx) => {
                const checked = activeSiteListIds.includes(site.id);
                return (
                  <div
                    key={site.id}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-lg border px-3 py-2",
                      checked
                        ? "border-[#2F6FEB]/50 bg-secondary/60"
                        : "border-border bg-background/40"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleSiteInActiveList(site.id)}
                        aria-label={`Incluir site ${site.name}`}
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                          checked
                            ? "border-[#2F6FEB] bg-[#2F6FEB] text-white"
                            : "border-border bg-[#090D12] text-transparent"
                        )}
                      >
                        <Check className="h-3 w-3" />
                      </button>

                      <span className="font-mono text-[10.5px] text-muted-foreground">
                        #{idx + 1}
                      </span>

                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-semibold text-foreground">
                          {site.name}
                        </p>
                        <p className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {site.url}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveSite(site.id, -1)}
                        title="Subir na ordem das abas"
                        className="rounded border border-border p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sites.length - 1}
                        onClick={() => handleMoveSite(site.id, 1)}
                        title="Descer na ordem das abas"
                        className="rounded border border-border p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSiteForm({ id: site.id, name: site.name, url: site.url })
                        }
                        title="Editar site"
                        className="rounded border border-border p-1 text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSite(site.id)}
                        title="Excluir site"
                        className="rounded border border-border p-1 text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Tabela de Execucao em Tempo Real */}
      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-foreground">
              Execução e Status em Tempo Real
            </h2>
            <p className="text-[11.5px] text-muted-foreground">
              Concluídos: {queue.completed}/{queue.total} · Abertos: {queue.opened} · Já abertos:{" "}
              {queue.already_open} · Bloqueados: {queue.locked} · Falhas: {queue.failed} ·
              Cancelados: {queue.cancelled_count}
            </p>
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#5EA0FF]">
            {progressPercent}%
          </span>
        </div>

        <progress
          value={progressPercent}
          max={100}
          className="h-2 w-full overflow-hidden rounded-full bg-secondary accent-[#2F6FEB] [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-[#2F6FEB] [&::-moz-progress-bar]:bg-[#2F6FEB]"
        />

        {(queue.rows || []).length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-4 text-center text-[12px] text-muted-foreground">
            Clique em <span className="font-semibold text-foreground">ABRIR TODOS OS PERFIS AGORA</span>{" "}
            para acompanhar cada janela do Chrome e suas abas nesta tabela.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b border-border text-[10.5px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-3">Perfil</th>
                  <th className="py-2 pr-3">Janela</th>
                  <th className="py-2 pr-3">Abas</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">PID / Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {queue.rows.map((row) => {
                  const badge = STATUS_BADGE_MAP[row.status] || STATUS_BADGE_MAP.queued;
                  return (
                    <tr key={`${row.profile}-${row.window_label}`}>
                      <td className="py-2 pr-3 font-medium text-foreground">{row.profile}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-muted-foreground">
                        {row.window_label}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-foreground">
                        {row.tabs_count} aba(s)
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={cn(
                            "inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold",
                            badge.cls
                          )}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2 font-mono text-[11px] text-muted-foreground">
                        {row.pid ? `PID ${row.pid} · ` : ""}
                        {row.message}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
