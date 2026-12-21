import { db } from '../db.js';
import { domingoDeFolga, ehDomingo, hoje, somarDias, type DiaPlanejado, type TurnoHorario } from './regrasTrabalhistas.js';

/**
 * Gerador e mantenedor da escala materializada (`escala_dias`).
 *
 * - projetarFuncionario: preenche dias faltantes a partir do ciclo do
 *   padrão vigente do funcionário (âncora = data_inicio da vigência).
 *   Nunca sobrescreve linhas existentes — ajustes manuais e status de
 *   ausência (falta/atestado/férias/sem cobertura) são preservados.
 * - Eventos (feriado, férias, falta, atestado, cobertura) são aplicados
 *   pelas rotas chamando as funções de marcação abaixo.
 */

export interface CicloDia {
  tipo: 'turno' | 'folga';
  turnoId?: number;
}

interface Vigencia {
  id: number;
  padrao_id: number;
  data_inicio: string;
  data_fim: string | null;
  domingo_folga_n: number;
  ciclo: CicloDia[];
}

interface TurnoLinha extends TurnoHorario {
  id: number;
  nome: string;
}

export function horizonteProjecao(): string {
  const meses = Number(
    (db.prepare("SELECT valor FROM configuracoes WHERE chave = 'horizonte_meses'").get() as { valor: string } | undefined)?.valor ?? '3',
  );
  return somarDias(hoje(), Math.max(1, meses) * 31);
}

function diffDias(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000);
}

function vigenciasDoFuncionario(funcionarioId: number): Vigencia[] {
  const linhas = db
    .prepare(
      `SELECT fe.id, fe.padrao_id, fe.data_inicio, fe.data_fim, p.ciclo_json, p.domingo_folga_n
       FROM funcionario_escalas fe JOIN padroes_escala p ON p.id = fe.padrao_id
       WHERE fe.funcionario_id = ? AND fe.ativo = 1
       ORDER BY fe.data_inicio`,
    )
    .all(funcionarioId) as { id: number; padrao_id: number; data_inicio: string; data_fim: string | null; domingo_folga_n: number; ciclo_json: string }[];
  return linhas.map((l) => ({ ...l, ciclo: JSON.parse(l.ciclo_json) as CicloDia[] }));
}

function turnoDaPosicao(ciclo: CicloDia[], posicao: number): { trabalha: boolean; turnoId: number | null } {
  const dia = ciclo[posicao];
  if (dia.tipo === 'folga' || !dia.turnoId) return { trabalha: false, turnoId: null };
  return { trabalha: true, turnoId: dia.turnoId };
}

/**
 * Preenche escala_dias do funcionário de `de` até `ate` (inclusive)
 * conforme o ciclo vigente em cada data. Linhas existentes são preservadas.
 */
export function projetarFuncionario(funcionarioId: number, de: string, ate: string): number {
  const vigencias = vigenciasDoFuncionario(funcionarioId);
  if (vigencias.length === 0) return 0;

  const inserir = db.prepare(
    `INSERT INTO escala_dias (funcionario_id, data, turno_id, status, origem)
     VALUES (?, ?, ?, ?, 'padrao')
     ON CONFLICT (funcionario_id, data) DO NOTHING`,
  );

  const feriadosFecha = new Set(
    (db.prepare("SELECT data FROM feriados WHERE ativo = 1 AND fecha = 1").all() as { data: string }[]).map((f) => f.data),
  );
  const feriadosAnuais = new Set(
    (db.prepare("SELECT data FROM feriados WHERE ativo = 1 AND fecha = 1 AND anual = 1").all() as { data: string }[]).map(
      (f) => f.data.slice(5),
    ),
  );

  let criados = 0;
  const transacao = db.transaction(() => {
    for (let data = de; data <= ate; data = somarDias(data, 1)) {
      const vig = vigencias.find((v) => v.data_inicio <= data && (v.data_fim === null || data <= v.data_fim));
      if (!vig || vig.ciclo.length === 0) continue;
      const posicao = ((diffDias(vig.data_inicio, data) % vig.ciclo.length) + vig.ciclo.length) % vig.ciclo.length;
      let { trabalha, turnoId } = turnoDaPosicao(vig.ciclo, posicao);
      // Folga dominical programada do padrão: a cada N domingos o dia vira
      // folga mesmo caindo num dia de trabalho do ciclo (Lei 10.101/2000).
      if (trabalha && ehDomingo(data) && domingoDeFolga(vig.data_inicio, vig.domingo_folga_n, data)) {
        trabalha = false;
        turnoId = null;
      }
      const ehFeriado = feriadosFecha.has(data) || feriadosAnuais.has(data.slice(5));
      let status: string;
      let turno = turnoId;
      if (!trabalha) status = 'folga';
      else if (ehFeriado) {
        status = 'feriado';
        turno = null;
      } else status = 'trabalha';
      const r = inserir.run(funcionarioId, data, turno, status);
      criados += Number(r.changes);
    }
  });
  transacao();
  return criados;
}

/** Projeta todos os funcionários ativos até o horizonte configurado. */
export function projetarTodos(ate = horizonteProjecao()): number {
  const funcionarios = db.prepare('SELECT id, data_admissao FROM funcionarios WHERE ativo = 1').all() as {
    id: number;
    data_admissao: string | null;
  }[];
  let criados = 0;
  for (const f of funcionarios) {
    const de = f.data_admissao && f.data_admissao > hoje() ? f.data_admissao : hoje();
    criados += projetarFuncionario(f.id, de, ate);
  }
  return criados;
}

/** Dias planejados de um funcionário num período (para validação CLT). */
export function diasPlanejados(funcionarioId: number, de: string, ate: string): DiaPlanejado[] {
  const linhas = db
    .prepare(
      `SELECT e.data, e.status, t.entrada, t.saida, t.intervalo_inicio, t.intervalo_fim
       FROM escala_dias e LEFT JOIN turnos t ON t.id = e.turno_id
       WHERE e.funcionario_id = ? AND e.data BETWEEN ? AND ? ORDER BY e.data`,
    )
    .all(funcionarioId, de, ate) as {
    data: string;
    status: string;
    entrada: string | null;
    saida: string | null;
    intervalo_inicio: string | null;
    intervalo_fim: string | null;
  }[];
  return linhas.map((l) => ({
    data: l.data,
    trabalha: l.status === 'trabalha' && l.entrada !== null,
    turno:
      l.status === 'trabalha' && l.entrada && l.saida
        ? { entrada: l.entrada, saida: l.saida, intervalo_inicio: l.intervalo_inicio, intervalo_fim: l.intervalo_fim }
        : null,
  }));
}

/**
 * Aplica a situação real aos dias já gerados, respeitando ajustes
 * manuais (origem 'manual'/'cobertura' nunca são sobrescritos).
 * Chamado quando entram feriado novo, férias ou para manutenção diária.
 */
export function reaplicarMarcadores(funcionarioId: number, de: string, ate: string): void {
  const linhas = db
    .prepare(
      `SELECT id, data, status, origem, turno_id, ausencia_tipo FROM escala_dias
       WHERE funcionario_id = ? AND data BETWEEN ? AND ?`,
    )
    .all(funcionarioId, de, ate) as {
    id: number;
    data: string;
    status: string;
    origem: string;
    turno_id: number | null;
    ausencia_tipo: string | null;
  }[];
  if (linhas.length === 0) return;

  const feriados = db.prepare("SELECT data, fecha, anual FROM feriados WHERE ativo = 1").all() as {
    data: string;
    fecha: number;
    anual: number;
  }[];
  const feriadoFechaDia = new Set<string>();
  const feriadoFechaMesDia = new Set<string>();
  for (const f of feriados) {
    if (f.fecha !== 1) continue;
    feriadoFechaDia.add(f.data);
    if (f.anual === 1) feriadoFechaMesDia.add(f.data.slice(5));
  }

  const ferias = db
    .prepare('SELECT data_inicio, data_fim FROM ferias WHERE funcionario_id = ?')
    .all(funcionarioId) as { data_inicio: string; data_fim: string }[];

  const emFerias = (data: string) => ferias.some((f) => f.data_inicio <= data && data <= f.data_fim);

  const atualizar = db.prepare('UPDATE escala_dias SET status = ?, atualizado_em = datetime(\'now\', \'localtime\') WHERE id = ?');
  const transacao = db.transaction(() => {
    for (const l of linhas) {
      if (l.origem !== 'padrao') continue; // ajuste humano tem prioridade
      if (l.status === 'falta' || l.status === 'atestado' || l.status === 'sem_cobertura') continue; // ausência registrada tem prioridade
      const feriadoFecha = feriadoFechaDia.has(l.data) || feriadoFechaMesDia.has(l.data.slice(5));
      if (emFerias(l.data)) {
        if (l.status !== 'ferias') atualizar.run('ferias', l.id);
        continue;
      }
      if (feriadoFecha && l.status === 'trabalha') {
        atualizar.run('feriado', l.id);
        continue;
      }
      if (!feriadoFecha && l.status === 'feriado') {
        atualizar.run(l.turno_id ? 'trabalha' : 'folga', l.id);
        continue;
      }
      if (!emFerias(l.data) && l.status === 'ferias') {
        atualizar.run(l.turno_id ? 'trabalha' : 'folga', l.id);
      }
    }
  });
  transacao();
}

/** Reaplica marcadores para todos os funcionários ativos. */
export function reaplicarMarcadoresTodos(de = hoje(), ate = horizonteProjecao()): void {
  const funcionarios = db.prepare('SELECT id FROM funcionarios WHERE ativo = 1').all() as { id: number }[];
  for (const f of funcionarios) reaplicarMarcadores(f.id, de, ate);
}

/**
 * Refaz a projeção futura dos funcionários vinculados a um padrão.
 * Apaga só os dias futuros gerados pelo padrão puro (trabalha/folga/feriado);
 * ajustes manuais, coberturas, férias e ausências registradas são preservados.
 * Usado quando o ciclo ou a folga dominical do padrão muda (SDD RFP-03).
 */
export function reprojetarPadrao(padraoId: number): void {
  const vinculados = db
    .prepare('SELECT DISTINCT funcionario_id FROM funcionario_escalas WHERE padrao_id = ? AND ativo = 1 AND data_fim IS NULL')
    .all(padraoId) as { funcionario_id: number }[];
  const limpar = db.prepare(
    `DELETE FROM escala_dias WHERE funcionario_id = ? AND data >= ? AND origem = 'padrao'
     AND status IN ('trabalha', 'folga', 'feriado')`,
  );
  for (const { funcionario_id } of vinculados) {
    limpar.run(funcionario_id, hoje());
    projetarFuncionario(funcionario_id, hoje(), horizonteProjecao());
    reaplicarMarcadores(funcionario_id, hoje(), horizonteProjecao());
  }
}

export function buscarTurno(turnoId: number): TurnoLinha | undefined {
  return db.prepare('SELECT id, nome, entrada, saida, intervalo_inicio, intervalo_fim FROM turnos WHERE id = ?').get(turnoId) as
    | TurnoLinha
    | undefined;
}
