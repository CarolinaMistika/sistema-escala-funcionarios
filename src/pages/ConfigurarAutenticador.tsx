import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { BotaoOuvirTela } from '../components/acessibilidade/BotaoOuvirTela';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { api, FalhaApi } from '../services/api';
import { falar } from '../services/fala';
import { anunciar } from '../services/anuncios';

/**
 * Vincula o aplicativo autenticador ao usuário. O vínculo só vale depois que
 * a pessoa digita o código de 6 números que o aplicativo está mostrando —
 * isso comprova que o celular foi configurado de verdade.
 */
export default function ConfigurarAutenticador() {
  const navigate = useNavigate();
  const [qr, setQr] = useState('');
  const [segredo, setSegredo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [confirmando, setConfirmando] = useState(false);

  useEffect(() => {
    api
      .get<{ urlAutenticador: string; segredo: string }>('/api/auth/autenticador/preparar')
      .then(async (resposta) => {
        setSegredo(resposta.segredo);
        setQr(await QRCode.toDataURL(resposta.urlAutenticador, { width: 280, margin: 2 }));
        falar('Abra o aplicativo autenticador no celular, escaneie o código quadrado e digite aqui o código de 6 números que aparecer.');
      })
      .catch((e) => {
        if (e instanceof FalhaApi && e.erro.codigo === 'JA_CONFIRMADO') navigate('/', { replace: true });
      });
  }, [navigate]);

  const confirmar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro('');
    setConfirmando(true);
    try {
      await api.post('/api/auth/autenticador/confirmar', { codigo });
      falar('Autenticador vinculado com sucesso.');
      anunciar('Autenticador vinculado com sucesso.');
      // Recarrega para a verificação de sessão partir do zero (sem estado "pendente" antigo).
      window.location.assign('/');
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível confirmar. Tente de novo.';
      setErro(mensagem);
      falar(mensagem);
      if (e instanceof FalhaApi && e.erro.codigo === 'BLOQUEADO') setCodigo('');
    } finally {
      setConfirmando(false);
    }
  };

  const sair = async () => {
    await api.post('/api/auth/sair', {}).catch(() => {});
    navigate('/login', { replace: true });
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-blue-900 px-4 py-8">
      <div className="flex w-full max-w-lg flex-col gap-5 rounded-2xl bg-white p-8 shadow-xl">
        <h1 className="text-center text-2xl font-bold text-gray-800">Vincular o autenticador</h1>

        <BotaoOuvirTela resumo="Para proteger o seu acesso, vincule o aplicativo autenticador do celular. Primeiro, abra o Google Authenticator e escaneie o código quadrado. Depois, digite aqui o código de 6 números que o aplicativo mostrar e toque em confirmar. Você só consegue usar o sistema depois de confirmar." />

        <div className="rounded-xl border-4 border-blue-200 bg-blue-50 p-4 text-center">
          <p className="text-lg font-bold text-gray-800">1. Escaneie no aplicativo</p>
          <p className="mt-1 text-base text-gray-700">
            Abra o <strong>Google Authenticator</strong> (ou similar) no celular, toque em adicionar e escaneie:
          </p>
          {qr ? (
            <img src={qr} alt="Código QR para vincular o autenticador" className="mx-auto mt-3 rounded-lg border-4 border-white shadow" />
          ) : (
            <p className="mt-3 text-gray-600">Preparando o código...</p>
          )}
          {segredo && (
            <p className="mt-2 break-all text-sm text-gray-600">
              Sem câmera? Digite esta chave no aplicativo: <span className="font-mono font-bold">{segredo}</span>
            </p>
          )}
        </div>

        {erro && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
            {erro}
          </p>
        )}

        <form onSubmit={confirmar} className="flex flex-col gap-4">
          <p className="text-lg font-bold text-gray-800">2. Digite o código que o aplicativo mostra</p>
          <Input
            rotulo="Código de 6 números"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
          <Button variante="sucesso" type="submit" disabled={confirmando || codigo.length !== 6} className="w-full">
            {confirmando ? 'Confirmando...' : 'Confirmar vínculo'}
          </Button>
        </form>

        <Button variante="secundario" onClick={sair}>
          Sair
        </Button>
      </div>
    </main>
  );
}
