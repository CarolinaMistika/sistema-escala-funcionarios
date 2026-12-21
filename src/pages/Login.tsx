import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { BotaoOuvirTela } from '../components/acessibilidade/BotaoOuvirTela';
import { BotaoOuvir } from '../components/acessibilidade/BotaoOuvir';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { api, FalhaApi } from '../services/api';
import { falar } from '../services/fala';
import { anunciar } from '../services/anuncios';

interface ResultadoCriacao {
  codigoRecuperacao: string;
}

/**
 * Tela de entrada no sistema. Tem três modos:
 * - login normal (usuário + senha + código do autenticador quando pedido);
 * - criação do primeiro usuário, quando o sistema ainda não tem nenhum;
 * - após criar usuário: exibe o código de recuperação e segue para vincular o autenticador.
 */
export default function Login() {
  const navigate = useNavigate();
  const [precisaPrimeiro, setPrecisaPrimeiro] = useState<boolean | null>(null);

  const [nome, setNome] = useState('');
  const [nomeUsuario, setNomeUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [codigoTotp, setCodigoTotp] = useState('');
  const [pedirSegundoFator, setPedirSegundoFator] = useState(false);
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);

  const [criacaoConcluida, setCriacaoConcluida] = useState<ResultadoCriacao | null>(null);
  const [fundo, setFundo] = useState('/fundo-login.svg');

  useEffect(() => {
    api
      .get<{ precisa: boolean }>('/api/auth/precisa-primeiro-usuario')
      .then((r) => setPrecisaPrimeiro(r.precisa))
      .catch(() => setPrecisaPrimeiro(false));
    api
      .get<{ fundo: string | null }>('/api/configuracoes/login-fundo')
      .then((r) => setFundo(r.fundo ?? '/fundo-login.svg'))
      .catch(() => {});
  }, []);

  const estiloFundo: React.CSSProperties = {
    backgroundImage: `url("${fundo}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  };

  const entrar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro('');
    setEntrando(true);
    try {
      const resultado = await api.post<{ usuario: { nome: string }; autenticadorPendente: boolean }>('/api/auth/login', {
        nomeUsuario,
        senha,
        codigoTotp: codigoTotp || undefined,
      });
      falar(`Bem-vindo, ${resultado.usuario.nome}!`);
      anunciar(`Entrou no sistema como ${resultado.usuario.nome}.`);
      navigate(resultado.autenticadorPendente ? '/configurar-autenticador' : '/');
    } catch (e) {
      if (e instanceof FalhaApi && e.erro?.codigo === 'SEGUNDO_FATOR_NECESSARIO') {
        setPedirSegundoFator(true);
        setErro('');
        falar('Agora informe o código de 6 números do aplicativo autenticador no celular.');
      } else {
        const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível entrar. Tente de novo.';
        setErro(mensagem);
        falar(mensagem);
      }
    } finally {
      setEntrando(false);
    }
  };

  const criarPrimeiroUsuario = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro('');
    setEntrando(true);
    try {
      const resultado = await api.post<ResultadoCriacao>('/api/auth/primeiro-usuario', { nome, nomeUsuario, senha });
      setCriacaoConcluida(resultado);
      falar('Usuário criado. Guarde o código de recuperação. Depois você vai vincular o autenticador.');
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível criar o usuário.';
      setErro(mensagem);
      falar(mensagem);
    } finally {
      setEntrando(false);
    }
  };

  // Após criar usuário: QR do autenticador + código de recuperação.
  if (criacaoConcluida) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-blue-900 px-4 py-8" style={estiloFundo}>
        <div className="flex w-full max-w-lg flex-col gap-5 rounded-2xl bg-white p-8 shadow-xl">
          <h1 className="text-center text-2xl font-bold text-gray-800">Usuário criado!</h1>

          <div className="rounded-xl border-4 border-yellow-300 bg-yellow-50 p-4 text-center">
            <div className="flex items-center justify-center gap-2">
              <p className="text-lg font-bold text-gray-800">Guarde o código de recuperação</p>
              <BotaoOuvir texto={`Seu código de recuperação é ${criacaoConcluida.codigoRecuperacao}. Anote em um papel e guarde bem. Se esquecer a senha, só com ele você consegue voltar a entrar.`} rotulo="Ouvir código" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tracking-wider text-yellow-900">{criacaoConcluida.codigoRecuperacao}</p>
            <p className="mt-2 text-base text-yellow-800">
              <strong>Anote em papel agora.</strong> Ele aparece só desta vez e é a única forma de recuperar a senha esquecida.
            </p>
          </div>

          <Button onClick={() => navigate('/configurar-autenticador')}>Anotei o código — vincular o autenticador</Button>
        </div>
      </main>
    );
  }

  if (precisaPrimeiro === null) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-blue-900" style={estiloFundo}>
        <p className="text-2xl text-white">Carregando...</p>
      </main>
    );
  }

  // Primeiro acesso: criação do administrador.
  if (precisaPrimeiro) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-blue-900 px-4 py-8" style={estiloFundo}>
        <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
          <h1 className="text-center text-3xl font-bold text-gray-800">Escala de Funcionários</h1>
          <p className="mt-2 text-center text-lg text-gray-600">Primeiro acesso: crie o usuário do dono.</p>

          <div className="mt-4">
            <BotaoOuvirTela resumo="Primeiro acesso do sistema. Crie o usuário do dono da empresa: informe seu nome, um nome de usuário e uma senha. Depois você vai configurar o autenticador no celular e guardar um código de recuperação." />
          </div>

          {erro && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
              {erro}
            </p>
          )}

          <form onSubmit={criarPrimeiroUsuario} className="mt-5 flex flex-col gap-4">
            <Input rotulo="Seu nome" value={nome} onChange={(e) => setNome(e.target.value)} required autoComplete="name" />
            <Input rotulo="Nome de usuário" value={nomeUsuario} onChange={(e) => setNomeUsuario(e.target.value)} required autoComplete="username" />
            <Input rotulo="Senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="new-password" />
            <Button variante="sucesso" type="submit" disabled={entrando} className="w-full">
              {entrando ? 'Criando...' : 'Criar usuário do dono'}
            </Button>
          </form>
        </div>
      </main>
    );
  }

  // Login normal.
  return (
    <main className="flex min-h-screen items-center justify-center bg-blue-900 px-4 py-8" style={estiloFundo}>
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="text-center text-3xl font-bold text-gray-800">Escala de Funcionários</h1>
        <p className="mt-2 text-center text-lg text-gray-600">Entre com o seu usuário</p>

        <div className="mt-4">
          <BotaoOuvirTela resumo="Tela de entrada. Informe o nome de usuário e a senha. Se o sistema pedir, informe também o código de 6 números do aplicativo autenticador no seu celular. Se esqueceu a senha, use o link recuperar senha no final da tela." />
        </div>

        {erro && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
            {erro}
          </p>
        )}

        <form onSubmit={entrar} className="mt-5 flex flex-col gap-4">
          <Input rotulo="Nome de usuário" value={nomeUsuario} onChange={(e) => setNomeUsuario(e.target.value)} required autoComplete="username" />
          <Input rotulo="Senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" />
          {pedirSegundoFator && (
            <Input
              rotulo="Código do autenticador (6 números)"
              value={codigoTotp}
              onChange={(e) => setCodigoTotp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
            />
          )}
          <Button type="submit" disabled={entrando} className="w-full">
            {entrando ? 'Entrando...' : 'Entrar'}
          </Button>
        </form>

        <p className="mt-5 text-center">
          <Link to="/recuperar-senha" className="text-lg font-semibold text-blue-700 underline">
            Esqueci a senha — recuperar
          </Link>
        </p>
      </div>
    </main>
  );
}
