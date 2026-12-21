import { useEffect, useState } from 'react';
import { EVENTO_ANUNCIO } from '../../services/anuncios';

/**
 * Região aria-live global: mensagens dinâmicas importantes são anunciadas
 * aqui para leitores de tela. Invisível visualmente.
 * Deve ser montada uma única vez, no topo da aplicação.
 */
export function RegiaoAnuncios() {
  const [mensagem, setMensagem] = useState('');

  useEffect(() => {
    const ouvinte = (evento: Event) => {
      const texto = (evento as CustomEvent<string>).detail;
      // Limpa antes para garantir que repetições da mesma mensagem sejam anunciadas
      setMensagem('');
      window.setTimeout(() => setMensagem(texto), 50);
    };
    window.addEventListener(EVENTO_ANUNCIO, ouvinte);
    return () => window.removeEventListener(EVENTO_ANUNCIO, ouvinte);
  }, []);

  return (
    <div aria-live="polite" role="status" className="sr-only">
      {mensagem}
    </div>
  );
}
