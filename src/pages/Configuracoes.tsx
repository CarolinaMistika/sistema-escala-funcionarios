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

  useEffect(() => {
    api
      .get<Empresa>('/api/configuracoes/empresa')
      .then(setEmpresa)
      .catch(() => falar('Não foi possível carregar as configurações.'));
  }, []);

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
      </div>
    </main>
  );
}
