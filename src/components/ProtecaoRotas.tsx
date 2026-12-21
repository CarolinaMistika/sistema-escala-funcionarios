import { createContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from '../services/api';
import { LayoutSistema } from './LayoutSistema';

export interface UsuarioLogado {
  id: number;
  nome: string;
  nomeUsuario: string;
  papel: 'admin' | 'gerente' | 'funcionario';
  funcionarioId?: number | null;
}

const ContextoUsuario = createContext<UsuarioLogado | null>(null);

/**
 * Protege as telas do sistema: verifica se há sessão ativa e manda
 * para a entrada caso contrário. Também coloca o menu lateral
 * nas telas internas (todas, menos a inicial e a do autenticador).
 */
export function ProtecaoRotas({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<'verificando' | 'dentro' | 'fora'>('verificando');
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(null);
  const [autenticadorPendente, setAutenticadorPendente] = useState(false);
  const localizacao = useLocation();

  useEffect(() => {
    api
      .get<{ usuario: UsuarioLogado; autenticadorPendente: boolean }>('/api/auth/sessao')
      .then((resposta) => {
        setUsuario(resposta.usuario);
        setAutenticadorPendente(resposta.autenticadorPendente);
        setEstado('dentro');
      })
      .catch(() => setEstado('fora'));
  }, [localizacao.pathname]);

  if (estado === 'verificando') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-2xl text-gray-600">Verificando entrada...</p>
      </main>
    );
  }

  if (estado === 'fora') {
    return <Navigate to="/login" replace />;
  }

  // Quem ainda não vinculou o autenticador só enxerga a tela de vínculo.
  if (autenticadorPendente && localizacao.pathname !== '/configurar-autenticador') {
    return <Navigate to="/configurar-autenticador" replace />;
  }

  // A tela inicial já é o menu e a de vínculo do autenticador é restrita: ficam sem a barra lateral.
  const semMenu = localizacao.pathname === '/' || localizacao.pathname === '/configurar-autenticador';

  return (
    <ContextoUsuario.Provider value={usuario}>
      {semMenu ? children : <LayoutSistema usuario={usuario}>{children}</LayoutSistema>}
    </ContextoUsuario.Provider>
  );
}
