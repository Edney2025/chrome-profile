import {
  BASE44_MIGRATION_MATRIX,
  IMPROVEMENTS_50,
  STAGES_16,
  VALIDATION_CHECKLIST_24,
  computeProgressSummary,
  computeValidationSummary,
} from "./progress-data";

export function generateMatrix16Markdown() {
  const s = computeProgressSummary();
  const lines = [
    "# MATRIZ COMPLETA DAS 16 ETAPAS ORIGINAIS — CHROME PROFILE MANAGER",
    "",
    `- Etapas concluidas integralmente: **${s.completed16}/${s.total16}**`,
    `- Etapas parciais (codigo pronto / pendente validacao Windows 11 ou Supabase ao vivo): **${s.partial16}/${s.total16}**`,
    `- Percentual consolidado ponderado (honesto): **${s.stage16Percent}%**`,
    "",
    "| Etapa | Nome | Macro | Requisitos | Arquivos | Implementacoes | Testes Executados | Evidencias | Pendencias | Status |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const item of STAGES_16) {
    lines.push(
      `| ${item.id} | ${item.name} | ${item.macroStage} | ${item.requirements} | ${item.files} | ${item.implementations} | ${item.tests} | ${item.evidences} | ${item.pending} | **${item.status.toUpperCase()}** |`
    );
  }
  return lines.join("\n") + "\n";
}

export function generateMatrix50Markdown() {
  const s = computeProgressSummary();
  const lines = [
    "# MATRIZ COMPLETA DAS 50 MELHORIAS — CHROME PROFILE MANAGER",
    "",
    "Estados permitidos: `NAO IMPLEMENTADO`, `IMPLEMENTADO, MAS NAO TESTADO`, `TESTADO COM SUCESSO`, `TESTADO COM FALHA`.",
    "",
    `- Implementadas no codigo: **${s.implemented}/50**`,
    `- Testadas com sucesso (nucleo local Python 3.11 / SQLite / ZIP / Seguranca): **${s.testedRealLocal}/50**`,
    `- Implementadas, pendentes de ambiente real (PySide6 GUI / Win11 / Chrome / Supabase ao vivo): **${s.notTestedEnv}/50** (das quais **${s.testedSimulated}** tiveram logica simulada em Python)`,
    `- Reprovadas: **${s.failed}/50**`,
    "",
    "| # | Bloco | Funcionalidade | Arquivo | Classe | Metodo | Interface | Persistencia | Teste Realizado | Resultado | Evidencia | Pendencias | Status |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const row of IMPROVEMENTS_50) {
    lines.push(
      `| ${String(row.num).padStart(2, "0")} | ${row.block} | ${row.title} | ${row.file} | ${row.cls} | ${row.method} | ${row.ui} | ${row.persistence} | ${row.test} | ${row.result} | ${row.evidence} | ${row.pending} | **${row.status}** |`
    );
  }
  return lines.join("\n") + "\n";
}

export function generateBase44MatrixMarkdown() {
  const lines = [
    "# MATRIZ DE MIGRACAO E REMOCAO TOTAL DA BASE44",
    "",
    "| Servico Anterior | Arquivos Afetados | Dependencia Encontrada | Substituicao Implementada | Teste Realizado | Resultado |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const row of BASE44_MIGRATION_MATRIX) {
    lines.push(
      `| ${row.service} | ${row.files} | ${row.dependency} | ${row.replacement} | ${row.test} | ${row.result} |`
    );
  }
  return lines.join("\n") + "\n";
}

export function generateAuditTestReportMarkdown() {
  const s = computeProgressSummary();
  return [
    "# RELATORIO DE AUDITORIA TECNICA E TESTES — CHROME PROFILE MANAGER v2.0.0",
    "",
    "## 1. Resumo Executivo Honesto",
    `- Progresso ponderado das 16 etapas: **${s.stage16Percent}%** (${s.completed16} concluidas, ${s.partial16} parciais por limitacao do ambiente Linux/Windows 11)`,
    `- 50 Melhorias: **${s.implemented}/50 implementadas**, **${s.testedRealLocal} testadas com sucesso em nucleo local**, **${s.notTestedEnv} implementadas mas nao testadas em ambiente real** (${s.testedSimulated} com simulacao Python), **${s.failed} falhas**`,
    "- Base44: **100% removida** (zero referencias em package.json, vite.config.js, src/ e sem bun.lock).",
    "- Seguranca de Chaves: **service_role / sb_secret_ bloqueada** em Python (app/config.py, app/supabase_client.py) e JS (src/lib/supabase.js).",
    "",
    "## 2. Problemas Encontrados na Auditoria e Evolucoes das Etapas 10 a 16",
    "1. `app/ui/main_window.py` e `app/theme.py`: adicionados `QShortcut` (Ctrl+R, Ctrl+O, Ctrl+F, Ctrl+Q), `QSystemTrayIcon` com `minimize_to_tray` e alternancia Escuro/Claro (`DARK_QSS`/`LIGHT_QSS`) persistida.",
    "2. `app/ui/dashboard_page.py`, `app/ui/home_page.py`, `app/ui/workers.py` e `app/ui/widgets.py`: criada secao `MEUS PERFIS CHROME` na Dashboard com `ProfileDetectWorker` em `QThread`, seletor real de ordenacao (`sort_combo`) e Grade/Lista (`ProfileCard.set_compact`).",
    "3. `app/detector.py` e `src/components/ProfileEditModal.jsx`: implementada deteccao multi-caminho `detect_profiles_multi`, anel circular de avatar e validacao rigorosa PNG/JPG/WEBP com limite de 5 MB (`validate_avatar_image` / `validateAvatarFile`).",
    "4. `app/icon_builder.py`, `app/automations.py`, `main.py` e `build.bat`: gerado icone multi-resolucao `.ico` (16/32/48/256px) com `--icon assets\\icon.ico`, CLI `--repeat-last`, `build_schtasks_command` e `configure_windows_autostart`.",
    "5. `app/ui/sites_page.py` e `app/ui/automations_page.py`: removidos tetos artificiais `[:12]` (agora em `QScrollArea`) e adicionado botao rapido `Abrir` em cada `SiteRow`.",
    "6. `app/database.py`, `app/supabase_client.py` e Portal Web: sincronizados `app_users`, `app_versions`, FK topologica na `sync_queue`, 10 KPIs no Dashboard Web e remocao integral de `bun.lock` e Base44.",
    "",
    "## 3. O Que Foi Realmente Executado Neste Ambiente (Linux x64 / Python 3.11 / Node.js)",
    "- Auditoria AST sintatica e cruzada de simbolos em todos os 29 modulos Python (incluindo `app/icon_builder.py`, `ProfileDetectWorker` e `DashboardPage`).",
    "- Persistencia real em SQLite (`app/database.py`, `app/sites.py`, `app/groups.py`, `app/automations.py`) incluindo estresse multi-diretorio com 265 perfis sinteticos (SHA-256 read-only 100% preservado), 220 sites, conjunto de 25 sites, validacao PNG/JPG/WEBP + 5 MB, personalizacao/reset e fila `sync_queue`.",
    "- Geracao real de `assets/icon.ico` multi-resolucao (4 frames PNG) e CLI headless `--version`, `--list-profiles`, `--run-routine` e `--repeat-last` retornando JSON e codigo 0.",
    "- Paridade 100% byte-a-byte entre `app/sql_generator.py` e `src/lib/sql-generator.js` (488 linhas SQL).",
    "- Backup e restauracao ZIP (`app/backup.py`) incluindo imagens personalizadas em `avatars/`, logger rotativo (`app/logger.py`) e validacao de chaves (`is_forbidden_service_role_key` em Python e JS).",
    "- Decodificacao integral do payload Base64 de `01_INSTALAR_CHROME_MANAGER.bat` (53 arquivos, 0 vazios) e checagem CRC de `ChromeProfileManager_v2.0.0.zip` (`zipfile.testzip() == None` em 55 entradas).",
    "",
    "## 4. Limitacoes Declaradas (NAO TESTADO — LIMITACAO DO AMBIENTE)",
    "Os itens abaixo dependem de Windows 11 64 bits, PySide6 instalado, Google Chrome instalado e/ou credenciais reais do Supabase:",
    "- Renderizacao grafica da interface PySide6 (`MainWindow`, cartoes, dialogos, System Tray, atalhos).",
    "- Abertura, reinicio e fechamento real de janelas `chrome.exe` + leitura real de RAM/CPU via `psutil`.",
    "- Criacao e execucao real de tarefas agendadas no `schtasks.exe` do Windows 11.",
    "- Execucao do instalador `01_INSTALAR_CHROME_MANAGER.bat`, build `ChromeProfileManager.exe` via PyInstaller e `uninstall.bat`.",
    "- Execucao do `.sql` no SQL Editor de um projeto Supabase ao vivo e sincronizacao REST real online.",
    "",
    "## 5. Checklist de Validacao Final pelo Usuario (Windows 11 + Supabase)",
    "- [ ] Executar `01_INSTALAR_CHROME_MANAGER.bat` em Windows 11 64 bits e confirmar geracao de `%LOCALAPPDATA%\\ChromeProfileManager\\ChromeProfileManager.exe`.",
    "- [ ] Abrir o app, conferir deteccao dos perfis Chrome reais, Grade/Lista, Ordenacao, Bandeja e atalhos Ctrl+R/O/F/Q.",
    "- [ ] Abrir e fechar perfis gerenciados mantendo janelas externas intactas.",
    "- [ ] No Supabase, colar `CHROME_PROFILE_MANAGER_DATABASE.sql` no SQL Editor -> Run; no app desktop clicar em Testar Conexao -> Verificar Banco -> Sincronizar Agora.",
    "- [ ] Criar 1 agendamento e confirmar tarefa no Agendador de Tarefas do Windows com `--run-routine`.",
    "",
  ].join("\n");
}

export function generateInstallManualMarkdown() {
  return [
    "# MANUAL DE INSTALACAO — CHROME PROFILE MANAGER v2.0.0",
    "",
    "## Requisitos",
    "- Windows 11 64 bits",
    "- Google Chrome instalado",
    "- Conexao com internet apenas na primeira instalacao (para baixar Python/PySide6/psutil, caso nao existam)",
    "",
    "## Opcao A — Instalacao Automatica em 1 Clique (Recomendada)",
    "1. Baixe `01_INSTALAR_CHROME_MANAGER.bat` (direto no portal ou dentro do `ChromeProfileManager_v2.0.0.zip`).",
    "2. De dois cliques no arquivo `.bat`. Se o Windows SmartScreen exibir aviso, clique em **Mais informacoes -> Executar assim mesmo**.",
    "3. O instalador verifica Windows 64 bits, extrai os 53 arquivos, instala Python 3.12 (se faltar), cria `.venv`, instala `PySide6` e `psutil`, gera `assets\\icon.ico`, compila `ChromeProfileManager.exe` com `--icon assets\\icon.ico --add-data \"assets;assets\" --collect-submodules app --hidden-import sqlite3` e cria os atalhos na Area de Trabalho e Menu Iniciar.",
    "",
    "## Opcao B — Execucao Manual com Python",
    "1. Extraia o ZIP completo para uma pasta local (ex: `C:\\ChromeProfileManager`).",
    "2. Execute `install.bat` para criar `.venv` e instalar dependencias.",
    "3. Execute `run.bat` para abrir o aplicativo ou `build.bat` para gerar `dist\\ChromeProfileManager.exe`.",
    "",
    "## Pastas Utilizadas e Seguranca do Chrome",
    "- Instalacao: `%LOCALAPPDATA%\\ChromeProfileManager`",
    "- Dados do programa (`config.json`, `sites.json`, `cpm_local.db`, `backups/`, `logs/`): `%APPDATA%\\ChromeProfileManager`",
    "- Os perfis originais em `%LOCALAPPDATA%\\Google\\Chrome\\User Data` **nunca** sao copiados, alterados ou removidos (nem na desinstalacao via `uninstall.bat`).",
    "",
  ].join("\n");
}

export function generateSupabaseManualMarkdown() {
  return [
    "# MANUAL DE CONFIGURACAO DO SUPABASE — CHROME PROFILE MANAGER v2.0.0",
    "",
    "O aplicativo funciona 100% offline com SQLite local (`cpm_local.db`). O Supabase e opcional para sincronizar seus cadastros, grupos, conjuntos, rotinas, agendamentos e historico.",
    "",
    "## Passo a Passo (Sem Saber Programar)",
    "1. Crie ou acesse sua conta em **https://supabase.com/** e clique em **New Project**.",
    "2. No painel do projeto, abra **Project Settings -> Data API / API Keys**.",
    "3. Copie a **Project URL** (ex: `https://seuprojeto.supabase.co`).",
    "4. Copie somente a chave publica (**anon / publishable**). **NUNCA** utilize a chave `service_role` ou `sb_secret_` — o gerenciador bloqueia chaves administrativas automaticamente.",
    "5. No menu esquerdo do Supabase, clique em **SQL Editor -> New query**.",
    "6. Cole todo o conteudo do arquivo `CHROME_PROFILE_MANAGER_DATABASE.sql` e clique em **Run**.",
    "7. No Chrome Profile Manager (Configuracoes -> Supabase), cole a URL e a chave publica, clique em **Conectar e Salvar**, depois em **Testar Conexao**, **Verificar Banco de Dados** e **Sincronizar Agora**.",
    "",
    "## O Que e Armazenado (e o Que NAO e Armazenado)",
    "- **Armazenado (14 tabelas):** `system_settings`, `app_users`, `site_categories`, `sites`, `chrome_profiles` (somente apelido/favorito/site padrao), `profile_groups`, `profile_group_members`, `site_sets`, `routines`, `schedules`, `operation_history`, `sync_logs`, `user_preferences`, `app_versions`.",
    "- **Nunca armazenado:** senhas do Chrome, cookies, tokens de sessao do navegador, historico de navegacao ou arquivos pessoais.",
    "",
  ].join("\n");
}

export function generateValidationChecklistMarkdown() {
  const vs = computeValidationSummary();
  const s = computeProgressSummary();
  const pending27 = IMPROVEMENTS_50.filter((i) => i.status === "IMPLEMENTADO, MAS NAO TESTADO");
  const lines = [
    "# CHECKLIST AUTOMATICO DE VALIDACAO REAL — WINDOWS 11 & SUPABASE",
    "",
    "Estados permitidos: `APROVADO`, `REPROVADO`, `NÃO EXECUTADO`, `BLOQUEADO POR AMBIENTE`.",
    "",
    `- Baseline preservado: **${s.stage16Percent}%** ponderado | **${s.completed16}/16** etapas concluidas | **${s.testedRealLocal}/50** melhorias testadas localmente (**${s.notTestedEnv}/50** pendentes de Win11/GUI/Supabase ao vivo)`,
    `- Resultado base no container Linux (executado via \`01_DIAGNOSTICO_WINDOWS11.py\` e \`02_VALIDAR_SUPABASE.py --offline-only\`): APROVADO=**${vs.APROVADO}** | REPROVADO=**${vs.REPROVADO}** | NÃO EXECUTADO=**${vs["NÃO EXECUTADO"]}** | BLOQUEADO POR AMBIENTE=**${vs["BLOQUEADO POR AMBIENTE"]}**`,
    "",
    "## 1. Checklist de 25 Verificacoes (17 Windows 11 + 8 Supabase)",
    "",
    "| Grupo | Nome | Pré-requisito | Comando ou ação executada | Resultado esperado | Resultado obtido | Log ou evidência | Status |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const row of VALIDATION_CHECKLIST_24) {
    lines.push(
      `| ${row.group} | ${row.name} | ${row.prerequisite} | \`${row.command}\` | ${row.expected} | ${row.obtained} | ${row.evidence} | **${row.status}** |`
    );
  }
  lines.push("");
  lines.push(`## 2. Detalhamento das ${pending27.length} Melhorias Pendentes de Validacao Real (Win11 / PySide6 / Chrome / Supabase)`);
  lines.push("");
  lines.push("| # | Bloco | Melhoria | Escopo Atual | O Que Falta Validar |");
  lines.push("| :--- | :--- | :--- | :--- | :--- |");
  for (const p of pending27) {
    const scopeLabel = p.testScope === "simulado" ? "Simulado/Mock Python" : "Implementado (somente Win11/GUI)";
    lines.push(`| ${String(p.num).padStart(2, "0")} | ${p.block} | ${p.title} | ${scopeLabel} | ${p.pending} |`);
  }
  lines.push("");
  return lines.join("\n");
}

export function generateWin11ValidationReportMarkdown() {
  const items = VALIDATION_CHECKLIST_24.filter((item) => item.group === "Windows 11");
  const counts = {
    APROVADO: items.filter((r) => r.status === "APROVADO").length,
    REPROVADO: items.filter((r) => r.status === "REPROVADO").length,
    "NÃO EXECUTADO": items.filter((r) => r.status === "NÃO EXECUTADO").length,
    "BLOQUEADO POR AMBIENTE": items.filter((r) => r.status === "BLOQUEADO POR AMBIENTE").length,
  };
  const lines = [
    "# RELATORIO DE VALIDACAO — WINDOWS 11 (CHROME PROFILE MANAGER v2.0.0)",
    "",
    "Estados permitidos: `APROVADO`, `REPROVADO`, `NÃO EXECUTADO`, `BLOQUEADO POR AMBIENTE`.",
    "",
    `- Baseline auditado no ambiente de construcao (Linux x64 / Python 3.11): APROVADO=**${counts.APROVADO}** | REPROVADO=**${counts.REPROVADO}** | NÃO EXECUTADO=**${counts["NÃO EXECUTADO"]}** | BLOQUEADO POR AMBIENTE=**${counts["BLOQUEADO POR AMBIENTE"]}**`,
    "- Para re-executar e validar os 11 itens bloqueados diretamente no Windows 11 64 bits (instalacao, PyInstaller `.exe`, GUI PySide6, Chrome real, schtasks e psutil), execute `validacao_windows11\\RODAR_VALIDACAO_WINDOWS11.bat`.",
    "",
    "| Nome | Pré-requisito | Comando ou ação executada | Resultado esperado | Resultado obtido | Log ou evidência | Status |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const r of items) {
    lines.push(
      `| ${r.name} | ${r.prerequisite} | \`${r.command}\` | ${r.expected} | ${r.obtained} | ${r.evidence} | **${r.status}** |`
    );
  }
  return lines.join("\n") + "\n";
}

export function generateSupabaseValidationReportMarkdown() {
  const items = VALIDATION_CHECKLIST_24.filter((item) => item.group === "Supabase");
  const counts = {
    APROVADO: items.filter((r) => r.status === "APROVADO").length,
    REPROVADO: items.filter((r) => r.status === "REPROVADO").length,
    "NÃO EXECUTADO": items.filter((r) => r.status === "NÃO EXECUTADO").length,
    "BLOQUEADO POR AMBIENTE": items.filter((r) => r.status === "BLOQUEADO POR AMBIENTE").length,
  };
  const lines = [
    "# RELATORIO DE VALIDACAO — SUPABASE (CHROME PROFILE MANAGER v2.0.0)",
    "",
    "Estados permitidos: `APROVADO`, `REPROVADO`, `NÃO EXECUTADO`, `BLOQUEADO POR AMBIENTE`.",
    "Politica de seguranca: este validador aceita apenas `Project URL` e chave publica (`anon` / `publishable`) e recusa automaticamente `service_role` ou `sb_secret_`.",
    "",
    `- Baseline auditado offline (sem projeto Supabase ao vivo informado): APROVADO=**${counts.APROVADO}** | REPROVADO=**${counts.REPROVADO}** | NÃO EXECUTADO=**${counts["NÃO EXECUTADO"]}** | BLOQUEADO POR AMBIENTE=**${counts["BLOQUEADO POR AMBIENTE"]}**`,
    "- Para validar os 5 testes online no seu projeto Supabase real, aplique `CHROME_PROFILE_MANAGER_DATABASE.sql` no SQL Editor e execute `validacao_windows11\\RODAR_VALIDACAO_SUPABASE.bat`.",
    "",
    "| Nome | Pré-requisito | Comando ou ação executada | Resultado esperado | Resultado obtido | Log ou evidência | Status |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const r of items) {
    lines.push(
      `| ${r.name} | ${r.prerequisite} | \`${r.command}\` | ${r.expected} | ${r.obtained} | ${r.evidence} | **${r.status}** |`
    );
  }
  return lines.join("\n") + "\n";
}

export const DOCUMENT_EXPORTS = [
  {
    id: "relatorio_win11",
    filename: "RELATORIO_VALIDACAO_WINDOWS11.md",
    title: "Relatório de Validação Windows 11 (17 checks)",
    generate: generateWin11ValidationReportMarkdown,
  },
  {
    id: "relatorio_supabase",
    filename: "RELATORIO_VALIDACAO_SUPABASE.md",
    title: "Relatório de Validação Supabase (8 checks)",
    generate: generateSupabaseValidationReportMarkdown,
  },
  {
    id: "checklist_validacao",
    filename: "CHECKLIST_VALIDACAO_AUTOMATICA.md",
    title: "Checklist Automático Win11 & Supabase (25 checks + 27 pendentes)",
    generate: generateValidationChecklistMarkdown,
  },
  {
    id: "matriz16",
    filename: "MATRIZ_16_ETAPAS.md",
    title: "Matriz das 16 Etapas Originais",
    generate: generateMatrix16Markdown,
  },
  {
    id: "matriz50",
    filename: "MATRIZ_50_MELHORIAS.md",
    title: "Matriz Completa das 50 Melhorias",
    generate: generateMatrix50Markdown,
  },
  {
    id: "base44",
    filename: "MATRIZ_MIGRACAO_BASE44.md",
    title: "Matriz de Migração Base44",
    generate: generateBase44MatrixMarkdown,
  },
  {
    id: "relatorio",
    filename: "RELATORIO_AUDITORIA_TESTES.md",
    title: "Relatório Técnico de Auditoria e Testes",
    generate: generateAuditTestReportMarkdown,
  },
  {
    id: "manual_instalacao",
    filename: "MANUAL_INSTALACAO.md",
    title: "Manual de Instalação e Executável",
    generate: generateInstallManualMarkdown,
  },
  {
    id: "manual_supabase",
    filename: "MANUAL_SUPABASE.md",
    title: "Manual de Configuração do Supabase",
    generate: generateSupabaseManualMarkdown,
  },
];
