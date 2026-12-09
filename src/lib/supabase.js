import { REQUIRED_TABLES } from "./sql-generator";

const STORAGE_KEY = "cpm_supabase_connection";

export function isForbiddenServiceRoleKey(key = "") {
  const token = String(key || "").trim();
  if (!token) return false;
  if (token.startsWith("sb_secret_")) return true;
  const parts = token.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload?.role === "service_role") return true;
    } catch {
      // ignora JWT malformado
    }
  }
  return token.toLowerCase().includes("service_role");
}

export function validateCredentials(url, anonKey) {
  const cleanUrl = String(url || "").trim().replace(/\/+$/, "");
  const cleanKey = String(anonKey || "").trim();
  if (!cleanUrl) {
    throw new Error("Informe a URL do projeto Supabase (ex: https://seuprojeto.supabase.co).");
  }
  if (!/^https?:\/\/.+/i.test(cleanUrl)) {
    throw new Error("URL inválida. Deve começar com https://");
  }
  if (!cleanKey) {
    throw new Error("Informe a chave pública (anon / publishable) do Supabase.");
  }
  if (isForbiddenServiceRoleKey(cleanKey)) {
    throw new Error(
      "Chave administrativa (service_role / sb_secret_) bloqueada por segurança! Use apenas a chave pública (anon / publishable)."
    );
  }
  return { url: cleanUrl, anonKey: cleanKey };
}

export function loadSavedSupabaseConfig() {
  if (typeof window === "undefined") {
    return {
      url: import.meta.env.VITE_SUPABASE_URL || "",
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || "",
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        url: parsed?.url || "",
        anonKey: parsed?.anonKey || "",
      };
    }
  } catch {
    // ignore
  }
  return {
    url: import.meta.env.VITE_SUPABASE_URL || "",
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY || "",
  };
}

export function saveSupabaseConfig(url, anonKey) {
  const valid = validateCredentials(url, anonKey);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(valid));
  }
  return valid;
}

export function clearSupabaseConfig() {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

async function supabaseFetch(url, anonKey, path, options = {}) {
  const valid = validateCredentials(url, anonKey);
  const res = await fetch(`${valid.url}${path}`, {
    ...options,
    headers: {
      apikey: valid.anonKey,
      Authorization: `Bearer ${valid.anonKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const msg = typeof json === "object" && json?.message ? json.message : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return { status: res.status, data: json };
}

export async function testSupabaseConnection(url, anonKey) {
  const started = performance.now();
  try {
    await supabaseFetch(url, anonKey, "/rest/v1/");
    const latencyMs = Math.round(performance.now() - started);
    return {
      ok: true,
      latencyMs,
      message: `Conexão confirmada com o Supabase (${latencyMs} ms).`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      message: err?.message || "Falha na conexão com o Supabase.",
    };
  }
}

export async function verifySupabaseDatabase(url, anonKey) {
  try {
    const { data } = await supabaseFetch(url, anonKey, "/rest/v1/rpc/cpm_verify_schema", {
      method: "POST",
      body: "{}",
    });
    if (data && typeof data === "object") {
      const present = Array.isArray(data.tables) ? data.tables : [];
      const missing = REQUIRED_TABLES.filter((t) => !present.includes(t));
      const rlsCount = Number(data.rls_enabled_count || 0);
      const schemaVersion = data.schema_version || "desconhecida";
      const ok = missing.length === 0;
      return {
        ok,
        present,
        missing,
        rlsCount,
        schemaVersion,
        message: ok
          ? `Estrutura validada: ${present.length}/${REQUIRED_TABLES.length} tabelas, RLS ativo em ${rlsCount} tabelas (v${schemaVersion}).`
          : `Faltam ${missing.length} tabela(s): ${missing.join(", ")}. Execute o SQL no SQL Editor do Supabase.`,
      };
    }
  } catch {
    // Fallback tabela por tabela caso RPC ainda nao exista
  }

  const present = [];
  const missing = [];
  for (const table of REQUIRED_TABLES) {
    try {
      await supabaseFetch(url, anonKey, `/rest/v1/${table}?select=*&limit=0`);
      present.push(table);
    } catch {
      missing.push(table);
    }
  }
  const ok = missing.length === 0;
  return {
    ok,
    present,
    missing,
    rlsCount: ok ? present.length : 0,
    schemaVersion: ok ? "2.0.0" : "pendente",
    message: ok
      ? `Todas as ${present.length} tabelas existem no banco.`
      : `Faltam ${missing.length} tabela(s): ${missing.join(", ")}. Gere e execute o SQL no Supabase.`,
  };
}

export async function fetchSupabaseRows(url, anonKey, table, limit = 500) {
  const { data } = await supabaseFetch(url, anonKey, `/rest/v1/${table}?select=*&limit=${limit}`);
  return Array.isArray(data) ? data : [];
}

export async function upsertSupabaseRows(url, anonKey, table, rows, onConflict = "id") {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const { data } = await supabaseFetch(
    url,
    anonKey,
    `/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`,
    {
      method: "POST",
      headers: {
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify(rows),
    }
  );
  return Array.isArray(data) ? data : [];
}

export async function deleteSupabaseRow(url, anonKey, table, id) {
  await supabaseFetch(url, anonKey, `/rest/v1/${table}?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return true;
}

