import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente } from '../autenticacao.js';
import { duracaoTrabalhoMin, hhmmParaMinutos, hoje, type TurnoHorario } from '../motor/regrasTrabalhistas.js';

/**
 * Análise de presença (SDD 2.11 / 5.9): ranking por funcionário no período,
 * com pontualidade (atraso na entrada) e horas devendo/saldo extra.
 */
export const rotasRelatorios = Router();

const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const TOLERANCIA_ATRASO_MIN = 5;

/** Minutos desde meia-noite de um 'YYYY-MM-DD HH:MM:SS'. */
const minutosDoDia = (batidoEm: string) => hhmmParaMinutos(batidoEm.slice(11, 16));

/**
 * Presença considera somente dias já passados (até hoje). Situações:
 * - trabalha + entrada batida ......... presente
 * - trabalha + sem entrada ............ sem registro (alerta, não falta)
 * - sem_cobertura ..................... ausência com buraco aberto
 * - falta (justificada/injustificada) . falta
 * - atestado .......................... atestado
 * - ferias / feriado / folga .......... fora da contagem
 *
 * Pontualidade: compara a 1ª batida 'entrada' com a entrada do turno do dia.
 * Horas devendo: falta injustificada desconta a jornada inteira do dia;
 * dia trabalhado compara minutos batidos (entrada→saída menos almoço real,
 * ou o previsto quando as batidas do almoço não existem) com o previsto.
 * Saldo positivo vira 'extrasMin'. Dias com ponto incompleto não entram
 * no saldo (já aparecem como 'semRegistro').
 */
rotasRelatorios.get('/presenca', exigirGerente, (req, res) => {
  const de = dataSchema.parse(req.query.de);
  const ate = dataSchema.parse(req.query.ate);
  const limite = ate > hoje() ? hoje() : ate;

  const funcionarios = db
    .prepare("SELECT id, nome, cargo FROM funcionarios WHERE ativo = 1 ORDER BY nome")
    .all() as { id: number; nome: string; cargo: string | null }[];

  const diasStmt = db.prepare(
    `SELECT e.data, e.status, e.ausencia_tipo,
            t.entrada, t.saida, t.intervalo_inicio, t.intervalo_fim
     FROM escala_dias e LEFT JOIN turnos t ON t.id = e.turno_id
     WHERE e.funcionario_id = ? AND e.data BETWEEN ? AND ?
       AND e.status IN ('trabalha', 'sem_cobertura', 'falta', 'atestado')
     ORDER BY e.data`,
  );
  const pontosStmt = db.prepare(
    `SELECT tipo, batido_em FROM pontos
     WHERE funcionario_id = ? AND substr(batido_em, 1, 10) BETWEEN ? AND ? ORDER BY batido_em`,
  );
  const faltasStmt = db.prepare(
    'SELECT justificada, COUNT(*) AS total FROM faltas WHERE funcionario_id = ? AND data BETWEEN ? AND ? GROUP BY justificada',
  );

  const ranking = funcionarios.map((f) => {
    const dias = diasStmt.all(f.id, de, limite) as {
      data: string;
      status: string;
      ausencia_tipo: string | null;
      entrada: string | null;
      saida: string | null;
      intervalo_inicio: string | null;
      intervalo_fim: string | null;
    }[];
    const pontos = pontosStmt.all(f.id, de, limite) as { tipo: string; batido_em: string }[];
    const porDia = new Map<string, { tipo: string; batido_em: string }[]>();
    for (const p of pontos) {
      const data = p.batido_em.slice(0, 10);
      if (!porDia.has(data)) porDia.set(data, []);
      porDia.get(data)!.push(p);
    }

    let presentes = 0;
    let semRegistro = 0;
    let buracos = 0;
    let faltas = 0;
    let atestados = 0;
    let atrasoMinTotal = 0;
    let diasAtrasado = 0;
    let devendoMin = 0;
    let extrasMin = 0;

    for (const dia of dias) {
      const turno: TurnoHorario | null = dia.entrada && dia.saida
        ? { entrada: dia.entrada, saida: dia.saida, intervalo_inicio: dia.intervalo_inicio, intervalo_fim: dia.intervalo_fim }
        : null;
      const previstoMin = turno ? duracaoTrabalhoMin(turno) : 480;
      const batidas = porDia.get(dia.data) ?? [];
      const batEntrada = batidas.find((b) => b.tipo === 'entrada');
      const batSaida = [...batidas].reverse().find((b) => b.tipo === 'saida');
      const batSaidaAlmoco = batidas.find((b) => b.tipo === 'saida_almoco');
      const batRetorno = batidas.find((b) => b.tipo === 'retorno_almoco');

      if (dia.status === 'trabalha') {
        if (!batEntrada) {
          semRegistro++;
        } else {
          presentes++;
          if (turno) {
            const atraso = minutosDoDia(batEntrada.batido_em) - hhmmParaMinutos(turno.entrada);
            if (atraso > 0) atrasoMinTotal += atraso;
            if (atraso > TOLERANCIA_ATRASO_MIN) diasAtrasado++;
          }
          if (batSaida) {
            let trabalhado = minutosDoDia(batSaida.batido_em) - minutosDoDia(batEntrada.batido_em);
            if (trabalhado < 0) trabalhado += 1440; // turno que cruza a meia-noite
            if (batSaidaAlmoco && batRetorno) {
              trabalhado -= Math.max(0, minutosDoDia(batRetorno.batido_em) - minutosDoDia(batSaidaAlmoco.batido_em));
            } else if (turno?.intervalo_inicio && turno.intervalo_fim) {
              trabalhado -= Math.max(0, hhmmParaMinutos(turno.intervalo_fim) - hhmmParaMinutos(turno.intervalo_inicio));
            }
            if (trabalhado < previstoMin) devendoMin += previstoMin - trabalhado;
            else extrasMin += trabalhado - previstoMin;
          }
        }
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
    if (faltasInjustificadas > 0) {
      // Falta injustificada desconta a jornada prevista de cada dia faltado.
      const diasFalta = dias.filter((d) => d.status === 'falta').map((d) => d.data);
      const injustificadasMarcadas = (db
        .prepare('SELECT data FROM faltas WHERE funcionario_id = ? AND justificada = 0 AND data BETWEEN ? AND ?')
        .all(f.id, de, limite) as { data: string }[]).map((x) => x.data);
      const turnoPorData = new Map(dias.map((d) => [d.data, d]));
      for (const data of injustificadasMarcadas) {
        if (!diasFalta.includes(data)) continue;
        const d = turnoPorData.get(data);
        const t: TurnoHorario | null = d?.entrada && d?.saida
          ? { entrada: d.entrada, saida: d.saida, intervalo_inicio: d.intervalo_inicio, intervalo_fim: d.intervalo_fim }
          : null;
        devendoMin += t ? duracaoTrabalhoMin(t) : 480;
      }
    }

    const totalContabilizado = presentes + semRegistro + faltas + atestados + buracos;
    const presenca = totalContabilizado === 0 ? null : Math.round((presentes / (presentes + faltas + buracos || 1)) * 100);
    const mediaAtrasoMin = presentes === 0 ? null : Math.round(atrasoMinTotal / presentes);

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
      atrasoMinTotal,
      diasAtrasado,
      mediaAtrasoMin,
      devendoMin,
      extrasMin,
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
