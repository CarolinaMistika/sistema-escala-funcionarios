import { useId } from 'react';
import type { SelectHTMLAttributes } from 'react';
import { BotaoOuvir } from '../acessibilidade/BotaoOuvir';
import { falar } from '../../services/fala';

interface Opcao {
  valor: string | number;
  rotulo: string;
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  rotulo: string;
  opcoes: Opcao[];
  erro?: string;
  rotuloVazio?: string;
}

/** Select acessível com label associado, leitura ao focar e botão de ouvir. */
export function Select({ rotulo, opcoes, erro, required, rotuloVazio, onFocus, ...rest }: SelectProps) {
  const id = useId();
  const idErro = `${id}-erro`;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-lg font-semibold text-gray-800">
          {rotulo}
          {required && <span aria-hidden="true" className="text-red-600"> *</span>}
        </label>
        <BotaoOuvir texto={erro ? `${rotulo}. ${erro}` : rotulo} />
      </div>
      <select
        id={id}
        required={required}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? idErro : undefined}
        onFocus={(e) => {
          falar(rotulo);
          onFocus?.(e);
        }}
        className={`w-full rounded-xl border-2 bg-white px-4 py-3 text-lg shadow-sm transition focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 ${
          erro ? 'border-red-500' : 'border-gray-400'
        }`}
        {...rest}
      >
        {rotuloVazio !== undefined && <option value="">{rotuloVazio}</option>}
        {opcoes.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </option>
        ))}
      </select>
      {erro && (
        <p id={idErro} role="alert" className="text-base font-semibold text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}
