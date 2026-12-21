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

- `npm run dev:all` — frontend (Vite, 5173) + backend (Express, 3001) juntos
- `npm run lint` — ESLint
- `npx tsc -b` — typecheck do frontend
- `npm run typecheck:server` — typecheck do backend
- `npm run build` — build de produção (roda tsc -b antes)

Verificação completa antes de commitar: lint + `npx tsc -b` +
`npm run typecheck:server` + build.

## Testes de API

Nunca no banco real. Instância isolada:
`ESCALA_DB=<temp>.db PORTA_API=<porta> ESCALA_BACKUP_DIR=<pasta temp> npx tsx server/src/index.ts`.
Scripts `.mjs` com `fetch` (nunca curl com JSON no Git Bash). TOTP calculável
no script (HMAC-SHA1, 30s) a partir do segredo de
`GET /api/auth/autenticador/preparar`.

## Arquitetura do domínio

- `server/src/motor/regrasTrabalhistas.ts` — validador CLT (44h/sem seg–dom,
  8h/dia + extras, 11h interjornada, nenhuma janela de 7 dias sem folga).
  Bloqueia criação de padrão, ajuste manual e cobertura violadora.
- `server/src/motor/geradorEscala.ts` — materializa `escala_dias` a partir do
  ciclo do padrão + âncora (`funcionario_escalas.data_inicio` = dia 1 do ciclo).
  Nunca sobrescreve linhas existentes; marcadores (feriado/férias) reaplicados
  por `reaplicarMarcadores`. Horizonte: `configuracoes.horizonte_meses` (3).
- `server/src/motor/cobertura.ts` — sugestão de substitutos (folga no dia +
  sem violação CLT; ordena por menos horas previstas) e `atribuirCobertura`.
- **Ciclo do padrão no banco é camelCase** (`{tipo, turnoId}` em `ciclo_json`) —
  o gerador lê camelCase, as colunas do banco seguem snake_case. Cuidado ao mexer.
- Fluxo de ausência: dia `trabalha` → `sem_cobertura` (com `ausencia_tipo`)
  → gestão escolhe substituto → dia do ausente vira `falta`/`atestado`/`ferias`
  e o substituto ganha linha `origem='cobertura'`.
- Ponto: sequência de batidas derivada do turno do dia (4 com intervalo, 2 sem).
  GPS só registrado. Rotina de 15 min alerta ponto não batido (sem falta auto).
- Push: chaves VAPID geradas uma vez em `configuracoes`; `sw.js` trata `push`
  e `notificationclick`; inscrição na tela Notificações.
- Atestados em `server/data/atestados/` (base64 no upload, arquivo no disco).
- Imagem de fundo da tela de entrada: `configuracoes.login_fundo` (data URL);
  GET público, PUT/DELETE só admin; padrão = `public/fundo-login.svg`.

## Dados de teste

`npx tsx server/scripts/massaDemo.ts` — popula 30 funcionários com ~30 dias
de histórico (turnos, padrões 6x1/5x2, escalas projetadas, batidas de ponto,
faltas, solicitações aprovadas/recusadas/pendentes, férias, coberturas e
buracos futuros vivos). Idempotente: não roda se já houver funcionários.
Logins: `<nome>.<sobrenome>` / `senha1234` (ex.: `ana.souza`).
