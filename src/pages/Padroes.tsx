import { useCallback, useEffect, useState } from 'react';
import { Repeat } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { falar } from '../services/fala';
import { formatarDataLocal, hojeISO, type Padrao, type Turno } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

type DiaCiclo = { tipo: 'folga' } | { tipo: 'turno'; turnoId: number };

/** Editor do ciclo de um padrão: sequência de dias trabalhados e folgas. */
function EditorCiclo({ ciclo, onCiclo, turnos }: { ciclo: DiaCiclo[]; onCiclo: (c: DiaCiclo[]) => void; turnos: Turno[] }) {
  const mover = (i: number, passos: number) => {
    const j = i + passos;
    if (j < 0 || j >= ciclo.length) return;
    const novo = [...ciclo];
    [novo[i], novo[j]] = [novo[j], novo[i]];
    onCiclo(novo);
  };

  return (
    <div className="flex flex-col gap-2" role="list" aria-label="Sequência do ciclo">
      {ciclo.map((dia, i) => (
        <div key={i} role="listitem" className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
          <span className="w-16 shrink-0 text-base font-bold text-gray-600">Dia {i + 1}</span>
          {dia.tipo === 'folga' ? (
            <span className="flex-1 rounded-lg bg-slate-200 px-3 py-2 text-base font-semibold text-slate-700">Folga</span>
          ) : (
            <span className="flex-1 rounded-lg bg-blue-100 px-3 py-2 text-base font-semibold text-blue-800">
              Trabalha — {turnos.find((t) => t.id === dia.turnoId)?.nome ?? 'turno'}
            </span>
          )}
          <button type="button" aria-label={`Mover dia ${i + 1} para cima`} onClick={() => mover(i, -1)} className="rounded-lg px-2 py-1 text-lg hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">↑</button>
          <button type="button" aria-label={`Mover dia ${i + 1} para baixo`} onClick={() => mover(i, 1)} className="rounded-lg px-2 py-1 text-lg hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">↓</button>
          <button
            type="button"
            aria-label={`Remover dia ${i + 1}`}
            onClick={() => onCiclo(ciclo.filter((_, j) => j !== i))}
            className="rounded-lg px-2 py-1 text-lg text-red-700 hover:bg-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            ×
          </button>
        </div>
      ))}
      {ciclo.length === 0 && <p className="text-base text-gray-600">Ciclo vazio — adicione dias abaixo.</p>}
    </div>
  );
}

/** Padrões de escala: ciclo rotativo (6x1, 5x2, 12x36...) validado pelas regras CLT. */
export default function Padroes() {
  const [padroes, setPadroes] = useState<Padrao[]>([]);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [editando, setEditando] = useState<Padrao | null>(null);
  const [nome, setNome] = useState('');
  const [domingoFolgaN, setDomingoFolgaN] = useState('0');
  const [ciclo, setCiclo] = useState<DiaCiclo[]>([]);
  const [turnoEscolhido, setTurnoEscolhido] = useState('');
  const [erro, setErro] = useState('');
  const [detalheErro, setDetalheErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    api.get<{ padroes: Padrao[] }>('/api/padroes').then((r) => setPadroes(r.padroes)).catch(() => {});
    api.get<{ turnos: Turno[] }>('/api/turnos').then((r) => setTurnos(r.turnos)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const tratarErro = (e: unknown) => {
    if (e instanceof FalhaApi) {
      setErro(e.erro.mensagem);
      setDetalheErro(e.erro.detalhes?.violacoes ?? '');
      anunciar(`Erro: ${e.erro.mensagem}`);
    } else {
      setErro('Não foi possível salvar o padrão.');
      setDetalheErro('');
    }
  };

  const salvar = async () => {
    setSalvando(true);
    setErro('');
    setDetalheErro('');
    try {
      const corpo = { nome, ciclo, domingoFolgaN: Number(domingoFolgaN) };
      if (editando) {
        await api.put(`/api/padroes/${editando.id}`, corpo);
        anunciar(`Padrão ${nome} atualizado.`);
      } else {
        await api.post('/api/padroes', corpo);
        anunciar(`Padrão ${nome} cadastrado.`);
      }
      setEditando(null);
      setNome('');
      setDomingoFolgaN('0');
      setCiclo([]);
      carregar();
    } catch (e) {
      tratarErro(e);
    } finally {
      setSalvando(false);
    }
  };

  const iniciarEdicao = (p: Padrao) => {
    setEditando(p);
    setNome(p.nome);
    setDomingoFolgaN(String(p.domingoFolgaN ?? 0));
    setCiclo(p.ciclo.map((d) => (d.tipo === 'folga' ? { tipo: 'folga' } : { tipo: 'turno', turnoId: d.turnoId })));
    setErro('');
    setDetalheErro('');
    falar(`Editando o padrão ${p.nome}`);
  };

  const alternarAtivo = async (p: Padrao) => {
    try {
      await api.post(`/api/padroes/${p.id}/alternar-ativo`, {});
      anunciar(p.ativo ? `Padrão ${p.nome} desativado.` : `Padrão ${p.nome} reativado.`);
      carregar();
    } catch (e) {
      anunciar(e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível alterar o padrão.');
    }
  };

  const trabalhos = ciclo.filter((d) => d.tipo === 'turno').length;
  const folgas = ciclo.length - trabalhos;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Padrões de escala"
        descricao="Ciclos que se repetem no calendário, como 6x1 e 5x2"
        icone={Repeat}
        resumo={`Tela de padrões de escala. ${padroes.length} padrão(ões) cadastrado(s). O ciclo é validado pelas regras trabalhistas: padrão sem folga semanal não pode ser salvo.`}
      />

      <Card>
        <h2 className="mb-4 text-xl font-bold text-gray-900">{editando ? `Editar padrão: ${editando.nome}` : 'Novo padrão'}</h2>
        <Input rotulo="Nome do padrão" required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: 6x1 Comercial, 5x2, 12x36" />

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="w-64">
            <Select
              rotulo="Adicionar dia trabalhado"
              rotuloVazio="Escolha o turno..."
              opcoes={turnos.map((t) => ({ valor: t.id, rotulo: `${t.nome} (${t.entrada}–${t.saida})` }))}
              value={turnoEscolhido}
              onChange={(e) => setTurnoEscolhido(e.target.value)}
            />
          </div>
          <Button
            variante="primario"
            className="!px-4 !py-3 !text-base"
            disabled={!turnoEscolhido}
            onClick={() => {
              if (!turnoEscolhido) return;
              setCiclo([...ciclo, { tipo: 'turno', turnoId: Number(turnoEscolhido) }]);
              falar(`Dia ${ciclo.length + 1}: trabalha`);
            }}
          >
            + Dia de trabalho
          </Button>
          <Button
            variante="secundario"
            className="!px-4 !py-3 !text-base"
            onClick={() => {
              setCiclo([...ciclo, { tipo: 'folga' }]);
              falar(`Dia ${ciclo.length + 1}: folga`);
            }}
          >
            + Folga
          </Button>
        </div>

        <div className="mt-4 w-80 max-w-full">
          <Select
            rotulo="Folga no domingo"
            opcoes={[
              { valor: '0', rotulo: 'Só quando o ciclo cair no domingo' },
              { valor: '1', rotulo: 'Todo domingo' },
              { valor: '2', rotulo: 'A cada 2 domingos' },
              { valor: '3', rotulo: 'A cada 3 domingos (mínimo da lei)' },
            ]}
            value={domingoFolgaN}
            onChange={(e) => setDomingoFolgaN(e.target.value)}
          />
          <p className="mt-1 text-sm text-gray-600">
            Lei do comércio: a folga precisa cair no domingo pelo menos 1 vez a cada 3 semanas. O sistema bloqueia
            escala com 3 domingos seguidos de trabalho.
          </p>
        </div>

        <div className="mt-4">
          <p className="mb-2 text-base text-gray-600">
            Sequência do ciclo: {trabalhos} dia(s) de trabalho e {folgas} folga(s), depois repete.
          </p>
          <EditorCiclo ciclo={ciclo} onCiclo={setCiclo} turnos={turnos} />
        </div>

        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-700">{erro}</p>}
        {detalheErro && <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{detalheErro}</pre>}

        <div className="mt-5 flex flex-wrap gap-3">
          <Button variante="sucesso" onClick={salvar} disabled={salvando || !nome || ciclo.length === 0}>
            {editando ? 'Salvar alterações' : 'Cadastrar padrão'}
          </Button>
          {editando && (
            <Button variante="secundario" onClick={() => { setEditando(null); setNome(''); setDomingoFolgaN('0'); setCiclo([]); setErro(''); setDetalheErro(''); }}>
              Cancelar edição
            </Button>
          )}
        </div>
      </Card>

      <section aria-label="Padrões cadastrados" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {padroes.map((p) => (
          <Card key={p.id} className={p.ativo ? '' : 'opacity-60'}>
            <h3 className="text-xl font-bold text-gray-900">
              {p.nome}
              {!p.ativo && <span className="ml-2 text-sm font-semibold text-gray-500">(desativado)</span>}
            </h3>
            <p className="text-base text-gray-600">
              {p.diasTrabalho} trabalho × {p.diasFolga} folga · {p.totalFuncionarios} funcionário(s) neste padrão
            </p>
            {p.domingoFolgaN > 0 && (
              <p className="mt-1 inline-block rounded-lg bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-800">
                Folga no domingo {p.domingoFolgaN === 1 ? 'todo domingo' : `a cada ${p.domingoFolgaN} domingos`}
              </p>
            )}
            <ol className="mt-3 flex flex-wrap gap-1.5" aria-label="Ciclo">
              {p.ciclo.map((d, i) => (
                <li
                  key={i}
                  className={`rounded-lg px-2 py-1 text-sm font-semibold ${d.tipo === 'folga' ? 'bg-slate-200 text-slate-700' : 'bg-blue-100 text-blue-800'}`}
                >
                  {i + 1}·{d.tipo === 'folga' ? 'folga' : d.turnoNome}
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={() => iniciarEdicao(p)}>Editar</Button>
              <Button variante={p.ativo ? 'perigo' : 'aviso'} className="!px-4 !py-2 !text-base" onClick={() => alternarAtivo(p)}>
                {p.ativo ? 'Desativar' : 'Reativar'}
              </Button>
            </div>
          </Card>
        ))}
        {padroes.length === 0 && <p className="text-lg text-gray-600">Nenhum padrão ainda. Cadastre os turnos antes de montar um padrão.</p>}
      </section>

      <Card className="bg-blue-50">
        <p className="text-base text-blue-900">
          <strong>Como funciona:</strong> ao vincular um padrão a um funcionário, escolha a data de início — o dia 1 do
          ciclo cai nessa data e a sequência se repete depois. A escala de {formatarDataLocal(hojeISO())} em diante é
          projetada automaticamente por 3 meses.
        </p>
      </Card>
    </main>
  );
}
