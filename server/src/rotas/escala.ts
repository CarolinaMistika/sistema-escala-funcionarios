import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente, exigirLogin, type UsuarioSessao } from '../autenticacao.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import { buscarTurno, diasPlanejados, horizonteProjecao, projetarFuncionario, projetarTodos, reaplicarMarcadoresTodos } from '../motor/geradorEscala.js';
import { atribuirCobertura, sugerirSubstitutos, violacoesAoCobrir } from '../motor/cobertura.js';
import {
  formatarData,
  hoje,
  somarDias,
  validarSequencia,
  type LimitesJornada,
  LIMITES_PADRAO,
} from '../motor/regrasTrabalhistas.js';
import { notificar, notificarGestao, usuarioDoFuncionario } from '../notificacoes.js';

/**
 * Escala: calendário (por mês), detalhe do dia, ajuste manual validado
 * pelas regras trabalhistas e atribuição de cobertura.
 */
export const rotasEscala = Router();

const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.');
const mesSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Use o mês no formato AAAA-MM.');

interface DiaLinha {
  id: number;
  funcionario_id: number;
  data: string;
  turno_id: number | null;
  status: string;
  origem: string;
  cobre_funcionario_id: number | null;
  ausencia_tipo: string | null;
  turno_nome?: string | null;
  turno_cor?: string | null;
  entrada?: string | null;
  saida?: string | null;
  intervalo_inicio?: string | null;
  intervalo_fim?: string | null;
  funcionario_nome?: string;
  cobrindo_nome?: string | null;
}

function apresentarDia(d: DiaLinha) {
  return {
    id: d.id,
    funcionarioId: d.funcionario_id,
    funcionarioNome: d.funcionario_nome,
    data: d.data,
    status: d.status,
    origem: d.origem,
    cobrindo: d.cobre_funcionario_id ? { funcionarioId: d.cobre_funcionario_id, nome: d.cobrindo_nome } : null,
    turno:
      d.turno_id && d.entrada && d.saida
        ? {
            id: d.turno_id,
            nome: d.turno_nome,
            cor: d.turno_cor,
            entrada: d.entrada,
            saida: d.saida,
            intervaloInicio: d.intervalo_inicio,
            intervaloFim: d.intervalo_fim,
          }
        : null,
  };
}

const SELECT_DIA = `
  SELECT e.*, t.nome AS turno_nome, t.cor AS turno_cor, t.entrada, t.saida,
         t.intervalo_inicio, t.intervalo_fim,
         f.nome AS funcionario_nome, fc.nome AS cobrindo_nome
  FROM escala_dias e
  LEFT JOIN turnos t ON t.id = e.turno_id
  JOIN funcionarios f ON f.id = e.funcionario_id
  LEFT JOIN funcionarios fc ON fc.id = e.cobre_funcionario_id
`;

function usuarioAtual(req: Request): UsuarioSessao {
  return (req as Request & { usuario?: UsuarioSessao }).usuario as UsuarioSessao;
}

/** Calendário de um mês: todos os funcionários (gestão) ou o próprio (funcionário). */
rotasEscala.get('/', exigirLogin, (req, res) => {
  const mes = mesSchema.parse(req.query.mes);
  const usuario = usuarioAtual(req);
  const de = `${mes}-01`;
  const [a, m] = mes.split('-').map(Number);
  const ate = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);

  // Garante a projeção até o fim do mês pedido antes de ler.
  const alvo = ate > horizonteProjecao() ? ate : horizonteProjecao();
  if (usuario.papel === 'funcionario' && usuario.funcionarioId) {
    projetarFuncionario(usuario.funcionarioId, hoje(), alvo);
  }

  let linhas: DiaLinha[];
  if (usuario.papel === 'funcionario') {
    if (!usuario.funcionarioId) {
      res.status(403).json({ codigo: 'SEM_VINCULO', mensagem: 'Seu usuário não está ligado a um cadastro de funcionário.' });
      return;
    }
    linhas = db.prepare(`${SELECT_DIA} WHERE e.funcionario_id = ? AND e.data BETWEEN ? AND ? ORDER BY e.data`).all(
      usuario.funcionarioId,
      de,
      ate,
    ) as DiaLinha[];
  } else {
    const funcionarioId = req.query.funcionarioId ? Number(req.query.funcionarioId) : null;
    linhas = db
      .prepare(`${SELECT_DIA} WHERE e.data BETWEEN ? AND ? ${funcionarioId ? 'AND e.funcionario_id = ?' : ''} ORDER BY e.data, f.nome`)
      .all(...(funcionarioId ? [de, ate, funcionarioId] : [de, ate])) as DiaLinha[];
  }

  const feriados = db.prepare("SELECT data, nome, fecha, anual FROM feriados WHERE ativo = 1").all() as {
    data: string;
    nome: string;
    fecha: number;
    anual: number;
  }[];
  res.json({ dias: linhas.map(apresentarDia), feriados: feriados.map((f) => ({ ...f, fecha: f.fecha === 1, anual: f.anual === 1 })) });
});

/** Detalhe de um dia para a gestão: alocações, buracos e sugestões de cobertura. */
rotasEscala.get('/dia', exigirGerente, (req, res) => {
  const data = dataSchema.parse(req.query.data);
  const linhas = db.prepare(`${SELECT_DIA} WHERE e.data = ? ORDER BY f.nome`).all(data) as DiaLinha[];
  const buracos = linhas
    .filter((l) => l.status === 'sem_cobertura' && l.turno_id)
    .map((l) => ({
      ...apresentarDia(l),
      ausenciaTipo: l.ausencia_tipo,
      sugestoes: sugerirSubstitutos(data, l.funcionario_id, l.turno_id!),
    }));
  res.json({ data, dia: formatarData(data), alocacoes: linhas.map(apresentarDia), buracos });
});

/** Quem trabalha no mesmo dia — visão do funcionário (SDD 2.3). */
rotasEscala.get('/dia-equipe', exigirLogin, (req, res) => {
  const data = dataSchema.parse(req.query.data);
  const linhas = db
    .prepare(`${SELECT_DIA} WHERE e.data = ? AND e.status = 'trabalha' ORDER BY f.nome`)
    .all(data) as DiaLinha[];
  res.json({
    data,
    colegas: linhas.map((l) => ({
      funcionarioId: l.funcionario_id,
      nome: l.funcionario_nome,
      turno: l.turno_nome,
      entrada: l.entrada,
      saida: l.saida,
    })),
  });
});

function limitesDoFuncionario(funcionarioId: number): LimitesJornada {
  const f = db
    .prepare('SELECT jornada_semanal_min, jornada_diaria_min, extras_diarios_max_min FROM funcionarios WHERE id = ?')
    .get(funcionarioId) as { jornada_semanal_min: number; jornada_diaria_min: number; extras_diarios_max_min: number } | undefined;
  if (!f) throw naoEncontrado('Funcionário não encontrado.');
  return {
    diarioMaxMin: f.jornada_diaria_min + f.extras_diarios_max_min,
    semanalMaxMin: f.jornada_semanal_min + f.extras_diarios_max_min * 6,
    descansoMinMin: LIMITES_PADRAO.descansoMinMin,
  };
}

const esquemaAjuste = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('folga'), funcionarioId: z.number().int().positive(), data: dataSchema }),
  z.object({ acao: z.literal('turno'), funcionarioId: z.number().int().positive(), data: dataSchema, turnoId: z.number().int().positive() }),
]);

/**
 * Ajuste manual de um dia (SDD RFE-03): trocar turno ou trocar
 * trabalho/folga. Sempre validado pelas regras — violação bloqueia.
 */
rotasEscala.put('/dia', exigirGerente, (req, res) => {
  const dados = esquemaAjuste.parse(req.body);
  const { funcionarioId, data } = dados;

  const linha = db.prepare('SELECT * FROM escala_dias WHERE funcionario_id = ? AND data = ?').get(funcionarioId, data) as
    | { id: number; status: string; origem: string }
    | undefined;
  if (!linha) throw naoEncontrado('Esse dia não existe na escala do funcionário.');
  if (linha.status === 'sem_cobertura') {
    throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'Esse dia está sem cobertura. Resolva a cobertura em vez de ajustar direto.');
  }
  if (linha.status === 'falta' || linha.status === 'atestado' || linha.status === 'ferias') {
    throw new ErroNegocio(400, 'VALIDACAO_FALHOU', `Esse dia está marcado como ${linha.status} e não pode ser ajustado por aqui.`);
  }

  if (dados.acao === 'turno') {
    const turno = buscarTurno(dados.turnoId);
    const turnoAtivo = db.prepare('SELECT ativo FROM turnos WHERE id = ?').get(dados.turnoId) as { ativo: number } | undefined;
    if (!turno || turnoAtivo?.ativo !== 1) {
      throw naoEncontrado('Turno não encontrado ou desativado.');
    }
    const violacoes = violacoesAoCobrir(funcionarioId, data, turno);
    if (violacoes.length > 0) {
      throw new ErroNegocio(400, 'REGRA_TRABALHISTA', 'Esse ajuste viola as regras trabalhistas: ' + violacoes[0], {
        violacoes: violacoes.slice(0, 5).join('\n'),
      });
    }
    db.prepare(
      "UPDATE escala_dias SET turno_id = ?, status = 'trabalha', origem = 'manual', atualizado_em = datetime('now', 'localtime') WHERE id = ?",
    ).run(dados.turnoId, linha.id);
  } else {
    // Folga manual: precisa manter a folga semanal? Trocar trabalho por folga
    // nunca cria violação — mas checar o resto da semana por segurança.
    const de = somarDias(data, -14);
    const ate = somarDias(data, 14);
    const dias = diasPlanejados(funcionarioId, de, ate).map((d) => (d.data === data ? { data, trabalha: false, turno: null } : d));
    const violacoes = validarSequencia(dias, limitesDoFuncionario(funcionarioId));
    if (violacoes.length > 0) {
      throw new ErroNegocio(400, 'REGRA_TRABALHISTA', 'Esse ajuste viola as regras trabalhistas: ' + violacoes[0].mensagem);
    }
    db.prepare(
      "UPDATE escala_dias SET turno_id = NULL, status = 'folga', origem = 'manual', atualizado_em = datetime('now', 'localtime') WHERE id = ?",
    ).run(linha.id);
  }

  const uid = usuarioDoFuncionario(funcionarioId);
  const f = db.prepare('SELECT nome FROM funcionarios WHERE id = ?').get(funcionarioId) as { nome: string };
  if (uid) {
    notificar([uid], 'escala_mudou', 'Sua escala mudou', `Seu dia ${formatarData(data)} foi ajustado${dados.acao === 'turno' ? ' para outro turno' : ' para folga'} pela gestão.`, {
      data,
      acao: dados.acao,
    });
  }
  notificarGestao('escala_mudou', 'Escala ajustada', `O dia ${formatarData(data)} de ${f.nome} foi ajustado manualmente.`, {
    funcionarioId,
    data,
  });

  res.json({ ok: true });
});

/** Resumo para o painel: dias futuros com buraco de cobertura. */
rotasEscala.get('/buracos', exigirGerente, (_req, res) => {
  const linhas = db
    .prepare(
      `SELECT e.data, e.ausencia_tipo, f.nome AS funcionario_nome, e.funcionario_id
       FROM escala_dias e JOIN funcionarios f ON f.id = e.funcionario_id
       WHERE e.status = 'sem_cobertura' AND e.data >= ?
       ORDER BY e.data LIMIT 100`,
    )
    .all(hoje()) as { data: string; ausencia_tipo: string | null; funcionario_nome: string; funcionario_id: number }[];
  res.json({
    total: linhas.length,
    buracos: linhas.map((l) => ({
      data: l.data,
      diaFormatado: formatarData(l.data),
      funcionarioId: l.funcionario_id,
      funcionarioNome: l.funcionario_nome,
      ausenciaTipo: l.ausencia_tipo,
    })),
  });
});

/** Sugestões de substituto para um dia sem cobertura. */
rotasEscala.get('/sugestoes', exigirGerente, (req, res) => {
  const data = dataSchema.parse(req.query.data);
  const funcionarioId = z.number().int().positive().parse(Number(req.query.funcionarioId));
  const buraco = db
    .prepare("SELECT turno_id FROM escala_dias WHERE funcionario_id = ? AND data = ? AND status = 'sem_cobertura'")
    .get(funcionarioId, data) as { turno_id: number | null } | undefined;
  if (!buraco?.turno_id) throw naoEncontrado('Não há buraco de cobertura nesse dia.');
  res.json({ sugestoes: sugerirSubstitutos(data, funcionarioId, buraco.turno_id) });
});

/** Atribuir a cobertura de um buraco. */
rotasEscala.post('/cobertura', exigirGerente, (req, res) => {
  const dados = z
    .object({ data: dataSchema, ausenteId: z.number().int().positive(), substitutoId: z.number().int().positive() })
    .parse(req.body);
  if (dados.ausenteId === dados.substitutoId) {
    throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'O substituto não pode ser a própria pessoa ausente.');
  }
  atribuirCobertura(dados.data, dados.ausenteId, dados.substitutoId, usuarioAtual(req).id);
  res.json({ ok: true });
});

/** Manutenção: reprojeta horizonte e reaplica marcadores (rotina diária e ajustes). */
rotasEscala.post('/manutencao', exigirGerente, (_req, res) => {
  const criados = projetarTodos();
  reaplicarMarcadoresTodos();
  res.json({ ok: true, diasProjetados: criados });
});
