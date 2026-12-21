import { Volume2 } from 'lucide-react';
import { falar } from '../../services/fala';
import { useLeituraVoz } from '../../services/useLeituraVoz';

interface BotaoOuvirProps {
  /** Texto a ser lido. */
  texto: string;
  /** Texto visível no botão; se omitido, mostra só o ícone. */
  rotulo?: string;
  className?: string;
}

/**
 * Botão com ícone de áudio que lê um texto em voz alta.
 * Usado tanto no "ouvir tela" quanto na leitura de elementos individuais.
 * Some quando a leitura em voz alta está desligada.
 */
export function BotaoOuvir({ texto, rotulo, className = '' }: BotaoOuvirProps) {
  const leituraAtiva = useLeituraVoz();
  if (!leituraAtiva) return null;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        falar(texto);
      }}
      aria-label={`Ouvir: ${texto}`}
      className={`inline-flex items-center gap-2 rounded-lg p-2 text-blue-700 hover:bg-blue-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 ${className}`}
    >
      <Volume2 size={28} aria-hidden="true" />
      {rotulo && <span className="text-lg font-semibold">{rotulo}</span>}
    </button>
  );
}
