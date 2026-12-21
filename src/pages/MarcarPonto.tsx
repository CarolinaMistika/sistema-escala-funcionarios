import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Fingerprint, MapPin } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { falar } from '../services/fala';
import { STATUS_DIA, type Batida, type StatusDia } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';

interface PontoHoje {
  data: string;
  diaFormatado: string;
  escala: {
    status: StatusDia;
    turno: { nome: string; entrada: string; saida: string; intervaloInicio: string | null; intervaloFim: string | null } | null;
  } | null;
  batidas: Batida[];
  proxima: { tipo: string; rotulo: string } | null;
  completo: boolean;
}

/** Pede a localização do navegador; devolve null se negada/indisponível. */
function pegarLocalizacao(): Promise<{ lat: number; lng: number; precisaoM: number } | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, precisaoM: pos.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}

/** Marcar ponto: uma batida por vez, na ordem do turno, com GPS registrado. */
export default function MarcarPonto() {
  const [ponto, setPonto] = useState<PontoHoje | null>(null);
  const [batendo, setBatendo] = useState(false);
  const [aviso, setAviso] = useState('');

  const carregar = useCallback(() => {
    api.get<PontoHoje>('/api/ponto/hoje').then(setPonto).catch(() => setPonto(null));
  }, []);
  useEffect(carregar, [carregar]);

  const bater = async () => {
    setBatendo(true);
    setAviso('');
    falar('Pegando sua localização e registrando o ponto...');
    const local = await pegarLocalizacao();
    try {
      const r = await api.post<{ batida: Batida; semLocalizacao: boolean }>('/api/ponto/batida', local ?? {});
      anunciar(`${r.batida.rotulo} registrada às ${r.batida.batidoEm.slice(11, 16)}.`);
      if (r.semLocalizacao) {
        setAviso('Ponto registrado, mas a localização não foi capturada. Verifique a permissão de GPS do navegador.');
      }
      carregar();
    } catch (e) {
      anunciar(e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível registrar o ponto.');
    } finally {
      setBatendo(false);
    }
  };

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Marcar ponto"
        descricao={ponto?.diaFormatado ?? 'Hoje'}
        icone={Fingerprint}
        resumo="Tela de marcar ponto. Aperte o botão grande para registrar a próxima batida do dia. Sua localização fica registrada junto."
      />

      {!ponto ? (
        <Card><p className="text-lg text-gray-600">Carregando...</p></Card>
      ) : !ponto.escala || ponto.escala.status !== 'trabalha' ? (
        <Card>
          <p className="text-xl font-bold text-gray-900">Hoje você não tem turno de trabalho.</p>
          <p className="mt-1 text-lg text-gray-600">
            Situação de hoje: <strong>{ponto.escala ? STATUS_DIA[ponto.escala.status].rotulo : 'sem escala'}</strong>
          </p>
          <p className="mt-3 text-base text-gray-600">
            Se isso estiver errado, fale com a gestão. Veja sua <Link to="/minha-escala" className="font-bold text-blue-700 underline">escala do mês</Link>.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <p className="text-lg text-gray-700">
              Turno de hoje: <strong>{ponto.escala.turno?.nome}</strong> {ponto.escala.turno && `das ${ponto.escala.turno.entrada} às ${ponto.escala.turno.saida}`}
              {ponto.escala.turno?.intervaloInicio && `, intervalo ${ponto.escala.turno.intervaloInicio}–${ponto.escala.turno.intervaloFim}`}
            </p>
          </Card>

          <ol aria-label="Batidas de hoje" className="flex flex-col gap-2">
            {ponto.batidas.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
                <span className="text-lg font-bold text-green-900">{b.rotulo}</span>
                <span className="flex items-center gap-2 text-lg font-semibold text-green-800">
                  {b.batidoEm.slice(11, 16)}
                  {b.local ? <MapPin size={18} aria-label="com localização" /> : <span className="text-sm font-normal">(sem localização)</span>}
                </span>
              </li>
            ))}
          </ol>

          {aviso && <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-base font-semibold text-amber-800">{aviso}</p>}

          {ponto.proxima ? (
            <button
              type="button"
              onClick={bater}
              disabled={batendo}
              className="flex flex-col items-center gap-2 rounded-3xl bg-green-700 px-8 py-10 text-white shadow-lg transition hover:bg-green-800 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-green-400 disabled:opacity-60"
            >
              <Fingerprint size={56} aria-hidden="true" />
              <span className="text-3xl font-bold">{batendo ? 'Registrando...' : `Bater ${ponto.proxima.rotulo}`}</span>
              <span className="flex items-center gap-2 text-base text-green-100">
                <MapPin size={18} aria-hidden="true" />
                sua localização será registrada
              </span>
            </button>
          ) : ponto.completo ? (
            <Card className="border-2 border-green-300 bg-green-50">
              <p className="text-center text-2xl font-bold text-green-800">Ponto do dia completo. Bom descanso!</p>
            </Card>
          ) : null}

          <Card className="bg-blue-50">
            <p className="text-base text-blue-900">
              Vai faltar ou precisa mandar atestado? Use a tela <Link to="/solicitacoes" className="font-bold underline">Solicitações</Link>.
            </p>
          </Card>
        </>
      )}
    </main>
  );
}
