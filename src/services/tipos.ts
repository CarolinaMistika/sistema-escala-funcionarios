// Tipos compartilhados com o backend + helpers de data do domínio.

export interface Turno {
  id: number;
  nome: string;
  entrada: string;
  saida: string;
  intervaloInicio: string | null;
  intervaloFim: string | null;
  cor: string;
  ativo: boolean;
}

export interface Padrao {
  id: number;
  nome: string;
  ativo: boolean;
  /** A cada quantos domingos a folga cai no domingo (0 = não programada). */
  domingoFolgaN: number;
  totalFuncionarios: number;
  ciclo: ({ tipo: 'folga' } | { tipo: 'turno'; turnoId: number; turnoNome: string })[];
  diasTrabalho: number;
  diasFolga: number;
}

export interface Funcionario {
  id: number;
  nome: string;
  cargo: string | null;
  telefone: string | null;
  fotoUrl: string | null;
  dataAdmissao: string | null;
  jornadaSemanalMin: number;
  jornadaDiariaMin: number;
  extrasDiariosMaxMin: number;
  usuarioId: number | null;
  ativo: boolean;
  padraoAtual: { id: number; nome: string; desde: string } | null;
}

export type StatusDia = 'trabalha' | 'folga' | 'ferias' | 'feriado' | 'falta' | 'atestado' | 'sem_cobertura';

export interface DiaEscala {
  id: number;
  funcionarioId: number;
  funcionarioNome?: string;
  data: string;
  status: StatusDia;
  origem: 'padrao' | 'manual' | 'cobertura';
  cobrindo: { funcionarioId: number; nome: string } | null;
  ausenciaTipo?: 'falta' | 'atestado' | 'ferias' | null;
  turno: {
    id: number;
    nome: string;
    cor: string;
    entrada: string;
    saida: string;
    intervaloInicio: string | null;
    intervaloFim: string | null;
  } | null;
}

export interface SugestaoCobertura {
  funcionarioId: number;
  nome: string;
  horasSemanaMin: number;
}

export interface Feriado {
  id: number;
  data: string;
  nome: string;
  fecha: boolean;
  anual: boolean;
}

export interface Solicitacao {
  id: number;
  funcionarioId: number;
  funcionarioNome?: string;
  tipo: 'falta' | 'atestado' | 'ferias';
  tipoRotulo: string;
  dataInicio: string;
  dataFim: string;
  motivo: string | null;
  temArquivo: boolean;
  status: 'pendente' | 'aprovada' | 'recusada';
  respondidoEm: string | null;
  respostaMotivo: string | null;
  criadoEm: string;
}

export interface Notificacao {
  id: number;
  tipo: string;
  titulo: string;
  texto: string;
  dados: Record<string, unknown> | null;
  lida: boolean;
  criadoEm: string;
}

export interface Batida {
  id: number;
  tipo: 'entrada' | 'saida_almoco' | 'retorno_almoco' | 'saida';
  rotulo: string;
  batidoEm: string;
  local: { lat: number; lng: number; precisaoM: number | null } | null;
  origem: 'proprio' | 'admin';
  funcionarioId?: number;
  funcionarioNome?: string;
}

export interface RankingPresenca {
  funcionarioId: number;
  nome: string;
  cargo: string | null;
  diasTrabalho: number;
  presentes: number;
  semRegistro: number;
  faltas: number;
  faltasJustificadas: number;
  faltasInjustificadas: number;
  atestados: number;
  buracos: number;
  presencaPct: number | null;
  atrasoMinTotal: number;
  diasAtrasado: number;
  mediaAtrasoMin: number | null;
  devendoMin: number;
  extrasMin: number;
  atencao: boolean;
}

export interface DiaFrequencia {
  data: string;
  status: string;
  origem: string;
  turno_nome: string | null;
  turno_cor: string | null;
  batidas: number;
}

export interface PeriodoSerie {
  rotulo: string;
  presentes: number;
  faltas: number;
  atestados: number;
  semRegistro: number;
  buracos: number;
  atrasoMin: number;
  devendoMin: number;
  presencaPct: number | null;
}

export interface DimensaoDiaSemana {
  dia: number;
  nome: string;
  presentes: number;
  faltas: number;
  atestados: number;
  presencaPct: number | null;
  atrasoMedioMin: number | null;
}

export interface DimensaoTurno {
  turnoId: number;
  nome: string;
  cor: string;
  presentes: number;
  faltas: number;
  atestados: number;
  buracos: number;
  presencaPct: number | null;
  atrasoMedioMin: number | null;
}

// ---------- helpers de data ----------

export function hojeISO(): string {
  return new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD no fuso local
}

export function mesAtual(): string {
  return hojeISO().slice(0, 7);
}

export function formatarDataLocal(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

export function nomeMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  const nome = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

export function deslocarMes(mes: string, passos: number): string {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + passos, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function duracaoMinutos(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

/** Rótulo e cor de cada status de dia, para o calendário e listas. */
export const STATUS_DIA: Record<StatusDia, { rotulo: string; cor: string; corTexto: string }> = {
  trabalha: { rotulo: 'Trabalha', cor: '#e0f2fe', corTexto: '#075985' },
  folga: { rotulo: 'Folga', cor: '#f1f5f9', corTexto: '#475569' },
  ferias: { rotulo: 'Férias', cor: '#dcfce7', corTexto: '#166534' },
  feriado: { rotulo: 'Feriado', cor: '#fef9c3', corTexto: '#854d0e' },
  falta: { rotulo: 'Falta', cor: '#fee2e2', corTexto: '#991b1b' },
  atestado: { rotulo: 'Atestado', cor: '#ffedd5', corTexto: '#9a3412' },
  sem_cobertura: { rotulo: 'Sem cobertura', cor: '#fecdd3', corTexto: '#9f1239' },
};
