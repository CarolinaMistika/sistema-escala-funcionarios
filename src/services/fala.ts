// Serviço central de leitura em voz alta.
// Toda fala do sistema deve passar por aqui — nunca usar window.speechSynthesis diretamente.

let vozPreferida: SpeechSynthesisVoice | null = null;

function escolherVoz(): void {
  if (!('speechSynthesis' in window)) return;
  const vozes = window.speechSynthesis.getVoices();
  if (vozes.length === 0) return;
  vozPreferida =
    vozes.find((v) => v.lang.toLowerCase().startsWith('pt-br')) ??
    vozes.find((v) => v.lang.toLowerCase().startsWith('pt')) ??
    null;
}

if ('speechSynthesis' in window) {
  escolherVoz();
  window.speechSynthesis.onvoiceschanged = escolherVoz;
}

export function falaDisponivel(): boolean {
  return 'speechSynthesis' in window;
}

// ---- Preferência de leitura em voz alta ----
// Usuários que sabem ler podem desligar toda a leitura (automática e botões
// de áudio). A preferência fica salva no navegador do computador.

const CHAVE_LEITURA = 'escala-leitura-voz';
export const EVENTO_LEITURA_VOZ = 'mudou-leitura-voz';

export function leituraVozAtiva(): boolean {
  try {
    return localStorage.getItem(CHAVE_LEITURA) !== 'desligada';
  } catch {
    return true;
  }
}

export function definirLeituraVoz(ativa: boolean): void {
  try {
    localStorage.setItem(CHAVE_LEITURA, ativa ? 'ligada' : 'desligada');
  } catch {
    // sem persistência, a preferência vale só até recarregar
  }
  window.dispatchEvent(new Event(EVENTO_LEITURA_VOZ));
}

/**
 * Fala um texto, cancelando qualquer fala anterior.
 * Isso evita falas simultâneas quando o usuário navega rápido.
 * Não fala nada se a leitura em voz alta estiver desligada.
 */
export function falar(texto: string): void {
  if (!falaDisponivel() || !texto.trim() || !leituraVozAtiva()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(texto);
  utterance.lang = 'pt-BR';
  if (vozPreferida) utterance.voice = vozPreferida;
  synth.speak(utterance);
}

/** Fala ignorando a preferência — usado apenas para confirmar o desligamento. */
export function falarSempre(texto: string): void {
  if (!falaDisponivel() || !texto.trim()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(texto);
  utterance.lang = 'pt-BR';
  if (vozPreferida) utterance.voice = vozPreferida;
  synth.speak(utterance);
}

/** Para imediatamente qualquer fala em andamento. */
export function pararFala(): void {
  if (!falaDisponivel()) return;
  window.speechSynthesis.cancel();
}

/** Formata centavos para fala em reais, ex.: 1500 -> "15 reais". */
export function falarDinheiro(valorCentavos: number): string {
  const reais = Math.floor(Math.abs(valorCentavos) / 100);
  const centavos = Math.abs(valorCentavos) % 100;
  const partes: string[] = [];
  if (reais > 0) partes.push(`${reais} ${reais === 1 ? 'real' : 'reais'}`);
  if (centavos > 0) partes.push(`${centavos} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  if (partes.length === 0) return 'zero reais';
  return partes.join(' e ');
}
