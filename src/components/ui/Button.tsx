import type { ButtonHTMLAttributes } from 'react';

/**
 * Regras de cor dos botões — a cor indica a FUNÇÃO, nunca é decorativa:
 *
 * - primario   (azul)    ação principal ou de navegação: cadastrar, buscar, nova venda, ir para o pagamento.
 * - sucesso    (verde)   confirmar e concluir: salvar, confirmar, finalizar venda, pagar, imprimir, ativar.
 * - perigo     (vermelho) ação destrutiva ou difícil de desfazer: desativar, remover, reduzir estoque.
 * - aviso      (âmbar)   exige atenção, mas não destrói dados: vender sem estoque, redefinir senha, desbloquear.
 * - secundario (cinza)   voltar, cancelar, editar, paginar e demais ações auxiliares.
 *
 * Apenas um botão "primario" ou "sucesso" por grupo de ações, para deixar claro o caminho principal.
 * As cores de cada função podem ser trocadas em "Cores do sistema" (veja src/services/tema.ts).
 */
export type VarianteBotao = 'primario' | 'sucesso' | 'perigo' | 'aviso' | 'secundario';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBotao;
}

const ESTILOS_BOTAO: Record<VarianteBotao, string> = {
  primario: 'bg-blue-700 text-white hover:bg-blue-800',
  sucesso: 'bg-green-700 text-white hover:bg-green-800',
  perigo: 'bg-red-700 text-white hover:bg-red-800',
  aviso: 'bg-yellow-700 text-white hover:bg-yellow-800',
  secundario: 'border-2 border-gray-400 bg-white text-gray-800 hover:bg-gray-100',
};

/** Botão com alvo de toque grande e foco visível, padrão do sistema. */
export function Button({ variante = 'primario', className = '', type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`rounded-xl px-6 py-4 text-xl font-bold shadow-sm transition active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50 ${ESTILOS_BOTAO[variante]} ${className}`}
      {...rest}
    />
  );
}
