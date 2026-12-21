import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente } from '../autenticacao.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import { domingoDeFolga, ehDomingo, somarDias, validarSequencia, type DiaPlanejado, type TurnoHorario } from '../motor/regrasTrabalhistas.js';
import { reprojetarPadrao } from '../motor/geradorEscala.js';

/**
 * Padrões de escala: sequência do ciclo (folga ou turno) repetida no
 * calendário. O ciclo é validado contra as regras trabalhistas na criação
 * e edição — padrão violador não pode ser salvo (SDD 2.6).
 */
export const rotasPadroes = Router();

const esquemaCicloDia = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('folga') }),
  z.object({ tipo: z.literal('turno'), turnoId: z.number().int().positive() }),
]);

const esquemaPadrao = z.object({
  nome: z.string().trim().min(1, 'Informe o nome do padrão.'),
  ciclo: z.array(esquemaCicloDia).min(1, 'O ciclo precisa de pelo menos 1 dia.').max(31, 'O ciclo pode ter no máximo 31 dias.'),
  domingoFolgaN: z
    .number()
    .int()
    .min(0)
    .max(3, 'A lei exige folga no domingo pelo menos 1 vez a cada 3 semanas. Escolha no máximo "a cada 3 domingos".')
    .default(0),
});

interface PadraoLinha {
  id: number;
  nome: string;
  ciclo_json: string;
  domingo_folga_n: number;
  ativo: number;
}

interface TurnoLinha extends TurnoHorario {
  id: number;
  nome: string;
  ativo: number;
}

function buscarTurnos(): Map<number, TurnoLinha> {
  const turnos = db.prepare('SELECT id, nome, entrada, saida, intervalo_inicio, intervalo_fim, ativo FROM turnos').all() as TurnoLinha[];
  return new Map(turnos.map((t) => [t.id, t]));
}

function apresentar(p: PadraoLinha, turnos: Map<number, TurnoLinha>, contagemFunc: Map<number, number>) {
  const ciclo = JSON.parse(p.ciclo_json) as ({ tipo: 'folga' } | { tipo: 'turno'; turnoId: number })[];
  return {
    id: p.id,
    nome: p.nome,
    ativo: p.ativo === 1,
    domingoFolgaN: p.domingo_folga_n,
    totalFuncionarios: contagemFunc.get(p.id) ?? 0,
    ciclo: ciclo.map((dia) =>
      dia.tipo === 'folga'
        ? { tipo: 'folga' as const }
        : { tipo: 'turno' as const, turnoId: dia.turnoId, turnoNome: turnos.get(dia.turnoId)?.nome ?? 'turno removido' },
    ),
    diasTrabalho: ciclo.filter((d) => d.tipo === 'turno').length,
    diasFolga: ciclo.filter((d) => d.tipo === 'folga').length,
  };
}

/** Simula o ciclo repetido por ~10 semanas e valida contra as regras CLT. */
function validarCiclo(ciclo: { tipo: string; turnoId?: number }[], turnos: Map<number, TurnoLinha>, domingoFolgaN: number): void {
  for (const dia of ciclo) {
    if (dia.tipo === 'turno') {
      const t = turnos.get(dia.turnoId!);
      if (!t || t.ativo !== 1) throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'Um dos turnos do ciclo não existe ou está desativado.');
    }
  }
  if (!ciclo.some((d) => d.tipo === 'folga')) {
    throw new ErroNegocio(400, 'REGRA_TRABALHISTA', 'O padrão não tem folga. Toda semana precisa de pelo menos 1 dia de folga.');
  }

  // Simula repetições suficientes para cobrir qualquer alinhamento do ciclo.
  const repeticoes = Math.max(3, Math.ceil(70 / ciclo.length));
  const base = '2026-01-05'; // uma segunda-feira qualquer
  const dias: DiaPlanejado[] = [];
  let data = base;
  for (let r = 0; r < repeticoes; r++) {
    for (const dia of ciclo) {
      if (dia.tipo === 'folga') {
        dias.push({ data, trabalha: false, turno: null });
      } else if (ehDomingo(data) && domingoDeFolga(base, domingoFolgaN, data)) {
        dias.push({ data, trabalha: false, turno: null });
      } else {
        const t = turnos.get(dia.turnoId!)!;
        dias.push({
          data,
          trabalha: true,
          turno: { entrada: t.entrada, saida: t.saida, intervalo_inicio: t.intervalo_inicio, intervalo_fim: t.intervalo_fim },
        });
      }
      data = somarDias(data, 1);
    }
  }

  const violacoes = validarSequencia(dias);
  if (violacoes.length > 0) {
    throw new ErroNegocio(400, 'REGRA_TRABALHISTA', 'Esse padrão viola as regras trabalhistas: ' + violacoes[0].mensagem, {
      violacoes: violacoes.slice(0, 5).map((v) => v.mensagem).join('\n'),
    });
  }
}

rotasPadroes.get('/', (_req, res) => {
  const padroes = db.prepare('SELECT * FROM padroes_escala ORDER BY nome').all() as PadraoLinha[];
  const turnos = buscarTurnos();
  const contagem = db
    .prepare('SELECT padrao_id, COUNT(*) AS total FROM funcionario_escalas WHERE ativo = 1 AND data_fim IS NULL GROUP BY padrao_id')
    .all() as { padrao_id: number; total: number }[];
  const mapaContagem = new Map(contagem.map((c) => [c.padrao_id, c.total]));
  res.json({ padroes: padroes.map((p) => apresentar(p, turnos, mapaContagem)) });
});

rotasPadroes.post('/', exigirGerente, (req, res) => {
  const dados = esquemaPadrao.parse(req.body);
  validarCiclo(dados.ciclo, buscarTurnos(), dados.domingoFolgaN);
  const r = db
    .prepare('INSERT INTO padroes_escala (nome, ciclo_json, domingo_folga_n) VALUES (?, ?, ?)')
    .run(dados.nome, JSON.stringify(dados.ciclo), dados.domingoFolgaN);
  const criado = db.prepare('SELECT * FROM padroes_escala WHERE id = ?').get(r.lastInsertRowid) as PadraoLinha;
  res.status(201).json({ padrao: apresentar(criado, buscarTurnos(), new Map()) });
});

rotasPadroes.put('/:id', exigirGerente, (req, res) => {
  const id = Number(req.params.id);
  const existente = db.prepare('SELECT * FROM padroes_escala WHERE id = ?').get(id) as PadraoLinha | undefined;
  if (!existente) throw naoEncontrado('Padrão não encontrado.');
  const dados = esquemaPadrao.parse(req.body);
  validarCiclo(dados.ciclo, buscarTurnos(), dados.domingoFolgaN);
  db.prepare(
    "UPDATE padroes_escala SET nome = ?, ciclo_json = ?, domingo_folga_n = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?",
  ).run(dados.nome, JSON.stringify(dados.ciclo), dados.domingoFolgaN, id);
  // SDD RFP-03: a edição vale daqui pra frente — as projeções futuras são refeitas.
  reprojetarPadrao(id);
  const atualizado = db.prepare('SELECT * FROM padroes_escala WHERE id = ?').get(id) as PadraoLinha;
  res.json({ padrao: apresentar(atualizado, buscarTurnos(), new Map()) });
});

rotasPadroes.post('/:id/alternar-ativo', exigirGerente, (req, res) => {
  const id = Number(req.params.id);
  const padrao = db.prepare('SELECT ativo FROM padroes_escala WHERE id = ?').get(id) as { ativo: number } | undefined;
  if (!padrao) throw naoEncontrado('Padrão não encontrado.');
  const emUso = db
    .prepare('SELECT COUNT(*) AS total FROM funcionario_escalas WHERE padrao_id = ? AND ativo = 1 AND data_fim IS NULL')
    .get(id) as { total: number };
  if (padrao.ativo === 1 && emUso.total > 0) {
    throw new ErroNegocio(400, 'PADRAO_EM_USO', `Este padrão está vinculado a ${emUso.total} funcionário(s). Troque o padrão deles antes de desativar.`);
  }
  const novo = padrao.ativo === 1 ? 0 : 1;
  db.prepare("UPDATE padroes_escala SET ativo = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(novo, id);
  res.json({ ativo: novo === 1 });
});

/** Pré-visualização: como o ciclo cai no calendário a partir de uma data. */
rotasPadroes.post('/previsualizar', exigirGerente, (req, res) => {
  const dados = esquemaPadrao.extend({ dataInicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(req.body);
  const turnos = buscarTurnos();
  validarCiclo(dados.ciclo, turnos, dados.domingoFolgaN);
  const dias = dados.ciclo.map((dia, i) => {
    const data = somarDias(dados.dataInicio, i);
    const folgaDominical = dia.tipo === 'turno' && ehDomingo(data) && domingoDeFolga(dados.dataInicio, dados.domingoFolgaN, data);
    return {
      data,
      tipo: folgaDominical ? 'folga' : dia.tipo,
      turno: !folgaDominical && dia.tipo === 'turno' ? turnos.get(dia.turnoId!)?.nome ?? null : null,
    };
  });
  res.json({ dias });
});
