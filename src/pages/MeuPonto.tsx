import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, MapPin } from 'lucide-react';
import { api } from '../services/api';
import { formatarDataLocal, mesAtual, type Batida } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';

/** Espelho do próprio ponto: batidas agrupadas por dia num mês. */
export default function MeuPonto() {
  const [mes, setMes] = useState(mesAtual());
  const [batidas, setBatidas] = useState<Batida[]>([]);

  const carregar = useCallback(() => {
    api.get<{ batidas: Batida[] }>(`/api/ponto/meu?mes=${mes}`).then((r) => setBatidas(r.batidas)).catch(() => {});
  }, [mes]);
  useEffect(carregar, [carregar]);

  const porDia = new Map<string, Batida[]>();
  for (const b of batidas) {
    const dia = b.batidoEm.slice(0, 10);
    porDia.set(dia, [...(porDia.get(dia) ?? []), b]);
  }
  const diasOrdenados = [...porDia.keys()].sort().reverse();

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Meu ponto"
        descricao="Histórico das suas batidas"
        icone={ClipboardList}
        resumo={`Seu espelho de ponto. ${batidas.length} batida(s) no mês escolhido.`}
      />

      <div className="w-56">
        <Input rotulo="Mês" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
      </div>

      <section aria-label="Batidas do mês" className="flex flex-col gap-3">
        {diasOrdenados.map((dia) => (
          <Card key={dia}>
            <h3 className="mb-2 text-lg font-bold text-gray-900">{formatarDataLocal(dia)}</h3>
            <ul className="flex flex-col gap-1.5">
              {porDia.get(dia)!.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-2">
                  <span className="text-base font-semibold text-gray-800">{b.rotulo}</span>
                  <span className="flex items-center gap-2 text-base text-gray-700">
                    {b.batidoEm.slice(11, 16)}
                    {b.local && <MapPin size={16} className="text-blue-700" aria-label="com localização" />}
                    {b.origem === 'admin' && <span className="text-sm text-gray-500">(registrado pela gestão)</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
        {diasOrdenados.length === 0 && <p className="text-lg text-gray-600">Nenhuma batida nesse mês.</p>}
      </section>
    </main>
  );
}
