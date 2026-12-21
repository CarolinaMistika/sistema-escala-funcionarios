import { useId } from 'react';
import type { InputHTMLAttributes, Ref } from 'react';
import { BotaoOuvir } from '../acessibilidade/BotaoOuvir';
import { falar } from '../../services/fala';

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  /** Nome do campo, exibido no label e lido em voz alta. */
  rotulo: string;
  /** Mensagem de erro de validação; quando presente, o campo é marcado como inválido. */
  erro?: string;
  /** Ref para o elemento input (ex.: focar após leitura de scanner). */
  ref?: Ref<HTMLInputElement>;
}

/**
 * Campo de texto acessível: label associado, leitura ao focar,
 * botão para ouvir o nome do campo e erro anunciável.
 */
export function Input({ rotulo, erro, required, onFocus, ref, ...rest }: InputProps) {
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
      <input
        id={id}
        ref={ref}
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
      />
      {erro && (
        <p id={idErro} role="alert" className="text-base font-semibold text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}
