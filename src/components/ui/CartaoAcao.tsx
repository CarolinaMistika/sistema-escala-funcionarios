import { useNavigate } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { falar } from '../../services/fala';

interface CartaoAcaoProps {
  rotulo: string;
  descricao: string;
  icone: LucideIcon;
  caminho: string;
  /** Texto falado ao receber foco. */
  fala: string;
  /** Realça o cartão com a cor principal (usar em no máximo um por grupo). */
  destaque?: boolean;
}

/** Cartão grande de navegação: ícone, nome e uma linha explicando o que a opção faz. */
export function CartaoAcao({ rotulo, descricao, icone: Icone, caminho, fala, destaque = false }: CartaoAcaoProps) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(caminho)}
      onFocus={() => falar(fala)}
      className={`group flex items-center gap-4 rounded-2xl border p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 ${
        destaque ? 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800' : 'border-gray-200 bg-white text-gray-900 hover:border-blue-300'
      }`}
    >
      <span
        className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl ${destaque ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-700'}`}
        aria-hidden="true"
      >
        <Icone size={34} />
      </span>
      <span className="min-w-0">
        <span className="block text-2xl font-bold leading-tight">{rotulo}</span>
        <span className={`mt-0.5 block text-base ${destaque ? 'text-blue-100' : 'text-gray-600'}`}>{descricao}</span>
      </span>
    </button>
  );
}
