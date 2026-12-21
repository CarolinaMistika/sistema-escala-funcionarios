import { Volume2, VolumeX } from 'lucide-react';
import { definirLeituraVoz, falar, falarSempre, pararFala } from '../../services/fala';
import { useLeituraVoz } from '../../services/useLeituraVoz';

/**
 * Interruptor flutuante de leitura em voz alta, visível em todas as telas.
 * Fica sempre no mesmo lugar para ser fácil de reencontrar — mesmo por
 * quem não sabe ler — depois de desligar a voz.
 */
export function BotaoAlternarLeitura() {
  const ativa = useLeituraVoz();

  const alternar = () => {
    if (ativa) {
      // Avisa antes de desligar, para a pessoa saber o que aconteceu.
      falarSempre('Leitura em voz alta desligada. Para ligar de novo, toque no botão de som no canto da tela.');
      definirLeituraVoz(false);
      return;
    }
    definirLeituraVoz(true);
    pararFala();
    falar('Leitura em voz alta ligada.');
  };

  return (
    <button
      type="button"
      onClick={alternar}
      aria-label={ativa ? 'Desligar leitura em voz alta' : 'Ligar leitura em voz alta'}
      aria-pressed={ativa}
      title={ativa ? 'Desligar leitura em voz alta' : 'Ligar leitura em voz alta'}
      className={`fixed bottom-5 right-5 z-50 rounded-full p-4 shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 print:hidden ${
        ativa ? 'bg-blue-700 text-white hover:bg-blue-800' : 'bg-gray-300 text-gray-600 hover:bg-gray-400'
      }`}
    >
      {ativa ? <Volume2 size={32} aria-hidden="true" /> : <VolumeX size={32} aria-hidden="true" />}
    </button>
  );
}
