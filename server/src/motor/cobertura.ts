import { db } from '../db.js';
import { ErroNegocio, naoEncontrado } from '../erros.js';
import {
  LIMITES_PADRAO,
  duracaoTrabalhoMin,
  somarDias,
  validarSequencia,
  type DiaPlanejado,
  type LimitesJornada,
  type TurnoHorario,
} from './regrasTrabalhistas.js';
import { buscarTurno, diasPlanejados } from './geradorEscala.js';
import { notificar, notificarGestao, usuarioDoFuncionario } from '../notificacoes.js';

/**
 * Sugestão e atribuição de cobertura (SDD 2.5): quando um dia fica
 * "sem cobertura", o sistema lista quem pode cobrir sem violar as
 * regras trabalhistas; a escolha é sempre humana.
 */

interface FuncionarioMinimo {
  id: number;
  nome: string;
  jornada_semanal_min: number;
  jornada_diaria_min: number;
  extras_diarios_max_min: number;
}

function limitesDo(f: FuncionarioMinimo): LimitesJornada {
  return {
    diarioMaxMin: f.jornada_diaria_min + f.extras_diarios_max_min,
    semanalMaxMin: f.jornada_semanal_min + f.extras_diarios_max_min * 6,
    descansoMinMin: LIMITES_PADRAO.descansoMinMin,
  };
}

/** Sequência de dias do funcionário ao redor da data (janela de ±14 dias alinhada às semanas). */
function sequenciaAoRedor(funcionarioId: number, data: string): { dias: DiaPlanejado[]; de: string; ate: string } {
  const de = somarDias(data, -14);
  const ate = somarDias(data, 14);
  return { dias: diasPlanejados(funcionarioId, de, ate), de, ate };
}

/** Devolve as violações se o funcionário trabalhar `turno` em `data` (sem gravar). */
export function violacoesAoCobrir(funcionarioId: number, data: string, turno: TurnoHorario): string[] {
  const f = db
    .prepare('SELECT id, nome, jornada_semanal_min, jornada_diaria_min, extras_diarios_max_min FROM funcionarios WHERE id = ?')
    .get(funcionarioId) as FuncionarioMinimo | undefined;
  if (!f) throw naoEncontrado('Funcionário não encontrado.');
  const { dias } = sequenciaAoRedor(funcionarioId, data);
  const simulado = dias.map((d) => (d.data === data ? { data, trabalha: true, turno } : d));
  // Se a data não existir na janela (funcionário sem escala projetada), inclui o dia.
  if (!simulado.some((d) => d.data === data)) {
    simulado.push({ data, trabalha: true, turno });
    simulado.sort((a, b) => a.data.localeCompare(b.data));
  }
  return validarSequencia(simulado, limitesDo(f)).map((v) => v.mensagem);
}

export interface SugestaoCobertura {
  funcionarioId: number;
  nome: string;
  horasSemanaMin: number;
}

/**
 * Quem pode cobrir o dia `data`: funcionários ativos (exceto o ausente)
 * que estão de folga nesse dia e cuja inclusão do turno não viola regras.
 * Ordenados por quem tem menos horas na semana (decisão provisória SDD 18.1).
 */
export function sugerirSubstitutos(data: string, ausenteId: number, turnoId: number): SugestaoCobertura[] {
  const turno = buscarTurno(turnoId);
  if (!turno) throw naoEncontrado('Turno do dia sem cobertura não encontrado.');

  const candidatos = db
    .prepare(
      `SELECT f.id, f.nome, f.jornada_semanal_min, f.jornada_diaria_min, f.extras_diarios_max_min, e.status
       FROM funcionarios f
       LEFT JOIN escala_dias e ON e.funcionario_id = f.id AND e.data = ?
       WHERE f.ativo = 1 AND f.id != ?`,
    )
    .all(data, ausenteId) as (FuncionarioMinimo & { status: string | null })[];

  const sugestoes: SugestaoCobertura[] = [];
  for (const c of candidatos) {
    // Só sugere quem está de folga ou sem escala (não troca turno de quem já trabalha).
    if (c.status !== null && c.status !== 'folga') continue;
    const violacoes = violacoesAoCobrir(c.id, data, turno);
    if (violacoes.length > 0) continue;
    const { dias } = sequenciaAoRedor(c.id, data);
    const semana = dias.filter((d) => d.trabalha && d.turno).reduce((acc, d) => acc + duracaoTrabalhoMin(d.turno!), 0);
    sugestoes.push({ funcionarioId: c.id, nome: c.nome, horasSemanaMin: semana });
  }
  sugestoes.sort((a, b) => a.horasSemanaMin - b.horasSemanaMin);
  return sugestoes;
}

/**
 * Atribui a cobertura de `data` do funcionário `ausenteId` ao `substitutoId`.
 * O dia do ausente sai de 'sem_cobertura' para o status da ausência
 * (falta, atestado ou férias); o substituto ganha o turno como 'cobertura'.
 */
export function atribuirCobertura(data: string, ausenteId: number, substitutoId: number, porUsuarioId: number): void {
  const buraco = db
    .prepare("SELECT * FROM escala_dias WHERE funcionario_id = ? AND data = ? AND status = 'sem_cobertura'")
    .get(ausenteId, data) as { id: number; turno_id: number | null; ausencia_tipo: string | null } | undefined;
  if (!buraco) throw new ErroNegocio(404, 'SEM_BURACO', 'Esse dia não está sem cobertura.');
  if (!buraco.turno_id) throw new ErroNegocio(400, 'VALIDACAO_FALHOU', 'O dia sem cobertura não tem turno para repassar.');

  const turno = buscarTurno(buraco.turno_id);
  if (!turno) throw naoEncontrado('Turno não encontrado.');

  const violacoes = violacoesAoCobrir(substitutoId, data, turno);
  if (violacoes.length > 0) {
    throw new ErroNegocio(400, 'REGRA_TRABALHISTA', 'Esse funcionário não pode cobrir: ' + violacoes[0]);
  }

  const substituto = db.prepare('SELECT nome FROM funcionarios WHERE id = ? AND ativo = 1').get(substitutoId) as
    | { nome: string }
    | undefined;
  if (!substituto) throw naoEncontrado('Funcionário substituto não encontrado.');
  const ausente = db.prepare('SELECT nome FROM funcionarios WHERE id = ?').get(ausenteId) as { nome: string } | undefined;

  const transacao = db.transaction(() => {
    // O ausente volta ao status verdadeiro da ausência.
    db.prepare("UPDATE escala_dias SET status = ?, ausencia_tipo = NULL, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(
      buraco.ausencia_tipo ?? 'falta',
      buraco.id,
    );
    // O substituto recebe o turno do dia (cria a linha se não existir).
    db.prepare(
      `INSERT INTO escala_dias (funcionario_id, data, turno_id, status, origem, cobre_funcionario_id)
       VALUES (?, ?, ?, 'trabalha', 'cobertura', ?)
       ON CONFLICT (funcionario_id, data)
       DO UPDATE SET turno_id = excluded.turno_id, status = 'trabalha', origem = 'cobertura',
                     cobre_funcionario_id = excluded.cobre_funcionario_id,
                     atualizado_em = datetime('now', 'localtime')`,
    ).run(substitutoId, data, buraco.turno_id, ausenteId);
  });
  transacao();

  const uidSubstituto = usuarioDoFuncionario(substitutoId);
  if (uidSubstituto) {
    notificar(
      [uidSubstituto],
      'cobertura_atribuida',
      'Sua escala mudou',
      `Você foi escalado para cobrir ${ausente?.nome ?? 'um colega'} em ${data} no turno "${turno.nome}".`,
      { data, turnoId: buraco.turno_id, cobrindo: ausenteId },
    );
  }
  notificarGestao('cobertura_atribuida', 'Cobertura atribuída', `${substituto.nome} vai cobrir ${ausente?.nome ?? 'o buraco'} em ${data}.`, {
    data,
    substitutoId,
    ausenteId,
    por: porUsuarioId,
  });
}
