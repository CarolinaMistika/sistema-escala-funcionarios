import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Configuracoes from './pages/Configuracoes';
import Login from './pages/Login';
import RecuperarSenha from './pages/RecuperarSenha';
import Usuarios from './pages/Usuarios';
import ConfigurarAutenticador from './pages/ConfigurarAutenticador';
import Aparencia from './pages/Aparencia';
import Turnos from './pages/Turnos';
import Padroes from './pages/Padroes';
import Funcionarios from './pages/Funcionarios';
import Feriados from './pages/Feriados';
import Escala from './pages/Escala';
import MinhaEscala from './pages/MinhaEscala';
import MarcarPonto from './pages/MarcarPonto';
import MeuPonto from './pages/MeuPonto';
import PontoAdmin from './pages/PontoAdmin';
import Solicitacoes from './pages/Solicitacoes';
import Aprovacoes from './pages/Aprovacoes';
import Notificacoes from './pages/Notificacoes';
import Analise from './pages/Analise';
import { ProtecaoRotas } from './components/ProtecaoRotas';
import { BotaoAlternarLeitura } from './components/acessibilidade/BotaoAlternarLeitura';
import { RegiaoAnuncios } from './components/acessibilidade/RegiaoAnuncios';

export default function App() {
  return (
    <Router>
      <RegiaoAnuncios />
      <BotaoAlternarLeitura />
      <Routes>
        {/* Telas livres: entrada e recuperação de senha */}
        <Route path="/login" element={<Login />} />
        <Route path="/recuperar-senha" element={<RecuperarSenha />} />

        {/* Todo o resto do sistema exige login */}
        <Route path="/" element={<ProtecaoRotas><Home /></ProtecaoRotas>} />
        <Route path="/configuracoes" element={<ProtecaoRotas><Configuracoes /></ProtecaoRotas>} />
        <Route path="/configurar-autenticador" element={<ProtecaoRotas><ConfigurarAutenticador /></ProtecaoRotas>} />
        <Route path="/aparencia" element={<ProtecaoRotas><Aparencia /></ProtecaoRotas>} />
        <Route path="/usuarios" element={<ProtecaoRotas><Usuarios /></ProtecaoRotas>} />
        <Route path="/notificacoes" element={<ProtecaoRotas><Notificacoes /></ProtecaoRotas>} />

        {/* Cadastros (gestão) */}
        <Route path="/turnos" element={<ProtecaoRotas><Turnos /></ProtecaoRotas>} />
        <Route path="/padroes" element={<ProtecaoRotas><Padroes /></ProtecaoRotas>} />
        <Route path="/funcionarios" element={<ProtecaoRotas><Funcionarios /></ProtecaoRotas>} />
        <Route path="/feriados" element={<ProtecaoRotas><Feriados /></ProtecaoRotas>} />

        {/* Escala e ponto */}
        <Route path="/escala" element={<ProtecaoRotas><Escala /></ProtecaoRotas>} />
        <Route path="/minha-escala" element={<ProtecaoRotas><MinhaEscala /></ProtecaoRotas>} />
        <Route path="/ponto" element={<ProtecaoRotas><MarcarPonto /></ProtecaoRotas>} />
        <Route path="/meu-ponto" element={<ProtecaoRotas><MeuPonto /></ProtecaoRotas>} />
        <Route path="/ponto-equipe" element={<ProtecaoRotas><PontoAdmin /></ProtecaoRotas>} />

        {/* Solicitações e análise */}
        <Route path="/solicitacoes" element={<ProtecaoRotas><Solicitacoes /></ProtecaoRotas>} />
        <Route path="/aprovacoes" element={<ProtecaoRotas><Aprovacoes /></ProtecaoRotas>} />
        <Route path="/analise" element={<ProtecaoRotas><Analise /></ProtecaoRotas>} />
      </Routes>
    </Router>
  );
}
