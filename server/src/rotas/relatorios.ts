import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente } from '../autenticacao.js';
import { duracaoTrabalhoMin, hhmmParaMinutos, hoje, somarDias, type TurnoHorario } from '../motor/regrasTrabalhistas.js';

/**
 * Análise de presença (SDD 2.11 / 5.9): ranking por funcionário no período,
 * séries temporais (semana/mês/ano) e recortes por dia da semana e turno,
 * com pontualidade (atraso na entrada) e horas devendo/saldo extra.
 */
export const rotasRelatorios = Router();

const dataSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const TOLERANCIA_ATRASO_MIN = 5;
const JORNADA_PADRAO_MIN = 480;

/** Minutos desde meia-noite de um 'YYYY-MM-DD HH:MM:SS'. */
const minutosDoDia = (batidoEm: string) => hhmmParaMinutos(batidoEm.slice(11, 16));

const diaSemanaDe = (data: string) => new Date(`${data}T12:00:00`).getDay();

type Categoria = 'presente' | 'sem_registro' | 'falta' | 'atestado' | 'sem_cobertura';

interface MetricaDia {
  data: string;
  diaSemana: number;
  turnoId: number | null;
  categoria: Categoria;
  atrasoMin: number;
  devendoMin: number;
  extrasMin: number;
}

/**
 * Métrica por dia de trabalho de um funcionário no período. É a base de
 * todos os relatórios: presença, pontualidade e saldo de horas.
 * - trabalha + entrada batida ......... presente
 * - trabalha + sem entrada ............ sem_registro (alerta, não falta)
 * - sem_cobertura ..................... ausência com buraco aberto
 * - falta / atestado .................. categorias próprias
 * - ferias / feriado / folga .......... fora da contagem
 * Atraso compara a 1ª batida 'entrada' com a entrada do turno.
 * Devendo: falta injustificada desconta a jornada do dia; dia com par
 * entrada+saída compara trabalhado (menos almoço real, ou o previsto) com o
 * previsto — positivo vira extrasMin.
 */
function metricasDiarias(funcionarioId: number, de: string, limite: string): MetricaDia[] {
  const dias = db
    .prepare(
      `SELECT e.data, e.status, t.id AS turno_id,
              t.entrada, t.saida, t.intervalo_inicio, t.intervalo_fim
       FROM escala_dias e LEFT JOIN turnos t ON t.id = e.turno_id
       WHERE e.funcionario_id = ? AND e.data BETWEEN ? AND ?
         AND e.status IN ('trabalha', 'sem_cobertura', 'falta', 'atestado')
       ORDER BY e.data`,
    )
    .all(funcionarioId, de, limite) as {
    data: string;
    status: string;
    turno_id: number | null;
    entrada: string | null;
    saida: string | null;
    intervalo_inicio: string | null;
    intervalo_fim: string | null;
  }[];

  const pontos = db
    .prepare(
      `SELECT tipo, batido_em FROM pontos
       WHERE funcionario_id = ? AND substr(batido_em, 1, 10) BETWEEN ? AND ? ORDER BY batido_em`,
    )
    .all(funcionarioId, de, limite) as { tipo: string; batido_em: string }[];
  const porDia = new Map<string, { tipo: string; batido_em: string }[]>();
  for (const p of pontos) {
    const data = p.batido_em.slice(0, 10);
    if (!porDia.has(data)) porDia.set(data, []);
    porDia.get(data)!.push(p);
  }

  const faltasInjustificadas = new Set(
    (
      db
        .prepare('SELECT data FROM faltas WHERE funcionario_id = ? AND justificada = 0 AND data BETWEEN ? AND ?')
        .all(funcionarioId, de, limite) as { data: string }[]
    ).map((f) => f.data),
  );

  const resultado: MetricaDia[] = [];
  for (const dia of dias) {
    const turno: TurnoHorario | null =
      dia.entrada && dia.saida
        ? { entrada: dia.entrada, saida: dia.saida, intervalo_inicio: dia.intervalo_inicio, intervalo_fim: dia.intervalo_fim }
        : null;
    const previstoMin = turno ? duracaoTrabalhoMin(turno) : JORNADA_PADRAO_MIN;
    const base = { data: dia.data, diaSemana: diaSemanaDe(dia.data), turnoId: dia.turno_id, atrasoMin: 0, devendoMin: 0, extrasMin: 0 };

    if (dia.status === 'trabalha') {
      const batidas = porDia.get(dia.data) ?? [];
      const batEntrada = batidas.find((b) => b.tipo === 'entrada');
      const batSaida = [...batidas].reverse().find((b) => b.tipo === 'saida');
      if (!batEntrada) {
        resultado.push({ ...base, categoria: 'sem_registro' });
        continue;
      }
      let atrasoMin = 0;
      if (turno) atrasoMin = Math.max(0, minutosDoDia(batEntrada.batido_em) - hhmmParaMinutos(turno.entrada));
      let devendoMin = 0;
      let extrasMin = 0;
      if (batSaida) {
        const batSaidaAlmoco = batidas.find((b) => b.tipo === 'saida_almoco');
        const batRetorno = batidas.find((b) => b.tipo === 'retorno_almoco');
        let trabalhado = minutosDoDia(batSaida.batido_em) - minutosDoDia(batEntrada.batido_em);
        if (trabalhado < 0) trabalhado += 1440; // turno que cruza a meia-noite
        if (batSaidaAlmoco && batRetorno) {
          trabalhado -= Math.max(0, minutosDoDia(batRetorno.batido_em) - minutosDoDia(batSaidaAlmoco.batido_em));
        } else if (turno?.intervalo_inicio && turno.intervalo_fim) {
          trabalhado -= Math.max(0, hhmmParaMinutos(turno.intervalo_fim) - hhmmParaMinutos(turno.intervalo_inicio));
        }
        if (trabalhado < previstoMin) devendoMin = previstoMin - trabalhado;
        else extrasMin = trabalhado - previstoMin;
      }
      resultado.push({ ...base, categoria: 'presente', atrasoMin, devendoMin, extrasMin });
    } else if (dia.status === 'falta') {
      const devendoMin = faltasInjustificadas.has(dia.data) ? previstoMin : 0;
      resultado.push({ ...base, categoria: 'falta', devendoMin });
    } else {
      resultado.push({ ...base, categoria: dia.status as Categoria });
    }
  }
  return resultado;
}

const contar = (dias: MetricaDia[], cat: Categoria) => dias.filter((d) => d.categoria === cat).length;
const somar = (dias: MetricaDia[], campo: 'atrasoMin' | 'devendoMin' | 'extrasMin') => dias.reduce((s, d) => s + d[campo], 0);
const presencaPctDe = (dias: MetricaDia[]) => {
  const pres = contar(dias, 'presente');
  const base = pres + contar(dias, 'falta') + contar(dias, 'sem_cobertura');
  return base === 0 ? null : Math.round((pres / base) * 100);
};

/**
 * Ranking por funcionário no período (somente dias passados).
 */
rotasRelatorios.get('/presenca', exigirGerente, (req, res) => {
  const de = dataSchema.parse(req.query.de);
  const ate = dataSchema.parse(req.query.ate);
  const limite = ate > hoje() ? hoje() : ate;

  const funcionarios = db
    .prepare("SELECT id, nome, cargo FROM funcionarios WHERE ativo = 1 ORDER BY nome")
    .all() as { id: number; nome: string; cargo: string | null }[];

  const faltasStmt = db.prepare(
    'SELECT justificada, COUNT(*) AS total FROM faltas WHERE funcionario_id = ? AND data BETWEEN ? AND ? GROUP BY justificada',
  );

  const ranking = funcionarios.map((f) => {
    const dias = metricasDiarias(f.id, de, limite);
    const presentes = contar(dias, 'presente');
    const semRegistro = contar(dias, 'sem_registro');
    const faltas = contar(dias, 'falta');
    const atestados = contar(dias, 'atestado');
    const buracos = contar(dias, 'sem_cobertura');
    const atrasoMinTotal = somar(dias, 'atrasoMin');
    const diasAtrasado = dias.filter(
      (d) => d.categoria === 'presente' && d.atrasoMin > TOLERANCIA_ATRASO_MIN,
    ).length;

    const faltasDetalhe = faltasStmt.all(f.id, de, limite) as { justificada: number; total: number }[];
    const faltasJustificadas = faltasDetalhe.find((x) => x.justificada === 1)?.total ?? 0;
    const faltasInjustificadas = faltasDetalhe.find((x) => x.justificada === 0)?.total ?? 0;

    return {
      funcionarioId: f.id,
      nome: f.nome,
      cargo: f.cargo,
      diasTrabalho: dias.length,
      presentes,
      semRegistro,
      faltas,
      faltasJustificadas,
      faltasInjustificadas,
      atestados,
      buracos,
      presencaPct: presencaPctDe(dias),
      atrasoMinTotal,
      diasAtrasado,
      mediaAtrasoMin: presentes === 0 ? null : Math.round(atrasoMinTotal / presentes),
      devendoMin: somar(dias, 'devendoMin'),
      extrasMin: somar(dias, 'extrasMin'),
      atencao: faltasInjustificadas >= 2 || buracos > 0 || semRegistro >= 3,
    };
  });

  ranking.sort((a, b) => (b.presencaPct ?? -1) - (a.presencaPct ?? -1));
  res.json({ de, ate: limite, ranking });
});

/** Segunda-feira (início da semana) de uma data. */
const segundaDaSemana = (data: string) => {
  const dow = diaSemanaDe(data); // 0=dom
  const recuo = (dow + 6) % 7;
  return somarDias(data, -recuo);
};

const ROTULO_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const ddmm = (data: string) => `${data.slice(8)}/${data.slice(5, 7)}`;

const esquemaSerie = z.object({
  de: dataSchema,
  ate: dataSchema,
  agrupar: z.enum(['semana', 'mes', 'ano']).default('semana'),
  funcionarioId: z.coerce.number().int().positive().optional(),
});

/**
 * Série temporal de frequência: presentes/faltas/atestados/buracos/sem
 * registro + atraso e horas devendo por semana, mês ou ano. Com
 * funcionarioId, limita a uma pessoa; sem ele, a equipe inteira.
 */
rotasRelatorios.get('/serie', exigirGerente, (req, res) => {
  const { de, ate, agrupar, funcionarioId } = esquemaSerie.parse(req.query);
  const limite = ate > hoje() ? hoje() : ate;

  const funcionarios = funcionarioId
    ? ([{ id: funcionarioId }] as { id: number }[])
    : (db.prepare('SELECT id FROM funcionarios WHERE ativo = 1').all() as { id: number }[]);

  const dias: MetricaDia[] = funcionarios.flatMap((f) => metricasDiarias(f.id, de, limite));

  const baldes = new Map<string, MetricaDia[]>();
  for (const d of dias) {
    const chave =
      agrupar === 'mes' ? d.data.slice(0, 7) : agrupar === 'ano' ? d.data.slice(0, 4) : segundaDaSemana(d.data);
    if (!baldes.has(chave)) baldes.set(chave, []);
    baldes.get(chave)!.push(d);
  }

  const periodos = [...baldes.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([chave, grupo]) => {
      const rotulo =
        agrupar === 'mes'
          ? `${ROTULO_MES[Number(chave.slice(5)) - 1]}/${chave.slice(2, 4)}`
          : agrupar === 'ano'
            ? chave
            : `${ddmm(chave)}–${ddmm(somarDias(chave, 6))}`;
      return {
        rotulo,
        presentes: contar(grupo, 'presente'),
        faltas: contar(grupo, 'falta'),
        atestados: contar(grupo, 'atestado'),
        semRegistro: contar(grupo, 'sem_registro'),
        buracos: contar(grupo, 'sem_cobertura'),
        atrasoMin: somar(grupo, 'atrasoMin'),
        devendoMin: somar(grupo, 'devendoMin'),
        presencaPct: presencaPctDe(grupo),
      };
    });

  res.json({ de, ate: limite, agrupar, periodos });
});

const NOMES_DIA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Recortes da equipe: frequência por dia da semana e por turno. */
rotasRelatorios.get('/dimensoes', exigirGerente, (req, res) => {
  const de = dataSchema.parse(req.query.de);
  const ate = dataSchema.parse(req.query.ate);
  const limite = ate > hoje() ? hoje() : ate;

  const funcionarios = db.prepare('SELECT id FROM funcionarios WHERE ativo = 1').all() as { id: number }[];
  const dias = funcionarios.flatMap((f) => metricasDiarias(f.id, de, limite));

  const diasSemana = NOMES_DIA.map((nome, dow) => {
    const grupo = dias.filter((d) => d.diaSemana === dow);
    const pres = contar(grupo, 'presente');
    return {
      dia: dow,
      nome,
      presentes: pres,
      faltas: contar(grupo, 'falta'),
      atestados: contar(grupo, 'atestado'),
      presencaPct: presencaPctDe(grupo),
      atrasoMedioMin: pres === 0 ? null : Math.round(somar(grupo, 'atrasoMin') / pres),
    };
  });

  const turnos = db.prepare('SELECT id, nome, cor FROM turnos WHERE ativo = 1 ORDER BY entrada').all() as {
    id: number;
    nome: string;
    cor: string;
  }[];
  const porTurno = turnos.map((t) => {
    const grupo = dias.filter((d) => d.turnoId === t.id);
    const pres = contar(grupo, 'presente');
    return {
      turnoId: t.id,
      nome: t.nome,
      cor: t.cor,
      presentes: pres,
      faltas: contar(grupo, 'falta'),
      atestados: contar(grupo, 'atestado'),
      buracos: contar(grupo, 'sem_cobertura'),
      presencaPct: presencaPctDe(grupo),
      atrasoMedioMin: pres === 0 ? null : Math.round(somar(grupo, 'atrasoMin') / pres),
    };
  });

  res.json({ de, ate: limite, diasSemana, turnos: porTurno });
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
