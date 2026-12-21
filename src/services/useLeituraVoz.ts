import { useSyncExternalStore } from 'react';
import { leituraVozAtiva, EVENTO_LEITURA_VOZ } from './fala';

function assinarMudanca(aoMudar: () => void): () => void {
  window.addEventListener(EVENTO_LEITURA_VOZ, aoMudar);
  return () => window.removeEventListener(EVENTO_LEITURA_VOZ, aoMudar);
}

/** Reage em tempo real à preferência de leitura em voz alta. */
export function useLeituraVoz(): boolean {
  return useSyncExternalStore(assinarMudanca, leituraVozAtiva);
}
