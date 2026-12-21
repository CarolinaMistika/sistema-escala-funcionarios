import { useCallback, useEffect, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { formatarDataLocal, type Solicitacao } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

/** Aprovações (gestão): faltas avisadas, atestados e pedidos de férias pendentes. */
export default function Aprovacoes() {
  const [pendentes, setPendentes] = useState<Solicitacao[]>([]);
  const [recentes, setRecentes] = useState<Solicitacao[]>([]);
  const [recusando, setRecusando] = useState<Solicitacao | null>(null);
  const [motivoRecusa, setMotivoRecusa] = useState('');

  const carregar = useCallback(() => {
    api.get<{ solicitacoes: Solicitacao[] }>('/api/solicitacoes/pendentes').then((r) => setPendentes(r.solicitacoes)).catch(() => {});
    api.get<{ solicitacoes: Solicitacao[] }>('/api/solicitacoes/todas?limite=10').then((r) => setRecentes(r.solicitacoes.filter((s) => s.status !== 'pendente'))).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const msgErro = (e: unknown) => (e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível concluir.');

  const aprovar = async (s: Solicitacao) => {
    try {
      const r = await api.post<{ buracos: number }>(`/api/solicitacoes/${s.id}/aprovar`, {});
      anunciar(
        r.buracos > 0
          ? `Aprovado. Atenção: ${r.buracos} dia(s) ficaram sem cobertura — veja a escala.`
          : 'Solicitação aprovada.',
      );
      carregar();
    } catch (e) {
      anunciar(`Erro: ${msgErro(e)}`);
    }
  };

  const recusar = async () => {
    if (!recusando || !motivoRecusa.trim()) return;
    try {
      await api.post(`/api/solicitacoes/${recusando.id}/recusar`, { motivo: motivoRecusa.trim() });
      anunciar('Solicitação recusada.');
      setRecusando(null);
      setMotivoRecusa('');
      carregar();
    } catch (e) {
      anunciar(`Erro: ${msgErro(e)}`);
    }
  };

  const abrirAtestado = async (s: Solicitacao) => {
    try {
      const resposta = await fetch(`/api/solicitacoes/${s.id}/arquivo`);
      if (!resposta.ok) throw new Error();
      const blob = await resposta.blob();
      window.open(URL.createObjectURL(blob), '_blank', 'noopener');
    } catch {
      anunciar('Não foi possível abrir o arquivo do atestado.');
    }
  };

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Aprovações"
        descricao="Faltas avisadas, atestados e férias esperando resposta"
        icone={CheckCheck}
        resumo={`Tela de aprovações. ${pendentes.length} solicitação(ões) esperando resposta.`}
      />

      <section aria-label="Pendências" className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-gray-900">Esperando resposta ({pendentes.length})</h2>
        {pendentes.map((s) => (
          <Card key={s.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  {s.funcionarioNome} — <span className="capitalize">{s.tipoRotulo}</span>
                </h3>
                <p className="text-base text-gray-600">
                  {formatarDataLocal(s.dataInicio)}
                  {s.dataFim !== s.dataInicio && ` a ${formatarDataLocal(s.dataFim)}`}
                </p>
                {s.motivo && <p className="mt-1 text-base text-gray-700">Motivo: {s.motivo}</p>}
              </div>
              {s.temArquivo && (
                <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={() => abrirAtestado(s)}>
                  Ver atestado
                </Button>
              )}
            </div>
            <div className="mt-4 flex gap-3">
              <Button variante="sucesso" className="!px-5 !py-2 !text-base" onClick={() => aprovar(s)}>Aprovar</Button>
              <Button variante="perigo" className="!px-5 !py-2 !text-base" onClick={() => setRecusando(s)}>Recusar</Button>
            </div>
          </Card>
        ))}
        {pendentes.length === 0 && <p className="text-lg text-gray-600">Nada esperando resposta. Tudo em dia!</p>}
      </section>

      {recentes.length > 0 && (
        <section aria-label="Respondidas recentemente" className="flex flex-col gap-2">
          <h2 className="text-xl font-bold text-gray-900">Respondidas recentemente</h2>
          {recentes.map((s) => (
            <Card key={s.id} className="!py-3">
              <p className="text-base text-gray-700">
                <strong>{s.funcionarioNome}</strong> — {s.tipoRotulo} de {formatarDataLocal(s.dataInicio)} a {formatarDataLocal(s.dataFim)}:{' '}
                <span className={s.status === 'aprovada' ? 'font-bold text-green-700' : 'font-bold text-red-700'}>
                  {s.status === 'aprovada' ? 'aprovada' : 'recusada'}
                </span>
                {s.respostaMotivo && ` (${s.respostaMotivo})`}
              </p>
            </Card>
          ))}
        </section>
      )}

      {recusando && (
        <div role="dialog" aria-modal="true" aria-label="Recusar solicitação" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg">
            <h3 className="mb-4 text-xl font-bold text-gray-900">
              Recusar {recusando.tipoRotulo} de {recusando.funcionarioNome}
            </h3>
            <Input rotulo="Motivo da recusa" required value={motivoRecusa} onChange={(e) => setMotivoRecusa(e.target.value)} placeholder="Ex.: período já tem muitas faltas" />
            <div className="mt-5 flex gap-3">
              <Button variante="perigo" onClick={recusar} disabled={!motivoRecusa.trim()}>Confirmar recusa</Button>
              <Button variante="secundario" onClick={() => { setRecusando(null); setMotivoRecusa(''); }}>Voltar</Button>
            </div>
          </Card>
        </div>
      )}
    </main>
  );
}
