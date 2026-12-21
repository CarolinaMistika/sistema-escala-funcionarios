import { Router } from 'express';
import type { Request } from 'express';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente, exigirLogin, type UsuarioSessao } from '../autenticacao.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import { formatarData, somarDias } from '../motor/regrasTrabalhistas.js';
import { notificar, notificarGestao, usuarioDoFuncionario } from '../notificacoes.js';

/**
 * Solicitações do funcionário (SDD 2.7/2.8): aviso de falta, envio de
 * atestado (foto/PDF) e pedido de férias. Tudo fica PENDENTE até o
 * dono/gerente aprovar — só então a escala é recalculada.
 */
export const rotasSolicitacoes = Router();

const diretorioServidor = path.dirname(fileURLToPath(import.meta.url));
export const PASTA_ATESTADOS = path.resolve(diretorioServidor, '..', 'data', 'atestados');
mkdirSync(PASTA_ATESTADOS, { recursive: true });

const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.');

const esquemaSolicitacao = z
  .object({
    tipo: z.enum(['falta', 'atestado', 'ferias']),
    dataInicio: dataSchema,
    dataFim: dataSchema,
    motivo: z.string().trim().max(500).optional(),
    arquivo: z
      .object({
        nome: z.string().min(1).max(120),
        tipoMime: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
        base64: z.string().min(1).max(7_000_000), // ~5 MB em base64
      })
      .optional(),
  })
  .refine((d) => d.dataFim >= d.dataInicio, { message: 'O fim não pode ser antes do início.', path: ['dataFim'] })
  .refine((d) => d.tipo !== 'atestado' || !!d.arquivo, { message: 'Envie a foto ou o PDF do atestado.', path: ['arquivo'] });

interface SolicitacaoLinha {
  id: number;
  funcionario_id: number;
  tipo: 'falta' | 'atestado' | 'ferias';
  data_inicio: string;
  data_fim: string;
  motivo: string | null;
  arquivo: string | null;
  status: 'pendente' | 'aprovada' | 'recusada';
  respondido_por: number | null;
  respondido_em: string | null;
  resposta_motivo: string | null;
  criado_em: string;
  funcionario_nome?: string;
}

const ROTULO_TIPO = { falta: 'aviso de falta', atestado: 'atestado', ferias: 'pedido de férias' } as const;

function apresentar(s: SolicitacaoLinha) {
  return {
    id: s.id,
    funcionarioId: s.funcionario_id,
    funcionarioNome: s.funcionario_nome,
    tipo: s.tipo,
    tipoRotulo: ROTULO_TIPO[s.tipo],
    dataInicio: s.data_inicio,
    dataFim: s.data_fim,
    motivo: s.motivo,
    temArquivo: s.arquivo !== null,
    status: s.status,
    respondidoEm: s.respondido_em,
    respostaMotivo: s.resposta_motivo,
    criadoEm: s.criado_em,
  };
}

function usuarioAtual(req: Request): UsuarioSessao {
  return (req as Request & { usuario?: UsuarioSessao }).usuario as UsuarioSessao;
}

function funcionarioDoUsuario(req: Request): number {
  const usuario = usuarioAtual(req);
  if (!usuario.funcionarioId) {
    throw new ErroNegocio(403, 'SEM_VINCULO', 'Seu usuário não está ligado a um cadastro de funcionário.');
  }
  return usuario.funcionarioId;
}

/** Funcionário cria solicitação (aviso de falta, atestado ou férias). */
rotasSolicitacoes.post('/', exigirLogin, (req, res) => {
  const funcionarioId = funcionarioDoUsuario(req);
  const dados = esquemaSolicitacao.parse(req.body);

  const diasPedidos = Math.round((Date.parse(dados.dataFim) - Date.parse(dados.dataInicio)) / 86400000) + 1;
  if (diasPedidos > 60) {
    throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'Períodos maiores que 60 dias precisam ser combinados com a gestão.');
  }

  let nomeArquivo: string | null = null;
  if (dados.arquivo) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }[dados.arquivo.tipoMime];
    nomeArquivo = `${crypto.randomUUID()}.${ext}`;
    writeFileSync(path.join(PASTA_ATESTADOS, nomeArquivo), Buffer.from(dados.arquivo.base64, 'base64'));
  }

  const r = db
    .prepare('INSERT INTO solicitacoes (funcionario_id, tipo, data_inicio, data_fim, motivo, arquivo) VALUES (?, ?, ?, ?, ?, ?)')
    .run(funcionarioId, dados.tipo, dados.dataInicio, dados.dataFim, dados.motivo ?? null, nomeArquivo);
  const criada = db.prepare('SELECT * FROM solicitacoes WHERE id = ?').get(r.lastInsertRowid) as SolicitacaoLinha;

  const func = db.prepare('SELECT nome FROM funcionarios WHERE id = ?').get(funcionarioId) as { nome: string };
  notificarGestao(
    'aprovacao_pendente',
    'Nova solicitação pendente',
    `${func.nome} enviou ${ROTULO_TIPO[dados.tipo]} de ${formatarData(dados.dataInicio)} a ${formatarData(dados.dataFim)}.`,
    { solicitacaoId: criada.id, funcionarioId, tipo: dados.tipo },
  );
  res.status(201).json({ solicitacao: apresentar(criada) });
});

/** Minhas solicitações (funcionário). */
rotasSolicitacoes.get('/minhas', exigirLogin, (req, res) => {
  const funcionarioId = funcionarioDoUsuario(req);
  const linhas = db
    .prepare('SELECT * FROM solicitacoes WHERE funcionario_id = ? ORDER BY criado_em DESC LIMIT 100')
    .all(funcionarioId) as SolicitacaoLinha[];
  res.json({ solicitacoes: linhas.map(apresentar) });
});

/** Cancela a própria solicitação ainda pendente. */
rotasSolicitacoes.post('/:id/cancelar', exigirLogin, (req, res) => {
  const funcionarioId = funcionarioDoUsuario(req);
  const s = db.prepare('SELECT * FROM solicitacoes WHERE id = ?').get(Number(req.params.id)) as SolicitacaoLinha | undefined;
  if (!s || s.funcionario_id !== funcionarioId) throw naoEncontrado('Solicitação não encontrada.');
  if (s.status !== 'pendente') throw new ErroNegocio(409, 'JA_RESPONDIDA', 'Essa solicitação já foi respondida e não pode ser cancelada.');
  db.prepare('DELETE FROM solicitacoes WHERE id = ?').run(s.id);
  res.json({ ok: true });
});

// ---------- gestão ----------

rotasSolicitacoes.get('/pendentes', exigirGerente, (_req, res) => {
  const linhas = db
    .prepare(
      `SELECT s.*, f.nome AS funcionario_nome FROM solicitacoes s
       JOIN funcionarios f ON f.id = s.funcionario_id
       WHERE s.status = 'pendente' ORDER BY s.criado_em`,
    )
    .all() as SolicitacaoLinha[];
  res.json({ solicitacoes: linhas.map(apresentar) });
});

rotasSolicitacoes.get('/todas', exigirGerente, (req, res) => {
  const limite = Math.min(200, Number(req.query.limite ?? 100));
  const linhas = db
    .prepare(
      `SELECT s.*, f.nome AS funcionario_nome FROM solicitacoes s
       JOIN funcionarios f ON f.id = s.funcionario_id
       ORDER BY s.criado_em DESC LIMIT ?`,
    )
    .all(limite) as SolicitacaoLinha[];
  res.json({ solicitacoes: linhas.map(apresentar) });
});

/** Baixa o arquivo do atestado (gestão ou o próprio funcionário). */
rotasSolicitacoes.get('/:id/arquivo', exigirLogin, (req, res) => {
  const usuario = usuarioAtual(req);
  const s = db.prepare('SELECT * FROM solicitacoes WHERE id = ?').get(Number(req.params.id)) as SolicitacaoLinha | undefined;
  if (!s || !s.arquivo) throw naoEncontrado('Arquivo não encontrado.');
  const ehGestao = usuario.papel === 'admin' || usuario.papel === 'gerente';
  if (!ehGestao && s.funcionario_id !== usuario.funcionarioId) {
    throw new ErroNegocio(403, 'SEM_PERMISSAO', 'Você só pode abrir os seus próprios atestados.');
  }
  const caminho = path.join(PASTA_ATESTADOS, path.basename(s.arquivo));
  if (!existsSync(caminho)) throw naoEncontrado('Arquivo não encontrado no servidor.');
  const ext = path.extname(caminho).slice(1);
  const tipo = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' }[ext] ?? 'application/octet-stream';
  res.setHeader('Content-Type', tipo);
  res.send(readFileSync(caminho));
});

/**
 * Aprovação: aplica o efeito na escala.
 * - falta: dias trabalhados viram 'sem_cobertura' (ausencia_tipo='falta') e
 *   geram registro na tabela faltas (justificada=1);
 * - atestado: idem com ausencia_tipo='atestado' e faltas justificadas;
 * - férias: insere em `ferias`; dias viram 'sem_cobertura' (ausencia_tipo='ferias').
 */
rotasSolicitacoes.post('/:id/aprovar', exigirGerente, (req, res) => {
  const s = db.prepare('SELECT * FROM solicitacoes WHERE id = ?').get(Number(req.params.id)) as SolicitacaoLinha | undefined;
  if (!s) throw naoEncontrado('Solicitação não encontrada.');
  if (s.status !== 'pendente') throw new ErroNegocio(409, 'JA_RESPONDIDA', 'Essa solicitação já foi respondida.');

  const usuario = usuarioAtual(req);
  let buracos = 0;

  const transacao = db.transaction(() => {
    db.prepare("UPDATE solicitacoes SET status = 'aprovada', respondido_por = ?, respondido_em = datetime('now', 'localtime') WHERE id = ?").run(
      usuario.id,
      s.id,
    );

    if (s.tipo === 'ferias') {
      db.prepare("INSERT INTO ferias (funcionario_id, data_inicio, data_fim, origem, solicitacao_id) VALUES (?, ?, ?, 'solicitacao', ?)").run(
        s.funcionario_id,
        s.data_inicio,
        s.data_fim,
        s.id,
      );
    }

    for (let data = s.data_inicio; data <= s.data_fim; data = somarDias(data, 1)) {
      if (s.tipo !== 'ferias') {
        db.prepare('INSERT OR IGNORE INTO faltas (funcionario_id, data, justificada, motivo, marcado_por) VALUES (?, ?, 1, ?, ?)').run(
          s.funcionario_id,
          data,
          s.tipo === 'atestado' ? 'Atestado aprovado' : (s.motivo ?? 'Falta avisada aprovada'),
          usuario.id,
        );
      }
      const dia = db
        .prepare("SELECT id, status FROM escala_dias WHERE funcionario_id = ? AND data = ?")
        .get(s.funcionario_id, data) as { id: number; status: string } | undefined;
      if (dia && dia.status === 'trabalha') {
        db.prepare("UPDATE escala_dias SET status = 'sem_cobertura', ausencia_tipo = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(
          s.tipo,
          dia.id,
        );
        buracos++;
      }
    }
  });
  transacao();

  const func = db.prepare('SELECT nome FROM funcionarios WHERE id = ?').get(s.funcionario_id) as { nome: string };
  const uid = usuarioDoFuncionario(s.funcionario_id);
  if (uid) {
    notificar(
      [uid],
      'solicitacao_respondida',
      'Solicitação aprovada',
      `Seu ${ROTULO_TIPO[s.tipo]} de ${formatarData(s.data_inicio)} a ${formatarData(s.data_fim)} foi aprovado.`,
      { solicitacaoId: s.id },
    );
  }
  if (buracos > 0) {
    notificarGestao(
      'sem_cobertura',
      'Escala com buracos',
      `${func.nome}: ${buracos} dia(s) ficaram sem cobertura após a aprovação (${formatarData(s.data_inicio)} a ${formatarData(s.data_fim)}).`,
      { funcionarioId: s.funcionario_id, buracos },
    );
  }
  res.json({ ok: true, buracos });
});

const esquemaRecusa = z.object({ motivo: z.string().trim().min(1, 'Informe o motivo da recusa.').max(300) });

rotasSolicitacoes.post('/:id/recusar', exigirGerente, (req, res) => {
  const s = db.prepare('SELECT * FROM solicitacoes WHERE id = ?').get(Number(req.params.id)) as SolicitacaoLinha | undefined;
  if (!s) throw naoEncontrado('Solicitação não encontrada.');
  if (s.status !== 'pendente') throw new ErroNegocio(409, 'JA_RESPONDIDA', 'Essa solicitação já foi respondida.');
  const dados = esquemaRecusa.parse(req.body);
  db.prepare(
    "UPDATE solicitacoes SET status = 'recusada', respondido_por = ?, respondido_em = datetime('now', 'localtime'), resposta_motivo = ? WHERE id = ?",
  ).run(usuarioAtual(req).id, dados.motivo, s.id);

  const uid = usuarioDoFuncionario(s.funcionario_id);
  if (uid) {
    notificar([uid], 'solicitacao_respondida', 'Solicitação recusada', `Seu ${ROTULO_TIPO[s.tipo]} foi recusado: ${dados.motivo}`, {
      solicitacaoId: s.id,
    });
  }
  res.json({ ok: true });
});
