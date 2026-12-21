# Sistema de Escala de Funcionários — informações do projeto

Sistema web de gerenciamento de escala de funcionários com acessibilidade por
voz como requisito central. Todas as regras de negócio estão no SDD:
`docs/SDD.md`. Não inventar regras de negócio; perguntar ao usuário em caso de
dúvida. Pendências abertas: seção 18 do SDD.

## Fundação técnica

Este projeto reaproveita a base do **SistemaPapelaria**
(`C:\Users\carol\Estudos\SistemaPapelaria\papelaria-sistema`) — implementação
de referência. Ver skill `fundacao-sistema` (`.devin/skills/fundacao-sistema/`).
Copiar/adaptar de lá: `server/src/db.ts`, `erros.ts`, `autenticacao.ts`,
`backup.ts`, `src/services/api.ts`, `fala.ts`, `anuncios.ts`, `tema.ts`,
componentes `ui/`, `ProtecaoRotas`, `LayoutSistema`, configs de build.

## Stack

- React 19 + TypeScript + Vite + **Tailwind CSS v4** (somente Tailwind)
- Express 4 + TypeScript em `server/`, `tsx watch` em dev
- SQLite via **better-sqlite3 v11** — não atualizar para v13 (segfault Node 22.11/Windows)
- zod em toda entrada de API; migrações numeradas, nunca editar já aplicada

## Diferenças do projeto de referência

- **Hospedado na internet** (não só rede local): HTTPS obrigatório, cookies
  Secure, rate limiting em login e ponto.
- **PWA + Web Push** para notificações no celular.
- **Upload de arquivos** (atestados) em `server/data/atestados/`.
- **Geolocalização** registrada nas batidas de ponto (sem bloqueio por raio na v1).

## Comandos

_(a definir na Fase 0 — copiar padrão da papelaria: `dev:all`, `lint`,
`typecheck:server`, `build`)_
