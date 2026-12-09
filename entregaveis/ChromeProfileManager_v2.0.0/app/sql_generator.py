"""Gerador automatico do SQL oficial do Chrome Profile Manager para Supabase."""

from . import SCHEMA_VERSION
from .paths import sql_export_path

# Definicao oficial das 14 tabelas do sistema (fonte unica de verdade para o SQL gerado e verificacao).
SCHEMA_TABLES = [
    {
        "name": "system_settings",
        "description": "Configuracoes gerais do aplicativo sincronizaveis (sem dados locais sensiveis).",
        "mutable": True,
        "columns": [
            ("key", "text", "PRIMARY KEY"),
            ("value", "jsonb", "NOT NULL DEFAULT '{}'::jsonb"),
            ("description", "text", "NOT NULL DEFAULT ''"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": [],
        "rls_scope": "public_client",
    },
    {
        "name": "app_users",
        "description": "Operadores e contas vinculadas ao gerenciador (opcional).",
        "mutable": True,
        "columns": [
            ("id", "uuid", "PRIMARY KEY DEFAULT gen_random_uuid()"),
            ("auth_user_id", "uuid", "UNIQUE"),
            ("email", "text", "UNIQUE"),
            ("display_name", "text", "NOT NULL DEFAULT 'Operador'"),
            ("role", "text", "NOT NULL DEFAULT 'user'"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [
            "CONSTRAINT chk_app_users_role CHECK (role IN ('user', 'admin'))"
        ],
        "indexes": ["CREATE INDEX IF NOT EXISTS idx_app_users_email ON public.app_users(email);"],
        "rls_scope": "owner_or_client",
    },
    {
        "name": "site_categories",
        "description": "Categorias organizacionais de sites.",
        "mutable": True,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("name", "text", "NOT NULL UNIQUE"),
            ("color", "text", "NOT NULL DEFAULT '#2F6FEB'"),
            ("sort_order", "integer", "NOT NULL DEFAULT 0"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": ["CREATE INDEX IF NOT EXISTS idx_site_categories_order ON public.site_categories(sort_order);"],
        "rls_scope": "public_client",
    },
    {
        "name": "sites",
        "description": "Sites cadastrados pelo usuario com validacao de URL.",
        "mutable": True,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("name", "text", "NOT NULL"),
            ("url", "text", "NOT NULL"),
            ("category_id", "text", "NULL"),
            ("is_favorite", "boolean", "NOT NULL DEFAULT false"),
            ("sort_order", "integer", "NOT NULL DEFAULT 0"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [
            "CONSTRAINT chk_sites_url_http CHECK (url ~* '^https?://.+')",
        ],
        "foreign_keys": [
            "ALTER TABLE public.sites DROP CONSTRAINT IF EXISTS fk_sites_category;",
            "ALTER TABLE public.sites ADD CONSTRAINT fk_sites_category FOREIGN KEY (category_id) REFERENCES public.site_categories(id) ON DELETE SET NULL;",
        ],
        "indexes": [
            "CREATE INDEX IF NOT EXISTS idx_sites_category ON public.sites(category_id);",
            "CREATE INDEX IF NOT EXISTS idx_sites_favorite ON public.sites(is_favorite);",
        ],
        "rls_scope": "public_client",
    },
    {
        "name": "chrome_profiles",
        "description": "Metadados seguros dos perfis (apelido, favorito, site padrao) sem senhas ou cookies.",
        "mutable": True,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("directory", "text", "NOT NULL UNIQUE"),
            ("display_name", "text", "NOT NULL"),
            ("nickname", "text", "NOT NULL DEFAULT ''"),
            ("account_hint", "text", "NOT NULL DEFAULT ''"),
            ("avatar_name", "text", "NOT NULL DEFAULT ''"),
            ("custom_icon", "text", "NOT NULL DEFAULT ''"),
            ("custom_image_path", "text", "NOT NULL DEFAULT ''"),
            ("card_color", "text", "NOT NULL DEFAULT ''"),
            ("is_available", "boolean", "NOT NULL DEFAULT true"),
            ("is_favorite", "boolean", "NOT NULL DEFAULT false"),
            ("default_site_id", "text", "NULL"),
            ("last_seen_at", "timestamptz", "NULL"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "foreign_keys": [
            "ALTER TABLE public.chrome_profiles DROP CONSTRAINT IF EXISTS fk_profiles_default_site;",
            "ALTER TABLE public.chrome_profiles ADD CONSTRAINT fk_profiles_default_site FOREIGN KEY (default_site_id) REFERENCES public.sites(id) ON DELETE SET NULL;",
        ],
        "indexes": [
            "CREATE INDEX IF NOT EXISTS idx_profiles_favorite ON public.chrome_profiles(is_favorite);",
            "CREATE INDEX IF NOT EXISTS idx_profiles_updated ON public.chrome_profiles(updated_at DESC);",
        ],
        "rls_scope": "public_client",
    },
    {
        "name": "profile_groups",
        "description": "Grupos personalizados de perfis do Chrome.",
        "mutable": True,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("name", "text", "NOT NULL UNIQUE"),
            ("description", "text", "NOT NULL DEFAULT ''"),
            ("color", "text", "NOT NULL DEFAULT '#2F6FEB'"),
            ("auto_launch_on_start", "boolean", "NOT NULL DEFAULT false"),
            ("sort_order", "integer", "NOT NULL DEFAULT 0"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": ["CREATE INDEX IF NOT EXISTS idx_profile_groups_order ON public.profile_groups(sort_order);"],
        "rls_scope": "public_client",
    },
    {
        "name": "profile_group_members",
        "description": "Relacionamento N:N entre grupos e perfis.",
        "mutable": False,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("group_id", "text", "NOT NULL"),
            ("profile_id", "text", "NOT NULL"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [
            "CONSTRAINT uq_group_member UNIQUE (group_id, profile_id)",
        ],
        "foreign_keys": [
            "ALTER TABLE public.profile_group_members DROP CONSTRAINT IF EXISTS fk_pgm_group;",
            "ALTER TABLE public.profile_group_members ADD CONSTRAINT fk_pgm_group FOREIGN KEY (group_id) REFERENCES public.profile_groups(id) ON DELETE CASCADE;",
            "ALTER TABLE public.profile_group_members DROP CONSTRAINT IF EXISTS fk_pgm_profile;",
            "ALTER TABLE public.profile_group_members ADD CONSTRAINT fk_pgm_profile FOREIGN KEY (profile_id) REFERENCES public.chrome_profiles(id) ON DELETE CASCADE;",
        ],
        "indexes": [
            "CREATE INDEX IF NOT EXISTS idx_pgm_group ON public.profile_group_members(group_id);",
            "CREATE INDEX IF NOT EXISTS idx_pgm_profile ON public.profile_group_members(profile_id);",
        ],
        "rls_scope": "public_client",
    },
    {
        "name": "site_sets",
        "description": "Conjuntos nomeados de sites e ultima selecao salva.",
        "mutable": True,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("name", "text", "NOT NULL UNIQUE"),
            ("description", "text", "NOT NULL DEFAULT ''"),
            ("site_ids", "jsonb", "NOT NULL DEFAULT '[]'::jsonb"),
            ("is_last_selection", "boolean", "NOT NULL DEFAULT false"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": [],
        "rls_scope": "public_client",
    },
    {
        "name": "routines",
        "description": "Rotinas e sessoes personalizadas de abertura.",
        "mutable": True,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("name", "text", "NOT NULL"),
            ("description", "text", "NOT NULL DEFAULT ''"),
            ("profile_dirs", "jsonb", "NOT NULL DEFAULT '[]'::jsonb"),
            ("group_id", "text", "NULL"),
            ("site_ids", "jsonb", "NOT NULL DEFAULT '[]'::jsonb"),
            ("site_set_id", "text", "NULL"),
            ("per_profile_sites", "jsonb", "NOT NULL DEFAULT '{}'::jsonb"),
            ("open_mode", "text", "NOT NULL DEFAULT 'sequential'"),
            ("delay_ms", "integer", "NOT NULL DEFAULT 700"),
            ("is_active", "boolean", "NOT NULL DEFAULT true"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [
            "CONSTRAINT chk_routines_mode CHECK (open_mode IN ('sequential', 'parallel'))",
            "CONSTRAINT chk_routines_delay CHECK (delay_ms >= 0 AND delay_ms <= 60000)",
        ],
        "foreign_keys": [
            "ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS fk_routines_group;",
            "ALTER TABLE public.routines ADD CONSTRAINT fk_routines_group FOREIGN KEY (group_id) REFERENCES public.profile_groups(id) ON DELETE SET NULL;",
            "ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS fk_routines_site_set;",
            "ALTER TABLE public.routines ADD CONSTRAINT fk_routines_site_set FOREIGN KEY (site_set_id) REFERENCES public.site_sets(id) ON DELETE SET NULL;",
        ],
        "indexes": ["CREATE INDEX IF NOT EXISTS idx_routines_active ON public.routines(is_active);"],
        "rls_scope": "public_client",
    },
    {
        "name": "schedules",
        "description": "Agendamentos de execucao automatica das rotinas.",
        "mutable": True,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("routine_id", "text", "NOT NULL"),
            ("name", "text", "NOT NULL"),
            ("schedule_type", "text", "NOT NULL DEFAULT 'daily'"),
            ("run_time", "text", "NOT NULL DEFAULT '09:00'"),
            ("days_of_week", "text", "NOT NULL DEFAULT 'mon,tue,wed,thu,fri'"),
            ("windows_task_name", "text", "NOT NULL DEFAULT ''"),
            ("is_enabled", "boolean", "NOT NULL DEFAULT true"),
            ("last_run_at", "timestamptz", "NULL"),
            ("next_run_at", "timestamptz", "NULL"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [
            "CONSTRAINT chk_schedules_type CHECK (schedule_type IN ('daily', 'weekly', 'startup', 'once'))",
        ],
        "foreign_keys": [
            "ALTER TABLE public.schedules DROP CONSTRAINT IF EXISTS fk_schedules_routine;",
            "ALTER TABLE public.schedules ADD CONSTRAINT fk_schedules_routine FOREIGN KEY (routine_id) REFERENCES public.routines(id) ON DELETE CASCADE;",
        ],
        "indexes": [
            "CREATE INDEX IF NOT EXISTS idx_schedules_routine ON public.schedules(routine_id);",
            "CREATE INDEX IF NOT EXISTS idx_schedules_enabled ON public.schedules(is_enabled);",
        ],
        "rls_scope": "public_client",
    },
    {
        "name": "operation_history",
        "description": "Historico auditavel de aberturas, fechamentos e rotinas executadas.",
        "mutable": False,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("operation_type", "text", "NOT NULL"),
            ("target_summary", "text", "NOT NULL DEFAULT ''"),
            ("status", "text", "NOT NULL DEFAULT 'success'"),
            ("opened_count", "integer", "NOT NULL DEFAULT 0"),
            ("closed_count", "integer", "NOT NULL DEFAULT 0"),
            ("failed_count", "integer", "NOT NULL DEFAULT 0"),
            ("duration_ms", "integer", "NOT NULL DEFAULT 0"),
            ("details", "text", "NOT NULL DEFAULT ''"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": ["CREATE INDEX IF NOT EXISTS idx_op_history_created ON public.operation_history(created_at DESC);"],
        "rls_scope": "public_client",
    },
    {
        "name": "sync_logs",
        "description": "Registro das sincronizacoes entre SQLite local e Supabase.",
        "mutable": False,
        "columns": [
            ("id", "text", "PRIMARY KEY"),
            ("direction", "text", "NOT NULL"),
            ("entity_name", "text", "NOT NULL"),
            ("records_count", "integer", "NOT NULL DEFAULT 0"),
            ("status", "text", "NOT NULL"),
            ("message", "text", "NOT NULL DEFAULT ''"),
            ("created_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": ["CREATE INDEX IF NOT EXISTS idx_sync_logs_created ON public.sync_logs(created_at DESC);"],
        "rls_scope": "public_client",
    },
    {
        "name": "user_preferences",
        "description": "Preferencias da interface e filtros salvos.",
        "mutable": True,
        "columns": [
            ("key", "text", "PRIMARY KEY"),
            ("value", "jsonb", "NOT NULL DEFAULT '{}'::jsonb"),
            ("updated_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": [],
        "rls_scope": "public_client",
    },
    {
        "name": "app_versions",
        "description": "Controle de versao do esquema e notificacao de atualizacoes seguras.",
        "mutable": False,
        "columns": [
            ("version", "text", "PRIMARY KEY"),
            ("schema_version", "text", "NOT NULL"),
            ("release_notes", "text", "NOT NULL DEFAULT ''"),
            ("download_url", "text", "NOT NULL DEFAULT ''"),
            ("sha256_checksum", "text", "NOT NULL DEFAULT ''"),
            ("applied_at", "timestamptz", "NOT NULL DEFAULT now()"),
        ],
        "constraints": [],
        "indexes": [],
        "rls_scope": "read_only_public",
    },
]

REQUIRED_TABLE_NAMES = [t["name"] for t in SCHEMA_TABLES]


def generate_complete_sql():
    """Gera o script SQL completo e reproduzivel para o SQL Editor do Supabase."""
    lines = []
    lines.append("-- ============================================================================")
    lines.append("-- CHROME PROFILE MANAGER - ESTRUTURA OFICIAL DO BANCO DE DADOS (SUPABASE)")
    lines.append(f"-- Versao do Esquema: {SCHEMA_VERSION}")
    lines.append("-- Arquivo: CHROME_PROFILE_MANAGER_DATABASE.sql")
    lines.append("-- ============================================================================")
    lines.append("-- COMO EXECUTAR NO SUPABASE (PASSO A PASSO):")
    lines.append("--   1. Acesse seu projeto no painel https://supabase.com/dashboard")
    lines.append("--   2. No menu esquerdo, clique em 'SQL Editor'")
    lines.append("--   3. Clique em 'New query'")
    lines.append("--   4. Cole todo o conteudo deste arquivo")
    lines.append("--   5. Clique em 'Run' (ou pressione Ctrl+Enter)")
    lines.append("--   6. Volte ao Chrome Profile Manager e clique em 'Verificar Banco de Dados'")
    lines.append("-- ============================================================================")
    lines.append("")

    # 1. Extensoes
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 1. EXTENSOES")
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("CREATE EXTENSION IF NOT EXISTS pgcrypto;")
    lines.append('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";')
    lines.append("")

    # 2. Tabelas
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 2. TABELAS")
    lines.append("-- ----------------------------------------------------------------------------")
    for table in SCHEMA_TABLES:
        lines.append(f"-- {table['description']}")
        lines.append(f"CREATE TABLE IF NOT EXISTS public.{table['name']} (")
        body_items = [f"    {col} {typ} {mod}".rstrip() for col, typ, mod in table["columns"]]
        body_items.extend(f"    {c}" for c in table.get("constraints", []))
        lines.append(",\n".join(body_items))
        lines.append(");")
        lines.append("")

    lines.append("ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS custom_icon text NOT NULL DEFAULT '';")
    lines.append("ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS custom_image_path text NOT NULL DEFAULT '';")
    lines.append("ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS card_color text NOT NULL DEFAULT '';")
    lines.append("ALTER TABLE public.chrome_profiles ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true;")
    lines.append("")

    # 3. Relacionamentos
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 3. RELACIONAMENTOS (CHAVES ESTRANGEIRAS)")
    lines.append("-- ----------------------------------------------------------------------------")
    for table in SCHEMA_TABLES:
        for fk in table.get("foreign_keys", []):
            lines.append(fk)
    lines.append("")

    # 4. Indices
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 4. INDICES")
    lines.append("-- ----------------------------------------------------------------------------")
    for table in SCHEMA_TABLES:
        for idx in table.get("indexes", []):
            lines.append(idx)
    lines.append("")

    # 5. Funcoes SQL
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 5. FUNCOES SQL")
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append(
        """CREATE OR REPLACE FUNCTION public.cpm_set_updated_at()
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
$$;"""
    )
    lines.append("")

    # 6. Triggers
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 6. TRIGGERS")
    lines.append("-- ----------------------------------------------------------------------------")
    for table in SCHEMA_TABLES:
        if table.get("mutable"):
            tname = table["name"]
            lines.append(f"DROP TRIGGER IF EXISTS trg_{tname}_updated_at ON public.{tname};")
            lines.append(
                f"CREATE TRIGGER trg_{tname}_updated_at BEFORE UPDATE ON public.{tname} "
                f"FOR EACH ROW EXECUTE FUNCTION public.cpm_set_updated_at();"
            )
    lines.append("")

    # 7. Politicas RLS
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 7. POLITICAS RLS (ROW LEVEL SECURITY)")
    lines.append("-- ----------------------------------------------------------------------------")
    for table in SCHEMA_TABLES:
        tname = table["name"]
        scope = table.get("rls_scope", "public_client")
        lines.append(f"ALTER TABLE public.{tname} ENABLE ROW LEVEL SECURITY;")
        lines.append(f"DROP POLICY IF EXISTS cpm_select_{tname} ON public.{tname};")
        lines.append(f"DROP POLICY IF EXISTS cpm_insert_{tname} ON public.{tname};")
        lines.append(f"DROP POLICY IF EXISTS cpm_update_{tname} ON public.{tname};")
        lines.append(f"DROP POLICY IF EXISTS cpm_delete_{tname} ON public.{tname};")

        if scope == "read_only_public":
            lines.append(
                f"CREATE POLICY cpm_select_{tname} ON public.{tname} "
                f"FOR SELECT TO anon, authenticated USING (true);"
            )
        elif scope == "owner_or_client":
            lines.append(
                f"CREATE POLICY cpm_select_{tname} ON public.{tname} "
                f"FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);"
            )
            lines.append(
                f"CREATE POLICY cpm_insert_{tname} ON public.{tname} "
                f"FOR INSERT TO authenticated WITH CHECK (auth.uid() = auth_user_id);"
            )
            lines.append(
                f"CREATE POLICY cpm_update_{tname} ON public.{tname} "
                f"FOR UPDATE TO authenticated USING (auth.uid() = auth_user_id) "
                f"WITH CHECK (auth.uid() = auth_user_id);"
            )
        else:
            lines.append(
                f"CREATE POLICY cpm_select_{tname} ON public.{tname} "
                f"FOR SELECT TO anon, authenticated USING (true);"
            )
            lines.append(
                f"CREATE POLICY cpm_insert_{tname} ON public.{tname} "
                f"FOR INSERT TO anon, authenticated WITH CHECK (true);"
            )
            if table.get("mutable"):
                lines.append(
                    f"CREATE POLICY cpm_update_{tname} ON public.{tname} "
                    f"FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);"
                )
            lines.append(
                f"CREATE POLICY cpm_delete_{tname} ON public.{tname} "
                f"FOR DELETE TO anon, authenticated USING (true);"
            )
        lines.append("")

    # 8. Permissoes
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 8. PERMISSOES")
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("GRANT USAGE ON SCHEMA public TO anon, authenticated;")
    for table in SCHEMA_TABLES:
        tname = table["name"]
        if table.get("rls_scope") == "read_only_public":
            lines.append(f"GRANT SELECT ON public.{tname} TO anon, authenticated;")
        else:
            lines.append(f"GRANT SELECT, INSERT, UPDATE, DELETE ON public.{tname} TO anon, authenticated;")
    lines.append("GRANT EXECUTE ON FUNCTION public.cpm_verify_schema() TO anon, authenticated;")
    lines.append("")

    # 9. Dados iniciais necessarios
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append("-- 9. DADOS INICIAIS NECESSARIOS")
    lines.append("-- ----------------------------------------------------------------------------")
    lines.append(
        f"INSERT INTO public.app_versions (version, schema_version, release_notes) "
        f"VALUES ('{SCHEMA_VERSION}', '{SCHEMA_VERSION}', 'Estrutura oficial Chrome Profile Manager v2.0') "
        f"ON CONFLICT (version) DO NOTHING;"
    )
    lines.append("")
    lines.append(
        """INSERT INTO public.site_categories (id, name, color, sort_order) VALUES
    ('cat_geral', 'Geral', '#2F6FEB', 0),
    ('cat_trabalho', 'Trabalho', '#10B981', 1),
    ('cat_social', 'Redes Sociais', '#8B5CF6', 2),
    ('cat_email', 'E-mail', '#0EA5E9', 3),
    ('cat_streaming', 'Streaming', '#F59E0B', 4)
ON CONFLICT (id) DO NOTHING;"""
    )
    lines.append("")
    lines.append(
        """INSERT INTO public.sites (id, name, url, category_id, is_favorite, sort_order) VALUES
    ('site_google', 'Google', 'https://www.google.com', 'cat_geral', true, 0),
    ('site_youtube', 'YouTube', 'https://www.youtube.com', 'cat_streaming', false, 1),
    ('site_whatsapp', 'WhatsApp', 'https://web.whatsapp.com', 'cat_social', true, 2),
    ('site_gmail', 'Gmail', 'https://mail.google.com', 'cat_email', true, 3),
    ('site_instagram', 'Instagram', 'https://www.instagram.com', 'cat_social', false, 4)
ON CONFLICT (id) DO NOTHING;"""
    )
    lines.append("")
    lines.append(
        """INSERT INTO public.system_settings (key, value, description) VALUES
    ('open_mode', '"sequential"'::jsonb, 'Modo padrao de abertura de perfis'),
    ('open_delay_ms', '700'::jsonb, 'Intervalo padrao entre aberturas em ms'),
    ('ram_alert_mb', '4096'::jsonb, 'Limite minimo de RAM disponivel para alerta')
ON CONFLICT (key) DO NOTHING;"""
    )
    lines.append("")

    return "\n".join(lines)


def save_sql_file(destination=None):
    """Grava o SQL gerado no disco e retorna o caminho."""
    target = destination or sql_export_path()
    sql = generate_complete_sql()
    with open(target, "w", encoding="utf-8") as handle:
        handle.write(sql)
    return target, sql
