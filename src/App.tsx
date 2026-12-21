import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Home from './pages/Home';
import Configuracoes from './pages/Configuracoes';
import Login from './pages/Login';
import RecuperarSenha from './pages/RecuperarSenha';
import Usuarios from './pages/Usuarios';
import ConfigurarAutenticador from './pages/ConfigurarAutenticador';
import Aparencia from './pages/Aparencia';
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
      </Routes>
    </Router>
  );
}
