import { useCallback } from 'react';
import { Volume2 } from 'lucide-react';
import { falar, pararFala } from '../../services/fala';
import { useLeituraVoz } from '../../services/useLeituraVoz';

interface BotaoOuvirTelaProps {
  /**
   * Resumo do conteúdo da tela. Se informado, é lido em vez do texto bruto da página.
   * Deve descrever a tela em linguagem simples, na ordem em que as coisas aparecem.
   */
  resumo?: string;
}

/**
 * Botão grande "Ouvir tela", obrigatório em todas as telas (RFA-01).
 * Sem resumo, lê os textos visíveis do conteúdo principal da página.
 */
export function BotaoOuvirTela({ resumo }: BotaoOuvirTelaProps) {
  const leituraAtiva = useLeituraVoz();

  const ouvirTela = useCallback(() => {
    if (resumo) {
      falar(resumo);
      return;
    }
    const principal = document.querySelector('main');
    const texto = principal?.innerText.replace(/\s+/g, ' ').trim() ?? '';
    if (texto) falar(texto);
  }, [resumo]);

  if (!leituraAtiva) return null;

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={ouvirTela}
        className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-lg font-bold text-white shadow-sm transition hover:bg-blue-800 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
      >
        <Volume2 size={26} aria-hidden="true" />
        Ouvir tela
      </button>
      <button
        type="button"
        onClick={pararFala}
        className="rounded-xl border-2 border-gray-300 bg-white px-4 py-3 text-base font-semibold text-gray-700 transition hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
      >
        Parar leitura
      </button>
    </div>
  );
}
