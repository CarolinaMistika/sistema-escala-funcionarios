import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, LogOut, Palette, Settings, Users } from 'lucide-react';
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

/** Tela inicial: saudação e atalhos. Cresce conforme as fases do SDD entram. */
export default function Home() {
  const navigate = useNavigate();
  const [usuario, setUsuario] = useState<UsuarioSessao | null>(null);

  useEffect(() => {
    api
      .get<{ usuario: UsuarioSessao }>('/api/auth/sessao')
      .then((r) => setUsuario(r.usuario))
      .catch(() => {});
  }, []);

  const sair = async () => {
    await api.post('/api/auth/sair', {}).catch(() => {});
    falar('Você saiu do sistema.');
    navigate('/login');
  };

  const primeiroNome = usuario?.nome.split(' ')[0];
  const ehGestao = usuario?.papel === 'admin' || usuario?.papel === 'gerente';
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
            <BotaoOuvirTela resumo="Tela inicial do sistema de escala de funcionários. As telas de escala, ponto e funcionários ainda estão sendo construídas. Nos atalhos do sistema ficam usuários, cores e configurações." />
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

        <section aria-label="Sistema" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold uppercase tracking-wide text-gray-500">Sistema</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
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
          <p className="rounded-xl border-2 border-blue-200 bg-blue-50 px-4 py-3 text-base text-blue-900">
            Sistema em construção: as telas de escala, ponto, faltas e análise chegam nas próximas etapas.
          </p>
        </section>
      </div>
    </main>
  );
}
