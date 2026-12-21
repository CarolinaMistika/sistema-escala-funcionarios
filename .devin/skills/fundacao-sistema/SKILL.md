---
name: fundacao-sistema
description: Base técnica do Sistema de Escala de Funcionários — mesma stack, arquitetura, acessibilidade por voz e práticas de verificação validadas no projeto Papelaria Marwan. Usar ao criar estrutura, telas, rotas ou decidir padrões deste projeto
---

Este projeto nasce reaproveitando a fundação do **SistemaPapelaria** (`C:\Users\carol\Estudos\SistemaPapelaria\papelaria-sistema`), sistema de loja acessível já validado em uso real. Aquele repositório é a **implementação de referência**: copie/adapte arquivos de infraestrutura de lá em vez de recriar do zero. O que muda é o domínio (escala de funcionários em vez de vendas/produtos) — a base técnica é a mesma.

## Stack (não trocar sem motivo)

- **Frontend**: React 19 + TypeScript + Vite + **Tailwind CSS v4** (somente Tailwind; sem Bootstrap nem CSS-in-JS) + react-router-dom + lucide-react
- **Backend**: Express 4 + TypeScript em `server/`, rodando com `tsx watch` em dev
- **Banco**: SQLite via `better-sqlite3` **v11** — **não atualizar para v13** (segfault conhecido no Node 22.11/Windows)
- **Validação**: zod em toda entrada de API
- **Scripts npm** (mesmo padrão): `dev` (Vite), `dev:server` (tsx watch), `dev:all` (concurrently), `build` (`tsc -b && vite build`), `lint`, `typecheck:server` (`tsc -p server/tsconfig.json --noEmit`)

## Estrutura do repositório

```
src/            frontend (pages/, components/{ui,acessibilidade}, services/)
server/src/     backend (index.ts, db.ts, erros.ts, autenticacao.ts, backup.ts, rotas/, data/)
docs/SDD.md     requisitos + design técnico — fonte da verdade das regras de negócio
AGENTS.md       comandos e decisões arquiteturais (criar cedo e manter atualizado)
```

Arquivos de infraestrutura para copiar do projeto de referência e adaptar: `server/src/db.ts` (migrações), `erros.ts`, `autenticacao.ts`, `backup.ts`, esqueleto de `index.ts`; `src/services/api.ts`, `fala.ts`, `anuncios.ts`, `formatacao.ts`, `tema.ts`, `useLeituraVoz.ts`; `src/components/ui/` (Button, Input, Select, Card, CabecalhoPagina, CartaoAcao, BotaoOuvir); `ProtecaoRotas.tsx`, `LayoutSistema.tsx`; `eslint.config.js`, `vite.config.ts`, `tsconfig*.json`. Rotas e páginas são novas (domínio escala); use as do papelaria apenas como modelo de estilo.

## Regras de negócio vivem no SDD

Antes de codar domínio, escreva/atualize `docs/SDD.md` com as decisões (modelo: o SDD do papelaria, com seções de decisões confirmadas, entidades, fluxos e pendências). **Não invente regra de negócio** — pergunte ao usuário. Ao mudar comportamento visível ou regra, atualize o SDD junto.

## Backend — padrões fixos

- Uma rota por arquivo em `server/src/rotas/<nome>.ts` exportando `Router`; registrar em `index.ts` com `app.use('/api/<nome>', rotas)`.
- Entrada sempre com `schema.parse(req.body)`; zod e `ErroNegocio` viram resposta padronizada `{codigo, mensagem, detalhes?}` em `erros.ts`. **Mensagens em português simples** — o frontend as fala em voz alta.
- **Login exigido por padrão** em tudo sob `/api`; exceções explícitas numa função `caminhoLivre()`. `exigirAdmin` para rotas administrativas; usuário logado em `req.usuario`.
- Várias escritas → `db.transaction(() => {...})()`.
- **Migrações**: array numerado em `db.ts`; adicionar item novo com próxima versão — **nunca editar migração já aplicada**. Datas `datetime('now', 'localtime')`; buscas `COLLATE NOCASE`; entidades nunca excluídas, só `ativo = 0`.
- Dinheiro e quantidades sempre em **inteiros** (centavos; menor unidade); arredondamento no backend.
- **O backend é a fonte da verdade**: preço, permissão e cálculo nunca vêm do navegador. Converter colunas 0/1 do SQLite em booleanos antes de responder (bug real: `0 && <jsx>` renderizou um `0` na tela).
- Listagens paginadas: `{itens, total, pagina, limite}`.

## Autenticação e segurança (copiar o modelo do papelaria)

- Senha scrypt com sal; sessão em cookie httpOnly de 12 h (só o hash do token vai ao banco).
- 2FA TOTP offline obrigatório: segredo em `totp_pendente` até confirmar código; sessão restrita (`autenticadorPendente`) responde 403 `AUTENTICADOR_PENDENTE` até o vínculo.
- Código de recuperação de uso único mostrado uma vez; usá-lo redefine senha e desliga 2FA.
- 3 erros seguidos → bloqueio de 15 min (tabela `tentativas_login`); admin desbloqueia.
- Banco vazio → fluxo "primeiro usuário" cria o admin.

## Acessibilidade e usabilidade (requisito central)

O público pode incluir pessoas que **não sabem ler**. Padrões obrigatórios em toda tela:

- Toda fala por `falar()` (`src/services/fala.ts`) — cancela a fala anterior, respeita o interruptor global de leitura. Nunca `speechSynthesis` direto.
- Mensagens dinâmicas também por `anunciar()` (região aria-live). Toda ação importante (salvar, erro, mudança de etapa) é falada **e** anunciada.
- `CabecalhoPagina` com botão "Ouvir tela"; `BotaoOuvir` ao lado de textos/itens importantes; interruptor flutuante de leitura sempre no mesmo lugar.
- **Cor do botão = função**, nunca estética: `primario` azul (ação principal), `sucesso` verde (confirmar/finalizar), `aviso` âmbar (atenção sem destruir), `perigo` vermelho (remover/desativar), `secundario` cinza (voltar/cancelar). Sempre `Button variante`, nunca `bg-blue-700` cru. Cores são trocáveis pelo admin recolorindo as escalas Tailwind (`tema.ts`) com validação de contraste 4,5:1 — por isso não use essas cores com outro significado.
- Alvos de toque grandes, `focus-visible:ring-4`, contraste alto.
- Layout de tela interna: `ProtecaoRotas` → `LayoutSistema` (menu lateral); página com `max-w-3xl` + `flex flex-col gap-6`; telas densas de operação em duas colunas (`grid lg:grid-cols-[minmax(0,1fr)_400px]`). Sem "Voltar ao início" (o menu faz isso); sem `min-h-screen` nem fundo próprio na página.
- Dados sempre via `api.*` de `src/services/api.ts` (trata 401 → login); caminho **precisa começar com `/api`** — sem o prefixo a chamada cai no Vite e falha em silêncio (bug real).

## Dev e produção

- Dev: `npm run dev:all` — Vite na 5173 com proxy `/api` → API na 3001 (`PORTA_API` sobrescreve). Servidor em `0.0.0.0` (rede local; **nunca expor à internet**).
- **Produção em uma porta só**: com `dist/index.html` presente, o Express serve o frontend com fallback SPA na mesma porta da API — é o modo do pacote do cliente. Manter esse desenho desde o início.
- HTTPS local com mkcert: `mkcert -install` uma vez por máquina, depois certificado para `localhost 127.0.0.1 ::1 <IP> <nome-do-pc>` em `certs/` (gitignored). Vite usa HTTPS só se `certs/` existir. Certificado é por máquina — nunca copiar o de dev para outra.
- **Backup automático** ao abrir (`server/src/backup.ts`): 1 cópia/dia, mantém 30, detecta OneDrive/Google Drive ou honra env var (`*_BACKUP_DIR`).
- `.gitignore` mínimo: `node_modules/`, `dist/`, `certs/`, `server/data/`, `backups/`, `.env`, `distribuicao/`, `pacote-cache/`.

## Verificação e testes

Antes de qualquer commit (essas etapas podem passar de 10 s; se o shell for para segundo plano, leia a saída com timeout longo):

1. `npx eslint <arquivos alterados>`
2. `npx tsc -b --force` (pega erros do backend também)
3. `npm run typecheck:server`
4. `npm run build`

**Testar a API com segurança** — nunca no banco real:

- Suba instância isolada: `<PREFIXO>_DB=<temp>.db PORTA_API=3002 <PREFIXO>_BACKUP_DIR=<pasta temp> npx tsx server/src/index.ts`. Crie o admin via `POST /api/auth/primeiro-usuario`, confirme o autenticador e use o cookie. Apague os temporários ao final.
- Escreva scripts `.mjs` com `fetch` e rode com `node`; **nunca `curl` com JSON ou `\` no Windows** (o shell corrompe o corpo e produz 500 falso). TOTP pode ser calculado no script (HMAC-SHA1, janela 30 s) a partir da URL `otpauth://`.
- **Conferir visual** em mudança de tela: lint/build não pegam erro de render. Banco real → cópia temporária (`db.backup()`), usuário+sessão de teste na cópia, API isolada + Vite em porta livre, `puppeteer-core` + Chrome (`--ignore-certificate-errors`), screenshots desktop 1366×800 e celular 390×800; abrir os PNGs e olhar. Apagar a pasta temporária (tem cópia do banco real).

## Commit

- Mensagem em português, primeira linha sem acento, descrevendo o **porquê**; corpo curto com o que mudou e o que foi validado.
- Rodapé obrigatório:
  ```
  Generated with [Devin](https://devin.ai)

  Co-Authored-By: Devin <158243242+devin-ai-integration[bot]@users.noreply.github.com>
  ```
- Nunca commitar `certs/`, `server/data/`, `backups/`, `.env`. Avisos "LF will be replaced by CRLF" são normais no Windows. Sem push sem o usuário pedir.

## Entrega ao cliente (quando chegar a hora)

Se o destino for uma loja sem ambiente de dev: pacote zip autossuficiente com `node.exe` portátil **v22** (ABI compatível com better-sqlite3 v11), `npm ci --omit=dev` do lock, tsx/esbuild copiados da máquina de dev (devDep e binário nativo), `dist/` buildado e `instalar.bat` (autoelevado: mkcert + firewall + atalho). O banco nasce limpo na loja; `certs/` e `server/data/` nunca vão no pacote. Modelo completo: `montar-pacote.mjs` e `pacote/` no projeto de referência, skill `empacotar-cliente` lá. Em troca de versão na loja, **preservar `server/data/`**.

## Armadilhas aprendidas — não repetir

- better-sqlite3 v13 → segfault no Node 22.11: travado na v11.
- `0 && <jsx>` vazou `0` na UI vindo de coluna SQLite: converter para boolean no backend.
- Caminho de API sem `/api` falha em silêncio no proxy do Vite.
- `curl` com JSON/caminhos `\` no Git Bash corrompe corpo → usar scripts `.mjs` com `fetch`.
- Chrome `--kiosk` é ignorado se já houver Chrome aberto sem `--user-data-dir` separado.
- Certificado mkcert é por máquina: o de dev não serve na loja (o pacote leva placeholder).
- Para testar autenticação, nunca usar o banco real — instância isolada com env vars.
