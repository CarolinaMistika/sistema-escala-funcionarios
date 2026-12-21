import { useCallback, useEffect, useState } from 'react';
import { PartyPopper } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { formatarDataLocal, type Feriado } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

/** Feriados: cada data decide se a loja fecha (escala vira "feriado") ou trabalha normal. */
export default function Feriados() {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(String(anoAtual));
  const [feriados, setFeriados] = useState<Feriado[]>([]);
  const [form, setForm] = useState({ data: '', nome: '', fecha: true, anual: false });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    api.get<{ feriados: Feriado[] }>(`/api/feriados?ano=${ano}`).then((r) => setFeriados(r.feriados)).catch(() => {});
  }, [ano]);
  useEffect(carregar, [carregar]);

  const salvar = async () => {
    setSalvando(true);
    setErro('');
    try {
      await api.post('/api/feriados', form);
      anunciar(`Feriado ${form.nome} salvo para ${formatarDataLocal(form.data)}.`);
      setForm({ data: '', nome: '', fecha: true, anual: false });
      carregar();
    } catch (e) {
      const msg = e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível salvar o feriado.';
      setErro(msg);
      anunciar(`Erro: ${msg}`);
    } finally {
      setSalvando(false);
    }
  };

  const importar = async () => {
    try {
      const r = await api.post<{ importados: number }>('/api/feriados/importar-nacionais', { ano: Number(ano) });
      anunciar(`${r.importados} feriados nacionais importados para ${ano}.`);
      carregar();
    } catch (e) {
      anunciar(e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível importar.');
    }
  };

  const alternarFecha = async (f: Feriado) => {
    await api.post(`/api/feriados/${f.id}/alternar-fecha`, {}).catch(() => {});
    anunciar(f.fecha ? `${f.nome}: a loja abre nesse dia.` : `${f.nome}: a loja fecha nesse dia.`);
    carregar();
  };

  const desativar = async (f: Feriado) => {
    await api.post(`/api/feriados/${f.id}/desativar`, {}).catch(() => {});
    anunciar(`Feriado ${f.nome} removido.`);
    carregar();
  };

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Feriados"
        descricao="Dias em que a loja fecha ou trabalha diferente"
        icone={PartyPopper}
        resumo={`Tela de feriados de ${ano}. ${feriados.length} feriado(s) cadastrado(s). Quando a loja fecha, a escala marca "feriado" automaticamente.`}
      />

      <Card>
        <h2 className="mb-4 text-xl font-bold text-gray-900">Novo feriado</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input rotulo="Data" required type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} />
          <Input rotulo="Nome" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Natal, Aniversário da loja" />
        </div>
        <div className="mt-4 flex flex-wrap gap-6">
          <label className="flex items-center gap-3 text-lg font-semibold text-gray-800">
            <input type="checkbox" checked={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.checked })} className="h-6 w-6 accent-blue-700" />
            A loja fecha nesse dia
          </label>
          <label className="flex items-center gap-3 text-lg font-semibold text-gray-800">
            <input type="checkbox" checked={form.anual} onChange={(e) => setForm({ ...form, anual: e.target.checked })} className="h-6 w-6 accent-blue-700" />
            Repete todo ano
          </label>
        </div>
        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-700">{erro}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variante="sucesso" onClick={salvar} disabled={salvando || !form.data || !form.nome}>Salvar feriado</Button>
          <Button variante="secundario" onClick={importar}>Importar feriados nacionais de {ano}</Button>
        </div>
      </Card>

      <div className="w-48">
        <Select
          rotulo="Ano"
          opcoes={[anoAtual - 1, anoAtual, anoAtual + 1, anoAtual + 2].map((a) => ({ valor: a, rotulo: String(a) }))}
          value={ano}
          onChange={(e) => setAno(e.target.value)}
        />
      </div>

      <section aria-label={`Feriados de ${ano}`} className="flex flex-col gap-3">
        {feriados.map((f) => (
          <Card key={f.id} className="flex flex-wrap items-center justify-between gap-3 !py-4">
            <div>
              <h3 className="text-lg font-bold text-gray-900">{f.nome}</h3>
              <p className="text-base text-gray-600">
                {formatarDataLocal(f.data)}
                {f.anual && ' · todo ano'} ·{' '}
                <span className={f.fecha ? 'font-semibold text-red-700' : 'font-semibold text-green-700'}>
                  {f.fecha ? 'a loja fecha' : 'a loja abre normal'}
                </span>
              </p>
            </div>
            <div className="flex gap-2">
              <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={() => alternarFecha(f)}>
                {f.fecha ? 'Abrir nesse dia' : 'Fechar nesse dia'}
              </Button>
              <Button variante="perigo" className="!px-4 !py-2 !text-base" onClick={() => desativar(f)}>Remover</Button>
            </div>
          </Card>
        ))}
        {feriados.length === 0 && <p className="text-lg text-gray-600">Nenhum feriado em {ano}. Cadastre acima ou importe os nacionais.</p>}
      </section>
    </main>
  );
}
