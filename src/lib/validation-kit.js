// Kit oficial de validacao real para Windows 11 64 bits e Supabase ao vivo.
// Todos os scripts utilizam exclusivamente os 4 estados formais:
//   APROVADO | REPROVADO | NÃO EXECUTADO | BLOQUEADO POR AMBIENTE

import diagWindowsPy from "./validation/01_DIAGNOSTICO_WINDOWS11.py.txt?raw";
import diagSupabasePy from "./validation/02_VALIDAR_SUPABASE.py.txt?raw";

export const DIAG_WINDOWS_PY = diagWindowsPy;
export const DIAG_SUPABASE_PY = diagSupabasePy;

export const RUN_WIN11_BAT = [
  "@echo off",
  "chcp 65001 >nul 2>&1",
  "title Chrome Profile Manager - Validacao Real Windows 11",
  "setlocal",
  "set \"HERE=%~dp0\"",
  "set \"VPY=%LOCALAPPDATA%\\ChromeProfileManager\\.venv\\Scripts\\python.exe\"",
  "if exist \"%VPY%\" (",
  "  echo Usando Python da instalacao: %VPY%",
  "  \"%VPY%\" \"%HERE%01_DIAGNOSTICO_WINDOWS11.py\" --allow-chrome-test --allow-schtasks-test",
  ") else (",
  "  echo .venv nao encontrado em %LOCALAPPDATA%\\ChromeProfileManager. Usando python do PATH...",
  "  python \"%HERE%01_DIAGNOSTICO_WINDOWS11.py\" --allow-chrome-test --allow-schtasks-test",
  ")",
  "echo.",
  "echo Relatorio gerado em: %HERE%saida_validacao\\RELATORIO_VALIDACAO_WINDOWS11.md",
  "pause",
  "",
].join("\r\n");

export const RUN_SUPABASE_BAT = [
  "@echo off",
  "chcp 65001 >nul 2>&1",
  "title Chrome Profile Manager - Validacao Segura Supabase",
  "setlocal",
  "set \"HERE=%~dp0\"",
  "set \"VPY=%LOCALAPPDATA%\\ChromeProfileManager\\.venv\\Scripts\\python.exe\"",
  "if exist \"%VPY%\" (",
  "  \"%VPY%\" \"%HERE%02_VALIDAR_SUPABASE.py\"",
  ") else (",
  "  python \"%HERE%02_VALIDAR_SUPABASE.py\"",
  ")",
  "echo.",
  "echo Relatorio gerado em: %HERE%saida_validacao\\RELATORIO_VALIDACAO_SUPABASE.md",
  "pause",
  "",
].join("\r\n");

export const VALIDATION_README = [
  "KIT DE VALIDACAO REAL — CHROME PROFILE MANAGER v2.0.0 (WINDOWS 11 + SUPABASE)",
  "",
  "PASSO 1: INSTALACAO",
  "  Execute 01_INSTALAR_CHROME_MANAGER.bat (na raiz deste pacote) em um Windows 11 64 bits.",
  "  (Ou execute build.bat se desejar testar a compilacao manual a partir dos fontes.)",
  "",
  "PASSO 2: VALIDACAO AUTOMATICA NO WINDOWS 11",
  "  De dois cliques em: validacao_windows11\\RODAR_VALIDACAO_WINDOWS11.bat",
  "  Ele valida os 16 blocos (instalacao, PySide6, Chrome real, multiplas abas, grupos,",
  "  sites, rotinas, schtasks, psutil RAM/CPU, backup/restore e desinstalacao segura)",
  "  sem alterar seus perfis originais do Google Chrome.",
  "  Saida gerada em: validacao_windows11\\saida_validacao\\RELATORIO_VALIDACAO_WINDOWS11.md",
  "",
  "PASSO 3: VALIDACAO SEGURA DO SUPABASE AO VIVO",
  "  1. No painel do seu projeto Supabase -> SQL Editor, execute CHROME_PROFILE_MANAGER_DATABASE.sql.",
  "  2. De dois cliques em: validacao_windows11\\RODAR_VALIDACAO_SUPABASE.bat",
  "  3. Informe a Project URL e somente a chave publica (anon / publishable).",
  "     NUNCA informe chave service_role ou sb_secret_ (ela sera recusada automaticamente).",
  "  Saida gerada em: validacao_windows11\\saida_validacao\\RELATORIO_VALIDACAO_SUPABASE.md",
  "",
].join("\r\n");

export const VALIDATION_KIT_FILES = [
  {
    id: "diag_win11_py",
    filename: "01_DIAGNOSTICO_WINDOWS11.py",
    zipPath: "validacao_windows11/01_DIAGNOSTICO_WINDOWS11.py",
    title: "Script de Diagnóstico Windows 11 (17 verificações)",
    mime: "text/x-python;charset=utf-8",
    content: DIAG_WINDOWS_PY,
  },
  {
    id: "diag_supa_py",
    filename: "02_VALIDAR_SUPABASE.py",
    zipPath: "validacao_windows11/02_VALIDAR_SUPABASE.py",
    title: "Validador Seguro Supabase (somente chave anon/publishable)",
    mime: "text/x-python;charset=utf-8",
    content: DIAG_SUPABASE_PY,
  },
  {
    id: "run_win11_bat",
    filename: "RODAR_VALIDACAO_WINDOWS11.bat",
    zipPath: "validacao_windows11/RODAR_VALIDACAO_WINDOWS11.bat",
    title: "Atalho 1-clique Diagnóstico Windows 11",
    mime: "text/plain;charset=utf-8",
    content: RUN_WIN11_BAT,
  },
  {
    id: "run_supa_bat",
    filename: "RODAR_VALIDACAO_SUPABASE.bat",
    zipPath: "validacao_windows11/RODAR_VALIDACAO_SUPABASE.bat",
    title: "Atalho 1-clique Validação Supabase",
    mime: "text/plain;charset=utf-8",
    content: RUN_SUPABASE_BAT,
  },
  {
    id: "readme_val",
    filename: "LEIA_ME_VALIDACAO.txt",
    zipPath: "validacao_windows11/LEIA_ME_VALIDACAO.txt",
    title: "Guia Passo a Passo da Validação Final",
    mime: "text/plain;charset=utf-8",
    content: VALIDATION_README,
  },
];
