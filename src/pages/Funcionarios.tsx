import { useCallback, useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { falar } from '../services/fala';
import { formatarDataLocal, hojeISO, type Funcionario, type Padrao } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

const FORM_VAZIO = { nome: '', cargo: '', telefone: '', dataAdmissao: '', jornadaSemanal: '44', extrasDiarios: '2' };

/** Cadastro de funcionários com vínculo de padrão de escala e férias. */
export default function Funcionarios() {
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [padroes, setPadroes] = useState<Padrao[]>([]);
  const [editando, setEditando] = useState<Funcionario | null>(null);
  const [form, setForm] = useState(FORM_VAZIO);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [vinculo, setVinculo] = useState<{ funcionario: Funcionario; padraoId: string; dataInicio: string } | null>(null);
  const [ferias, setFerias] = useState<{ funcionario: Funcionario; dataInicio: string; dataFim: string } | null>(null);
  const [busca, setBusca] = useState('');
  const [verInativos, setVerInativos] = useState(false);

  const carregar = useCallback(() => {
    const params = `?q=${encodeURIComponent(busca)}${verInativos ? '&inativos=1' : ''}`;
    api.get<{ funcionarios: Funcionario[] }>(`/api/funcionarios${params}`).then((r) => setFuncionarios(r.funcionarios)).catch(() => {});
    api.get<{ padroes: Padrao[] }>('/api/padroes').then((r) => setPadroes(r.padroes.filter((p) => p.ativo))).catch(() => {});
  }, [busca, verInativos]);
  useEffect(carregar, [carregar]);

  const msgErro = (e: unknown) => (e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível concluir.');

  const salvar = async () => {
    setSalvando(true);
    setErro('');
    const corpo = {
      nome: form.nome,
      cargo: form.cargo || undefined,
      telefone: form.telefone || undefined,
      dataAdmissao: form.dataAdmissao || undefined,
      jornadaSemanalMin: Math.round(Number(form.jornadaSemanal) * 60),
      extrasDiariosMaxMin: Math.round(Number(form.extrasDiarios) * 60),
    };
    try {
      if (editando) {
        await api.put(`/api/funcionarios/${editando.id}`, corpo);
        anunciar(`${form.nome} atualizado.`);
      } else {
        await api.post('/api/funcionarios', corpo);
        anunciar(`${form.nome} cadastrado.`);
      }
      setEditando(null);
      setForm(FORM_VAZIO);
      carregar();
    } catch (e) {
      setErro(msgErro(e));
      anunciar(`Erro: ${msgErro(e)}`);
    } finally {
      setSalvando(false);
    }
  };

  const salvarVinculo = async () => {
    if (!vinculo) return;
    try {
      await api.put(`/api/funcionarios/${vinculo.funcionario.id}/padrao`, { padraoId: Number(vinculo.padraoId), dataInicio: vinculo.dataInicio });
      anunciar(`Padrão vinculado a ${vinculo.funcionario.nome} a partir de ${formatarDataLocal(vinculo.dataInicio)}.`);
      setVinculo(null);
      carregar();
    } catch (e) {
      anunciar(`Erro: ${msgErro(e)}`);
    }
  };

  const salvarFerias = async () => {
    if (!ferias) return;
    try {
      await api.post(`/api/funcionarios/${ferias.funcionario.id}/ferias`, { dataInicio: ferias.dataInicio, dataFim: ferias.dataFim });
      anunciar(`Férias de ${ferias.funcionario.nome} lançadas.`);
      setFerias(null);
    } catch (e) {
      anunciar(`Erro: ${msgErro(e)}`);
    }
  };

  const alternarAtivo = async (f: Funcionario) => {
    try {
      await api.post(`/api/funcionarios/${f.id}/alternar-ativo`, {});
      anunciar(f.ativo ? `${f.nome} desativado.` : `${f.nome} reativado.`);
      carregar();
    } catch (e) {
      anunciar(`Erro: ${msgErro(e)}`);
    }
  };

  const iniciarEdicao = (f: Funcionario) => {
    setEditando(f);
    setForm({
      nome: f.nome,
      cargo: f.cargo ?? '',
      telefone: f.telefone ?? '',
      dataAdmissao: f.dataAdmissao ?? '',
      jornadaSemanal: String(f.jornadaSemanalMin / 60),
      extrasDiarios: String(f.extrasDiariosMaxMin / 60),
    });
    setErro('');
    falar(`Editando ${f.nome}`);
  };

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Funcionários"
        descricao="Cadastro, padrão de escala e férias"
        icone={Users}
        resumo={`Tela de funcionários. ${funcionarios.length} pessoa(s) na lista. Cada funcionário pode ser ligado a um padrão de escala com data de início.`}
      />

      <Card>
        <h2 className="mb-4 text-xl font-bold text-gray-900">{editando ? `Editar: ${editando.nome}` : 'Novo funcionário'}</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input rotulo="Nome completo" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          <Input rotulo="Cargo" value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} placeholder="Ex.: Vendedora" />
          <Input rotulo="Telefone" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} placeholder="(00) 90000-0000" />
          <Input rotulo="Data de admissão" type="date" value={form.dataAdmissao} onChange={(e) => setForm({ ...form, dataAdmissao: e.target.value })} />
          <Input rotulo="Jornada semanal (horas)" type="number" min="1" max="60" step="0.5" value={form.jornadaSemanal} onChange={(e) => setForm({ ...form, jornadaSemanal: e.target.value })} />
          <Input rotulo="Máximo de horas extras por dia" type="number" min="0" max="8" step="0.5" value={form.extrasDiarios} onChange={(e) => setForm({ ...form, extrasDiarios: e.target.value })} />
        </div>
        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-700">{erro}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variante="sucesso" onClick={salvar} disabled={salvando || !form.nome}>
            {editando ? 'Salvar alterações' : 'Cadastrar funcionário'}
          </Button>
          {editando && (
            <Button variante="secundario" onClick={() => { setEditando(null); setForm(FORM_VAZIO); setErro(''); }}>Cancelar edição</Button>
          )}
        </div>
      </Card>

      <div className="flex flex-wrap items-end gap-4">
        <div className="w-72">
          <Input rotulo="Buscar por nome" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite um nome..." />
        </div>
        <label className="flex items-center gap-3 pb-2 text-lg font-semibold text-gray-800">
          <input type="checkbox" checked={verInativos} onChange={(e) => setVerInativos(e.target.checked)} onFocus={() => falar('Mostrar desativados')} className="h-6 w-6 accent-blue-700" />
          Mostrar desativados
        </label>
      </div>

      <section aria-label="Funcionários" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {funcionarios.map((f) => (
          <Card key={f.id} className={f.ativo ? '' : 'opacity-60'}>
            <h3 className="text-xl font-bold text-gray-900">
              {f.nome}
              {!f.ativo && <span className="ml-2 text-sm font-semibold text-gray-500">(desativado)</span>}
            </h3>
            <p className="text-base text-gray-600">
              {[f.cargo, f.telefone, f.dataAdmissao ? `desde ${formatarDataLocal(f.dataAdmissao)}` : null].filter(Boolean).join(' · ')}
            </p>
            <p className={`mt-1 text-base font-semibold ${f.padraoAtual ? 'text-blue-800' : 'text-amber-700'}`}>
              {f.padraoAtual ? `Padrão: ${f.padraoAtual.nome} (desde ${formatarDataLocal(f.padraoAtual.desde)})` : 'Sem padrão de escala — não aparece no calendário'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={() => iniciarEdicao(f)}>Editar</Button>
              {f.ativo && (
                <Button
                  variante="primario"
                  className="!px-4 !py-2 !text-base"
                  onClick={() => {
                    setVinculo({ funcionario: f, padraoId: String(f.padraoAtual?.id ?? ''), dataInicio: hojeISO() });
                    falar(`Vincular padrão de escala para ${f.nome}`);
                  }}
                >
                  {f.padraoAtual ? 'Trocar padrão' : 'Vincular padrão'}
                </Button>
              )}
              {f.ativo && (
                <Button
                  variante="secundario"
                  className="!px-4 !py-2 !text-base"
                  onClick={() => setFerias({ funcionario: f, dataInicio: '', dataFim: '' })}
                >
                  Lançar férias
                </Button>
              )}
              <Button variante={f.ativo ? 'perigo' : 'aviso'} className="!px-4 !py-2 !text-base" onClick={() => alternarAtivo(f)}>
                {f.ativo ? 'Desativar' : 'Reativar'}
              </Button>
            </div>
          </Card>
        ))}
        {funcionarios.length === 0 && <p className="text-lg text-gray-600">Nenhum funcionário encontrado.</p>}
      </section>

      {vinculo && (
        <div role="dialog" aria-modal="true" aria-label="Vincular padrão de escala" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg">
            <h3 className="mb-4 text-xl font-bold text-gray-900">Padrão de {vinculo.funcionario.nome}</h3>
            <div className="flex flex-col gap-4">
              <Select
                rotulo="Padrão de escala"
                required
                rotuloVazio="Escolha..."
                opcoes={padroes.map((p) => ({ valor: p.id, rotulo: `${p.nome} (${p.diasTrabalho}x${p.diasFolga})` }))}
                value={vinculo.padraoId}
                onChange={(e) => setVinculo({ ...vinculo, padraoId: e.target.value })}
              />
              <Input rotulo="Começa em (dia 1 do ciclo)" required type="date" value={vinculo.dataInicio} onChange={(e) => setVinculo({ ...vinculo, dataInicio: e.target.value })} />
              <div className="flex gap-3">
                <Button variante="sucesso" onClick={salvarVinculo} disabled={!vinculo.padraoId || !vinculo.dataInicio}>Vincular</Button>
                <Button variante="secundario" onClick={() => setVinculo(null)}>Cancelar</Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {ferias && (
        <div role="dialog" aria-modal="true" aria-label="Lançar férias" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg">
            <h3 className="mb-4 text-xl font-bold text-gray-900">Férias de {ferias.funcionario.nome}</h3>
            <div className="flex flex-col gap-4">
              <Input rotulo="Início das férias" required type="date" value={ferias.dataInicio} onChange={(e) => setFerias({ ...ferias, dataInicio: e.target.value })} />
              <Input rotulo="Fim das férias" required type="date" value={ferias.dataFim} onChange={(e) => setFerias({ ...ferias, dataFim: e.target.value })} />
              <p className="text-base text-gray-600">Os dias de trabalho no período ficam "sem cobertura" para você escolher quem cobre.</p>
              <div className="flex gap-3">
                <Button variante="sucesso" onClick={salvarFerias} disabled={!ferias.dataInicio || !ferias.dataFim || ferias.dataFim < ferias.dataInicio}>Lançar férias</Button>
                <Button variante="secundario" onClick={() => setFerias(null)}>Cancelar</Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </main>
  );
}
