import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente } from '../autenticacao.js';
import { hoje } from '../motor/regrasTrabalhistas.js';

/**
 * Análise de presença (SDD 2.11 / 5.9): ranking por funcionário no
 * período. Atraso não é medido na v1 (decisão confirmada).
 */
export const rotasRelatorios = Router();

const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Presença considera somente dias já passados (até hoje). Situações:
 * - trabalha + entrada batida ......... presente
 * - trabalha + sem entrada ............ sem registro (alerta, não falta)
 * - sem_cobertura ..................... ausência com buraco aberto
 * - falta (justificada/injustificada) . falta
 * - atestado .......................... atestado
 * - ferias / feriado / folga .......... fora da contagem
 */
rotasRelatorios.get('/presenca', exigirGerente, (req, res) => {
  const de = dataSchema.parse(req.query.de);
  const ate = dataSchema.parse(req.query.ate);
  const limite = ate > hoje() ? hoje() : ate;

  const funcionarios = db
    .prepare("SELECT id, nome, cargo FROM funcionarios WHERE ativo = 1 ORDER BY nome")
    .all() as { id: number; nome: string; cargo: string | null }[];

  const diasStmt = db.prepare(
    `SELECT status, ausencia_tipo FROM escala_dias
     WHERE funcionario_id = ? AND data BETWEEN ? AND ?`,
  );
  const entradaStmt = db.prepare(
    `SELECT COUNT(*) AS total FROM pontos WHERE funcionario_id = ? AND tipo = 'entrada' AND substr(batido_em, 1, 10) = ?`,
  );
  const diasTrabalhoStmt = db.prepare(
    `SELECT data FROM escala_dias WHERE funcionario_id = ? AND data BETWEEN ? AND ? AND status IN ('trabalha', 'sem_cobertura', 'falta', 'atestado')`,
  );
  const faltasStmt = db.prepare(
    'SELECT justificada, COUNT(*) AS total FROM faltas WHERE funcionario_id = ? AND data BETWEEN ? AND ? GROUP BY justificada',
  );

  const ranking = funcionarios.map((f) => {
    const diasTrabalho = (diasTrabalhoStmt.all(f.id, de, limite) as { data: string }[]).map((d) => d.data);
    let presentes = 0;
    let semRegistro = 0;
    let buracos = 0;
    let faltas = 0;
    let atestados = 0;

    for (const data of diasTrabalho) {
      const dia = (diasStmt.all(f.id, data, data) as { status: string; ausencia_tipo: string | null }[])[0];
      if (!dia) continue;
      if (dia.status === 'trabalha') {
        const { total } = entradaStmt.get(f.id, data) as { total: number };
        if (total > 0) presentes++;
        else semRegistro++;
      } else if (dia.status === 'sem_cobertura') {
        buracos++;
      } else if (dia.status === 'falta') {
        faltas++;
      } else if (dia.status === 'atestado') {
        atestados++;
      }
    }

    const faltasDetalhe = faltasStmt.all(f.id, de, limite) as { justificada: number; total: number }[];
    const faltasJustificadas = faltasDetalhe.find((x) => x.justificada === 1)?.total ?? 0;
    const faltasInjustificadas = faltasDetalhe.find((x) => x.justificada === 0)?.total ?? 0;

    const totalContabilizado = presentes + semRegistro + faltas + atestados + buracos;
    const presenca = totalContabilizado === 0 ? null : Math.round((presentes / (presentes + faltas + buracos || 1)) * 100);

    return {
      funcionarioId: f.id,
      nome: f.nome,
      cargo: f.cargo,
      diasTrabalho: totalContabilizado,
      presentes,
      semRegistro,
      faltas,
      faltasJustificadas,
      faltasInjustificadas,
      atestados,
      buracos,
      presencaPct: presenca,
      atencao: faltasInjustificadas >= 2 || buracos > 0 || semRegistro >= 3,
    };
  });

  ranking.sort((a, b) => (b.presencaPct ?? -1) - (a.presencaPct ?? -1));
  res.json({ de, ate: limite, ranking });
});

/** Calendário de presença de um funcionário no período. */
rotasRelatorios.get('/funcionario/:id', exigirGerente, (req, res) => {
  const de = dataSchema.parse(req.query.de);
  const ate = dataSchema.parse(req.query.ate);
  const funcionarioId = Number(req.params.id);

  const linhas = db
    .prepare(
      `SELECT e.data, e.status, e.origem, t.nome AS turno_nome, t.cor AS turno_cor,
              (SELECT COUNT(*) FROM pontos p WHERE p.funcionario_id = e.funcionario_id AND substr(p.batido_em,1,10) = e.data) AS batidas
       FROM escala_dias e LEFT JOIN turnos t ON t.id = e.turno_id
       WHERE e.funcionario_id = ? AND e.data BETWEEN ? AND ? ORDER BY e.data`,
    )
    .all(funcionarioId, de, ate) as {
    data: string;
    status: string;
    origem: string;
    turno_nome: string | null;
    turno_cor: string | null;
    batidas: number;
  }[];

  res.json({
    dias: linhas.map((l) => ({ ...l, batidas: l.batidas })),
  });
});
