import { useCallback, useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { falar } from '../services/fala';
import { duracaoMinutos, type Turno } from '../services/tipos';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

interface TurnoComDuracao extends Turno {
  duracaoMin: number;
}

const FORM_VAZIO = { nome: '', entrada: '', saida: '', intervaloInicio: '', intervaloFim: '', cor: '#1447e6' };

/** Cadastro de turnos: modelos de horário usados nos padrões de escala. */
export default function Turnos() {
  const [turnos, setTurnos] = useState<TurnoComDuracao[]>([]);
  const [editando, setEditando] = useState<TurnoComDuracao | null>(null);
  const [form, setForm] = useState(FORM_VAZIO);
  const [semIntervalo, setSemIntervalo] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(() => {
    api.get<{ turnos: TurnoComDuracao[] }>('/api/turnos?inativos=1').then((r) => setTurnos(r.turnos)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  const iniciarEdicao = (t: TurnoComDuracao) => {
    setEditando(t);
    setForm({
      nome: t.nome,
      entrada: t.entrada,
      saida: t.saida,
      intervaloInicio: t.intervaloInicio ?? '',
      intervaloFim: t.intervaloFim ?? '',
      cor: t.cor,
    });
    setSemIntervalo(!t.intervaloInicio);
    setErro('');
    falar(`Editando o turno ${t.nome}`);
  };

  const salvar = async () => {
    setSalvando(true);
    setErro('');
    try {
      const corpo = {
        nome: form.nome,
        entrada: form.entrada,
        saida: form.saida,
        intervaloInicio: semIntervalo ? null : form.intervaloInicio || null,
        intervaloFim: semIntervalo ? null : form.intervaloFim || null,
        cor: form.cor,
      };
      if (editando) {
        await api.put(`/api/turnos/${editando.id}`, corpo);
        anunciar(`Turno ${form.nome} atualizado.`);
      } else {
        await api.post('/api/turnos', corpo);
        anunciar(`Turno ${form.nome} cadastrado.`);
      }
      setEditando(null);
      setForm(FORM_VAZIO);
      setSemIntervalo(false);
      carregar();
    } catch (e) {
      const msg = e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível salvar o turno.';
      setErro(msg);
      anunciar(`Erro: ${msg}`);
    } finally {
      setSalvando(false);
    }
  };

  const alternarAtivo = async (t: TurnoComDuracao) => {
    try {
      await api.post(`/api/turnos/${t.id}/alternar-ativo`, {});
      anunciar(t.ativo ? `Turno ${t.nome} desativado.` : `Turno ${t.nome} reativado.`);
      carregar();
    } catch (e) {
      anunciar(e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível alterar o turno.');
    }
  };

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Turnos"
        descricao="Modelos de horário que compõem as escalas"
        icone={Clock}
        resumo={`Tela de turnos. ${turnos.length} turno(s) cadastrado(s). Preencha o formulário para criar um novo, ou edite um existente na lista.`}
      />

      <Card>
        <h2 className="mb-4 text-xl font-bold text-gray-900">{editando ? `Editar turno: ${editando.nome}` : 'Novo turno'}</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input rotulo="Nome do turno" required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Comercial, Manhã, 12x36" />
          <div className="flex flex-col gap-1">
            <label htmlFor="cor-turno" className="text-lg font-semibold text-gray-800">Cor no calendário</label>
            <input
              id="cor-turno"
              type="color"
              value={form.cor}
              onChange={(e) => setForm({ ...form, cor: e.target.value })}
              onFocus={() => falar('Cor no calendário')}
              className="h-14 w-24 cursor-pointer rounded-xl border-2 border-gray-400"
            />
          </div>
          <Input rotulo="Entrada" required type="time" value={form.entrada} onChange={(e) => setForm({ ...form, entrada: e.target.value })} />
          <Input rotulo="Saída" required type="time" value={form.saida} onChange={(e) => setForm({ ...form, saida: e.target.value })} />
        </div>
        <label className="mt-4 flex items-center gap-3 text-lg font-semibold text-gray-800">
          <input
            type="checkbox"
            checked={semIntervalo}
            onChange={(e) => setSemIntervalo(e.target.checked)}
            onFocus={() => falar('Turno sem intervalo de almoço')}
            className="h-6 w-6 accent-blue-700"
          />
          Turno sem intervalo de almoço (ponto com 2 batidas)
        </label>
        {!semIntervalo && (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input rotulo="Saída para o intervalo" type="time" value={form.intervaloInicio} onChange={(e) => setForm({ ...form, intervaloInicio: e.target.value })} />
            <Input rotulo="Retorno do intervalo" type="time" value={form.intervaloFim} onChange={(e) => setForm({ ...form, intervaloFim: e.target.value })} />
          </div>
        )}
        {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-700">{erro}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variante="sucesso" onClick={salvar} disabled={salvando || !form.nome || !form.entrada || !form.saida}>
            {editando ? 'Salvar alterações' : 'Cadastrar turno'}
          </Button>
          {editando && (
            <Button variante="secundario" onClick={() => { setEditando(null); setForm(FORM_VAZIO); setErro(''); }}>
              Cancelar edição
            </Button>
          )}
        </div>
      </Card>

      <section aria-label="Turnos cadastrados" className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {turnos.map((t) => (
          <Card key={t.id} className={t.ativo ? '' : 'opacity-60'}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 shrink-0 rounded-xl border border-gray-200" style={{ backgroundColor: t.cor }} aria-hidden="true" />
                <div>
                  <h3 className="text-xl font-bold text-gray-900">
                    {t.nome}
                    {!t.ativo && <span className="ml-2 text-sm font-semibold text-gray-500">(desativado)</span>}
                  </h3>
                  <p className="text-base text-gray-600">
                    {t.entrada} – {t.saida}
                    {t.intervaloInicio ? ` (intervalo ${t.intervaloInicio} – ${t.intervaloFim})` : ' (sem intervalo)'} · {duracaoMinutos(t.duracaoMin)}
                  </p>
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={() => iniciarEdicao(t)}>Editar</Button>
              <Button variante={t.ativo ? 'perigo' : 'aviso'} className="!px-4 !py-2 !text-base" onClick={() => alternarAtivo(t)}>
                {t.ativo ? 'Desativar' : 'Reativar'}
              </Button>
            </div>
          </Card>
        ))}
        {turnos.length === 0 && <p className="text-lg text-gray-600">Nenhum turno cadastrado ainda. Crie o primeiro no formulário acima.</p>}
      </section>
    </main>
  );
}
