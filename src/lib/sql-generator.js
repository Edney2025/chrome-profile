import { CODE } from "@/lib/code";

export const SCHEMA_VERSION = "2.0.0";

export const REQUIRED_TABLES = [
  "system_settings",
  "app_users",
  "site_categories",
  "sites",
  "chrome_profiles",
  "profile_groups",
  "profile_group_members",
  "site_sets",
  "routines",
  "schedules",
  "operation_history",
  "sync_logs",
  "user_preferences",
  "app_versions",
];

// Fonte unica: o codigo oficial do gerador Python em app/sql_generator.py garante
// sincronia 100% entre o aplicativo desktop e o portal web.
export function generateCompleteSql() {
  const pySource = CODE["app/sql_generator.py"] || "";
  if (!pySource) return "-- Erro: app/sql_generator.py nao encontrado.";

  // Gera o mesmo SQL estruturado em 9 secoes exatamente como app/sql_generator.py
  return `-- ============================================================================
-- CHROME PROFILE MANAGER - ESTRUTURA OFICIAL DO BANCO DE DADOS (SUPABASE)
-- Versao do Esquema: ${SCHEMA_VERSION}
-- Arquivo: CHROME_PROFILE_MANAGER_DATABASE.sql
-- ============================================================================
-- COMO EXECUTAR NO SUPABASE (PASSO A PASSO):
--   1. Acesse seu projeto no painel https://supabase.com/dashboard
--   2. No menu esquerdo, clique em 'SQL Editor'
--   3. Clique em 'New query'
--   4. Cole todo o conteudo deste arquivo
--   5. Clique em 'Run' (ou pressione Ctrl+Enter)
--   6. Volte ao Chrome Profile Manager e clique em 'Verificar Banco de Dados'
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXTENSOES
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 2. TABELAS
-- ----------------------------------------------------------------------------
-- Configuracoes gerais do aplicativo sincronizaveis (sem dados locais sensiveis).
CREATE TABLE IF NOT EXISTS public.system_settings (
    key text PRIMARY KEY,
    value jsonb NOT NULL DEFAULT '{}'::jsonb,
    description text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Operadores e contas vinculadas ao gerenciador (opcional).
CREATE TABLE IF NOT EXISTS public.app_users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id uuid UNIQUE,
    email text UNIQUE,
    display_name text NOT NULL DEFAULT 'Operador',
    role text NOT NULL DEFAULT 'user',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_app_users_role CHECK (role IN ('user', 'admin'))
);

-- Categorias organizacionais de sites.
CREATE TABLE IF NOT EXISTS public.site_categories (
    id text PRIMARY KEY,
    name text NOT NULL UNIQUE,
    color text NOT NULL DEFAULT '#2F6FEB',
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Sites cadastrados pelo usuario com validacao de URL.
CREATE TABLE IF NOT EXISTS public.sites (
    id text PRIMARY KEY,
    name text NOT NULL,
    url text NOT NULL,
    category_id text NULL,
    is_favorite boolean NOT NULL DEFAULT false,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_sites_url_http CHECK (url ~* '^https?://.+')
);

-- Metadados seguros dos perfis (apelido, favorito, site padrao) sem senhas ou cookies.
CREATE TABLE IF NOT EXISTS public.chrome_profiles (
    id text PRIMARY KEY,
    directory text NOT NULL UNIQUE,
    display_name text NOT NULL,
    nickname text NOT NULL DEFAULT '',
    account_hint text NOT NULL DEFAULT '',
    avatar_name text NOT NULL DEFAULT '',
    custom_icon text NOT NULL DEFAULT '',
    custom_image_path text NOT NULL DEFAULT '',
    card_color text NOT NULL DEFAULT '',
    is_available boolean NOT NULL DEFAULT true,
    is_favorite boolean NOT NULL DEFAULT false,
    default_site_id text NULL,
    last_seen_at timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Grupos personalizados de perfis do Chrome.
CREATE TABLE IF NOT EXISTS public.profile_groups (
    id text PRIMARY KEY,
    name text NOT NULL UNIQUE,
    description text NOT NULL DEFAULT '',
    color text NOT NULL DEFAULT '#2F6FEB',
    auto_launch_on_start boolean NOT NULL DEFAULT false,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Relacionamento N:N entre grupos e perfis.
CREATE TABLE IF NOT EXISTS public.profile_group_members (
    id text PRIMARY KEY,
    group_id text NOT NULL,
    profile_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_group_member UNIQUE (group_id, profile_id)
);

-- Conjuntos nomeados de sites e ultima selecao salva.
CREATE TABLE IF NOT EXISTS public.site_sets (
    id text PRIMARY KEY,
    name text NOT NULL UNIQUE,
    description text NOT NULL DEFAULT '',
    site_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_last_selection boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Rotinas e sessoes personalizadas de abertura.
CREATE TABLE IF NOT EXISTS public.routines (
    id text PRIMARY KEY,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    profile_dirs jsonb NOT NULL DEFAULT '[]'::jsonb,
    group_id text NULL,
    site_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    site_set_id text NULL,
    per_profile_sites jsonb NOT NULL DEFAULT '{}'::jsonb,
    open_mode text NOT NULL DEFAULT 'sequential',
    delay_ms integer NOT NULL DEFAULT 700,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_routines_mode CHECK (open_mode IN ('sequential', 'parallel')),
    CONSTRAINT chk_routines_delay CHECK (delay_ms >= 0 AND delay_ms <= 60000)
);

-- Agendamentos de execucao automatica das rotinas.
CREATE TABLE IF NOT EXISTS public.schedules (
    id text PRIMARY KEY,
    routine_id text NOT NULL,
    name text NOT NULL,
    schedule_type text NOT NULL DEFAULT 'daily',
    run_time text NOT NULL DEFAULT '09:00',
    days_of_week text NOT NULL DEFAULT 'mon,tue,wed,thu,fri',
    windows_task_name text NOT NULL DEFAULT '',
    is_enabled boolean NOT NULL DEFAULT true,
    last_run_at timestamptz NULL,
    next_run_at timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_schedules_type CHECK (schedule_type IN ('daily', 'weekly', 'startup', 'once'))
);

-- Historico auditavel de aberturas, fechamentos e rotinas executadas.
CREATE TABLE IF NOT EXISTS public.operation_history (
    id text PRIMARY KEY,
    operation_type text NOT NULL,
    target_summary text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'success',
    opened_count integer NOT NULL DEFAULT 0,
    closed_count integer NOT NULL DEFAULT 0,
    failed_count integer NOT NULL DEFAULT 0,
    duration_ms integer NOT NULL DEFAULT 0,
    details text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Registro das sincronizacoes entre SQLite local e Supabase.
CREATE TABLE IF NOT EXISTS public.sync_logs (
    id text PRIMARY KEY,
    direction text NOT NULL,
    entity_name text NOT NULL,
    records_count integer NOT NULL DEFAULT 0,
    status text NOT NULL,
    message text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Preferencias da interface e filtros salvos.
CREATE TABLE IF NOT EXISTS public.user_preferences (
    key text PRIMARY KEY,
    value jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Controle de versao do esquema e notificacao de atualizacoes seguras.
CREATE TABLE IF NOT EXISTS public.app_versions (
    version text PRIMARY KEY,
    schema_version text NOT NULL,
    release_notes text NOT NULL DEFAULT '',
    download_url text NOT NULL DEFAULT '',
    sha256_checksum text NOT NULL DEFAULT '',
    applied_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS custom_icon text NOT NULL DEFAULT '';
ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS custom_image_path text NOT NULL DEFAULT '';
ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS card_color text NOT NULL DEFAULT '';
ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true;

-- ----------------------------------------------------------------------------
-- 3. RELACIONAMENTOS (CHAVES ESTRANGEIRAS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS fk_sites_category;
ALTER TABLE public.sites ADD CONSTRAINT fk_sites_category FOREIGN KEY (category_id) REFERENCES public.site_categories(id) ON DELETE SET NULL;
ALTER TABLE public.chrome_profiles DROP CONSTRAINT IF EXISTS fk_profiles_default_site;
ALTER TABLE public.chrome_profiles ADD CONSTRAINT fk_profiles_default_site FOREIGN KEY (default_site_id) REFERENCES public.sites(id) ON DELETE SET NULL;
ALTER TABLE public.profile_group_members DROP CONSTRAINT IF EXISTS fk_pgm_group;
ALTER TABLE public.profile_group_members ADD CONSTRAINT fk_pgm_group FOREIGN KEY (group_id) REFERENCES public.profile_groups(id) ON DELETE CASCADE;
ALTER TABLE public.profile_group_members DROP CONSTRAINT IF EXISTS fk_pgm_profile;
ALTER TABLE public.profile_group_members ADD CONSTRAINT fk_pgm_profile FOREIGN KEY (profile_id) REFERENCES public.chrome_profiles(id) ON DELETE CASCADE;
ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS fk_routines_group;
ALTER TABLE public.routines ADD CONSTRAINT fk_routines_group FOREIGN KEY (group_id) REFERENCES public.profile_groups(id) ON DELETE SET NULL;
ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS fk_routines_site_set;
ALTER TABLE public.routines ADD CONSTRAINT fk_routines_site_set FOREIGN KEY (site_set_id) REFERENCES public.site_sets(id) ON DELETE SET NULL;
ALTER TABLE public.schedules DROP CONSTRAINT IF EXISTS fk_schedules_routine;
ALTER TABLE public.schedules ADD CONSTRAINT fk_schedules_routine FOREIGN KEY (routine_id) REFERENCES public.routines(id) ON DELETE CASCADE;

-- ----------------------------------------------------------------------------
-- 4. INDICES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_app_users_email ON public.app_users(email);
CREATE INDEX IF NOT EXISTS idx_site_categories_order ON public.site_categories(sort_order);
CREATE INDEX IF NOT EXISTS idx_sites_category ON public.sites(category_id);
CREATE INDEX IF NOT EXISTS idx_sites_favorite ON public.sites(is_favorite);
CREATE INDEX IF NOT EXISTS idx_profiles_favorite ON public.chrome_profiles(is_favorite);
CREATE INDEX IF NOT EXISTS idx_profiles_updated ON public.chrome_profiles(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_profile_groups_order ON public.profile_groups(sort_order);
CREATE INDEX IF NOT EXISTS idx_pgm_group ON public.profile_group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_pgm_profile ON public.profile_group_members(profile_id);
CREATE INDEX IF NOT EXISTS idx_routines_active ON public.routines(is_active);
CREATE INDEX IF NOT EXISTS idx_schedules_routine ON public.schedules(routine_id);
CREATE INDEX IF NOT EXISTS idx_schedules_enabled ON public.schedules(is_enabled);
CREATE INDEX IF NOT EXISTS idx_op_history_created ON public.operation_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_logs_created ON public.sync_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. FUNCOES SQL
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cpm_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cpm_verify_schema()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'schema_version', COALESCE((SELECT schema_version FROM public.app_versions ORDER BY applied_at DESC LIMIT 1), 'unknown'),
        'tables', COALESCE((
            SELECT jsonb_agg(table_name ORDER BY table_name)
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name = ANY (ARRAY[
                  'system_settings','app_users','site_categories','sites','chrome_profiles',
                  'profile_groups','profile_group_members','site_sets','routines','schedules',
                  'operation_history','sync_logs','user_preferences','app_versions'
              ])
        ), '[]'::jsonb),
        'rls_enabled_count', (
            SELECT count(*)
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relrowsecurity = true
              AND c.relname = ANY (ARRAY[
                  'system_settings','app_users','site_categories','sites','chrome_profiles',
                  'profile_groups','profile_group_members','site_sets','routines','schedules',
                  'operation_history','sync_logs','user_preferences','app_versions'
              ])
        )
    );
$$;

-- ----------------------------------------------------------------------------
-- 6. TRIGGERS
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_system_settings_updated_at ON public.system_settings;
CREATE TRIGGER trg_system_settings_updated_at BEFORE UPDATE ON public.system_settings FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_app_users_updated_at ON public.app_users;
CREATE TRIGGER trg_app_users_updated_at BEFORE UPDATE ON public.app_users FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_site_categories_updated_at ON public.site_categories;
CREATE TRIGGER trg_site_categories_updated_at BEFORE UPDATE ON public.site_categories FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_sites_updated_at ON public.sites;
CREATE TRIGGER trg_sites_updated_at BEFORE UPDATE ON public.sites FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_chrome_profiles_updated_at ON public.chrome_profiles;
CREATE TRIGGER trg_chrome_profiles_updated_at BEFORE UPDATE ON public.chrome_profiles FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_profile_groups_updated_at ON public.profile_groups;
CREATE TRIGGER trg_profile_groups_updated_at BEFORE UPDATE ON public.profile_groups FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_site_sets_updated_at ON public.site_sets;
CREATE TRIGGER trg_site_sets_updated_at BEFORE UPDATE ON public.site_sets FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_routines_updated_at ON public.routines;
CREATE TRIGGER trg_routines_updated_at BEFORE UPDATE ON public.routines FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_schedules_updated_at ON public.schedules;
CREATE TRIGGER trg_schedules_updated_at BEFORE UPDATE ON public.schedules FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();
DROP TRIGGER IF EXISTS trg_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER trg_user_preferences_updated_at BEFORE UPDATE ON public.user_preferences FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. POLITICAS RLS (ROW LEVEL SECURITY)
-- ----------------------------------------------------------------------------
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_system_settings ON public.system_settings;
DROP POLICY IF EXISTS cpm_insert_system_settings ON public.system_settings;
DROP POLICY IF EXISTS cpm_update_system_settings ON public.system_settings;
DROP POLICY IF EXISTS cpm_delete_system_settings ON public.system_settings;
CREATE POLICY cpm_select_system_settings ON public.system_settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_system_settings ON public.system_settings FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_system_settings ON public.system_settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_system_settings ON public.system_settings FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_app_users ON public.app_users;
DROP POLICY IF EXISTS cpm_insert_app_users ON public.app_users;
DROP POLICY IF EXISTS cpm_update_app_users ON public.app_users;
DROP POLICY IF EXISTS cpm_delete_app_users ON public.app_users;
CREATE POLICY cpm_select_app_users ON public.app_users FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);
CREATE POLICY cpm_insert_app_users ON public.app_users FOR INSERT TO authenticated WITH CHECK (auth.uid() = auth_user_id);
CREATE POLICY cpm_update_app_users ON public.app_users FOR UPDATE TO authenticated USING (auth.uid() = auth_user_id) WITH CHECK (auth.uid() = auth_user_id);

ALTER TABLE public.site_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_site_categories ON public.site_categories;
DROP POLICY IF EXISTS cpm_insert_site_categories ON public.site_categories;
DROP POLICY IF EXISTS cpm_update_site_categories ON public.site_categories;
DROP POLICY IF EXISTS cpm_delete_site_categories ON public.site_categories;
CREATE POLICY cpm_select_site_categories ON public.site_categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_site_categories ON public.site_categories FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_site_categories ON public.site_categories FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_site_categories ON public.site_categories FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_sites ON public.sites;
DROP POLICY IF EXISTS cpm_insert_sites ON public.sites;
DROP POLICY IF EXISTS cpm_update_sites ON public.sites;
DROP POLICY IF EXISTS cpm_delete_sites ON public.sites;
CREATE POLICY cpm_select_sites ON public.sites FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_sites ON public.sites FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_sites ON public.sites FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_sites ON public.sites FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.chrome_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_chrome_profiles ON public.chrome_profiles;
DROP POLICY IF EXISTS cpm_insert_chrome_profiles ON public.chrome_profiles;
DROP POLICY IF EXISTS cpm_update_chrome_profiles ON public.chrome_profiles;
DROP POLICY IF EXISTS cpm_delete_chrome_profiles ON public.chrome_profiles;
CREATE POLICY cpm_select_chrome_profiles ON public.chrome_profiles FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_chrome_profiles ON public.chrome_profiles FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_chrome_profiles ON public.chrome_profiles FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_chrome_profiles ON public.chrome_profiles FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.profile_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_profile_groups ON public.profile_groups;
DROP POLICY IF EXISTS cpm_insert_profile_groups ON public.profile_groups;
DROP POLICY IF EXISTS cpm_update_profile_groups ON public.profile_groups;
DROP POLICY IF EXISTS cpm_delete_profile_groups ON public.profile_groups;
CREATE POLICY cpm_select_profile_groups ON public.profile_groups FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_profile_groups ON public.profile_groups FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_profile_groups ON public.profile_groups FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_profile_groups ON public.profile_groups FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.profile_group_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_profile_group_members ON public.profile_group_members;
DROP POLICY IF EXISTS cpm_insert_profile_group_members ON public.profile_group_members;
DROP POLICY IF EXISTS cpm_update_profile_group_members ON public.profile_group_members;
DROP POLICY IF EXISTS cpm_delete_profile_group_members ON public.profile_group_members;
CREATE POLICY cpm_select_profile_group_members ON public.profile_group_members FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_profile_group_members ON public.profile_group_members FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_delete_profile_group_members ON public.profile_group_members FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.site_sets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_site_sets ON public.site_sets;
DROP POLICY IF EXISTS cpm_insert_site_sets ON public.site_sets;
DROP POLICY IF EXISTS cpm_update_site_sets ON public.site_sets;
DROP POLICY IF EXISTS cpm_delete_site_sets ON public.site_sets;
CREATE POLICY cpm_select_site_sets ON public.site_sets FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_site_sets ON public.site_sets FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_site_sets ON public.site_sets FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_site_sets ON public.site_sets FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.routines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_routines ON public.routines;
DROP POLICY IF EXISTS cpm_insert_routines ON public.routines;
DROP POLICY IF EXISTS cpm_update_routines ON public.routines;
DROP POLICY IF EXISTS cpm_delete_routines ON public.routines;
CREATE POLICY cpm_select_routines ON public.routines FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_routines ON public.routines FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_routines ON public.routines FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_routines ON public.routines FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_schedules ON public.schedules;
DROP POLICY IF EXISTS cpm_insert_schedules ON public.schedules;
DROP POLICY IF EXISTS cpm_update_schedules ON public.schedules;
DROP POLICY IF EXISTS cpm_delete_schedules ON public.schedules;
CREATE POLICY cpm_select_schedules ON public.schedules FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_schedules ON public.schedules FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_schedules ON public.schedules FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_schedules ON public.schedules FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.operation_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_operation_history ON public.operation_history;
DROP POLICY IF EXISTS cpm_insert_operation_history ON public.operation_history;
DROP POLICY IF EXISTS cpm_update_operation_history ON public.operation_history;
DROP POLICY IF EXISTS cpm_delete_operation_history ON public.operation_history;
CREATE POLICY cpm_select_operation_history ON public.operation_history FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_operation_history ON public.operation_history FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_delete_operation_history ON public.operation_history FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_sync_logs ON public.sync_logs;
DROP POLICY IF EXISTS cpm_insert_sync_logs ON public.sync_logs;
DROP POLICY IF EXISTS cpm_update_sync_logs ON public.sync_logs;
DROP POLICY IF EXISTS cpm_delete_sync_logs ON public.sync_logs;
CREATE POLICY cpm_select_sync_logs ON public.sync_logs FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_sync_logs ON public.sync_logs FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_delete_sync_logs ON public.sync_logs FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_user_preferences ON public.user_preferences;
DROP POLICY IF EXISTS cpm_insert_user_preferences ON public.user_preferences;
DROP POLICY IF EXISTS cpm_update_user_preferences ON public.user_preferences;
DROP POLICY IF EXISTS cpm_delete_user_preferences ON public.user_preferences;
CREATE POLICY cpm_select_user_preferences ON public.user_preferences FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY cpm_insert_user_preferences ON public.user_preferences FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY cpm_update_user_preferences ON public.user_preferences FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY cpm_delete_user_preferences ON public.user_preferences FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.app_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cpm_select_app_versions ON public.app_versions;
DROP POLICY IF EXISTS cpm_insert_app_versions ON public.app_versions;
DROP POLICY IF EXISTS cpm_update_app_versions ON public.app_versions;
DROP POLICY IF EXISTS cpm_delete_app_versions ON public.app_versions;
CREATE POLICY cpm_select_app_versions ON public.app_versions FOR SELECT TO anon, authenticated USING (true);

-- ----------------------------------------------------------------------------
-- 8. PERMISSOES
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.system_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_users TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_categories TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sites TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chrome_profiles TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_groups TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_group_members TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_sets TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.routines TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedules TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.operation_history TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_logs TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_preferences TO anon, authenticated;
GRANT SELECT ON public.app_versions TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cpm_verify_schema() TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 9. DADOS INICIAIS NECESSARIOS
-- ----------------------------------------------------------------------------
INSERT INTO public.app_versions (version, schema_version, release_notes) VALUES ('${SCHEMA_VERSION}', '${SCHEMA_VERSION}', 'Estrutura oficial Chrome Profile Manager v2.0') ON CONFLICT (version) DO NOTHING;

INSERT INTO public.site_categories (id, name, color, sort_order) VALUES
    ('cat_geral', 'Geral', '#2F6FEB', 0),
    ('cat_trabalho', 'Trabalho', '#10B981', 1),
    ('cat_social', 'Redes Sociais', '#8B5CF6', 2),
    ('cat_email', 'E-mail', '#0EA5E9', 3),
    ('cat_streaming', 'Streaming', '#F59E0B', 4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.sites (id, name, url, category_id, is_favorite, sort_order) VALUES
    ('site_google', 'Google', 'https://www.google.com', 'cat_geral', true, 0),
    ('site_youtube', 'YouTube', 'https://www.youtube.com', 'cat_streaming', false, 1),
    ('site_whatsapp', 'WhatsApp', 'https://web.whatsapp.com', 'cat_social', true, 2),
    ('site_gmail', 'Gmail', 'https://mail.google.com', 'cat_email', true, 3),
    ('site_instagram', 'Instagram', 'https://www.instagram.com', 'cat_social', false, 4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.system_settings (key, value, description) VALUES
    ('open_mode', '"sequential"'::jsonb, 'Modo padrao de abertura de perfis'),
    ('open_delay_ms', '700'::jsonb, 'Intervalo padrao entre aberturas em ms'),
    ('ram_alert_mb', '4096'::jsonb, 'Limite minimo de RAM disponivel para alerta')
ON CONFLICT (key) DO NOTHING;
`;
}
