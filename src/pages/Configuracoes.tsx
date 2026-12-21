import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { BotaoOuvir } from '../components/acessibilidade/BotaoOuvir';
import { Button } from '../components/ui/Button';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Input } from '../components/ui/Input';
import { api, FalhaApi } from '../services/api';
import { falar } from '../services/fala';
import { anunciar } from '../services/anuncios';

interface Empresa {
  nome: string;
  telefone: string;
  endereco: string;
}

/** Configurações da empresa: nome, telefone e endereço (usados nas telas e relatórios). */
export default function Configuracoes() {
  const [empresa, setEmpresa] = useState<Empresa>({ nome: '', telefone: '', endereco: '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const [fundo, setFundo] = useState<string | null>(null);
  const [previaFundo, setPreviaFundo] = useState<string | null>(null);
  const [erroFundo, setErroFundo] = useState('');
  const [salvandoFundo, setSalvandoFundo] = useState(false);

  useEffect(() => {
    api
      .get<Empresa>('/api/configuracoes/empresa')
      .then(setEmpresa)
      .catch(() => falar('Não foi possível carregar as configurações.'));
    api
      .get<{ fundo: string | null }>('/api/configuracoes/login-fundo')
      .then((r) => setFundo(r.fundo))
      .catch(() => {});
  }, []);

  const escolherFundo = (evento: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = evento.target.files?.[0];
    evento.target.value = '';
    if (!arquivo) return;
    if (arquivo.size > 5 * 1024 * 1024) {
      setErroFundo('A imagem é muito grande. Escolha uma imagem de até 5 MB.');
      falar('A imagem é muito grande. Escolha uma imagem de até 5 megabytes.');
      return;
    }
    setErroFundo('');
    const leitor = new FileReader();
    leitor.onload = () => setPreviaFundo(String(leitor.result));
    leitor.readAsDataURL(arquivo);
  };

  const salvarFundo = async () => {
    if (!previaFundo) return;
    setErroFundo('');
    setSalvandoFundo(true);
    try {
      const r = await api.put<{ fundo: string }>('/api/configuracoes/login-fundo', { imagem: previaFundo });
      setFundo(r.fundo);
      setPreviaFundo(null);
      falar('Imagem de fundo salva.');
      anunciar('Imagem de fundo salva.');
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível salvar a imagem.';
      setErroFundo(mensagem);
      falar(mensagem);
    } finally {
      setSalvandoFundo(false);
    }
  };

  const restaurarFundo = async () => {
    setErroFundo('');
    setSalvandoFundo(true);
    try {
      await api.delete('/api/configuracoes/login-fundo');
      setFundo(null);
      setPreviaFundo(null);
      falar('Imagem padrão restaurada.');
      anunciar('Imagem padrão restaurada.');
    } catch {
      falar('Não foi possível restaurar a imagem padrão.');
    } finally {
      setSalvandoFundo(false);
    }
  };

  const salvar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      await api.put('/api/configuracoes/empresa', empresa);
      falar('Configurações salvas.');
      anunciar('Configurações salvas.');
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível salvar.';
      setErro(mensagem);
      falar(mensagem);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <main className="px-4 py-6 lg:px-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <CabecalhoPagina
          titulo="Configurações"
          descricao="Dados da empresa usados nas telas do sistema."
          icone={Settings}
          resumo="Configurações. Aqui você informa o nome, o telefone e o endereço da empresa. Depois toque em salvar configurações."
        />

        {erro && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
            {erro}
          </p>
        )}

        <form onSubmit={salvar} className="flex flex-col gap-4 rounded-xl border-2 border-gray-200 bg-white p-6 shadow" aria-label="Dados da empresa">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-gray-800">Dados da empresa</h2>
            <BotaoOuvir texto="Dados da empresa. Nome, telefone e endereço." />
          </div>
          <Input rotulo="Nome da empresa" value={empresa.nome} onChange={(e) => setEmpresa({ ...empresa, nome: e.target.value })} required />
          <Input rotulo="Telefone" value={empresa.telefone} onChange={(e) => setEmpresa({ ...empresa, telefone: e.target.value })} />
          <Input rotulo="Endereço" value={empresa.endereco} onChange={(e) => setEmpresa({ ...empresa, endereco: e.target.value })} />
          <div>
            <Button variante="sucesso" type="submit" disabled={salvando}>
              {salvando ? 'Salvando...' : 'Salvar configurações'}
            </Button>
          </div>
        </form>

        <section className="flex flex-col gap-4 rounded-xl border-2 border-gray-200 bg-white p-6 shadow" aria-label="Imagem de fundo da tela de entrada">
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-gray-800">Imagem de fundo da tela de entrada</h2>
            <BotaoOuvir texto="Imagem de fundo da tela de entrada. Escolha uma foto ou imagem do computador para aparecer atrás da tela de entrada do sistema. Depois toque em salvar imagem." />
          </div>

          <div className="overflow-hidden rounded-xl border-2 border-gray-300">
            <img
              src={previaFundo ?? fundo ?? '/fundo-login.svg'}
              alt={previaFundo ? 'Prévia da nova imagem de fundo' : 'Imagem de fundo atual da tela de entrada'}
              className="h-48 w-full object-cover"
            />
          </div>
          {previaFundo && <p className="text-lg font-semibold text-gray-700">Prévia da nova imagem — toque em "Salvar imagem" para aplicar.</p>}

          {erroFundo && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
              {erroFundo}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <label className="cursor-pointer rounded-xl bg-blue-700 px-6 py-4 text-lg font-bold text-white hover:bg-blue-800">
              Escolher imagem
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={escolherFundo} className="hidden" />
            </label>
            <Button variante="sucesso" onClick={salvarFundo} disabled={!previaFundo || salvandoFundo}>
              {salvandoFundo ? 'Salvando...' : 'Salvar imagem'}
            </Button>
            <Button variante="secundario" onClick={restaurarFundo} disabled={!fundo || salvandoFundo}>
              Voltar para a imagem padrão
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
