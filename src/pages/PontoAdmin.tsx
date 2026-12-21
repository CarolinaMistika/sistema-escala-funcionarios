import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { falar } from '../services/fala';
import { formatarDataLocal, hojeISO, type Batida, type Funcionario } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

const TIPOS = [
  { valor: 'entrada', rotulo: 'Entrada' },
  { valor: 'saida_almoco', rotulo: 'Saída para o almoço' },
  { valor: 'retorno_almoco', rotulo: 'Retorno do almoço' },
  { valor: 'saida', rotulo: 'Saída' },
];

/** Ponto da equipe (gestão): batidas do dia + correção manual. */
export default function PontoAdmin() {
  const [data, setData] = useState(hojeISO());
  const [batidas, setBatidas] = useState<Batida[]>([]);
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [correcao, setCorrecao] = useState({ funcionarioId: '', tipo: 'entrada', hora: '' });

  const carregar = useCallback(() => {
    api.get<{ batidas: Batida[] }>(`/api/ponto/admin/dia?data=${data}`).then((r) => setBatidas(r.batidas)).catch(() => {});
  }, [data]);

  useEffect(() => {
    api.get<{ funcionarios: Funcionario[] }>('/api/funcionarios').then((r) => setFuncionarios(r.funcionarios)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const registrar = async () => {
    try {
      await api.post('/api/ponto/admin', {
        funcionarioId: Number(correcao.funcionarioId),
        data,
        tipo: correcao.tipo,
        hora: correcao.hora,
      });
      anunciar('Batida registrada.');
      setCorrecao({ ...correcao, hora: '' });
      carregar();
    } catch (e) {
      anunciar(e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível registrar.');
    }
  };

  const porFuncionario = new Map<string, Batida[]>();
  for (const b of batidas) {
    const nome = b.funcionarioNome ?? `#${b.funcionarioId}`;
    porFuncionario.set(nome, [...(porFuncionario.get(nome) ?? []), b]);
  }

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Ponto da equipe"
        descricao="Batidas do dia e correções"
        icone={ClipboardCheck}
        resumo={`Ponto da equipe em ${formatarDataLocal(data)}. ${batidas.length} batida(s) registrada(s). Você pode registrar uma batida esquecida.`}
      />

      <div className="w-56">
        <Input rotulo="Dia" type="date" value={data} onChange={(e) => setData(e.target.value)} />
      </div>

      <Card>
        <h2 className="mb-4 text-xl font-bold text-gray-900">Registrar batida esquecida</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Select
            rotulo="Funcionário"
            required
            rotuloVazio="Escolha..."
            opcoes={funcionarios.map((f) => ({ valor: f.id, rotulo: f.nome }))}
            value={correcao.funcionarioId}
            onChange={(e) => setCorrecao({ ...correcao, funcionarioId: e.target.value })}
          />
          <Select
            rotulo="Tipo de batida"
            required
            opcoes={TIPOS}
            value={correcao.tipo}
            onChange={(e) => setCorrecao({ ...correcao, tipo: e.target.value })}
          />
          <Input rotulo="Hora" required type="time" value={correcao.hora} onChange={(e) => setCorrecao({ ...correcao, hora: e.target.value })} />
        </div>
        <div className="mt-4">
          <Button variante="sucesso" onClick={registrar} disabled={!correcao.funcionarioId || !correcao.hora} onFocus={() => falar('Registrar batida')}>
            Registrar batida
          </Button>
        </div>
      </Card>

      <section aria-label={`Batidas de ${formatarDataLocal(data)}`} className="flex flex-col gap-3">
        {[...porFuncionario.entries()].map(([nome, lista]) => (
          <Card key={nome}>
            <h3 className="mb-2 text-lg font-bold text-gray-900">{nome}</h3>
            <ul className="flex flex-col gap-1.5">
              {lista.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-2">
                  <span className="text-base font-semibold text-gray-800">{b.rotulo}</span>
                  <span className="text-base text-gray-700">
                    {b.batidoEm.slice(11, 16)}
                    {b.local ? ' · com localização' : ''}
                    {b.origem === 'admin' ? ' · pela gestão' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
        {porFuncionario.size === 0 && <p className="text-lg text-gray-600">Nenhuma batida nesse dia.</p>}
      </section>
    </main>
  );
}
