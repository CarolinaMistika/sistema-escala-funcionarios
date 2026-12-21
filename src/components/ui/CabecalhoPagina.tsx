import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { BotaoOuvirTela } from '../acessibilidade/BotaoOuvirTela';

interface CabecalhoPaginaProps {
  titulo: string;
  descricao?: ReactNode;
  icone?: LucideIcon;
  /** Resumo falado pelo botão "Ouvir tela" (obrigatório em toda tela). */
  resumo: string;
}

/**
 * Cabeçalho padrão das telas internas: ícone, título, descrição curta e o
 * botão "Ouvir tela" à direita. Mantém todas as telas com a mesma estrutura.
 */
export function CabecalhoPagina({ titulo, descricao, icone: Icone, resumo }: CabecalhoPaginaProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        {Icone && (
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700" aria-hidden="true">
            <Icone size={30} />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">{titulo}</h1>
          {descricao && <p className="mt-0.5 text-lg text-gray-600">{descricao}</p>}
        </div>
      </div>
      <BotaoOuvirTela resumo={resumo} />
    </header>
  );
}
