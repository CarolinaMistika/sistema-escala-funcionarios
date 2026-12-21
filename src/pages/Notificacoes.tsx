import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { api } from '../services/api';
import { anunciar } from '../services/anuncios';
import { inscreverPush, pushDisponivel } from '../services/push';
import type { Notificacao } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Button } from '../components/ui/Button';

/** Central de notificações: avisos de escala, aprovações e ponto. */
export default function Notificacoes() {
  const [lista, setLista] = useState<Notificacao[]>([]);

  const carregar = useCallback(() => {
    api.get<{ notificacoes: Notificacao[] }>('/api/notificacoes').then((r) => setLista(r.notificacoes)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const marcarLida = async (n: Notificacao) => {
    if (n.lida) return;
    await api.post(`/api/notificacoes/${n.id}/lida`, {}).catch(() => {});
    setLista(lista.map((x) => (x.id === n.id ? { ...x, lida: true } : x)));
  };

  const lerTodas = async () => {
    await api.post('/api/notificacoes/ler-todas', {}).catch(() => {});
    anunciar('Todas as notificações foram marcadas como lidas.');
    setLista(lista.map((x) => ({ ...x, lida: true })));
  };

  const naoLidas = lista.filter((n) => !n.lida).length;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Notificações"
        descricao="Avisos de escala, aprovações e ponto"
        icone={Bell}
        resumo={`Central de notificações. ${naoLidas} não lida(s) de ${lista.length} no total.`}
      />

      <div className="flex flex-wrap gap-3">
        {naoLidas > 0 && (
          <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={lerTodas}>
            Marcar todas como lidas
          </Button>
        )}
        {pushDisponivel() && (
          <Button
            variante="secundario"
            className="!px-4 !py-2 !text-base"
            onClick={async () => {
              anunciar('Ativando os avisos neste aparelho...');
              const msg = await inscreverPush();
              anunciar(msg);
            }}
          >
            Receber avisos neste aparelho
          </Button>
        )}
      </div>

      <section aria-label="Notificações" className="flex flex-col gap-2">
        {lista.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => marcarLida(n)}
            aria-label={`${n.lida ? '' : 'Não lida. '}${n.titulo}. ${n.texto}`}
            className={`rounded-2xl border px-4 py-3 text-left transition focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 ${
              n.lida ? 'border-gray-200 bg-white opacity-70' : 'border-blue-300 bg-blue-50 hover:border-blue-500'
            }`}
          >
            <p className="flex items-center gap-2 text-base font-bold text-gray-900">
              {!n.lida && <span className="h-2.5 w-2.5 rounded-full bg-blue-600" aria-hidden="true" />}
              {n.titulo}
            </p>
            <p className="mt-0.5 text-base text-gray-700">{n.texto}</p>
            <p className="mt-1 text-sm text-gray-500">{n.criadoEm.slice(0, 16).replace('T', ' ')}</p>
          </button>
        ))}
        {lista.length === 0 && <p className="text-lg text-gray-600">Nenhuma notificação ainda.</p>}
      </section>
    </main>
  );
}
