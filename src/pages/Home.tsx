import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  ChartColumn,
  CheckCheck,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileText,
  Fingerprint,
  LogOut,
  Palette,
  PartyPopper,
  Repeat,
  Settings,
  Users,
} from 'lucide-react';
import { BotaoOuvirTela } from '../components/acessibilidade/BotaoOuvirTela';
import { CartaoAcao } from '../components/ui/CartaoAcao';
import { api } from '../services/api';
import { falar } from '../services/fala';

interface UsuarioSessao {
  nome: string;
  papel: 'admin' | 'gerente' | 'funcionario';
}

const PAPEL_ROTULO: Record<UsuarioSessao['papel'], string> = {
  admin: 'dono',
  gerente: 'gerente',
  funcionario: 'funcionário',
};

/** Tela inicial: saudação e atalhos por papel. */
export default function Home() {
  const navigate = useNavigate();
  const [usuario, setUsuario] = useState<UsuarioSessao | null>(null);
  const [naoLidas, setNaoLidas] = useState(0);
  const [pendencias, setPendencias] = useState(0);
  const [buracos, setBuracos] = useState(0);

  useEffect(() => {
    api
      .get<{ usuario: UsuarioSessao }>('/api/auth/sessao')
      .then((r) => setUsuario(r.usuario))
      .catch(() => {});
    api
      .get<{ total: number }>('/api/notificacoes/nao-lidas')
      .then((r) => setNaoLidas(r.total))
      .catch(() => {});
  }, []);

  const ehGestao = usuario?.papel === 'admin' || usuario?.papel === 'gerente';

  useEffect(() => {
    if (!ehGestao) return;
    api
      .get<{ solicitacoes: unknown[] }>('/api/solicitacoes/pendentes')
      .then((r) => setPendencias(r.solicitacoes.length))
      .catch(() => {});
    api
      .get<{ total: number }>('/api/escala/buracos')
      .then((r) => setBuracos(r.total))
      .catch(() => {});
  }, [ehGestao]);

  const sair = async () => {
    await api.post('/api/auth/sair', {}).catch(() => {});
    falar('Você saiu do sistema.');
    navigate('/login');
  };

  const primeiroNome = usuario?.nome.split(' ')[0];
  const ehFuncionario = usuario?.papel === 'funcionario';
  const ehAdmin = usuario?.papel === 'admin';

  return (
    <main className="min-h-screen bg-gray-100 px-4 py-6 lg:px-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-700 text-white shadow-sm" aria-hidden="true">
              <CalendarDays size={30} />
            </span>
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-gray-900">Escala de Funcionários</h1>
              <p className="text-lg text-gray-600">
                {primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!'} {usuario && `Você entrou como ${PAPEL_ROTULO[usuario.papel]}.`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <BotaoOuvirTela resumo="Tela inicial. Escolha uma opção: marcar ponto, ver sua escala, solicitações, ou as telas de gestão." />
            <button
              type="button"
              onClick={() => navigate('/notificacoes')}
              onFocus={() => falar(`Notificações${naoLidas > 0 ? `, ${naoLidas} não lidas` : ''}`)}
              aria-label={`Notificações${naoLidas > 0 ? `, ${naoLidas} não lidas` : ''}`}
              className="relative flex items-center justify-center rounded-xl border-2 border-gray-300 bg-white p-3 text-gray-700 transition hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
            >
              <Bell size={24} aria-hidden="true" />
              {naoLidas > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white" aria-hidden="true">
                  {naoLidas > 99 ? '99' : naoLidas}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={sair}
              onFocus={() => falar('Sair do sistema')}
              className="flex items-center gap-2 rounded-xl border-2 border-gray-300 bg-white px-4 py-3 text-base font-semibold text-gray-700 transition hover:bg-gray-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
            >
              <LogOut size={20} aria-hidden="true" />
              Sair
            </button>
          </div>
        </header>

        {ehFuncionario && (
          <section aria-label="Meu dia a dia" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold uppercase tracking-wide text-gray-500">Meu dia a dia</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <CartaoAcao rotulo="Marcar ponto" descricao="Registrar entrada, almoço e saída" icone={Fingerprint} caminho="/ponto" fala="Marcar ponto. Registrar as batidas do dia com localização." destaque />
              <CartaoAcao rotulo="Minha escala" descricao="Seus dias de trabalho e folga" icone={CalendarDays} caminho="/minha-escala" fala="Minha escala. Seus dias de trabalho e folga no calendário." />
              <CartaoAcao rotulo="Solicitações" descricao="Avisar falta, mandar atestado, pedir férias" icone={FileText} caminho="/solicitacoes" fala="Solicitações. Avisar falta, enviar atestado ou pedir férias." />
              <CartaoAcao rotulo="Meu ponto" descricao="Histórico das suas batidas" icone={ClipboardList} caminho="/meu-ponto" fala="Meu ponto. Histórico das suas batidas." />
            </div>
          </section>
        )}

        {ehGestao && (pendencias > 0 || buracos > 0) && (
          <div role="alert" className="flex flex-col gap-1 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3">
            {pendencias > 0 && (
              <p className="text-lg font-bold text-amber-900">
                {pendencias} solicitação(ões) esperando aprovação —{' '}
                <button type="button" className="underline" onClick={() => navigate('/aprovacoes')}>
                  ver aprovações
                </button>
              </p>
            )}
            {buracos > 0 && (
              <p className="text-lg font-bold text-amber-900">
                {buracos} dia(s) futuros sem cobertura —{' '}
                <button type="button" className="underline" onClick={() => navigate('/escala')}>
                  ver a escala
                </button>
              </p>
            )}
          </div>
        )}

        {ehGestao && (
          <section aria-label="Gestão" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold uppercase tracking-wide text-gray-500">Gestão</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <CartaoAcao rotulo="Escala" descricao="Calendário da equipe e coberturas" icone={CalendarDays} caminho="/escala" fala="Escala. Calendário da equipe, ajustes e coberturas." destaque />
              <CartaoAcao rotulo="Aprovações" descricao="Faltas, atestados e férias pendentes" icone={CheckCheck} caminho="/aprovacoes" fala="Aprovações. Faltas avisadas, atestados e pedidos de férias esperando resposta." />
              <CartaoAcao rotulo="Ponto da equipe" descricao="Batidas do dia e correções" icone={ClipboardCheck} caminho="/ponto-equipe" fala="Ponto da equipe. Batidas do dia e correções." />
              <CartaoAcao rotulo="Análise" descricao="Quem mais aparece e quem mais falta" icone={ChartColumn} caminho="/analise" fala="Análise. Presença e faltas por pessoa." />
            </div>
          </section>
        )}

        {ehGestao && (
          <section aria-label="Cadastros" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold uppercase tracking-wide text-gray-500">Cadastros</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <CartaoAcao rotulo="Funcionários" descricao="Pessoas e padrões de escala" icone={Users} caminho="/funcionarios" fala="Funcionários. Cadastro e vínculo de padrões." />
              <CartaoAcao rotulo="Turnos" descricao="Modelos de horário" icone={Clock} caminho="/turnos" fala="Turnos. Modelos de horário de trabalho." />
              <CartaoAcao rotulo="Padrões" descricao="Ciclos como 6x1 e 5x2" icone={Repeat} caminho="/padroes" fala="Padrões de escala. Ciclos como seis por um e cinco por dois." />
              <CartaoAcao rotulo="Feriados" descricao="Dias que a loja fecha" icone={PartyPopper} caminho="/feriados" fala="Feriados. Dias em que a loja fecha." />
            </div>
          </section>
        )}

        <section aria-label="Sistema" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold uppercase tracking-wide text-gray-500">Sistema</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <CartaoAcao rotulo="Notificações" descricao={naoLidas > 0 ? `${naoLidas} aviso(s) não lido(s)` : 'Avisos do sistema'} icone={Bell} caminho="/notificacoes" fala="Notificações. Avisos de escala, aprovações e ponto." />
            {ehAdmin && (
              <CartaoAcao rotulo="Usuários" descricao="Quem entra no sistema" icone={Users} caminho="/usuarios" fala="Usuários. Gerenciar quem pode entrar no sistema." />
            )}
            {ehAdmin && (
              <CartaoAcao rotulo="Cores do sistema" descricao="Mudar as cores dos botões" icone={Palette} caminho="/aparencia" fala="Cores do sistema. Mudar as cores dos botões por função." />
            )}
            {ehGestao && (
              <CartaoAcao rotulo="Configurações" descricao="Dados da empresa" icone={Settings} caminho="/configuracoes" fala="Configurações. Dados da empresa." />
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
