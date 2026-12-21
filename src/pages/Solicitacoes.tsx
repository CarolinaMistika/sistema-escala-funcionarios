import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { formatarDataLocal, type Solicitacao } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

const STATUS_ROTULO: Record<Solicitacao['status'], { rotulo: string; classe: string }> = {
  pendente: { rotulo: 'Esperando resposta', classe: 'bg-amber-100 text-amber-800' },
  aprovada: { rotulo: 'Aprovada', classe: 'bg-green-100 text-green-800' },
  recusada: { rotulo: 'Recusada', classe: 'bg-red-100 text-red-800' },
};

/** Solicitações do funcionário: aviso de falta, envio de atestado e pedido de férias. */
export default function Solicitacoes() {
  const [lista, setLista] = useState<Solicitacao[]>([]);
  const [tipo, setTipo] = useState<'falta' | 'atestado' | 'ferias'>('falta');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [motivo, setMotivo] = useState('');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const inputArquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(() => {
    api.get<{ solicitacoes: Solicitacao[] }>('/api/solicitacoes/minhas').then((r) => setLista(r.solicitacoes)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const lerArquivo = (f: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(String(leitor.result).split(',')[1]);
      leitor.onerror = reject;
      leitor.readAsDataURL(f);
    });

  const enviar = async () => {
    setEnviando(true);
    setErro('');
    try {
      let arquivoJson;
      if (arquivo) {
        arquivoJson = { nome: arquivo.name, tipoMime: arquivo.type, base64: await lerArquivo(arquivo) };
      }
      await api.post('/api/solicitacoes', {
        tipo,
        dataInicio,
        dataFim,
        motivo: motivo || undefined,
        arquivo: arquivoJson,
      });
      anunciar('Solicitação enviada. A gestão vai receber o aviso e responder.');
      setMotivo('');
      setDataInicio('');
      setDataFim('');
      setArquivo(null);
      if (inputArquivo.current) inputArquivo.current.value = '';
      carregar();
    } catch (e) {
      const msg = e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível enviar.';
      setErro(msg);
      anunciar(`Erro: ${msg}`);
    } finally {
      setEnviando(false);
    }
  };

  const cancelar = async (s: Solicitacao) => {
    try {
      await api.post(`/api/solicitacoes/${s.id}/cancelar`, {});
      anunciar('Solicitação cancelada.');
      carregar();
    } catch (e) {
      anunciar(e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível cancelar.');
    }
  };

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Solicitações"
        descricao="Avisar falta, enviar atestado ou pedir férias"
        icone={FileText}
        resumo="Tela de solicitações. Aviso de falta, atestado e férias ficam esperando a resposta da gestão."
      />

      <Card>
        <h2 className="mb-4 text-xl font-bold text-gray-900">Nova solicitação</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Select
            rotulo="O que você precisa?"
            opcoes={[
              { valor: 'falta', rotulo: 'Avisar que vou faltar' },
              { valor: 'atestado', rotulo: 'Enviar atestado' },
              { valor: 'ferias', rotulo: 'Pedir férias' },
            ]}
            value={tipo}
            onChange={(e) => setTipo(e.target.value as typeof tipo)}
          />
          <Input rotulo={tipo === 'ferias' ? 'Primeiro dia' : 'Dia'} required type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
          <Input rotulo={tipo === 'ferias' ? 'Último dia' : 'Até o dia'} required type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} />
        </div>
        <div className="mt-4">
          <Input rotulo="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: consulta médica" />
        </div>
        {tipo === 'atestado' && (
          <div className="mt-4 flex flex-col gap-1">
            <label htmlFor="arquivo-atestado" className="text-lg font-semibold text-gray-800">
              Foto ou PDF do atestado <span aria-hidden="true" className="text-red-600">*</span>
            </label>
            <input
              id="arquivo-atestado"
              ref={inputArquivo}
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
              className="w-full rounded-xl border-2 border-gray-400 bg-white px-4 py-3 text-lg file:mr-4 file:rounded-lg file:border-0 file:bg-blue-700 file:px-4 file:py-2 file:font-bold file:text-white"
            />
          </div>
        )}
        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-700">{erro}</p>}
        <div className="mt-5">
          <Button
            variante="sucesso"
            onClick={enviar}
            disabled={enviando || !dataInicio || !dataFim || dataFim < dataInicio || (tipo === 'atestado' && !arquivo)}
          >
            {enviando ? 'Enviando...' : 'Enviar para aprovação'}
          </Button>
        </div>
      </Card>

      <section aria-label="Minhas solicitações" className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-gray-900">Minhas solicitações</h2>
        {lista.map((s) => (
          <Card key={s.id} className="flex flex-wrap items-center justify-between gap-3 !py-4">
            <div>
              <h3 className="text-lg font-bold capitalize text-gray-900">{s.tipoRotulo}</h3>
              <p className="text-base text-gray-600">
                {formatarDataLocal(s.dataInicio)}
                {s.dataFim !== s.dataInicio && ` a ${formatarDataLocal(s.dataFim)}`}
                {s.motivo && ` · ${s.motivo}`}
              </p>
              {s.status === 'recusada' && s.respostaMotivo && (
                <p className="mt-1 text-base font-semibold text-red-700">Motivo da recusa: {s.respostaMotivo}</p>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className={`rounded-lg px-3 py-1 text-base font-bold ${STATUS_ROTULO[s.status].classe}`}>{STATUS_ROTULO[s.status].rotulo}</span>
              {s.status === 'pendente' && (
                <Button variante="perigo" className="!px-4 !py-2 !text-base" onClick={() => cancelar(s)}>Cancelar</Button>
              )}
            </div>
          </Card>
        ))}
        {lista.length === 0 && <p className="text-lg text-gray-600">Você ainda não enviou nenhuma solicitação.</p>}
      </section>
    </main>
  );
}
