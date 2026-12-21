import { useCallback, useEffect, useState } from 'react';
import { ChartColumn } from 'lucide-react';
import { api } from '../services/api';
import { formatarDataLocal, hojeISO, mesAtual, type RankingPresenca } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';

function corPresenca(pct: number | null): string {
  if (pct === null) return 'bg-gray-200 text-gray-600';
  if (pct >= 95) return 'bg-green-100 text-green-800';
  if (pct >= 85) return 'bg-amber-100 text-amber-800';
  return 'bg-red-100 text-red-800';
}

/** Análise de presença (gestão): ranking de presença e faltas no período. */
export default function Analise() {
  const inicioMes = `${mesAtual()}-01`;
  const [de, setDe] = useState(inicioMes);
  const [ate, setAte] = useState(hojeISO());
  const [ranking, setRanking] = useState<RankingPresenca[]>([]);

  const carregar = useCallback(() => {
    if (!de || !ate || ate < de) return;
    api.get<{ ranking: RankingPresenca[] }>(`/api/relatorios/presenca?de=${de}&ate=${ate}`).then((r) => setRanking(r.ranking)).catch(() => {});
  }, [de, ate]);
  useEffect(carregar, [carregar]);

  const comAtencao = ranking.filter((r) => r.atencao).length;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Análise de presença"
        descricao="Quem mais aparece e quem mais falta"
        icone={ChartColumn}
        resumo={`Análise de presença de ${formatarDataLocal(de)} a ${formatarDataLocal(ate)}. ${comAtencao} pessoa(s) pedem atenção.`}
      />

      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input rotulo="De" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
          <Input rotulo="Até" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </div>
      </Card>

      {comAtencao > 0 && (
        <div role="alert" className="rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-lg font-bold text-amber-900">{comAtencao} funcionário(s) pedem atenção: faltas injustificadas, dias sem registro de ponto ou buracos abertos.</p>
        </div>
      )}

      <section aria-label="Ranking de presença" className="flex flex-col gap-3">
        {ranking.map((r, i) => (
          <Card key={r.funcionarioId} className={r.atencao ? 'border-2 !border-amber-300' : ''}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 text-lg font-bold text-blue-800" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-xl font-bold text-gray-900">{r.nome}</h3>
                  <p className="text-base text-gray-600">{r.cargo ?? 'funcionário'}</p>
                </div>
              </div>
              <span className={`rounded-xl px-4 py-2 text-xl font-bold ${corPresenca(r.presencaPct)}`} aria-label={`${r.presencaPct ?? 0}% de presença`}>
                {r.presencaPct === null ? '—' : `${r.presencaPct}%`}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
              <span className="rounded-lg bg-green-50 px-2 py-1 text-green-800">{r.presentes} presente(s)</span>
              <span className="rounded-lg bg-red-50 px-2 py-1 text-red-800">{r.faltas} falta(s)</span>
              {r.faltasInjustificadas > 0 && <span className="rounded-lg bg-red-100 px-2 py-1 text-red-900">{r.faltasInjustificadas} injustificada(s)</span>}
              {r.atestados > 0 && <span className="rounded-lg bg-orange-50 px-2 py-1 text-orange-800">{r.atestados} atestado(s)</span>}
              {r.semRegistro > 0 && <span className="rounded-lg bg-gray-100 px-2 py-1 text-gray-700">{r.semRegistro} dia(s) sem bater ponto</span>}
              {r.buracos > 0 && <span className="rounded-lg bg-rose-50 px-2 py-1 text-rose-800">{r.buracos} buraco(s) aberto(s)</span>}
            </div>
          </Card>
        ))}
        {ranking.length === 0 && <p className="text-lg text-gray-600">Sem dados no período escolhido.</p>}
      </section>
    </main>
  );
}
