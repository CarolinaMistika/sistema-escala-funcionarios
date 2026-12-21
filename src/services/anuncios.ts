// Padrão de mensagens dinâmicas acessíveis.
// Mensagens importantes (sucesso, erro, resultados) são anunciadas em uma
// região aria-live para leitores de tela e, quando necessário, também faladas
// pelo serviço central de fala.

export const EVENTO_ANUNCIO = 'anuncio-acessivel';

/** Anuncia uma mensagem na região aria-live (leitores de tela). */
export function anunciar(texto: string): void {
  window.dispatchEvent(new CustomEvent(EVENTO_ANUNCIO, { detail: texto }));
}
