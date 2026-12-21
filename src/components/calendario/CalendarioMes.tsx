import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { deslocarMes, hojeISO, nomeMes } from '../../services/tipos';
import { falar } from '../../services/fala';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

interface CalendarioMesProps {
  mes: string; // AAAA-MM
  onMes: (mes: string) => void;
  /** Conteúdo de cada célula (abaixo do número do dia). */
  renderDia: (data: string) => ReactNode;
  /** Clique na célula inteira (ex.: abrir detalhe do dia). */
  onDiaClick?: (data: string) => void;
  /** Descreve o dia para quem ouve (ex.: "dia 12, trabalha no turno comercial"). */
  descreverDia?: (data: string) => string;
}

/**
 * Grade de calendário de um mês, usada nas telas de escala e ponto.
 * Células grandes e navegáveis; cada dia pode receber conteúdo próprio.
 */
export function CalendarioMes({ mes, onMes, renderDia, onDiaClick, descreverDia }: CalendarioMesProps) {
  const [ano, mesNum] = mes.split('-').map(Number);
  const primeiro = new Date(ano, mesNum - 1, 1);
  const totalDias = new Date(ano, mesNum, 0).getDate();
  const vazios = primeiro.getDay();
  const hoje = hojeISO();

  const celulas: (string | null)[] = [
    ...Array.from({ length: vazios }, () => null),
    ...Array.from({ length: totalDias }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`),
  ];

  const ir = (passos: number) => {
    const novo = deslocarMes(mes, passos);
    onMes(novo);
    falar(nomeMes(novo));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => ir(-1)}
          aria-label="Mês anterior"
          onFocus={() => falar('Mês anterior')}
          className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-gray-300 bg-white text-gray-700 hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
        >
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
        <h2 className="text-2xl font-bold text-gray-900">{nomeMes(mes)}</h2>
        <button
          type="button"
          onClick={() => ir(1)}
          aria-label="Próximo mês"
          onFocus={() => falar('Próximo mês')}
          className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-gray-300 bg-white text-gray-700 hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
        >
          <ChevronRight size={24} aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label={`Calendário de ${nomeMes(mes)}`}>
        {DIAS_SEMANA.map((d) => (
          <div key={d} role="columnheader" className="px-1 py-1 text-center text-sm font-bold uppercase tracking-wide text-gray-500">
            {d}
          </div>
        ))}
        {celulas.map((data, i) =>
          data === null ? (
            <div key={`vazio-${i}`} aria-hidden="true" />
          ) : (
            <button
              key={data}
              type="button"
              role="gridcell"
              disabled={!onDiaClick}
              onClick={() => onDiaClick?.(data)}
              onFocus={() => descreverDia && falar(descreverDia(data))}
              aria-label={descreverDia ? descreverDia(data) : `Dia ${Number(data.slice(8))}`}
              className={`flex min-h-20 flex-col items-stretch gap-1 rounded-xl border-2 p-1.5 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 lg:min-h-24 ${
                data === hoje ? 'border-blue-600 bg-blue-50' : 'border-gray-200 bg-white'
              } ${onDiaClick ? 'hover:border-blue-400 cursor-pointer' : 'cursor-default'}`}
            >
              <span className={`px-1 text-sm font-bold ${data === hoje ? 'text-blue-800' : 'text-gray-700'}`}>{Number(data.slice(8))}</span>
              {renderDia(data)}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
