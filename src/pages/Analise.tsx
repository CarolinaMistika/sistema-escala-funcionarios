import { useCallback, useEffect, useState } from 'react';
import { ChartColumn, ChartColumnBig, List, Clock3, TrendingDown, TrendingUp, CalendarDays, CalendarRange } from 'lucide-react';
import { api } from '../services/api';
import {
  formatarDataLocal,
  hojeISO,
  mesAtual,
  type DiaFrequencia,
  type DimensaoDiaSemana,
  type DimensaoTurno,
  type PeriodoSerie,
  type RankingPresenca,
} from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';

function corPresenca(pct: number | null): string {
  if (pct === null) return 'bg-gray-200 text-gray-600';
  if (pct >= 95) return 'bg-green-100 text-green-800';
  if (pct >= 85) return 'bg-amber-100 text-amber-800';
  return 'bg-red-100 text-red-800';
}

function formatarMinutos(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

const COR_STATUS: Record<string, string> = {
  trabalha: 'bg-green-500',
  falta: 'bg-red-500',
  atestado: 'bg-orange-400',
  ferias: 'bg-purple-400',
  feriado: 'bg-blue-300',
  folga: 'bg-gray-200',
  sem_cobertura: 'bg-rose-500',
};

const LEGENDA: [string, string][] = [
  ['trabalha', 'trabalhou'],
  ['falta', 'falta'],
  ['atestado', 'atestado'],
  ['ferias', 'férias'],
  ['feriado', 'feriado'],
  ['folga', 'folga'],
  ['sem_cobertura', 'sem cobertura'],
];

/** Barra horizontal de gráfico: nome à esquerda, barra proporcional, valor à direita. */
function Barra({ rotulo, valor, maximo, cor, textoValor }: { rotulo: string; valor: number; maximo: number; cor: string; textoValor: string }) {
  const largura = maximo <= 0 ? 0 : Math.max(valor > 0 ? 2 : 0, Math.round((valor / maximo) * 100));
  return (
    <div className="flex items-center gap-2">
      <span className="w-36 truncate text-sm font-semibold text-gray-800" title={rotulo}>
        {rotulo}
      </span>
      <div className="h-7 flex-1 rounded-lg bg-gray-100">
        <div className={`h-7 rounded-lg ${cor}`} style={{ width: `${largura}%` }} role="img" aria-label={`${rotulo}: ${textoValor}`} />
      </div>
      <span className="w-24 text-right text-sm font-bold text-gray-800">{textoValor}</span>
    </div>
  );
}

/** Barra empilhada de uma série temporal (x = período, y = dias por situação). */
function BarraEmpilhada({ rotulo, periodo, maximo }: { rotulo: string; periodo: PeriodoSerie; maximo: number }) {
  const partes: [number, string, string][] = [
    [periodo.presentes, 'bg-green-500', 'presente'],
    [periodo.atestados, 'bg-orange-400', 'atestado'],
    [periodo.faltas, 'bg-red-500', 'falta'],
    [periodo.semRegistro, 'bg-gray-400', 'sem registro'],
    [periodo.buracos, 'bg-rose-500', 'sem cobertura'],
  ];
  const total = partes.reduce((s, [v]) => s + v, 0);
  return (
    <div className="flex items-center gap-2">
      <span className="w-36 truncate text-sm font-semibold text-gray-800" title={rotulo}>
        {rotulo}
      </span>
      <div className="flex h-7 flex-1 overflow-hidden rounded-lg bg-gray-100">
        {partes.map(([valor, cor, nome]) =>
          valor > 0 ? (
            <div
              key={nome}
              className={`h-7 ${cor}`}
              style={{ width: `${maximo <= 0 ? 0 : (valor / maximo) * 100}%` }}
              title={`${valor} dia(s) ${nome}`}
              role="img"
              aria-label={`${rotulo}: ${valor} dia(s) ${nome}`}
            />
          ) : null,
        )}
      </div>
      <span className="w-28 text-right text-sm font-bold text-gray-800" title={`${total} dia(s) contabilizados`}>
        {periodo.presencaPct === null ? `${total} dia(s)` : `${periodo.presencaPct}%`}
      </span>
    </div>
  );
}

/** Grade de frequência dia a dia de um funcionário (calor). */
function Frequencia({ funcionarioId, de, ate }: { funcionarioId: number; de: string; ate: string }) {
  const [dias, setDias] = useState<DiaFrequencia[] | null>(null);

  useEffect(() => {
    setDias(null);
    api
      .get<{ dias: DiaFrequencia[] }>(`/api/relatorios/funcionario/${funcionarioId}?de=${de}&ate=${ate}`)
      .then((r) => setDias(r.dias))
      .catch(() => setDias([]));
  }, [funcionarioId, de, ate]);

  if (dias === null) return <p className="mt-3 text-base text-gray-600">Carregando frequência...</p>;
  if (dias.length === 0) return <p className="mt-3 text-base text-gray-600">Sem dias no período.</p>;

  return (
    <div className="mt-4 border-t-2 border-gray-100 pt-4">
      <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-10 md:grid-cols-14">
        {dias.map((d) => (
          <div
            key={d.data}
            title={`${formatarDataLocal(d.data)} — ${LEGENDA.find(([k]) => k === d.status)?.[1] ?? d.status}${d.batidas > 0 ? `, ${d.batidas} batida(s)` : ''}`}
            className={`flex h-9 items-center justify-center rounded-md text-xs font-bold text-white ${COR_STATUS[d.status] ?? 'bg-gray-200'} ${
              d.status === 'folga' || d.status === 'feriado' ? 'text-gray-600' : ''
            } ${d.status === 'trabalha' && d.batidas === 0 ? 'ring-2 ring-red-600 ring-offset-1' : ''}`}
          >
            {Number(d.data.slice(8))}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {LEGENDA.map(([chave, rotulo]) => (
          <span key={chave} className="flex items-center gap-1.5 text-xs font-semibold text-gray-600">
            <span className={`inline-block h-3.5 w-3.5 rounded-sm ${COR_STATUS[chave]}`} aria-hidden="true" />
            {rotulo}
          </span>
        ))}
      </div>
      <p className="mt-1 text-xs text-gray-500">Borda vermelha = dia trabalhado sem batida de ponto.</p>
    </div>
  );
}

/** Análise de presença (gestão): ranking, pontualidade, horas devendo e frequência. */
export default function Analise() {
  const inicioMes = `${mesAtual()}-01`;
  const [de, setDe] = useState(inicioMes);
  const [ate, setAte] = useState(hojeISO());
  const [ranking, setRanking] = useState<RankingPresenca[]>([]);
  const [modo, setModo] = useState<'lista' | 'graficos'>('lista');
  const [aberto, setAberto] = useState<number | null>(null);

  const [agrupar, setAgrupar] = useState<'semana' | 'mes' | 'ano'>('semana');
  const [funcionarioSerie, setFuncionarioSerie] = useState<number | ''>('');
  const [periodos, setPeriodos] = useState<PeriodoSerie[]>([]);
  const [dimensoes, setDimensoes] = useState<{ diasSemana: DimensaoDiaSemana[]; turnos: DimensaoTurno[] } | null>(null);

  const carregar = useCallback(() => {
    if (!de || !ate || ate < de) return;
    api.get<{ ranking: RankingPresenca[] }>(`/api/relatorios/presenca?de=${de}&ate=${ate}`).then((r) => {
      setRanking(r.ranking);
      setAberto(null);
    }).catch(() => {});
    api
      .get<{ diasSemana: DimensaoDiaSemana[]; turnos: DimensaoTurno[] }>(`/api/relatorios/dimensoes?de=${de}&ate=${ate}`)
      .then(setDimensoes)
      .catch(() => setDimensoes(null));
  }, [de, ate]);
  useEffect(carregar, [carregar]);

  useEffect(() => {
    if (!de || !ate || ate < de) return;
    const extra = funcionarioSerie === '' ? '' : `&funcionarioId=${funcionarioSerie}`;
    api
      .get<{ periodos: PeriodoSerie[] }>(`/api/relatorios/serie?de=${de}&ate=${ate}&agrupar=${agrupar}${extra}`)
      .then((r) => setPeriodos(r.periodos))
      .catch(() => setPeriodos([]));
  }, [de, ate, agrupar, funcionarioSerie]);

  const comAtencao = ranking.filter((r) => r.atencao).length;
  const comPonto = ranking.filter((r) => r.presentes > 0);
  const maisPontuais = [...comPonto].sort((a, b) => (a.mediaAtrasoMin ?? 9999) - (b.mediaAtrasoMin ?? 9999)).slice(0, 5);
  const maisAtrasados = [...comPonto].sort((a, b) => b.atrasoMinTotal - a.atrasoMinTotal).filter((r) => r.atrasoMinTotal > 0).slice(0, 5);
  const devendo = [...ranking].filter((r) => r.devendoMin > 0).sort((a, b) => b.devendoMin - a.devendoMin).slice(0, 10);
  const maxPresenca = 100;
  const maxAtraso = Math.max(1, ...ranking.map((r) => r.atrasoMinTotal));
  const maxDevendo = Math.max(1, ...ranking.map((r) => r.devendoMin));

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Análise de presença"
        descricao="Quem mais aparece, quem se atrasa e quantas horas estão devendo"
        icone={ChartColumn}
        resumo={`Análise de presença de ${formatarDataLocal(de)} a ${formatarDataLocal(ate)}. ${comAtencao} pessoa(s) pedem atenção.`}
      />

      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input rotulo="De" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
          <Input rotulo="Até" type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
        </div>
        <div className="mt-4 flex gap-2" role="tablist" aria-label="Modo de visualização">
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'lista'}
            onClick={() => setModo('lista')}
            className={`flex items-center gap-2 rounded-xl px-5 py-3 text-lg font-bold ${modo === 'lista' ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            <List size={20} aria-hidden="true" /> Lista
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'graficos'}
            onClick={() => setModo('graficos')}
            className={`flex items-center gap-2 rounded-xl px-5 py-3 text-lg font-bold ${modo === 'graficos' ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-700'}`}
          >
            <ChartColumnBig size={20} aria-hidden="true" /> Gráficos
          </button>
        </div>
      </Card>

      {comAtencao > 0 && (
        <div role="alert" className="rounded-xl border-2 border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-lg font-bold text-amber-900">{comAtencao} funcionário(s) pedem atenção: faltas injustificadas, dias sem registro de ponto ou buracos abertos.</p>
        </div>
      )}

      {modo === 'graficos' ? (
        <div className="flex flex-col gap-6">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-xl font-bold text-gray-800">
                <CalendarRange size={22} aria-hidden="true" /> Frequência ao longo do tempo
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1" role="group" aria-label="Agrupar por">
                  {(['semana', 'mes', 'ano'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setAgrupar(g)}
                      aria-pressed={agrupar === g}
                      className={`rounded-lg px-3 py-2 text-sm font-bold ${agrupar === g ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-700'}`}
                    >
                      {g === 'semana' ? 'Semana' : g === 'mes' ? 'Mês' : 'Ano'}
                    </button>
                  ))}
                </div>
                <label className="text-sm font-semibold text-gray-700">
                  Funcionário{' '}
                  <select
                    value={funcionarioSerie}
                    onChange={(e) => setFuncionarioSerie(e.target.value === '' ? '' : Number(e.target.value))}
                    className="ml-1 rounded-lg border-2 border-gray-300 px-2 py-2 text-sm"
                  >
                    <option value="">Equipe inteira</option>
                    {ranking.map((r) => (
                      <option key={r.funcionarioId} value={r.funcionarioId}>
                        {r.nome}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {periodos.map((p) => (
                <BarraEmpilhada key={p.rotulo} rotulo={p.rotulo} periodo={p} maximo={Math.max(...periodos.map((x) => x.presentes + x.faltas + x.atestados + x.semRegistro + x.buracos))} />
              ))}
              {periodos.length === 0 && <p className="text-lg text-gray-600">Sem dados no período.</p>}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {[
                ['bg-green-500', 'presente'],
                ['bg-orange-400', 'atestado'],
                ['bg-red-500', 'falta'],
                ['bg-gray-400', 'sem registro'],
                ['bg-rose-500', 'sem cobertura'],
              ].map(([cor, rotulo]) => (
                <span key={rotulo} className="flex items-center gap-1.5 text-xs font-semibold text-gray-600">
                  <span className={`inline-block h-3.5 w-3.5 rounded-sm ${cor}`} aria-hidden="true" />
                  {rotulo}
                </span>
              ))}
              <span className="text-xs text-gray-500">A porcentagem ao lado é a presença do período.</span>
            </div>
          </Card>

          {dimensoes && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <h2 className="flex items-center gap-2 text-xl font-bold text-gray-800">
                  <CalendarDays size={22} aria-hidden="true" /> Por dia da semana
                </h2>
                <div className="mt-4 flex flex-col gap-2">
                  {dimensoes.diasSemana.map((d) => (
                    <Barra
                      key={d.dia}
                      rotulo={d.nome}
                      valor={d.presencaPct ?? 0}
                      maximo={100}
                      cor={(d.presencaPct ?? 0) >= 85 ? 'bg-green-500' : 'bg-red-400'}
                      textoValor={`${d.presencaPct ?? '—'}% · ${d.faltas}f`}
                    />
                  ))}
                </div>
                <p className="mt-2 text-xs text-gray-500">Barra = presença · ao lado, faltas no dia da semana.</p>
              </Card>
              <Card>
                <h2 className="flex items-center gap-2 text-xl font-bold text-gray-800">
                  <Clock3 size={22} aria-hidden="true" /> Por turno
                </h2>
                <div className="mt-4 flex flex-col gap-2">
                  {dimensoes.turnos.map((t) => (
                    <Barra
                      key={t.turnoId}
                      rotulo={t.nome}
                      valor={t.presencaPct ?? 0}
                      maximo={100}
                      cor="bg-blue-600"
                      textoValor={`${t.presencaPct ?? '—'}% · atr. ${t.atrasoMedioMin ?? '—'}min`}
                    />
                  ))}
                </div>
                <p className="mt-2 text-xs text-gray-500">Barra = presença · ao lado, atraso médio do turno.</p>
              </Card>
            </div>
          )}

          <Card>
            <h2 className="flex items-center gap-2 text-xl font-bold text-gray-800">
              <ChartColumnBig size={22} aria-hidden="true" /> Presença no período
            </h2>
            <div className="mt-4 flex flex-col gap-2">
              {ranking.map((r) => (
                <Barra key={r.funcionarioId} rotulo={r.nome} valor={r.presencaPct ?? 0} maximo={maxPresenca} cor={r.presencaPct !== null && r.presencaPct >= 85 ? 'bg-green-500' : 'bg-red-400'} textoValor={r.presencaPct === null ? '—' : `${r.presencaPct}%`} />
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="flex items-center gap-2 text-xl font-bold text-gray-800">
              <Clock3 size={22} aria-hidden="true" /> Atraso acumulado na entrada
            </h2>
            <div className="mt-4 flex flex-col gap-2">
              {[...ranking].sort((a, b) => b.atrasoMinTotal - a.atrasoMinTotal).slice(0, 10).map((r) => (
                <Barra key={r.funcionarioId} rotulo={r.nome} valor={r.atrasoMinTotal} maximo={maxAtraso} cor="bg-amber-500" textoValor={formatarMinutos(r.atrasoMinTotal)} />
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="flex items-center gap-2 text-xl font-bold text-gray-800">
              <TrendingDown size={22} aria-hidden="true" /> Horas devendo
            </h2>
            <div className="mt-4 flex flex-col gap-2">
              {devendo.length === 0 && <p className="text-lg text-gray-600">Ninguém deve horas no período.</p>}
              {devendo.map((r) => (
                <Barra key={r.funcionarioId} rotulo={r.nome} valor={r.devendoMin} maximo={maxDevendo} cor="bg-red-500" textoValor={formatarMinutos(r.devendoMin)} />
              ))}
            </div>
          </Card>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="flex items-center gap-2 text-xl font-bold text-green-800">
                <TrendingUp size={22} aria-hidden="true" /> Mais pontuais
              </h2>
              <ol className="mt-3 flex flex-col gap-2">
                {maisPontuais.map((r, i) => (
                  <li key={r.funcionarioId} className="flex items-center justify-between gap-2 text-lg">
                    <span className="font-semibold text-gray-800">{i + 1}. {r.nome}</span>
                    <span className="text-sm font-bold text-green-700">{r.mediaAtrasoMin === 0 ? 'sempre no horário' : `atraso médio ${r.mediaAtrasoMin}min`}</span>
                  </li>
                ))}
                {maisPontuais.length === 0 && <p className="text-lg text-gray-600">Sem batidas no período.</p>}
              </ol>
            </Card>
            <Card>
              <h2 className="flex items-center gap-2 text-xl font-bold text-red-800">
                <TrendingDown size={22} aria-hidden="true" /> Mais atrasados
              </h2>
              <ol className="mt-3 flex flex-col gap-2">
                {maisAtrasados.map((r, i) => (
                  <li key={r.funcionarioId} className="flex items-center justify-between gap-2 text-lg">
                    <span className="font-semibold text-gray-800">{i + 1}. {r.nome}</span>
                    <span className="text-sm font-bold text-red-700">
                      {formatarMinutos(r.atrasoMinTotal)} atrasado{r.diasAtrasado > 0 ? ` (${r.diasAtrasado}x)` : ''}
                    </span>
                  </li>
                ))}
                {maisAtrasados.length === 0 && <p className="text-lg text-gray-600">Nenhum atraso no período.</p>}
              </ol>
            </Card>
          </div>

          <section aria-label="Ranking de presença" className="flex flex-col gap-3">
            <h2 className="text-xl font-bold text-gray-800">Presença por funcionário — toque para ver a frequência</h2>
            {ranking.map((r, i) => (
              <Card key={r.funcionarioId} className={r.atencao ? 'border-2 !border-amber-300' : ''}>
                <button type="button" onClick={() => setAberto(aberto === r.funcionarioId ? null : r.funcionarioId)} className="w-full text-left" aria-expanded={aberto === r.funcionarioId}>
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
                    {r.diasAtrasado > 0 && <span className="rounded-lg bg-amber-50 px-2 py-1 text-amber-800">atrasou {r.diasAtrasado}x ({formatarMinutos(r.atrasoMinTotal)})</span>}
                    {r.devendoMin > 0 && <span className="rounded-lg bg-rose-100 px-2 py-1 font-bold text-rose-800">devendo {formatarMinutos(r.devendoMin)}</span>}
                    {r.extrasMin > 0 && <span className="rounded-lg bg-emerald-50 px-2 py-1 text-emerald-800">+{formatarMinutos(r.extrasMin)} extra</span>}
                    {r.semRegistro > 0 && <span className="rounded-lg bg-gray-100 px-2 py-1 text-gray-700">{r.semRegistro} dia(s) sem bater ponto</span>}
                    {r.buracos > 0 && <span className="rounded-lg bg-rose-50 px-2 py-1 text-rose-800">{r.buracos} buraco(s) aberto(s)</span>}
                  </div>
                </button>
                {aberto === r.funcionarioId && <Frequencia funcionarioId={r.funcionarioId} de={de} ate={ate} />}
              </Card>
            ))}
            {ranking.length === 0 && <p className="text-lg text-gray-600">Sem dados no período escolhido.</p>}
          </section>
        </>
      )}
    </main>
  );
}
