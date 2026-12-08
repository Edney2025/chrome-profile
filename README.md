# Chrome Profile Manager

Sistema desktop profissional em Python 3, PySide6, SQLite e Supabase para gerenciamento de perfis do Google Chrome no Windows 11 64 bits, acompanhado de portal web independente para distribuição, instalação automática, gerador completo de SQL e acompanhamento de validação.

## Arquitetura Independente

- **Aplicativo Desktop:** Python 3.10+, PySide6, psutil, SQLite local (modo offline garantido) e cliente REST Supabase próprio (sem `service_role` no executável).
- **Portal Web:** TanStack Start + React 19 + Tailwind CSS + Supabase REST opcional.
- **Banco de Dados:** Estrutura relacional completa para Supabase com RLS, triggers, índices, funções de verificação e sincronização offline-first via SQLite.

## Execução do Portal Web

```bash
npm install
npm run dev
```

O servidor inicia em `http://0.0.0.0:3000`.
