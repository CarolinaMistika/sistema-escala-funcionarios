import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
  Menu,
  Palette,
  PartyPopper,
  Repeat,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '../services/api';
import { falar } from '../services/fala';
import type { UsuarioLogado } from './ProtecaoRotas';

interface ItemMenu {
  rotulo: string;
  fala: string;
  caminho: string;
  icone: LucideIcon;
  /** Outros caminhos que também marcam este item como o atual. */
  tambem?: string[];
  /** Papéis que enxergam o item (vazio = todos). */
  papeis?: ('admin' | 'gerente' | 'funcionario')[];
}

interface GrupoMenu {
  titulo: string;
  itens: ItemMenu[];
}

const GESTAO = ['admin', 'gerente'] as const;
const ADMIN = ['admin'] as const;

const GRUPOS: GrupoMenu[] = [
  {
    titulo: 'Meu dia a dia',
    itens: [
      { rotulo: 'Marcar ponto', fala: 'Marcar ponto do dia com localização', caminho: '/ponto', icone: Fingerprint, papeis: ['funcionario'] },
      { rotulo: 'Minha escala', fala: 'Minha escala no calendário', caminho: '/minha-escala', icone: CalendarDays, papeis: ['funcionario'] },
      { rotulo: 'Meu ponto', fala: 'Histórico das minhas batidas', caminho: '/meu-ponto', icone: ClipboardList, papeis: ['funcionario'] },
      { rotulo: 'Solicitações', fala: 'Avisar falta, enviar atestado ou pedir férias', caminho: '/solicitacoes', icone: FileText, papeis: ['funcionario'] },
    ],
  },
  {
    titulo: 'Gestão',
    itens: [
      { rotulo: 'Escala', fala: 'Escala da equipe, ajustes e coberturas', caminho: '/escala', icone: CalendarDays, papeis: [...GESTAO] },
      { rotulo: 'Aprovações', fala: 'Faltas, atestados e férias esperando resposta', caminho: '/aprovacoes', icone: CheckCheck, papeis: [...GESTAO] },
      { rotulo: 'Ponto da equipe', fala: 'Batidas do dia e correções', caminho: '/ponto-equipe', icone: ClipboardCheck, papeis: [...GESTAO] },
      { rotulo: 'Análise', fala: 'Análise de presença e faltas', caminho: '/analise', icone: ChartColumn, papeis: [...GESTAO] },
    ],
  },
  {
    titulo: 'Cadastros',
    itens: [
      { rotulo: 'Funcionários', fala: 'Cadastro de funcionários', caminho: '/funcionarios', icone: Users, papeis: [...GESTAO] },
      { rotulo: 'Turnos', fala: 'Modelos de horário', caminho: '/turnos', icone: Clock, papeis: [...GESTAO] },
      { rotulo: 'Padrões de escala', fala: 'Ciclos como 6 por 1 e 5 por 2', caminho: '/padroes', icone: Repeat, papeis: [...GESTAO] },
      { rotulo: 'Feriados', fala: 'Feriados e dias que a loja fecha', caminho: '/feriados', icone: PartyPopper, papeis: [...GESTAO] },
    ],
  },
  {
    titulo: 'Sistema',
    itens: [
      { rotulo: 'Notificações', fala: 'Avisos de escala, aprovações e ponto', caminho: '/notificacoes', icone: Bell },
      { rotulo: 'Usuários', fala: 'Usuários do sistema', caminho: '/usuarios', icone: Users, papeis: [...ADMIN] },
      { rotulo: 'Cores do sistema', fala: 'Cores do sistema', caminho: '/aparencia', icone: Palette, papeis: [...ADMIN] },
      { rotulo: 'Configurações', fala: 'Configurações da empresa', caminho: '/configuracoes', icone: Settings, papeis: [...GESTAO] },
    ],
  },
];

function itemAtivo(item: ItemMenu, caminhoAtual: string): boolean {
  return [item.caminho, ...(item.tambem ?? [])].some((c) => caminhoAtual === c || caminhoAtual.startsWith(`${c}/`));
}

/**
 * Moldura das telas internas: menu lateral fixo no computador e menu
 * deslizante (botão "Menu") em telas pequenas. Não aparece na tela inicial,
 * que já é o próprio menu, nem no login.
 */
export function LayoutSistema({ usuario, children }: { usuario: UsuarioLogado | null; children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [caminhoAnterior, setCaminhoAnterior] = useState(pathname);

  // Fecha o menu deslizante ao trocar de tela.
  if (caminhoAnterior !== pathname) {
    setCaminhoAnterior(pathname);
    setAberto(false);
  }

  const sair = async () => {
    await api.post('/api/auth/sair', {}).catch(() => {});
    falar('Você saiu do sistema.');
    navigate('/login');
  };

  const papel = usuario?.papel ?? 'funcionario';
  const gruposVisiveis = GRUPOS.map((grupo) => ({
    ...grupo,
    itens: grupo.itens.filter((i) => !i.papeis || i.papeis.includes(papel)),
  })).filter((grupo) => grupo.itens.length > 0);

  // Sino: contagem de notificações não lidas, atualizada a cada minuto.
  const [naoLidas, setNaoLidas] = useState(0);
  useEffect(() => {
    let ativo = true;
    const ler = () =>
      api
        .get<{ total: number }>('/api/notificacoes/nao-lidas')
        .then((r) => ativo && setNaoLidas(r.total))
        .catch(() => {});
    ler();
    const timer = setInterval(ler, 60_000);
    return () => {
      ativo = false;
      clearInterval(timer);
    };
  }, [pathname]);

  return (
    <div className="flex min-h-screen bg-gray-50">
      {aberto && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setAberto(false)} aria-hidden="true" />}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-blue-900 text-white shadow-xl transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:shadow-none ${
          aberto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-blue-800 px-4 py-3">
          <Link
            to="/"
            aria-label="Escala de Funcionários, voltar para a tela inicial"
            onFocus={() => falar('Escala de Funcionários. Voltar para a tela inicial.')}
            className="flex items-center gap-3 rounded-lg text-xl font-bold leading-tight focus:outline-none focus-visible:ring-4 focus-visible:ring-white"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15" aria-hidden="true">
              <CalendarDays size={22} />
            </span>
            Escala
          </Link>
          <button
            type="button"
            onClick={() => setAberto(false)}
            aria-label="Fechar o menu"
            className="rounded-lg p-2 hover:bg-blue-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-white lg:hidden"
          >
            <X size={26} aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-3 py-3">
          {gruposVisiveis.map((grupo) => (
            <div key={grupo.titulo} className="mt-4 first:mt-0">
              <p className="px-3 pb-1 text-sm font-semibold uppercase tracking-wide text-blue-200">{grupo.titulo}</p>
              <ul className="flex flex-col gap-0.5">
                {grupo.itens.map((item) => (
                  <li key={item.caminho}>
                    <MenuLink item={item} ativo={itemAtivo(item, pathname)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="flex items-center justify-between gap-2 border-t border-blue-800 px-4 py-3">
          <p className="min-w-0 truncate text-base text-blue-100">
            Olá, <strong className="text-white">{usuario?.nome.split(' ')[0]}</strong>
          </p>
          <Link
            to="/notificacoes"
            aria-label={`Notificações${naoLidas > 0 ? `, ${naoLidas} não lidas` : ''}`}
            onFocus={() => falar(`Notificações${naoLidas > 0 ? `, ${naoLidas} não lidas` : ''}`)}
            className="relative rounded-lg p-2 text-white hover:bg-blue-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-white"
          >
            <Bell size={22} aria-hidden="true" />
            {naoLidas > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white" aria-hidden="true">
                {naoLidas > 99 ? '99' : naoLidas}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={sair}
            onFocus={() => falar('Sair do sistema')}
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-base font-semibold text-white hover:bg-blue-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-white"
          >
            <LogOut size={20} aria-hidden="true" />
            Sair
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-gray-200 bg-white px-4 py-3 shadow-sm lg:hidden">
          <button
            type="button"
            onClick={() => {
              setAberto(true);
              falar('Menu aberto');
            }}
            aria-label="Abrir o menu"
            aria-expanded={aberto}
            className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-lg font-bold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400"
          >
            <Menu size={26} aria-hidden="true" />
            Menu
          </button>
          <span className="text-lg font-bold text-gray-800">Escala de Funcionários</span>
        </div>
        {children}
      </div>
    </div>
  );
}

function MenuLink({ item, ativo }: { item: ItemMenu; ativo: boolean }) {
  const Icone = item.icone;
  return (
    <Link
      to={item.caminho}
      aria-current={ativo ? 'page' : undefined}
      onFocus={() => falar(item.fala)}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-[17px] font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-white ${
        ativo ? 'bg-white text-blue-900' : 'text-white hover:bg-blue-800'
      }`}
    >
      <Icone size={22} aria-hidden="true" />
      {item.rotulo}
    </Link>
  );
}
