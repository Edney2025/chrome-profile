# MANUAL DE CONFIGURACAO DO SUPABASE — CHROME PROFILE MANAGER v2.0.0

O aplicativo funciona 100% offline com SQLite local (`cpm_local.db`). O Supabase e opcional para sincronizar seus cadastros, grupos, conjuntos, rotinas, agendamentos e historico.

## Passo a Passo (Sem Saber Programar)
1. Crie ou acesse sua conta em **https://supabase.com/** e clique em **New Project**.
2. No painel do projeto, abra **Project Settings -> Data API / API Keys**.
3. Copie a **Project URL** (ex: `https://seuprojeto.supabase.co`).
4. Copie somente a chave publica (**anon / publishable**). **NUNCA** utilize a chave `service_role` ou `sb_secret_` — o gerenciador bloqueia chaves administrativas automaticamente.
5. No menu esquerdo do Supabase, clique em **SQL Editor -> New query**.
6. Cole todo o conteudo do arquivo `CHROME_PROFILE_MANAGER_DATABASE.sql` e clique em **Run**.
7. No Chrome Profile Manager (Configuracoes -> Supabase), cole a URL e a chave publica, clique em **Conectar e Salvar**, depois em **Testar Conexao**, **Verificar Banco de Dados** e **Sincronizar Agora**.

## O Que e Armazenado (e o Que NAO e Armazenado)
- **Armazenado (14 tabelas):** `system_settings`, `app_users`, `site_categories`, `sites`, `chrome_profiles` (somente apelido/favorito/site padrao), `profile_groups`, `profile_group_members`, `site_sets`, `routines`, `schedules`, `operation_history`, `sync_logs`, `user_preferences`, `app_versions`.
- **Nunca armazenado:** senhas do Chrome, cookies, tokens de sessao do navegador, historico de navegacao ou arquivos pessoais.
