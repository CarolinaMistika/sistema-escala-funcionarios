/**
 * Regras trabalhistas da escala (SDD 2.6 e 5.5). Módulo isolado e puro:
 * recebe uma sequência de dias planejados e devolve as violações em
 * linguagem simples. É usado para validar padrão de escala, ajuste
 * manual de um dia e atribuição de cobertura — sempre o mesmo código.
 *
 * Convenções:
 * - horários são textos 'HH:MM'; saída <= entrada significa que o turno
 *   cruza a meia-noite (ex.: 12x36 noturno 19:00 -> 07:00);
 * - 'trabalha = false' ou turno nulo = dia de folga/ausência;
 * - datas no formato 'AAAA-MM-DD', tratadas como dias corridos.
 */

export interface TurnoHorario {
  entrada: string;
  saida: string;
  intervalo_inicio: string | null;
  intervalo_fim: string | null;
}

export interface DiaPlanejado {
  data: string;
  trabalha: boolean;
  turno: TurnoHorario | null;
}

export interface LimitesJornada {
  /** Máximo de trabalho por dia (jornada diária + extras permitidos). */
  diarioMaxMin: number;
  /** Máximo de trabalho na semana (segunda a domingo). */
  semanalMaxMin: number;
  /** Descanso mínimo entre o fim de um turno e o início do próximo (11h = 660). */
  descansoMinMin: number;
}

export interface Violacao {
  codigo: 'JORNADA_DIARIA' | 'JORNADA_SEMANAL' | 'INTERJORNADA' | 'FOLGA_SEMANAL' | 'FOLGA_DOMINICAL';
  mensagem: string;
  /** Data ligada à violação, quando faz sentido. */
  data?: string;
}

export const LIMITES_PADRAO: LimitesJornada = {
  diarioMaxMin: 480 + 120, // 8h + até 2h extras
  semanalMaxMin: 2640 + 720, // 44h + até 2h extras x 6 dias
  descansoMinMin: 660,
};

export function hhmmParaMinutos(texto: string): number {
  const [h, m] = texto.split(':').map(Number);
  return h * 60 + m;
}

export function minutosParaHhmm(minutos: number): string {
  const m = ((minutos % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Duração trabalhada do turno em minutos (desconta o intervalo). */
export function duracaoTrabalhoMin(turno: TurnoHorario): number {
  const ini = hhmmParaMinutos(turno.entrada);
  let fim = hhmmParaMinutos(turno.saida);
  if (fim <= ini) fim += 1440; // turno cruza a meia-noite
  let intervalo = 0;
  if (turno.intervalo_inicio && turno.intervalo_fim) {
    const iniI = hhmmParaMinutos(turno.intervalo_inicio);
    let fimI = hhmmParaMinutos(turno.intervalo_fim);
    if (fimI <= iniI) fimI += 1440;
    intervalo = fimI - iniI;
  }
  return fim - ini - intervalo;
}

/** Duração total do turno incluindo o intervalo (para o cálculo de descanso). */
export function duracaoTotalTurnoMin(turno: TurnoHorario): number {
  const ini = hhmmParaMinutos(turno.entrada);
  let fim = hhmmParaMinutos(turno.saida);
  if (fim <= ini) fim += 1440;
  return fim - ini;
}

function diaParaMs(data: string): number {
  const [a, m, d] = data.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

function msParaDia(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function somarDias(data: string, dias: number): string {
  return msParaDia(diaParaMs(data) + dias * 86400000);
}

/** Segunda-feira da semana da data (semana trabalhista: seg a dom). */
function inicioSemana(data: string): string {
  const ms = diaParaMs(data);
  const sem = new Date(ms).getUTCDay(); // 0=dom, 1=seg...
  const volta = sem === 0 ? 6 : sem - 1;
  return somarDias(data, -volta);
}

export function ehDomingo(data: string): boolean {
  return new Date(diaParaMs(data)).getUTCDay() === 0;
}

/**
 * Comércio: folga dominical a cada N domingos contados a partir de
 * `inicio` (a âncora da escala). O primeiro domingo >= inicio é o nº 1... 
 * na verdade o índice 0: a cada N domingos o N-ésimo, 2N-ésimo etc. folga.
 * n=1: todo domingo; n=3: um domingo a cada três (mínimo legal).
 */
export function domingoDeFolga(inicio: string, aCadaN: number, data: string): boolean {
  if (aCadaN <= 0 || !ehDomingo(data)) return false;
  let primeiro = inicio;
  while (!ehDomingo(primeiro)) primeiro = somarDias(primeiro, 1);
  if (data < primeiro) return false;
  const indice = (diaParaMs(data) - diaParaMs(primeiro)) / (7 * 86400000);
  return indice % aCadaN === 0;
}

/**
 * Valida a sequência de dias. Os dias devem vir em ordem; dias ausentes na
 * lista contam como folga (não-trabalhados) para a folga semanal.
 */
export function validarSequencia(dias: DiaPlanejado[], limites: LimitesJornada = LIMITES_PADRAO): Violacao[] {
  const violacoes: Violacao[] = [];
  const porData = new Map(dias.map((d) => [d.data, d]));

  // --- jornada diária ---
  for (const dia of dias) {
    if (!dia.trabalha || !dia.turno) continue;
    const dur = duracaoTrabalhoMin(dia.turno);
    if (dur > limites.diarioMaxMin) {
      violacoes.push({
        codigo: 'JORNADA_DIARIA',
        data: dia.data,
        mensagem: `O dia ${formatarData(dia.data)} passa do limite diário (${formatarDuracao(limites.diarioMaxMin)} de trabalho, já contando extras).`,
      });
    }
  }

  // --- descanso entre jornadas (interjornada 11h) ---
  const trabalhados = dias.filter((d) => d.trabalha && d.turno).sort((a, b) => a.data.localeCompare(b.data));
  for (let i = 0; i < trabalhados.length - 1; i++) {
    const atual = trabalhados[i];
    const proximo = trabalhados[i + 1];
    const fimAtualMin = diaParaMs(atual.data) / 60000 + hhmmParaMinutos(atual.turno!.entrada) + duracaoTotalTurnoMin(atual.turno!);
    const iniProxMin = diaParaMs(proximo.data) / 60000 + hhmmParaMinutos(proximo.turno!.entrada);
    const descanso = iniProxMin - fimAtualMin;
    if (descanso < limites.descansoMinMin) {
      violacoes.push({
        codigo: 'INTERJORNADA',
        data: proximo.data,
        mensagem: `Entre o fim do turno de ${formatarData(atual.data)} e o início de ${formatarData(proximo.data)} faltam as ${formatarDuracao(limites.descansoMinMin)} de descanso.`,
      });
    }
  }

  // --- folga semanal: nenhuma janela de 7 dias corridos sem folga ---
  if (dias.length > 0) {
    const datas = dias.map((d) => d.data).sort();
    const inicio = datas[0];
    const fim = datas[datas.length - 1];
    let seguidos = 0;
    for (let data = inicio; data <= fim; data = somarDias(data, 1)) {
      const dia = porData.get(data);
      seguidos = dia && dia.trabalha && dia.turno ? seguidos + 1 : 0;
      if (seguidos >= 7) {
        violacoes.push({
          codigo: 'FOLGA_SEMANAL',
          data,
          mensagem: `A sequência chega a ${seguidos} dias seguidos de trabalho em ${formatarData(data)}. Toda semana precisa de pelo menos 1 folga.`,
        });
        break; // basta a primeira ocorrência
      }
    }
  }

  // --- folga dominical: em toda janela de 3 domingos seguidos, ≥1 de folga ---
  // (Lei 10.101/2000, art. 6º, parágrafo único — comércio: o repouso cai num
  // domingo pelo menos uma vez a cada 3 semanas; Súmula 146 do TST.)
  {
    const domingos = dias.filter((d) => ehDomingo(d.data)).sort((a, b) => a.data.localeCompare(b.data));
    let seguidosTrabalhando = 0;
    for (const domingo of domingos) {
      seguidosTrabalhando = domingo.trabalha && domingo.turno ? seguidosTrabalhando + 1 : 0;
      if (seguidosTrabalhando >= 3) {
        violacoes.push({
          codigo: 'FOLGA_DOMINICAL',
          data: domingo.data,
          mensagem: `São ${seguidosTrabalhando} domingos seguidos de trabalho até ${formatarData(domingo.data)}. Pela lei do comércio, a folga precisa cair no domingo pelo menos 1 vez a cada 3 semanas.`,
        });
        break;
      }
    }
  }

  // --- jornada semanal (seg a dom) ---
  const porSemana = new Map<string, number>();
  for (const dia of dias) {
    if (!dia.trabalha || !dia.turno) continue;
    const semana = inicioSemana(dia.data);
    porSemana.set(semana, (porSemana.get(semana) ?? 0) + duracaoTrabalhoMin(dia.turno));
  }
  for (const [semana, total] of porSemana) {
    if (total > limites.semanalMaxMin) {
      violacoes.push({
        codigo: 'JORNADA_SEMANAL',
        data: semana,
        mensagem: `A semana que começa em ${formatarData(semana)} passa do limite de ${formatarDuracao(limites.semanalMaxMin)} de trabalho.`,
      });
    }
  }

  return violacoes;
}

export function formatarData(data: string): string {
  const [a, m, d] = data.split('-');
  return `${d}/${m}/${a}`;
}

export function formatarDuracao(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (m === 0) return `${h} horas`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function hoje(): string {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
}

export { somarDias };
