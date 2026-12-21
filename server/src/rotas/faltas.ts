import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente, type UsuarioSessao } from '../autenticacao.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import { formatarData } from '../motor/regrasTrabalhistas.js';
import { notificar, notificarGestao, usuarioDoFuncionario } from '../notificacoes.js';

/**
 * Falta administrativa (SDD 2.7): dono/gerente marca direto — entra em
 * vigor imediatamente, sem aprovação. Dia trabalhado vira 'sem_cobertura'
 * e dispara a sugestão de substitutos.
 */
export const rotasFaltas = Router();

const esquemaFalta = z.object({
  funcionarioId: z.number().int().positive(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.'),
  justificada: z.boolean().default(false),
  motivo: z.string().trim().max(300).optional(),
});

rotasFaltas.get('/', exigirGerente, (req, res) => {
  const mes = z.string().regex(/^\d{4}-\d{2}$/).parse(req.query.mes);
  const linhas = db
    .prepare(
      `SELECT f.*, fu.nome AS funcionario_nome FROM faltas f
       JOIN funcionarios fu ON fu.id = f.funcionario_id
       WHERE substr(f.data, 1, 7) = ? ORDER BY f.data DESC, fu.nome`,
    )
    .all(mes) as (Record<string, unknown> & { funcionario_nome: string; justificada: number })[];
  res.json({
    faltas: linhas.map((f) => ({
      id: f.id,
      funcionarioId: f.funcionario_id,
      funcionarioNome: f.funcionario_nome,
      data: f.data,
      justificada: f.justificada === 1,
      motivo: f.motivo,
    })),
  });
});

rotasFaltas.post('/', exigirGerente, (req: Request, res) => {
  const dados = esquemaFalta.parse(req.body);
  const usuario = (req as Request & { usuario?: UsuarioSessao }).usuario as UsuarioSessao;

  const func = db.prepare('SELECT id, nome, ativo FROM funcionarios WHERE id = ?').get(dados.funcionarioId) as
    | { id: number; nome: string; ativo: number }
    | undefined;
  if (!func || func.ativo !== 1) throw naoEncontrado('Funcionário não encontrado.');

  const existente = db.prepare('SELECT id FROM faltas WHERE funcionario_id = ? AND data = ?').get(dados.funcionarioId, dados.data);
  if (existente) throw new ErroNegocio(409, 'CONFLITO', 'Já existe falta registrada para essa pessoa nesse dia.');

  const dia = db.prepare('SELECT id, status FROM escala_dias WHERE funcionario_id = ? AND data = ?').get(dados.funcionarioId, dados.data) as
    | { id: number; status: string }
    | undefined;
  if (dia && (dia.status === 'falta' || dia.status === 'atestado' || dia.status === 'ferias')) {
    throw new ErroNegocio(409, 'CONFLITO', `Esse dia já está marcado como ${dia.status}.`);
  }

  let virouBuraco = false;
  const transacao = db.transaction(() => {
    db.prepare('INSERT INTO faltas (funcionario_id, data, justificada, motivo, marcado_por) VALUES (?, ?, ?, ?, ?)').run(
      dados.funcionarioId,
      dados.data,
      dados.justificada ? 1 : 0,
      dados.motivo ?? null,
      usuario.id,
    );
    if (dia && dia.status === 'trabalha') {
      db.prepare("UPDATE escala_dias SET status = 'sem_cobertura', ausencia_tipo = 'falta', atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(dia.id);
      virouBuraco = true;
    } else if (dia && dia.status === 'folga') {
      db.prepare("UPDATE escala_dias SET status = 'falta', ausencia_tipo = 'falta', atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(dia.id);
    }
  });
  transacao();

  const uid = usuarioDoFuncionario(dados.funcionarioId);
  if (uid) {
    notificar([uid], 'solicitacao_respondida', 'Falta registrada', `Foi registrada uma falta no seu dia ${formatarData(dados.data)}${dados.justificada ? ' (justificada)' : ''}.`, {
      data: dados.data,
    });
  }
  if (virouBuraco) {
    notificarGestao('sem_cobertura', 'Dia sem cobertura', `${func.nome} faltou em ${formatarData(dados.data)} — o turno ficou sem cobertura.`, {
      funcionarioId: dados.funcionarioId,
      data: dados.data,
    });
  }
  res.status(201).json({ ok: true, virouBuraco });
});

/** Desfaz uma falta ainda não coberta (volta o dia ao normal). */
rotasFaltas.post('/:id/desfazer', exigirGerente, (req, res) => {
  const falta = db.prepare('SELECT * FROM faltas WHERE id = ?').get(Number(req.params.id)) as
    | { id: number; funcionario_id: number; data: string }
    | undefined;
  if (!falta) throw naoEncontrado('Falta não encontrada.');

  const dia = db.prepare('SELECT id, status, turno_id, origem FROM escala_dias WHERE funcionario_id = ? AND data = ?').get(
    falta.funcionario_id,
    falta.data,
  ) as { id: number; status: string; turno_id: number | null; origem: string } | undefined;

  if (!dia || (dia.status !== 'sem_cobertura' && dia.status !== 'falta')) {
    throw new ErroNegocio(409, 'JA_COBERTO', 'Essa falta já teve a cobertura resolvida e não pode ser desfeita por aqui.');
  }

  const transacao = db.transaction(() => {
    db.prepare('DELETE FROM faltas WHERE id = ?').run(falta.id);
    db.prepare("UPDATE escala_dias SET status = ?, ausencia_tipo = NULL, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(
      dia.turno_id ? 'trabalha' : 'folga',
      dia.id,
    );
  });
  transacao();
  res.json({ ok: true });
});
