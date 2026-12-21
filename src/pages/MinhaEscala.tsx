import { useCallback, useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { api } from '../services/api';
import { formatarDataLocal, mesAtual, STATUS_DIA, type DiaEscala } from '../services/tipos';
import { CalendarioMes } from '../components/calendario/CalendarioMes';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';

interface Colega {
  funcionarioId: number;
  nome: string;
  turno: string | null;
  entrada: string | null;
  saida: string | null;
}

/** Minha escala (funcionário): calendário do mês + quem trabalha junto no dia. */
export default function MinhaEscala() {
  const [mes, setMes] = useState(mesAtual());
  const [dias, setDias] = useState<DiaEscala[]>([]);
  const [dataAberta, setDataAberta] = useState<string | null>(null);
  const [colegas, setColegas] = useState<Colega[]>([]);

  const carregar = useCallback(() => {
    api.get<{ dias: DiaEscala[] }>(`/api/escala?mes=${mes}`).then((r) => setDias(r.dias)).catch(() => {});
  }, [mes]);
  useEffect(carregar, [carregar]);

  useEffect(() => {
    if (!dataAberta) return;
    api.get<{ colegas: Colega[] }>(`/api/escala/dia-equipe?data=${dataAberta}`).then((r) => setColegas(r.colegas)).catch(() => {});
  }, [dataAberta]);

  const mapaDias = new Map(dias.map((d) => [d.data, d]));
  const diaAberto = dataAberta ? mapaDias.get(dataAberta) : null;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Minha escala"
        descricao="Seus dias de trabalho e folga no calendário"
        icone={CalendarDays}
        resumo="Sua escala do mês. Toque num dia para ver o turno e quem trabalha com você."
      />

      <Card>
        <CalendarioMes
          mes={mes}
          onMes={setMes}
          onDiaClick={setDataAberta}
          descreverDia={(d) => {
            const dia = mapaDias.get(d);
            return dia ? `Dia ${Number(d.slice(8))}, ${STATUS_DIA[dia.status].rotulo}${dia.turno ? `, das ${dia.turno.entrada} às ${dia.turno.saida}` : ''}` : `Dia ${Number(d.slice(8))}, sem escala`;
          }}
          renderDia={(d) => {
            const dia = mapaDias.get(d);
            if (!dia) return null;
            const s = STATUS_DIA[dia.status];
            const cor = dia.status === 'trabalha' && dia.turno ? dia.turno.cor : s.cor;
            const texto = dia.status === 'trabalha' && dia.turno ? `${dia.turno.entrada}–${dia.turno.saida}` : s.rotulo;
            return (
              <>
                <span className="block h-2.5 rounded-full lg:hidden" style={{ backgroundColor: cor }} aria-hidden="true" />
                <span
                  className="hidden truncate rounded px-1 text-xs font-bold leading-tight lg:block"
                  style={{ backgroundColor: dia.status === 'trabalha' ? cor : s.cor, color: dia.status === 'trabalha' ? '#ffffff' : s.corTexto }}
                >
                  {texto}
                </span>
              </>
            );
          }}
        />
        <ul className="mt-4 flex flex-wrap gap-3" aria-label="Legenda de cores">
          {(Object.keys(STATUS_DIA) as (keyof typeof STATUS_DIA)[]).map((k) => (
            <li key={k} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: STATUS_DIA[k].cor, border: `2px solid ${STATUS_DIA[k].corTexto}` }} aria-hidden="true" />
              {STATUS_DIA[k].rotulo}
            </li>
          ))}
        </ul>
      </Card>

      {dataAberta && diaAberto && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">{formatarDataLocal(dataAberta)}</h2>
              <p className="mt-1">
                <span className="rounded-lg px-2 py-0.5 text-base font-bold" style={{ backgroundColor: STATUS_DIA[diaAberto.status].cor, color: STATUS_DIA[diaAberto.status].corTexto }}>
                  {STATUS_DIA[diaAberto.status].rotulo}
                </span>
              </p>
              {diaAberto.turno && (
                <p className="mt-2 text-lg text-gray-700">
                  Turno <strong>{diaAberto.turno.nome}</strong>: {diaAberto.turno.entrada} às {diaAberto.turno.saida}
                  {diaAberto.turno.intervaloInicio && ` (intervalo ${diaAberto.turno.intervaloInicio}–${diaAberto.turno.intervaloFim})`}
                </p>
              )}
              {diaAberto.cobrindo && <p className="mt-1 text-lg text-blue-800">Você cobre {diaAberto.cobrindo.nome} nesse dia.</p>}
            </div>
            <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={() => setDataAberta(null)}>Fechar</Button>
          </div>

          {diaAberto.status === 'trabalha' && (
            <div className="mt-4">
              <h3 className="mb-2 text-lg font-bold text-gray-900">Quem trabalha com você nesse dia</h3>
              <ul className="flex flex-col gap-1.5">
                {colegas.map((c) => (
                  <li key={c.funcionarioId} className="rounded-xl bg-gray-50 px-4 py-2 text-base text-gray-800">
                    {c.nome} — {c.turno} {c.entrada && c.saida ? `(${c.entrada}–${c.saida})` : ''}
                  </li>
                ))}
                {colegas.length <= 1 && <li className="text-base text-gray-600">Só você está escalado nesse dia.</li>}
              </ul>
            </div>
          )}
        </Card>
      )}

      <Card className="bg-blue-50">
        <p className="text-base text-blue-900">
          Precisa faltar ou vai mandar atestado? Use a tela <strong>Solicitações</strong>. Para bater o ponto do dia, vá em <strong>Marcar ponto</strong>.
        </p>
      </Card>
    </main>
  );
}
