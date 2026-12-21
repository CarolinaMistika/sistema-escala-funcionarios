import { useCallback, useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { api, FalhaApi } from '../services/api';
import { anunciar } from '../services/anuncios';
import { falar } from '../services/fala';
import {
  formatarDataLocal,
  hojeISO,
  mesAtual,
  STATUS_DIA,
  type DiaEscala,
  type Funcionario,
  type SugestaoCobertura,
  type Turno,
} from '../services/tipos';
import { CalendarioMes } from '../components/calendario/CalendarioMes';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';

interface DiaDetalhe {
  data: string;
  alocacoes: DiaEscala[];
  buracos: (DiaEscala & { sugestoes: SugestaoCobertura[] })[];
}

interface FaltaLinha {
  id: number;
  funcionarioId: number;
  funcionarioNome: string;
  data: string;
  justificada: boolean;
}

function Chip({ status, extra }: { status: keyof typeof STATUS_DIA; extra?: string }) {
  const s = STATUS_DIA[status];
  return (
    <span className="rounded-lg px-2 py-0.5 text-sm font-bold" style={{ backgroundColor: s.cor, color: s.corTexto }}>
      {s.rotulo}
      {extra ? ` ${extra}` : ''}
    </span>
  );
}

/** Modal de ações sobre um dia de um funcionário (ajuste, falta, cobertura). */
function ModalDia({
  dia,
  turnos,
  sugestoes,
  onFechar,
  onAcao,
}: {
  dia: DiaEscala;
  turnos: Turno[];
  sugestoes: SugestaoCobertura[] | null;
  onFechar: () => void;
  onAcao: (acao: string, extra?: number | string) => void;
}) {
  const [turnoId, setTurnoId] = useState('');
  return (
    <div role="dialog" aria-modal="true" aria-label={`Dia ${formatarDataLocal(dia.data)}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <Card className="max-h-[90vh] w-full max-w-xl overflow-y-auto">
        <h3 className="text-xl font-bold text-gray-900">
          {formatarDataLocal(dia.data)} — {dia.funcionarioNome}
        </h3>
        <p className="mt-1 text-base text-gray-600">
          Situação: <Chip status={dia.status} />
          {dia.origem !== 'padrao' && <span className="ml-2 text-sm text-gray-500">({dia.origem === 'manual' ? 'ajuste manual' : 'cobertura'})</span>}
        </p>
        {dia.turno && (
          <p className="mt-1 text-base text-gray-600">
            Turno: <strong style={{ color: dia.turno.cor }}>{dia.turno.nome}</strong> {dia.turno.entrada}–{dia.turno.saida}
          </p>
        )}
        {dia.cobrindo && <p className="mt-1 text-base text-blue-800">Cobrindo: {dia.cobrindo.nome}</p>}

        <div className="mt-5 flex flex-col gap-4">
          {(dia.status === 'trabalha' || dia.status === 'folga') && (
            <>
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <Select
                    rotulo="Trocar para outro turno"
                    rotuloVazio="Escolha..."
                    opcoes={turnos.map((t) => ({ valor: t.id, rotulo: `${t.nome} (${t.entrada}–${t.saida})` }))}
                    value={turnoId}
                    onChange={(e) => setTurnoId(e.target.value)}
                  />
                </div>
                <Button variante="primario" className="!px-4 !py-3 !text-base" disabled={!turnoId} onClick={() => onAcao('turno', Number(turnoId))}>
                  Aplicar
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {dia.status === 'trabalha' && (
                  <Button variante="secundario" className="!px-4 !py-2 !text-base" onClick={() => onAcao('folga')}>
                    Trocar por folga
                  </Button>
                )}
                {dia.status === 'trabalha' && (
                  <Button variante="aviso" className="!px-4 !py-2 !text-base" onClick={() => onAcao('falta')}>
                    Marcar falta
                  </Button>
                )}
              </div>
            </>
          )}

          {dia.status === 'sem_cobertura' && (
            <div>
              <h4 className="mb-2 text-lg font-bold text-rose-800">Dia sem cobertura — escolha quem cobre:</h4>
              {sugestoes === null ? (
                <p className="text-base text-gray-600">Carregando sugestões...</p>
              ) : sugestoes.length === 0 ? (
                <p className="text-base text-gray-600">Ninguém pode cobrir esse dia sem violar as regras trabalhistas.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {sugestoes.map((sug) => (
                    <li key={sug.funcionarioId} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-4 py-3">
                      <span className="text-base font-semibold text-gray-900">
                        {sug.nome} <span className="text-sm font-normal text-gray-500">({Math.round(sug.horasSemanaMin / 60)}h previstas nas 2 semanas)</span>
                      </span>
                      <Button variante="sucesso" className="!px-4 !py-2 !text-base" onClick={() => onAcao('cobrir', sug.funcionarioId)}>
                        Cobrir
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {(dia.status === 'falta' || dia.status === 'atestado') && (
            <Button variante="aviso" className="!px-4 !py-2 !text-base" onClick={() => onAcao('desfazerFalta')}>
              Desfazer {dia.status === 'falta' ? 'falta' : 'atestado'}
            </Button>
          )}
        </div>

        <div className="mt-6">
          <Button variante="secundario" onClick={onFechar}>Fechar</Button>
        </div>
      </Card>
    </div>
  );
}

/** Painel de escalas (gestão): visão do dia + calendário por pessoa. */
export default function Escala() {
  const [aba, setAba] = useState<'dia' | 'pessoa'>('dia');
  const [data, setData] = useState(hojeISO());
  const [detalhe, setDetalhe] = useState<DiaDetalhe | null>(null);
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([]);
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [funcionarioId, setFuncionarioId] = useState('');
  const [mes, setMes] = useState(mesAtual());
  const [diasMes, setDiasMes] = useState<DiaEscala[]>([]);
  const [diaAberto, setDiaAberto] = useState<DiaEscala | null>(null);
  const [sugestoes, setSugestoes] = useState<SugestaoCobertura[] | null>(null);
  const [faltasMes, setFaltasMes] = useState<FaltaLinha[]>([]);

  const msgErro = (e: unknown) => (e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível concluir.');

  const carregarDia = useCallback(() => {
    api.get<DiaDetalhe>(`/api/escala/dia?data=${data}`).then(setDetalhe).catch(() => setDetalhe(null));
    api.get<{ faltas: FaltaLinha[] }>(`/api/faltas?mes=${data.slice(0, 7)}`).then((r) => setFaltasMes(r.faltas)).catch(() => {});
  }, [data]);

  const carregarMes = useCallback(() => {
    if (!funcionarioId) {
      setDiasMes([]);
      return;
    }
    api.get<{ dias: DiaEscala[] }>(`/api/escala?mes=${mes}&funcionarioId=${funcionarioId}`).then((r) => setDiasMes(r.dias)).catch(() => {});
    api.get<{ faltas: FaltaLinha[] }>(`/api/faltas?mes=${mes}`).then((r) => setFaltasMes(r.faltas)).catch(() => {});
  }, [mes, funcionarioId]);

  useEffect(() => {
    api.get<{ funcionarios: Funcionario[] }>('/api/funcionarios').then((r) => setFuncionarios(r.funcionarios)).catch(() => {});
    api.get<{ turnos: Turno[] }>('/api/turnos').then((r) => setTurnos(r.turnos)).catch(() => {});
  }, []);
  useEffect(carregarDia, [carregarDia]);
  useEffect(carregarMes, [carregarMes]);

  const abrirDia = (d: DiaEscala) => {
    setDiaAberto(d);
    setSugestoes(null);
    if (d.status === 'sem_cobertura') {
      api
        .get<{ sugestoes: SugestaoCobertura[] }>(`/api/escala/sugestoes?data=${d.data}&funcionarioId=${d.funcionarioId}`)
        .then((r) => setSugestoes(r.sugestoes))
        .catch(() => setSugestoes([]));
    }
  };

  const acaoDia = async (acao: string, extra?: number | string) => {
    if (!diaAberto) return;
    try {
      if (acao === 'turno') {
        await api.put('/api/escala/dia', { acao: 'turno', funcionarioId: diaAberto.funcionarioId, data: diaAberto.data, turnoId: extra });
        anunciar('Turno trocado.');
      } else if (acao === 'folga') {
        await api.put('/api/escala/dia', { acao: 'folga', funcionarioId: diaAberto.funcionarioId, data: diaAberto.data });
        anunciar('Dia trocado por folga.');
      } else if (acao === 'falta') {
        await api.post('/api/faltas', { funcionarioId: diaAberto.funcionarioId, data: diaAberto.data, justificada: false });
        anunciar('Falta marcada. O dia ficou sem cobertura.');
      } else if (acao === 'cobrir') {
        await api.post('/api/escala/cobertura', { data: diaAberto.data, ausenteId: diaAberto.funcionarioId, substitutoId: extra });
        anunciar('Cobertura atribuída.');
      } else if (acao === 'desfazerFalta') {
        const falta = faltasMes.find((x) => x.funcionarioId === diaAberto.funcionarioId && x.data === diaAberto.data);
        if (falta) await api.post(`/api/faltas/${falta.id}/desfazer`, {});
        anunciar('Marcação desfeita.');
      }
      setDiaAberto(null);
      carregarMes();
      carregarDia();
    } catch (e) {
      anunciar(`Erro: ${msgErro(e)}`);
    }
  };

  const mapaDias = new Map(diasMes.map((d) => [d.data, d]));

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 lg:px-8">
      <CabecalhoPagina
        titulo="Escala"
        descricao="Calendário da equipe, ajustes e coberturas"
        icone={CalendarDays}
        resumo="Painel de escalas. Veja quem trabalha em cada dia, marque faltas e escolha coberturas quando um dia ficar sem ninguém."
      />

      <div className="flex gap-2" role="tablist" aria-label="Modo de ver a escala">
        {(
          [
            ['dia', 'Visão do dia'],
            ['pessoa', 'Por pessoa'],
          ] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            role="tab"
            aria-selected={aba === valor}
            onClick={() => {
              setAba(valor);
              falar(rotulo);
            }}
            className={`rounded-xl px-5 py-3 text-lg font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400 ${
              aba === valor ? 'bg-blue-700 text-white' : 'border-2 border-gray-300 bg-white text-gray-700'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba === 'dia' && (
        <Card>
          <div className="mb-4 w-56">
            <Input rotulo="Dia" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          {!detalhe ? (
            <p className="text-lg text-gray-600">Carregando...</p>
          ) : (
            <>
              {detalhe.buracos.length > 0 && (
                <div role="alert" className="mb-4 rounded-xl border-2 border-rose-300 bg-rose-50 px-4 py-3">
                  <p className="text-lg font-bold text-rose-800">{detalhe.buracos.length} dia(s) sem cobertura nesse dia!</p>
                  {detalhe.buracos.map((b) => (
                    <p key={b.id} className="mt-1 text-base text-rose-700">
                      {b.funcionarioNome} ({b.ausenciaTipo ?? 'ausência'}) —{' '}
                      <button type="button" className="font-bold underline" onClick={() => abrirDia(b)}>
                        escolher quem cobre
                      </button>
                    </p>
                  ))}
                </div>
              )}
              <ul className="flex flex-col gap-2" aria-label={`Escala de ${formatarDataLocal(data)}`}>
                {detalhe.alocacoes.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => abrirDia(a)}
                      onFocus={() => falar(`${a.funcionarioNome}, ${STATUS_DIA[a.status].rotulo}${a.turno ? `, turno ${a.turno.nome}` : ''}`)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-left hover:border-blue-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
                    >
                      <span className="text-lg font-semibold text-gray-900">{a.funcionarioNome}</span>
                      <span className="flex items-center gap-2 text-base text-gray-600">
                        {a.turno && (
                          <span className="font-semibold" style={{ color: a.turno.cor }}>
                            {a.turno.nome} {a.turno.entrada}–{a.turno.saida}
                          </span>
                        )}
                        {a.cobrindo && <span className="text-sm text-blue-700">cobre {a.cobrindo.nome}</span>}
                        <Chip status={a.status} />
                      </span>
                    </button>
                  </li>
                ))}
                {detalhe.alocacoes.length === 0 && <p className="text-lg text-gray-600">Ninguém escalado nesse dia.</p>}
              </ul>
            </>
          )}
        </Card>
      )}

      {aba === 'pessoa' && (
        <Card>
          <div className="mb-4 w-80">
            <Select
              rotulo="Funcionário"
              rotuloVazio="Escolha..."
              opcoes={funcionarios.map((f) => ({ valor: f.id, rotulo: f.nome }))}
              value={funcionarioId}
              onChange={(e) => setFuncionarioId(e.target.value)}
            />
          </div>
          {!funcionarioId ? (
            <p className="text-lg text-gray-600">Escolha uma pessoa para ver o calendário dela.</p>
          ) : (
            <CalendarioMes
              mes={mes}
              onMes={setMes}
              onDiaClick={(d) => {
                const dia = mapaDias.get(d);
                if (dia) abrirDia(dia);
              }}
              descreverDia={(d) => {
                const dia = mapaDias.get(d);
                return dia ? `Dia ${Number(d.slice(8))}, ${STATUS_DIA[dia.status].rotulo}${dia.turno ? `, turno ${dia.turno.nome}` : ''}` : `Dia ${Number(d.slice(8))}, sem escala`;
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
          )}
          <ul className="mt-4 flex flex-wrap gap-3" aria-label="Legenda de cores">
            {(Object.keys(STATUS_DIA) as (keyof typeof STATUS_DIA)[]).map((k) => (
              <li key={k} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: STATUS_DIA[k].cor, border: `2px solid ${STATUS_DIA[k].corTexto}` }} aria-hidden="true" />
                {STATUS_DIA[k].rotulo}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {diaAberto && (
        <ModalDia dia={diaAberto} turnos={turnos} sugestoes={sugestoes} onFechar={() => setDiaAberto(null)} onAcao={acaoDia} />
      )}
    </main>
  );
}
