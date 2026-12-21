import { useCallback, useEffect, useState } from 'react';
import { BotaoOuvir } from '../components/acessibilidade/BotaoOuvir';
import { Button } from '../components/ui/Button';
import { Users } from 'lucide-react';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import { Input } from '../components/ui/Input';
import { Select } from '../components/ui/Select';
import { api, FalhaApi } from '../services/api';
import { falar } from '../services/fala';
import { anunciar } from '../services/anuncios';

const ROTULOS_PAPEL: Record<string, string> = {
  admin: 'Dono',
  gerente: 'Gerente',
  funcionario: 'Funcionário',
};

interface Usuario {
  id: number;
  nome: string;
  nomeUsuario: string;
  papel: 'admin' | 'gerente' | 'funcionario';
  ativo: boolean;
  autenticadorConfirmado: boolean;
  bloqueado: boolean;
}

interface SegredoExibido {
  titulo: string;
  codigoRecuperacao: string;
}

/** Gerenciamento de usuários: criar, redefinir senha, refazer autenticador, ativar/desativar. */
export default function Usuarios() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [mostrandoForm, setMostrandoForm] = useState(false);
  const [nome, setNome] = useState('');
  const [nomeUsuario, setNomeUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [papel, setPapel] = useState('funcionario');
  const [novaSenhaId, setNovaSenhaId] = useState<number | null>(null);
  const [novaSenha, setNovaSenha] = useState('');
  const [erro, setErro] = useState('');
  const [segredo, setSegredo] = useState<SegredoExibido | null>(null);

  const carregar = useCallback(async () => {
    try {
      const dados = await api.get<{ usuarios: Usuario[] }>('/api/auth/usuarios');
      setUsuarios(dados.usuarios);
    } catch {
      falar('Não foi possível carregar os usuários.');
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const criar = async (evento: React.FormEvent) => {
    evento.preventDefault();
    setErro('');
    try {
      const resultado = await api.post<{ codigoRecuperacao: string }>('/api/auth/usuarios', {
        nome,
        nomeUsuario,
        senha,
        papel,
      });
      setMostrandoForm(false);
      setNome('');
      setNomeUsuario('');
      setSenha('');
      carregar();
      setSegredo({
        titulo: `Usuário ${nomeUsuario} criado`,
        codigoRecuperacao: resultado.codigoRecuperacao,
      });
      falar('Usuário criado. Entregue o código de recuperação. No primeiro acesso, a pessoa vai vincular o autenticador no celular dela.');
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível criar o usuário.';
      setErro(mensagem);
      falar(mensagem);
    }
  };

  const redefinirSenha = async (evento: React.FormEvent) => {
    evento.preventDefault();
    if (novaSenhaId === null) return;
    setErro('');
    try {
      const resultado = await api.post<{ novoCodigoRecuperacao: string }>(`/api/auth/usuarios/${novaSenhaId}/redefinir-senha`, { novaSenha });
      const alvo = usuarios.find((u) => u.id === novaSenhaId);
      setNovaSenhaId(null);
      setNovaSenha('');
      setSegredo({
        titulo: `Senha de ${alvo?.nomeUsuario ?? 'usuário'} redefinida`,
        codigoRecuperacao: resultado.novoCodigoRecuperacao,
      });
      falar('Senha redefinida. Entregue o novo código de recuperação.');
      anunciar('Senha redefinida.');
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível redefinir.';
      setErro(mensagem);
      falar(mensagem);
    }
  };

  const refazerAutenticador = async (usuario: Usuario) => {
    try {
      await api.post(`/api/auth/usuarios/${usuario.id}/refazer-autenticador`, {});
      falar(`Autenticador de ${usuario.nome} desligado. No próximo acesso, a pessoa vincula o celular de novo.`);
      anunciar('Autenticador desligado. A pessoa vai vincular de novo no próximo acesso.');
      carregar();
    } catch {
      falar('Não foi possível refazer o autenticador.');
    }
  };

  const desbloquear = async (usuario: Usuario) => {
    try {
      await api.post(`/api/auth/usuarios/${usuario.id}/desbloquear`, {});
      falar(`${usuario.nome} desbloqueado. Já pode tentar entrar de novo.`);
      anunciar('Usuário desbloqueado.');
      carregar();
    } catch {
      falar('Não foi possível desbloquear.');
    }
  };

  const alternarAtivo = async (usuario: Usuario) => {
    try {
      await api.post(`/api/auth/usuarios/${usuario.id}/alternar-ativo`, {});
      falar(usuario.ativo ? `Usuário ${usuario.nome} desativado.` : `Usuário ${usuario.nome} ativado.`);
      carregar();
    } catch (e) {
      const mensagem = e instanceof FalhaApi && typeof e.erro?.mensagem === 'string' ? e.erro.mensagem : 'Não foi possível alterar o usuário.';
      falar(mensagem);
    }
  };

  // Tela de segredos: QR do autenticador e/ou código de recuperação.
  if (segredo) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-8">
        <div className="flex w-full max-w-lg flex-col gap-5 rounded-2xl bg-white p-8 shadow-xl">
          <h1 className="text-center text-2xl font-bold text-gray-800">{segredo.titulo}</h1>

          {(
            <div className="rounded-xl border-4 border-yellow-300 bg-yellow-50 p-4 text-center">
              <div className="flex items-center justify-center gap-2">
                <p className="text-lg font-bold text-gray-800">Código de recuperação</p>
                <BotaoOuvir texto={`O código de recuperação é ${segredo.codigoRecuperacao}. Anote em papel e entregue ao usuário guardar.`} rotulo="Ouvir código" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tracking-wider text-yellow-900">{segredo.codigoRecuperacao}</p>
              <p className="mt-2 text-base text-yellow-800">
                <strong>Anote em papel agora</strong> e entregue ao usuário. Aparece só desta vez.
              </p>
            </div>
          )}

          <Button onClick={() => setSegredo(null)}>Entregue e anotado — continuar</Button>
        </div>
      </main>
    );
  }

  return (
    <main className="px-4 py-6 lg:px-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <CabecalhoPagina titulo="Usuários" descricao="Quem pode entrar no sistema." icone={Users} resumo="Área de usuários. Aqui você cadastra quem pode entrar no sistema, redefine senhas, refaz o autenticador quando a pessoa troca de celular e ativa ou desativa usuários." />

        <div className="flex flex-wrap gap-3">
          {!mostrandoForm && (
            <Button
              onClick={() => {
                setMostrandoForm(true);
                falar('Cadastrar novo usuário. Informe o nome, o nome de usuário, a senha e o tipo.');
              }}
            >
              Cadastrar usuário
            </Button>
          )}
        </div>

        {erro && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
            {erro}
          </p>
        )}

        {mostrandoForm && (
          <form onSubmit={criar} className="flex flex-col gap-4 rounded-xl border-2 border-gray-200 bg-white p-6 shadow" aria-label="Cadastrar usuário">
            <Input rotulo="Nome da pessoa" value={nome} onChange={(e) => setNome(e.target.value)} required />
            <Input rotulo="Nome de usuário" value={nomeUsuario} onChange={(e) => setNomeUsuario(e.target.value)} required autoComplete="off" />
            <Input rotulo="Senha inicial" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="new-password" />
            <Select
              rotulo="Tipo de usuário"
              value={papel}
              onChange={(e) => setPapel(e.target.value)}
              opcoes={[
                { valor: 'funcionario', rotulo: 'Funcionário — vê a própria escala, bate ponto e pede faltas' },
                { valor: 'gerente', rotulo: 'Gerente — monta escala e aprova faltas e atestados' },
                { valor: 'admin', rotulo: 'Dono — pode tudo, inclusive gerenciar usuários' },
              ]}
            />
            <div className="flex gap-3">
              <Button variante="sucesso" type="submit">Salvar usuário</Button>
              <Button variante="secundario" onClick={() => setMostrandoForm(false)}>
                Cancelar
              </Button>
            </div>
          </form>
        )}

        <ul className="flex flex-col gap-3">
          {usuarios.map((usuario) => (
            <li key={usuario.id} className={`rounded-xl border-2 bg-white p-5 shadow ${usuario.ativo ? 'border-gray-200' : 'border-red-200 opacity-70'}`}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1">
                  <p className="text-xl font-bold text-gray-800">
                    {usuario.nome}
                    <span className="ml-2 text-base font-normal text-gray-500">({usuario.nomeUsuario})</span>
                  </p>
                  <p className="text-base text-gray-600">
                    {ROTULOS_PAPEL[usuario.papel] ?? usuario.papel}
                    {!usuario.ativo && ' — desativado'}
                  </p>
                  {usuario.bloqueado && <p className="text-base font-bold text-red-700">Bloqueado por tentativas erradas</p>}
                  {!usuario.autenticadorConfirmado && <p className="text-base text-yellow-800">Autenticador ainda não vinculado</p>}
                </div>
                <BotaoOuvir texto={`${usuario.nome}, ${ROTULOS_PAPEL[usuario.papel] ?? usuario.papel}${usuario.ativo ? '' : ', desativado'}`} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {novaSenhaId === usuario.id ? (
                  <form onSubmit={redefinirSenha} className="flex w-full flex-wrap items-end gap-2">
                    <div className="min-w-48 flex-1">
                      <Input rotulo="Nova senha" type="password" value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} required autoComplete="new-password" />
                    </div>
                    <Button variante="sucesso" type="submit">Confirmar</Button>
                    <Button variante="secundario" onClick={() => setNovaSenhaId(null)}>
                      Cancelar
                    </Button>
                  </form>
                ) : (
                  <>
                    <Button variante="aviso" onClick={() => { setNovaSenhaId(usuario.id); setNovaSenha(''); falar(`Redefinir a senha de ${usuario.nome}. Digite a nova senha.`); }}>
                      Redefinir senha
                    </Button>
                    {usuario.bloqueado && <Button variante="aviso" onClick={() => desbloquear(usuario)}>Desbloquear</Button>}
                    <Button variante="aviso" onClick={() => refazerAutenticador(usuario)}>
                      Refazer autenticador
                    </Button>
                    <Button variante={usuario.ativo ? 'perigo' : 'sucesso'} onClick={() => alternarAtivo(usuario)}>
                      {usuario.ativo ? 'Desativar' : 'Ativar'}
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
