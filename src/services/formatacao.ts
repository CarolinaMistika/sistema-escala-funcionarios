// Formatação de valores para exibição e fala.

/** 1500 -> "15,00" (sem símbolo, para inputs) */
export function centavosParaReaisTexto(centavos: number): string {
  return (centavos / 100).toFixed(2).replace('.', ',');
}

/** 1500 -> "R$ 15,00" */
export function formatarDinheiro(centavos: number): string {
  return `R$ ${centavosParaReaisTexto(centavos)}`;
}

/** Converte texto digitado ("15,00" ou "15.00") em centavos. Retorna null se inválido. */
export function reaisTextoParaCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null;
  return Math.round(parseFloat(limpo) * 100);
}
