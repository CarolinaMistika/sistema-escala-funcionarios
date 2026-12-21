import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BotaoOuvirTela } from '../components/acessibilidade/BotaoOuvirTela';
import { BotaoOuvir } from '../components/acessibilidade/BotaoOuvir';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { api, FalhaApi } from '../services/api';
import { falar } from '../services/fala';

/** Recuperação de senha com o código de emergência anotado em papel. */
export default function RecuperarSenha() {
  const navigate = useNavigate();
  const [nomeUsuario, setNomeUsuario] = useState('');
  const [codigo, setCodigo] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [novoCodigo, setNovoCodigo] = useState('');

  const recuperar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const resultado = await api.post<{ novoCodigoRecuperacao: string }>('/api/auth/recuperar', {
        nomeUsuario,
        codigoRecuperacao: codigo,
        novaSenha,
      });
      setNovoCodigo(resultado.novoCodigoRecuperacao);
      falar('Senha redefinida com sucesso. Guarde o novo código de recuperação.');
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível recuperar. Tente de novo.';
      setErro(mensagem);
      falar(mensagem);
    } finally {
      setEnviando(false);
    }
  };

  if (novoCodigo) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-blue-900 px-4 py-8">
        <div className="flex w-full max-w-lg flex-col gap-5 rounded-2xl bg-white p-8 shadow-xl">
          <h1 className="text-center text-2xl font-bold text-green-700">Senha redefinida!</h1>
          <div className="rounded-xl border-4 border-yellow-300 bg-yellow-50 p-4 text-center">
            <div className="flex items-center justify-center gap-2">
              <p className="text-lg font-bold text-gray-800">Seu NOVO código de recuperação</p>
              <BotaoOuvir texto={`Seu novo código de recuperação é ${novoCodigo}. Anote em papel, o código antigo não vale mais.`} rotulo="Ouvir código" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold tracking-wider text-yellow-900">{novoCodigo}</p>
            <p className="mt-2 text-base text-yellow-800">
              O código antigo <strong>não vale mais</strong>. Anote este novo em papel. O autenticador foi desligado — peça ao administrador para configurar de novo.
            </p>
          </div>
          <Button onClick={() => navigate('/login')}>Ir para a entrada</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-blue-900 px-4 py-8">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="text-center text-3xl font-bold text-gray-800">Recuperar senha</h1>
        <p className="mt-2 text-center text-lg text-gray-600">Use o código de recuperação anotado em papel</p>

        <div className="mt-4">
          <BotaoOuvirTela resumo="Recuperação de senha. Informe o nome de usuário, o código de recuperação que foi anotado em papel quando o usuário foi criado, e a nova senha que você quer usar." />
        </div>

        {erro && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
            {erro}
          </p>
        )}

        <form onSubmit={recuperar} className="mt-5 flex flex-col gap-4">
          <Input rotulo="Nome de usuário" value={nomeUsuario} onChange={(e) => setNomeUsuario(e.target.value)} required autoComplete="username" />
          <Input
            rotulo="Código de recuperação"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            required
          />
          <Input rotulo="Nova senha" type="password" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} required autoComplete="new-password" />
          <Button variante="sucesso" type="submit" disabled={enviando} className="w-full">
            {enviando ? 'Verificando...' : 'Redefinir senha'}
          </Button>
        </form>

        <p className="mt-5 text-center">
          <Link to="/login" className="text-lg font-semibold text-blue-700 underline">
            Voltar para a entrada
          </Link>
        </p>
      </div>
    </main>
  );
}
