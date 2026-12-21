# Sistema de Escala de Funcionários

Sistema web para gerenciar a escala de trabalho de uma equipe: padrões rotativos
de escala (6x1, 5x2…), ajuste manual com validação das regras trabalhistas,
ponto eletrônico com GPS, solicitações de falta/atestado/férias com fluxo de
aprovação, cobertura automática de buracos e análise de presença,
pontualidade e horas devendo. Acessibilidade por voz em todas as telas.

## Como rodar

```bash
npm install
npm run dev:all        # frontend :5173 + backend :3001
```

Ou dê dois cliques em `iniciar-escala.bat` (faz o backup diário do banco
automaticamente). Acesse http://localhost:5173 — no primeiro uso o sistema
pede a criação do usuário do dono.

- **Massa de demonstração** (30 funcionários, 30 dias de histórico):
  `npx tsx server/scripts/massaDemo.ts`
- **Regenerar os prints deste README** (com o sistema no ar):
  `node scripts/prints.mjs`

## Stack

React 19 + TypeScript + Vite + Tailwind v4 · Express + TypeScript ·
SQLite (better-sqlite3) · PWA com Web Push · autenticação com TOTP
(autenticador no celular) + código de recuperação.

## Branches

`main` (produção, branch padrão) ← `homolog` (homologação) ← `develop` (desenvolvimento).

## Telas

### Entrada e gestão

| Login | Home (gestão) | Escala — visão do dia |
|---|---|---|
| ![Login](docs/prints/01-login.png) | ![Home](docs/prints/02-home.png) | ![Escala](docs/prints/03-escala.png) |

| Funcionários | Turnos | Padrões de escala |
|---|---|---|
| ![Funcionários](docs/prints/04-funcionarios.png) | ![Turnos](docs/prints/05-turnos.png) | ![Padrões](docs/prints/06-padroes.png) |

| Feriados | Aprovações | Ponto da equipe |
|---|---|---|
| ![Feriados](docs/prints/07-feriados.png) | ![Aprovações](docs/prints/08-aprovacoes.png) | ![Ponto da equipe](docs/prints/09-ponto-equipe.png) |

### Análise e configurações

| Análise (lista) | Análise (gráficos) | Notificações |
|---|---|---|
| ![Análise](docs/prints/10-analise.png) | ![Análise gráficos](docs/prints/13-analise-graficos.png) | ![Notificações](docs/prints/11-notificacoes.png) |

| Configurações |
|---|
| ![Configurações](docs/prints/12-configuracoes.png) |

### Visão do funcionário

| Home | Minha escala | Marcar ponto (GPS) |
|---|---|---|
| ![Home funcionário](docs/prints/14-home-funcionario.png) | ![Minha escala](docs/prints/15-minha-escala.png) | ![Marcar ponto](docs/prints/16-marcar-ponto.png) |

| Meu ponto | Solicitações |
|---|---|
| ![Meu ponto](docs/prints/17-meu-ponto.png) | ![Solicitações](docs/prints/18-solicitacoes.png) |
