# SDD — Sistema de Escala de Funcionários

**Versão:** 0.1 — sessão de refinamento inicial  
**Data:** 20/12/2026  
**Tipo de documento:** requisitos + design técnico  
**Status:** decisões estruturais fechadas nesta sessão; pendências de detalhe na seção 18

> Projeto novo reaproveitando a fundação técnica do SistemaPapelaria (stack, autenticação, acessibilidade por voz, padrões de backend). O domínio é escala de funcionários; a base técnica é a mesma.

---

## 1. Objetivo

Este documento define os requisitos e o design técnico de um **sistema web de gerenciamento de escala de funcionários**, com acessibilidade por voz como requisito central (mesmo padrão do projeto de referência — público pode incluir pessoas que não sabem ler).

O sistema cobre:

- configuração de padrões de escala (ciclos rotativos com ajuste manual);
- cadastro de funcionários;
- verificação de regras trabalhistas com **bloqueio** de escala violadora;
- marcação de faltas pelo dono/gerente e registro de faltas/atestados pelo próprio funcionário;
- **recálculo da escala** marcando buracos e sugerindo substitutos;
- página de **marcar ponto** com 4 batidas e GPS;
- análise de presença/faltas por funcionário;
- calendários visuais considerando **feriados** e **férias**;
- notificações de mudança de escala (sino no sistema + push no celular).

---

## 2. Decisões já confirmadas

### 2.1 Tipo de escala — rotativa + ajuste manual

A escala é gerada automaticamente a partir de **padrões de ciclo** (ex.: 6x1, 5x2, 12x36, 5x1, 4x2 ou qualquer sequência configurada). O dono/gerente pode ajustar dias específicos no calendário (trocar turno, folgar, marcar trabalho extra) sem quebrar o ciclo.

Um padrão é uma sequência repetida de dias, cada dia sendo **folga** ou um **turno** (horário de entrada, intervalo e saída). O ciclo tem um dia-âncora por funcionário (quando o ciclo começou), permitindo ciclos diferentes com folgas em dias diferentes.

### 2.2 Hospedagem — na internet

Diferente da papelaria (rede local), este sistema fica **acessível na internet com HTTPS e domínio próprio**: o funcionário precisa acessar de casa para ver a escala, pedir falta e enviar atestado. Consequências:

- HTTPS obrigatório em produção (também exigido para GPS e notificações push funcionarem);
- a autenticação forte da papelaria (senha scrypt + 2FA TOTP obrigatório + bloqueio por tentativas) é **ainda mais crítica** — manter;
- proteção adicional contra abuso: rate limiting nas rotas de login e ponto (a definir na implementação);
- SQLite continua como banco (mesma máquina do servidor); backup diário automático com destino fora do servidor (a definir na implantação — ex.: pasta sincronizada, envio para storage externo ou download periódico).

### 2.3 Papéis — dono, gerente e funcionário

| Papel | Permissões |
|---|---|
| **Dono (admin)** | Tudo: usuários, funcionários, padrões, escala, aprovações, feriados, configurações, relatórios. |
| **Gerente** | Monta escala, cadastra funcionários, aprova faltas/atestados/férias, marca falta, vê relatórios. Não gerencia usuários nem configurações do sistema. |
| **Funcionário** | Vê a própria escala em calendário **e quem trabalha no mesmo dia/setor** (visão do dia, para combinar cobertura), bate ponto com GPS, pede falta, envia atestado, solicita férias, recebe notificações. Não vê histórico, ponto ou dados pessoais de colegas. |

Todo usuário funcionário está vinculado a um cadastro de funcionário (`usuario.funcionario_id`). O mesmo login serve para ponto e solicitações.

### 2.4 Ponto — 4 batidas com GPS registrado

Ponto completo por dia trabalhado: **entrada, saída para almoço, retorno do almoço, saída**. **Turnos sem intervalo existem** (meio período) — nesses dias o ponto pede só **entrada e saída** (a sequência de batidas vem do turno escalado). Cada batida grava data/hora do servidor e coordenadas GPS do navegador (latitude, longitude, precisão).

Decisões confirmadas:

- a localização é **somente registrada** para conferência — o sistema **não** bloqueia batida fora da empresa nesta versão. Endereço/raio da empresa fica como evolução futura;
- **não há falta automática**: quem não bate o ponto de entrada gera **alerta ao dono/gerente** ("X não bateu ponto hoje"), e a falta é marcada manualmente;
- **atraso e horas devendo medidos na análise** (decisão revista): a batida registra a hora real e a análise calcula minutos de atraso na entrada vs. o turno (tolerância de 5 min para contar como "dia atrasado"), horas devendo (falta injustificada desconta a jornada do dia; dia com par entrada+saída compara trabalhado vs. previsto) e saldo extra, além de gráficos e frequência dia a dia por funcionário.

### 2.5 Recálculo — marca buraco e sugere substituto

Quando uma falta, atestado ou férias aprovada tira um funcionário de um dia escalado:

1. o dia vira **"sem cobertura"** (destaque visual no calendário);
2. o sistema **sugere substitutos**: funcionários disponíveis naquele dia cuja cobertura não viole as regras trabalhistas (ver 2.6);
3. dono/gerente escolhe o substituto (ou deixa sem cobertura);
4. a mudança gera notificações (2.9).

O sistema **não** reatribui sozinho — sempre passa pela escolha humana.

### 2.6 Regras trabalhistas — bloquear

A escala que viola regra **não pode ser salva** (nem na geração automática, nem no ajuste manual, nem na atribuição de cobertura). Regras confirmadas (todas selecionadas):

- **44h semanais / 8h por dia** — limite de carga horária;
- **11h de descanso entre jornadas** — entre o fim de um turno e o início do próximo;
- **1 folga semanal (DSR)** — descanso semanal remunerado; configuração de preferência por domingo com rodízio (detalhe em pendência 18.2);
- **Limite de horas extras** — máximo 2h extras por dia; o sistema alerta e impede ultrapassar.

A sugestão de substitutos (2.5) só lista quem pode cobrir **sem violar** essas regras.

### 2.7 Aprovações — falta e atestado precisam de aprovação

- **Solicitação de falta** (funcionário avisa que vai faltar): fica **pendente**; só mexe na escala depois de aprovada por dono/gerente.
- **Atestado** (funcionário envia foto/PDF do documento): também fica **pendente**; aprovado, justifica a(s) falta(s) do período e dispara o recálculo.
- **Falta administrativa** (dono/gerente marca direto): entra em vigor imediatamente, sem aprovação.
- **Férias**: dois modos (2.8).

Recusas exigem motivo curto e notificam o funcionário.

### 2.8 Férias — lançamento direto + solicitação

- Dono/gerente **lança férias direto** no cadastro do funcionário (período com início e fim);
- funcionário também pode **solicitar férias** com datas — vira aprovação pendente;
- férias vigentes (lançadas ou aprovadas) removem o funcionário da escala no período e disparam o recálculo dos dias afetados.

### 2.9 Notificações — sino + push

- **Sino dentro do sistema**: central de notificações no topo do layout, com badge de não lidas, para todos os papéis.
- **Push no celular**: Web Push via PWA (service worker + VAPID), para mudança de escala do próprio funcionário e alertas ao dono/gerente ("escala mudou", "falta pendente de aprovação").

Eventos que notificam:

| Evento | Quem recebe |
|---|---|
| Escala do dia/semana mudou | Funcionário afetado |
| Falta/atestado aprovado ou recusado | Funcionário solicitante |
| Nova solicitação pendente (falta, atestado, férias) | Dono e gerentes |
| Dia ficou sem cobertura | Dono e gerentes |
| Cobertura atribuída | Substituto + dono/gerente |

### 2.10 Feriados — configurável por feriado

Cada feriado pode ser marcado como **"fecha"** (a escala pula o dia — ninguém trabalha) ou **"trabalha"** (dia normal, com marcação visual no calendário). Carga inicial: feriados nacionais; estaduais/municipais cadastráveis. Ano novo: feriados cadastrados por data, com opção de repetir todo ano.

### 2.11 Análise de presença

Tela de análise com ranking de funcionários: **% de presença, total de faltas (justificadas/injustificadas), atestados, dias sem bater ponto**, filtrado por período. Atrasos não são medidos na v1. Visual pensado para leitura rápida: cores, barras e calendário por funcionário.

### 2.12 Acessibilidade e stack

Mesma fundação da papelaria: React 19 + TS + Vite + Tailwind v4 + Express + SQLite (better-sqlite3 v11), autenticação com 2FA TOTP, leitura em voz alta em toda tela, cores por função de botão, migrações numeradas, zod na entrada, backend como fonte da verdade. Acessibilidade por voz se mantém como requisito central em **todas** as telas, inclusive as do funcionário.

---

## 3. Estado atual do projeto

Repositório novo (`SistemaEscalaFuncionarios/`), ainda sem código. A fundação técnica será copiada/adaptada de `SistemaPapelaria/papelaria-sistema` conforme a skill `fundacao-sistema`: `db.ts`, `erros.ts`, `autenticacao.ts`, `backup.ts`, esqueleto de `index.ts`, `api.ts`, `fala.ts`, `anuncios.ts`, `tema.ts`, componentes `ui/`, `ProtecaoRotas`, `LayoutSistema`, configs. Rotas e páginas são novas (domínio escala).

Diferenças arquiteturais em relação à papelaria: deploy na internet (não localhost), PWA + Web Push, upload de arquivo (atestados), geolocalização.

---

## 4. Usuários e princípios de uso

### 4.1 Usuários

- **Dono/gerente**: operam no computador ou celular; montam escala, aprovam solicitações, acompanham análise.
- **Funcionário**: usa principalmente o **celular** — telas de ponto, própria escala e solicitações devem ser ótimas em telas pequenas (mobile-first para o papel funcionário).

### 4.2 Princípios de interação

Os mesmos da papelaria: nada essencial só em texto silencioso; "Ouvir tela" em toda página; feedback falado de ações e erros; linguagem simples; confirmação falada em ações destrutivas; cor de botão = função; alvos de toque grandes; `focus-visible`.

Acrescenta-se:

- Calendários são a peça visual central — cores consistentes por turno/status, sempre com legenda falável;
- Notificações novas anunciadas pela região aria-live;
- Telas do funcionário otimizadas para fluxo de poucos toques (bater ponto ≤ 2 toques).

---

## 5. Requisitos funcionais

### 5.1 Autenticação e usuários

| ID | Requisito |
|---|---|
| RFU-01 | Mesmo modelo da papelaria: senha scrypt, sessão cookie httpOnly 12h, 2FA TOTP obrigatório, código de recuperação de uso único, bloqueio 15 min após 3 erros, fluxo "primeiro usuário" com banco vazio. |
| RFU-02 | Papéis `admin` (dono), `gerente` e `funcionario`; `exigirAdmin`/`exigirGerente` (admin+gerente) nas rotas. |
| RFU-03 | Usuário do papel funcionário vinculado a um cadastro de funcionário; ele só acessa os próprios dados. |
| RFU-04 | Rate limiting em `/api/auth/*` e `/api/ponto` (sistema exposto na internet). |

### 5.2 Funcionários

| ID | Requisito |
|---|---|
| RFF-01 | Cadastrar funcionário: nome, cargo/função, data de admissão, padrão de escala vinculado + dia-âncora do ciclo, telefone, usuário de acesso (opcional). |
| RFF-02 | Editar e **desativar** (nunca excluir) funcionário. |
| RFF-03 | Trocar padrão de escala com data de vigência (não reescreve o passado). |
| RFF-04 | Lançar férias do funcionário (período) — admin/gerente. |
| RFF-05 | Foto do funcionário (opcional, mesmo fluxo da papelaria — ajuda visual). Pendência 18.6. |

### 5.3 Padrões e turnos

| ID | Requisito |
|---|---|
| RFP-01 | Cadastrar **turnos**: nome, hora de entrada, início/fim do intervalo, hora de saída, cor para o calendário. |
| RFP-02 | Cadastrar **padrões**: nome e sequência do ciclo — cada posição é "folga" ou um turno. Ex.: 6x1 = [turno, turno, turno, turno, turno, turno, folga]. |
| RFP-03 | Editar padrão não altera escalas já geradas/passadas; vale para dias futuros (regerar projeção). |
| RFP-04 | Validar o padrão contra as regras trabalhistas **na criação** (ex.: sequência que nunca dá folga semanal não pode ser salva). |

### 5.4 Geração e ajuste da escala

| ID | Requisito |
|---|---|
| RFE-01 | Gerar projeção da escala por funcionário a partir do padrão + âncora, horizonte configurável (padrão sugerido: 3 meses à frente, renovado por rotina diária). |
| RFE-02 | Calendário mensal por funcionário e **visão geral** (todos os funcionários do dia); cores por turno, folga, feriado, férias, falta, sem cobertura. |
| RFE-03 | Ajuste manual de um dia: trocar turno, transformar trabalho em folga e vice-versa — sempre validando as regras (bloqueio). |
| RFE-04 | Feriado "fecha" zera a escala do dia; "trabalha" mantém com marcação. |
| RFE-05 | Toda mudança de escala registra origem (`padrao`, `manual`, `cobertura`, `falta`, `atestado`, `ferias`, `feriado`) e gera notificações. |

### 5.5 Regras trabalhistas

| ID | Requisito |
|---|---|
| RFT-01 | Bloquear carga acima de 44h/semana e 8h/dia (valores configuráveis por funcionário — jornada menor contratual existe). |
| RFT-02 | Bloquear início de turno com menos de 11h desde o fim do turno anterior. |
| RFT-03 | Bloquear semana sem folga; preferência DSR aos domingos com rodízio configurável. |
| RFT-04 | Bloquear dia com mais de 2h extras; hora extra = tempo além do turno padrão do dia. |
| RFT-05 | Mensagens de violação em português simples e faladas ("Esse turno dá menos de 11 horas de descanso"). |

### 5.6 Faltas, atestados e cobertura

| ID | Requisito |
|---|---|
| RFL-01 | Dono/gerente marca falta direto no calendário (justificada ou não, com motivo opcional). |
| RFL-02 | Funcionário registra aviso de falta (data/período + motivo) → pendente de aprovação. |
| RFL-03 | Funcionário envia atestado (foto ou PDF, período coberto) → pendente de aprovação; arquivo em `server/data/atestados/`. |
| RFL-04 | Aprovação de falta/atestado transforma os dias escalados afetados em "sem cobertura" e dispara sugestão de substitutos. |
| RFL-05 | Sugestão de substitutos: funcionários sem escala/conflito no dia cuja alocação não viole as regras; ordenar por quem tem menos horas na semana (pendência 18.1: critério final). |
| RFL-06 | Dono/gerente atribui cobertura → o dia sai de "sem cobertura", o substituto ganha o turno e é notificado. |
| RFL-07 | Falta **não** aprovada não mexe na escala; recusa notifica com motivo. |

### 5.7 Ponto

| ID | Requisito |
|---|---|
| RFO-01 | Tela "Marcar ponto" com a próxima batida esperada em destaque. Turno com intervalo: entrada → saída almoço → retorno → saída; turno sem intervalo: entrada → saída. |
| RFO-02 | Cada batida grava timestamp do servidor + GPS (lat, lng, precisão) do navegador; sem GPS disponível, batida registrada com `local = null` e aviso falado. |
| RFO-03 | Funcionário bate o próprio ponto; dono/gerente pode registrar/corrigir batida de qualquer funcionário (origem registrada). |
| RFO-04 | Atalhos na tela de ponto: "Vou faltar" (abre aviso de falta) e "Enviar atestado". |
| RFO-05 | Consulta do próprio histórico de ponto pelo funcionário; espelho do dia. |
| RFO-06 | Sem batida de entrada → alerta ao dono/gerente (sino/push); falta é sempre marcada manualmente. |

### 5.8 Férias e feriados

| ID | Requisito |
|---|---|
| RFFe-01 | Cadastro de feriados: data, nome, "fecha"/"trabalha", repetir anualmente. Carga inicial com feriados nacionais. |
| RFFe-02 | Férias lançadas/aprovadas removem o funcionário da escala no período e disparam recálculo (buracos + sugestões). |
| RFFe-03 | Calendário exibe feriados e períodos de férias com cores próprias. |

### 5.9 Análise de presença

| ID | Requisito |
|---|---|
| RFA-01 | Ranking de presença: % dias presentes, faltas justificadas, injustificadas, atestados, dias sem batida — por período filtrável (semana, mês, trimestre, customizado). |
| RFA-02 | Visão por funcionário: calendário com cada dia marcado (presente, falta, atestado, folga, férias, feriado). |
| RFA-03 | Alerta de funcionários com faltas recorrentes no ranking (ex.: selo "atenção"). |

### 5.10 Notificações

| ID | Requisito |
|---|---|
| RFN-01 | Central no layout (sino + badge) listando notificações do usuário, mais novas primeiro; marcar como lida. |
| RFN-02 | Push via PWA para os eventos da tabela 2.9, com opt-in por dispositivo. |
| RFN-03 | Painel do dono/gerente com resumo: pendências de aprovação e dias sem cobertura. |

---

## 6. Requisitos não funcionais

- **Acessibilidade**: idêntica à papelaria (fala, anúncios, cores por função, contraste 4,5:1, toque grande).
- **Disponível na internet**: HTTPS; segredos de sessão/push fora do código; cookies `Secure`/`SameSite` em produção.
- **Integridade**: transações SQLite em escritas múltiplas; entidades nunca excluídas (`ativo = 0`); timestamps do servidor, não do cliente.
- **Arquivos**: atestados em `server/data/atestados/` (fora do git), servidos por rota autenticada.
- **Manutenibilidade**: regras trabalhistas isoladas em módulo único (`regrasTrabalhistas.ts`) para validar geração, ajuste e cobertura pelo mesmo código.
- **Testabilidade**: gerador de escala e validador de regras como funções puras testáveis com banco temporário.

---

## 7. Arquitetura proposta

### 7.1 Visão geral

```
Navegador (PWA)
  ├─ React + Tailwind + fala/anuncios
  ├─ service worker (push + cache básico)
  └─ fetch /api/*
        │
        ▼
  Express (HTTPS atrás de proxy/reverse ou direto)
  ├─ autenticação (sessão + TOTP) — copiada da papelaria
  ├─ rotas/ por domínio (zod + ErroNegocio)
  ├─ motor/ gerador de escala + validador CLT + sugestão de cobertura
  ├─ web-push (VAPID) + tabela notificacoes
  └─ better-sqlite3 v11 (mesmas regras de migração)
```

Deploy: servidor único com domínio + HTTPS (ex.: VPS com Caddy/Nginx ou Node direto). SQLite local ao servidor.

### 7.2 Organização de pastas

```
src/            frontend
  pages/        telas por papel (escala/, ponto/, admin/)
  components/ui + components/calendario/
  services/     api.ts, fala.ts, anuncios.ts, tema.ts, push.ts
server/src/
  index.ts, db.ts, erros.ts, autenticacao.ts, backup.ts
  motor/        geradorEscala.ts, regrasTrabalhistas.ts, cobertura.ts
  rotas/        funcionarios, padroes, escala, ponto, solicitacoes, ferias, feriados, notificacoes, relatorios, configuracoes, usuarios
  data/         banco + atestados/ + fotos/ (gitignored)
docs/SDD.md     este documento
```

---

## 8. Design de acessibilidade por voz

Mesmos serviços (`falar()`, `anunciar()`, `BotaoOuvir`, `CabecalhoPagina`, interruptor flutuante). Adições do domínio:

- Botões de batida de ponto falam o que será registrado ("Registrar saída para o almoço, 12h05, tocar para confirmar");
- Calendário: cada dia falável ("15 de janeiro, turno manhã, 8h às 17h") e resumo do mês falado;
- Notificações novas anunciadas na aria-live;
- Cores de status no calendário sempre acompanhadas de legenda textual + ícone (nunca só cor).

---

## 9. Modelo de dados proposto

> Nomes e campos sujeitos a ajuste na implementação; regra: tudo `ativo`, timestamps do servidor.

### 9.1 `usuarios` (copiada da papelaria + papel `gerente`)
`id, nome, usuario, senha_hash, papel ('admin'|'gerente'|'funcionario'), funcionario_id NULL, totp_segredo, totp_pendente, codigo_recuperacao_hash, bloqueado_ate, ativo, criado_em`

### 9.2 `funcionarios`
`id, nome, cargo, telefone, foto NULL, data_admissao, jornada_semanal_min (padrão 2640 = 44h), jornada_diaria_min (padrão 480), usuario_id NULL, ativo, criado_em`

### 9.3 `turnos` (templates de horário)
`id, nome, entrada ('08:00'), intervalo_inicio NULL, intervalo_fim NULL, saida ('17:00'), cor, ativo`

### 9.4 `padroes_escala`
`id, nome, ciclo_json ([{'tipo':'turno','turno_id'}|{'tipo':'folga'}, ...]), ativo, criado_em`

### 9.5 `funcionario_escalas` (vínculo padrão ↔ funcionário)
`id, funcionario_id, padrao_id, data_inicio (âncora do ciclo), data_fim NULL, ativo` — troca de padrão = fechar vigência e abrir outra.

### 9.6 `escala_dias` (a escala efetiva, dia a dia)
`id, funcionario_id, data, turno_id NULL (NULL+trabalha=0 → folga), status ('trabalha'|'folga'|'ferias'|'feriado'|'falta'|'atestado'|'sem_cobertura'), origem ('padrao'|'manual'|'cobertura'), cobre_funcionario_id NULL, atualizado_em`
Único por (funcionario_id, data). **Esta é a tabela que o calendário lê.**

### 9.7 `pontos`
`id, funcionario_id, tipo ('entrada'|'saida_almoco'|'retorno_almoco'|'saida'), batido_em (servidor), lat NULL, lng NULL, precisao_m NULL, origem ('proprio'|'admin'), registrado_por NULL, criado_em`

### 9.8 `solicitacoes` (faltas avisadas, atestados, férias pedidas)
`id, funcionario_id, tipo ('falta'|'atestado'|'ferias'), data_inicio, data_fim, motivo NULL, arquivo NULL, status ('pendente'|'aprovada'|'recusada'), respondido_por NULL, respondido_em NULL, resposta_motivo NULL, criado_em`

### 9.9 `faltas` (falta administrativa marcada por dono/gerente)
`id, funcionario_id, data, justificada, motivo NULL, marcado_por, criado_em`

### 9.10 `ferias`
`id, funcionario_id, data_inicio, data_fim, origem ('admin'|'solicitacao'), solicitacao_id NULL, criado_em`

### 9.11 `feriados`
`id, data, nome, fecha (0/1), anual (0/1), ativo`

### 9.12 `notificacoes`
`id, usuario_id, tipo, titulo, texto, dados_json NULL, lida (0/1), criado_em`

### 9.13 `push_inscricoes`
`id, usuario_id, endpoint, chaves_json, criado_em`

### 9.14 `configuracoes`
`chave, valor` — tema de cores, nome/endereço da empresa, horizonte de projeção, chaves VAPID, etc.

### 9.15 `audit_log` (opcional v1)
`id, usuario_id, acao, entidade, entidade_id, detalhes_json, criado_em` — útil para ponto (quem corrigiu o quê). Pendência 18.7.

---

## 10. API proposta (esboço)

```
POST /api/auth/*            — copiado da papelaria
GET/POST/PUT /api/funcionarios          (+ /:id/foto, /:id/ferias, /:id/padrao)
GET/POST/PUT /api/turnos, /api/padroes
GET  /api/escala?mes=&funcionario=      — calendário
PUT  /api/escala/dia                    — ajuste manual (validado)
GET  /api/escala/cobertura?sugestoes=   — substitutos para um dia sem cobertura
POST /api/escala/cobertura              — atribuir substituto
POST /api/ponto/batida                  — próxima batida + GPS
GET  /api/ponto/meu?mes=                — espelho do funcionário
GET/POST /api/ponto/admin               — consulta/correção por gerente
GET/POST /api/solicitacoes              — criar (falta/atestado/férias) + upload
POST /api/solicitacoes/:id/aprovar|recusar
GET/POST /api/feriados
POST /api/faltas                        — falta administrativa
GET  /api/notificacoes, POST /:id/lida
POST /api/push/inscrever|remover
GET  /api/relatorios/presenca?de=&ate=
GET/PUT /api/configuracoes
```

Erros: `{codigo, mensagem, detalhes}` — violações CLT com `codigo: 'REGRA_TRABALHISTA'` + lista de violações.

---

## 11. Fluxos principais

### 11.1 Configurar padrão de escala
Admin cria turnos → cria padrão montando a sequência do ciclo (ex.: 6 trabalho + 1 folga) → sistema valida contra regras → salva → vincula a funcionários com data de início.

### 11.2 Gerar/ver escala
Sistema projeta `escala_dias` por funcionário pelo ciclo. Calendário mensal mostra cores: turno, folga, feriado, férias, falta, sem cobertura. Ajuste manual em um dia passa pelo validador antes de salvar.

### 11.3 Funcionário bate ponto
Abre "Marcar ponto" → vê próxima batida esperada e o turno de hoje → toca no botão grande → navegador pede GPS → grava batida com coordenadas → confirmação falada.

### 11.4 Aviso de falta / atestado
Funcionário → "Vou faltar" ou "Enviar atestado" → datas + motivo (+ arquivo) → fica pendente → dono/gerente vê no painel e aprova/recusa → aprovado: dias vão para `sem_cobertura`, sistema sugere substitutos, dono atribui → substituto e interessados notificados (sino + push).

### 11.5 Férias
Admin lança período OU funcionário solicita → aprovado/lançado: escala do período vira `ferias`, recalcula cobertura dos dias afetados.

### 11.6 Análise
Gerente abre Análise → ranking por período → toca num funcionário → calendário de presença/faltas daquele período.

---

## 12. Design de navegação proposto

**Dono/gerente** (menu lateral): Painel · Escala (calendário geral) · Funcionários · Padrões de escala · Aprovações · Faltas · Feriados · Ponto (consulta/correção) · Análise · Configurações (inclui Cores, Usuários, Empresa).

**Funcionário** (menu simplificado, mobile-first): Início (resumo: próximo turno, ponto de hoje) · Marcar ponto · Minha escala · Pedir falta / atestado · Pedir férias · Meu ponto (histórico) · Notificações.

Sino de notificações + interruptor de voz sempre no topo.

---

## 13. Estratégia de testes

- Motor de escala e regras CLT testados com banco temporário: casos de 6x1, 12x36, violação de 11h, semana sem folga, 44h, cobertura que criaria violação (deve não sugerir).
- API em instância isolada com `_DB` temp (mesmo procedimento seguro da papelaria; scripts `.mjs`, nunca curl com JSON no Windows).
- Conferência visual com screenshots desktop + celular (fluxo do funcionário é mobile-first).
- Push: teste manual com PWA instalado no celular.

## 14. Plano por fases

- **Fase 0** — fundação: copiar infra da papelaria, auth + 2FA, layout, fala, tema; AGENTS.md.
- **Fase 1** — cadastros: turnos, padrões, funcionários, vínculo padrão+âncora.
- **Fase 2** — motor: gerador de projeção, validador CLT, calendário geral + individual.
- **Fase 3** — ponto (4 batidas + GPS) + espelho.
- **Fase 4** — solicitações (falta/atestado/férias) + aprovações + recálculo com sugestão de cobertura.
- **Fase 5** — feriados e férias no calendário + notificações (sino).
- **Fase 6** — análise de presença + PWA/push + deploy internet.
- **Fase 7** — polimento, testes, dados de demonstração, documentação de deploy/backup.

## 15. Critérios de aceite da v1

- Dono configura padrão 6x1, vincula funcionário, escala do mês aparece correta no calendário.
- Ajuste que violaria regra CLT é bloqueado com mensagem clara e falada.
- Funcionário bate 4 pontos no celular com GPS registrado.
- Falta aprovada marca "sem cobertura", sugere substituto válido, notifica todos.
- Ranking de presença por período confere com os pontos/faltas registrados.
- Push chega no celular do funcionário quando a escala dele muda.

## 16. Validações pendentes de implantação

- Escolher hospedagem (VPS/serviço) e domínio; estratégia HTTPS.
- Destino do backup fora do servidor.
- Teste real de GPS e push nos celulares dos funcionários.

## 17. Riscos técnicos

| Risco | Mitigação |
|---|---|
| Exposto na internet (diferente da papelaria) | Auth forte já existente + rate limit + HTTPS + cookies Secure |
| GPS negado/indisponível no navegador | Batida sem local + aviso (decisão 2.4 permite) |
| Push exige PWA/service worker | Fallback: sino in-app sempre funciona |
| Complexidade do validador CLT | Módulo puro isolado + testes dedicados antes das telas |
| Ciclo de padrão + ajustes manuais divergirem | `escala_dias` é a verdade materializada; padrão só projeta |

## 18. Pendências de decisão (perguntar antes de codar)

Decisões provisórias já aplicadas no código (revisar com o usuário):

1. **Ordem dos substitutos sugeridos**: ~~aberto~~ → **decisão provisória**: ordenado por quem tem menos horas previstas nas 2 semanas ao redor do dia (`cobertura.ts`).
2. **DSR**: ~~aberto~~ → **revisado**: duas regras bloqueantes — (a) nenhuma janela de 7 dias corridos sem folga e (b) **folga dominical**: nenhuma sequência de 3 domingos seguidos de trabalho (Lei 10.101/2000, art. 6º, parágrafo único — comércio; Súmula 146 do TST). O padrão de escala ganhou o campo `domingo_folga_n` (a cada quantos domingos a folga cai no domingo, máx. 3); o gerador força folga nesses domingos e o validador barra violação também em ajuste manual e cobertura.
3. **GPS**: evoluir para raio obrigatório depois? (por enquanto só registra) — segue aberto, evolução futura.
4. **Foto do funcionário**: ~~aberto~~ → **decisão provisória**: coluna `foto` existe no banco e `fotoUrl` na API, mas upload não está na v1.
5. **Auditoria**: ~~aberto~~ → **decisão provisória**: fora da v1; a origem (`padrao`/`manual`/`cobertura`) e `registrado_por`/`marcado_por`/`respondido_por` já cobrem o essencial.
6. **Quantidade prevista** de funcionários — segue aberto (consultar usuário).
7. **Hora extra pré-autorizada**: ~~aberto~~ → **decisão provisória**: teto de extras é por funcionário (`extras_diarios_max_min`, padrão 2h) — o dono "excepciona" aumentando o teto do funcionário, sem exceção pontual por dia.

## 19. Próximos passos

1. Revisar este SDD e responder as pendências da seção 18.
2. Fase 0: levantar a fundação técnica a partir do papelaria-sistema.
3. Implementar motor de escala + regras CLT com testes antes das telas.
