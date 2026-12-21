import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import {
  BLOQUEIO_MINUTOS,
  criarSessao,
  definirCookieSessao,
  encerrarSessao,
  exigirAdmin,
  exigirSessao,
  gerarCodigoRecuperacao,
  gerarHashSenha,
  gerarSecretoTotp,
  hashCodigo,
  lerTokenCookie,
  limparTentativas,
  mensagemBloqueio,
  minutosDeBloqueio,
  registrarFalha,
  urlTotp,
  verificarSenha,
  verificarTotp,
  type UsuarioSessao,
} from '../autenticacao.js';

/**
 * Rotas de autenticação: entrar, sair, sessão atual, primeiro usuário,
 * confirmação do autenticador, recuperação de senha e gerenciamento de
 * usuários (administrador).
 *
 * Segurança: 3 erros seguidos (senha, código do autenticador ou código de
 * recuperação) bloqueiam por 15 minutos; o administrador pode desbloquear.
 */

export const rotasAuth = Router();

interface LinhaUsuario {
  id: number;
  nome: string;
  nome_usuario: string;
  senha_hash: string;
  papel: 'admin' | 'gerente' | 'funcionario';
  funcionario_id: number | null;
  totp_secreto: string | null;
  totp_pendente: string | null;
  codigo_recuperacao_hash: string | null;
  ativo: number;
}

const chaveLogin = (nomeUsuario: string) => `login:${nomeUsuario.toLowerCase()}`;
const chaveRecuperacao = (nomeUsuario: string) => `recuperar:${nomeUsuario.toLowerCase()}`;
const chaveAutenticador = (usuarioId: number) => `totp:${usuarioId}`;

function usuarioAtual(req: Request): UsuarioSessao {
  return (req as Request & { usuario?: UsuarioSessao }).usuario as UsuarioSessao;
}

function responderBloqueado(res: Response, minutos: number): void {
  res.status(429).json({ codigo: 'BLOQUEADO', mensagem: mensagemBloqueio(minutos) });
}

/** Conta uma falha e responde com as tentativas restantes ou com o bloqueio. */
function responderFalha(res: Response, chave: string, codigo: string, mensagem: string): void {
  const resultado = registrarFalha(chave);
  if (resultado.bloqueado) {
    res.status(429).json({
      codigo: 'BLOQUEADO',
      mensagem: `Você errou 3 vezes. Por segurança, o acesso ficou bloqueado por ${BLOQUEIO_MINUTOS} minutos. Se precisar, peça ao administrador para desbloquear.`,
    });
    return;
  }
  const s = resultado.restantes === 1 ? '' : 's';
  res.status(401).json({ codigo, mensagem: `${mensagem} Você ainda tem ${resultado.restantes} tentativa${s}.` });
}

const esquemaLogin = z.object({
  nomeUsuario: z.string().trim().min(1, 'Informe o nome de usuário.'),
  senha: z.string().min(1, 'Informe a senha.'),
  codigoTotp: z.string().trim().optional(),
});

rotasAuth.post('/login', (req, res) => {
  const dados = esquemaLogin.parse(req.body);
  const chave = chaveLogin(dados.nomeUsuario);

  const minutos = minutosDeBloqueio(chave);
  if (minutos > 0) {
    responderBloqueado(res, minutos);
    return;
  }

  const usuario = db.prepare('SELECT * FROM usuarios WHERE nome_usuario = ?').get(dados.nomeUsuario) as LinhaUsuario | undefined;

  if (!usuario || usuario.ativo !== 1 || !verificarSenha(dados.senha, usuario.senha_hash)) {
    responderFalha(res, chave, 'CREDENCIAIS_INVALIDAS', 'Usuário ou senha incorretos.');
    return;
  }

  // Segundo fator: só vale depois de confirmado. Quem ainda não confirmou
  // entra com sessão restrita e é levado a configurar o autenticador.
  if (usuario.totp_secreto) {
    if (!dados.codigoTotp) {
      res.status(401).json({
        codigo: 'SEGUNDO_FATOR_NECESSARIO',
        mensagem: 'Agora informe o código de 6 números do aplicativo autenticador.',
      });
      return;
    }
    if (!verificarTotp(usuario.totp_secreto, dados.codigoTotp)) {
      responderFalha(res, chave, 'SEGUNDO_FATOR_INVALIDO', 'Código do autenticador incorreto. Olhe o aplicativo e tente de novo.');
      return;
    }
  }

  limparTentativas(chave);
  const { token, expiraEm } = criarSessao(usuario.id);
  definirCookieSessao(res, token, expiraEm);
  res.json({
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      nomeUsuario: usuario.nome_usuario,
      papel: usuario.papel,
      funcionarioId: usuario.funcionario_id,
    },
    autenticadorPendente: !usuario.totp_secreto,
  });
});

rotasAuth.post('/sair', (req, res) => {
  const token = lerTokenCookie(req);
  if (token) encerrarSessao(token);
  res.clearCookie('escala_sessao', { path: '/' });
  res.json({ saiu: true });
});

rotasAuth.get('/sessao', (req, res) => {
  const usuario = (req as Request & { usuario?: UsuarioSessao }).usuario;
  if (!usuario) {
    res.status(401).json({ codigo: 'NAO_AUTENTICADO', mensagem: 'Não há ninguém dentro do sistema.' });
    return;
  }
  res.json({ usuario, autenticadorPendente: usuario.autenticadorPendente });
});

// ---------- autenticador (2FA): preparar e confirmar ----------

/**
 * Devolve o QR do autenticador a ser escaneado. O segredo fica "pendente"
 * e só passa a valer quando a pessoa digita um código correto — assim
 * ninguém fica trancado para fora por não ter vinculado o celular.
 */
rotasAuth.get('/autenticador/preparar', exigirSessao, (req, res) => {
  const atual = usuarioAtual(req);
  const usuario = db.prepare('SELECT nome_usuario, totp_secreto, totp_pendente FROM usuarios WHERE id = ?').get(atual.id) as
    | Pick<LinhaUsuario, 'nome_usuario' | 'totp_secreto' | 'totp_pendente'>
    | undefined;
  if (!usuario) {
    res.status(404).json({ codigo: 'NAO_ENCONTRADO', mensagem: 'Usuário não encontrado.' });
    return;
  }
  if (usuario.totp_secreto) {
    res.status(409).json({ codigo: 'JA_CONFIRMADO', mensagem: 'O autenticador já está configurado.' });
    return;
  }
  let segredo = usuario.totp_pendente;
  if (!segredo) {
    segredo = gerarSecretoTotp();
    db.prepare('UPDATE usuarios SET totp_pendente = ? WHERE id = ?').run(segredo, atual.id);
  }
  res.json({ urlAutenticador: urlTotp(segredo, usuario.nome_usuario), segredo });
});

const esquemaConfirmarAutenticador = z.object({
  codigo: z.string().trim().min(1, 'Digite o código de 6 números do aplicativo.'),
});

rotasAuth.post('/autenticador/confirmar', exigirSessao, (req, res) => {
  const atual = usuarioAtual(req);
  const dados = esquemaConfirmarAutenticador.parse(req.body);
  const chave = chaveAutenticador(atual.id);

  const minutos = minutosDeBloqueio(chave);
  if (minutos > 0) {
    responderBloqueado(res, minutos);
    return;
  }

  const usuario = db.prepare('SELECT totp_secreto, totp_pendente FROM usuarios WHERE id = ?').get(atual.id) as
    | Pick<LinhaUsuario, 'totp_secreto' | 'totp_pendente'>
    | undefined;
  if (!usuario?.totp_pendente || usuario.totp_secreto) {
    res.status(409).json({ codigo: 'SEM_PENDENCIA', mensagem: 'Não há autenticador esperando confirmação.' });
    return;
  }
  if (!verificarTotp(usuario.totp_pendente, dados.codigo)) {
    responderFalha(res, chave, 'CODIGO_INVALIDO', 'Código incorreto. Veja o código atual no aplicativo e tente de novo.');
    return;
  }

  db.prepare("UPDATE usuarios SET totp_secreto = totp_pendente, totp_pendente = NULL, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(atual.id);
  limparTentativas(chave);
  res.json({ confirmado: true });
});

// ---------- primeiro acesso e recuperação ----------

/** Informa se já existe algum usuário (para o fluxo de primeiro acesso). */
rotasAuth.get('/precisa-primeiro-usuario', (_req, res) => {
  const total = db.prepare('SELECT COUNT(*) AS total FROM usuarios').get() as { total: number };
  res.json({ precisa: total.total === 0 });
});

const esquemaPrimeiroUsuario = z.object({
  nome: z.string().trim().min(1, 'Informe o nome.'),
  nomeUsuario: z.string().trim().min(3, 'O nome de usuário precisa de pelo menos 3 letras.'),
  senha: z.string().min(4, 'A senha precisa de pelo menos 4 caracteres.'),
});

/**
 * Cria o primeiro usuário (administrador) — só funciona quando não há nenhum.
 * Já abre uma sessão restrita para a pessoa configurar o autenticador em seguida.
 */
rotasAuth.post('/primeiro-usuario', (req, res) => {
  const total = db.prepare('SELECT COUNT(*) AS total FROM usuarios').get() as { total: number };
  if (total.total > 0) {
    res.status(403).json({ codigo: 'JA_EXISTE', mensagem: 'Já existem usuários cadastrados.' });
    return;
  }
  const dados = esquemaPrimeiroUsuario.parse(req.body);
  const resultado = criarUsuarioInterno({ ...dados, papel: 'admin' });
  const { token, expiraEm } = criarSessao(resultado.id);
  definirCookieSessao(res, token, expiraEm);
  res.status(201).json(resultado);
});

const esquemaRecuperacao = z.object({
  nomeUsuario: z.string().trim().min(1, 'Informe o nome de usuário.'),
  codigoRecuperacao: z.string().trim().min(1, 'Informe o código de recuperação.'),
  novaSenha: z.string().min(4, 'A nova senha precisa de pelo menos 4 caracteres.'),
});

/**
 * Recuperação de senha: o código de emergência vale uma única vez e,
 * além de redefinir a senha, desliga o autenticador (o celular pode ter
 * sido perdido junto). Devolve um código novo para guardar; no próximo
 * acesso a pessoa vincula o autenticador de novo.
 */
rotasAuth.post('/recuperar', (req, res) => {
  const dados = esquemaRecuperacao.parse(req.body);
  const chave = chaveRecuperacao(dados.nomeUsuario);

  const minutos = minutosDeBloqueio(chave);
  if (minutos > 0) {
    responderBloqueado(res, minutos);
    return;
  }

  const usuario = db.prepare('SELECT * FROM usuarios WHERE nome_usuario = ?').get(dados.nomeUsuario) as LinhaUsuario | undefined;
  if (!usuario || usuario.ativo !== 1 || !usuario.codigo_recuperacao_hash || hashCodigo(dados.codigoRecuperacao) !== usuario.codigo_recuperacao_hash) {
    responderFalha(res, chave, 'RECUPERACAO_INVALIDA', 'Usuário ou código de recuperação incorretos.');
    return;
  }

  const novoCodigo = gerarCodigoRecuperacao();
  db.prepare(
    "UPDATE usuarios SET senha_hash = ?, codigo_recuperacao_hash = ?, totp_secreto = NULL, totp_pendente = NULL, atualizado_em = datetime('now', 'localtime') WHERE id = ?",
  ).run(gerarHashSenha(dados.novaSenha), hashCodigo(novoCodigo), usuario.id);
  db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(usuario.id);
  limparTentativas(chave, chaveLogin(dados.nomeUsuario), chaveAutenticador(usuario.id));

  res.json({
    recuperado: true,
    novoCodigoRecuperacao: novoCodigo,
    mensagem: 'Senha redefinida. Guarde o novo código de recuperação. No próximo acesso você vai vincular o autenticador de novo.',
  });
});

// ---------- gerenciamento de usuários (administrador) ----------

function criarUsuarioInterno(dados: {
  nome: string;
  nomeUsuario: string;
  senha: string;
  papel: 'admin' | 'gerente' | 'funcionario';
  funcionarioId?: number | null;
}) {
  const codigoRecuperacao = gerarCodigoRecuperacao();

  // O autenticador NÃO nasce ativo: a pessoa vincula o celular no primeiro
  // acesso e precisa digitar um código para confirmar.
  const resultado = db
    .prepare(
      `INSERT INTO usuarios (nome, nome_usuario, senha_hash, papel, funcionario_id, codigo_recuperacao_hash)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      dados.nome,
      dados.nomeUsuario,
      gerarHashSenha(dados.senha),
      dados.papel,
      dados.funcionarioId ?? null,
      hashCodigo(codigoRecuperacao),
    );

  return {
    id: Number(resultado.lastInsertRowid),
    nome: dados.nome,
    nomeUsuario: dados.nomeUsuario,
    papel: dados.papel,
    codigoRecuperacao,
  };
}

const esquemaNovoUsuario = z.object({
  nome: z.string().trim().min(1, 'Informe o nome.'),
  nomeUsuario: z.string().trim().min(3, 'O nome de usuário precisa de pelo menos 3 letras.'),
  senha: z.string().min(4, 'A senha precisa de pelo menos 4 caracteres.'),
  papel: z.enum(['admin', 'gerente', 'funcionario']),
  funcionarioId: z.number().int().positive().nullish(),
});

rotasAuth.get('/usuarios', exigirAdmin, (_req, res) => {
  const usuarios = db
    .prepare(
      `SELECT u.id, u.nome, u.nome_usuario AS nomeUsuario, u.papel, u.funcionario_id AS funcionarioId, u.ativo, u.criado_em AS criadoEm,
              (u.totp_secreto IS NOT NULL) AS autenticadorConfirmado,
              EXISTS (
                SELECT 1 FROM tentativas_login t
                WHERE t.chave = 'login:' || lower(u.nome_usuario) AND t.bloqueado_ate > ?
              ) AS bloqueado
       FROM usuarios u ORDER BY u.nome`,
    )
    .all(new Date().toISOString()) as { ativo: number; autenticadorConfirmado: number; bloqueado: number }[];
  // O SQLite devolve 0/1; a tela precisa de booleanos de verdade (um 0 solto seria exibido como texto).
  res.json({
    usuarios: usuarios.map((u) => ({
      ...u,
      ativo: u.ativo === 1,
      autenticadorConfirmado: u.autenticadorConfirmado === 1,
      bloqueado: u.bloqueado === 1,
    })),
  });
});

rotasAuth.post('/usuarios', exigirAdmin, (req, res) => {
  const dados = esquemaNovoUsuario.parse(req.body);
  const existente = db.prepare('SELECT id FROM usuarios WHERE nome_usuario = ?').get(dados.nomeUsuario);
  if (existente) {
    res.status(409).json({ codigo: 'USUARIO_DUPLICADO', mensagem: 'Já existe um usuário com esse nome de usuário.' });
    return;
  }
  res.status(201).json(criarUsuarioInterno(dados));
});

const esquemaRedefinir = z.object({
  novaSenha: z.string().min(4, 'A nova senha precisa de pelo menos 4 caracteres.'),
});

function buscarNomeUsuario(id: number): string | undefined {
  return (db.prepare('SELECT nome_usuario FROM usuarios WHERE id = ?').get(id) as { nome_usuario: string } | undefined)?.nome_usuario;
}

function limparTentativasDoUsuario(id: number, nomeUsuario: string): void {
  limparTentativas(chaveLogin(nomeUsuario), chaveRecuperacao(nomeUsuario), chaveAutenticador(id));
}

/** Administrador redefine a senha de um usuário e gera novo código de recuperação. */
rotasAuth.post('/usuarios/:id/redefinir-senha', exigirAdmin, (req, res) => {
  const id = Number(req.params.id);
  const nomeUsuario = buscarNomeUsuario(id);
  if (!nomeUsuario) {
    res.status(404).json({ codigo: 'NAO_ENCONTRADO', mensagem: 'Usuário não encontrado.' });
    return;
  }
  const dados = esquemaRedefinir.parse(req.body);
  const novoCodigo = gerarCodigoRecuperacao();
  db.prepare(
    "UPDATE usuarios SET senha_hash = ?, codigo_recuperacao_hash = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?",
  ).run(gerarHashSenha(dados.novaSenha), hashCodigo(novoCodigo), id);
  db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id);
  limparTentativasDoUsuario(id, nomeUsuario);
  res.json({ redefinido: true, novoCodigoRecuperacao: novoCodigo });
});

/** Desliga o autenticador (celular novo ou perdido): a pessoa vincula de novo no próximo acesso. */
rotasAuth.post('/usuarios/:id/refazer-autenticador', exigirAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!buscarNomeUsuario(id)) {
    res.status(404).json({ codigo: 'NAO_ENCONTRADO', mensagem: 'Usuário não encontrado.' });
    return;
  }
  db.prepare("UPDATE usuarios SET totp_secreto = NULL, totp_pendente = NULL, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(id);
  db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id);
  res.json({ refeito: true });
});

rotasAuth.post('/usuarios/:id/desbloquear', exigirAdmin, (req, res) => {
  const id = Number(req.params.id);
  const nomeUsuario = buscarNomeUsuario(id);
  if (!nomeUsuario) {
    res.status(404).json({ codigo: 'NAO_ENCONTRADO', mensagem: 'Usuário não encontrado.' });
    return;
  }
  limparTentativasDoUsuario(id, nomeUsuario);
  res.json({ desbloqueado: true });
});

rotasAuth.post('/usuarios/:id/alternar-ativo', exigirAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (usuarioAtual(req).id === id) {
    res.status(400).json({ codigo: 'VALIDACAO_FALHOU', mensagem: 'Você não pode desativar o seu próprio usuário.' });
    return;
  }
  const usuario = db.prepare('SELECT id, ativo FROM usuarios WHERE id = ?').get(id) as { ativo: number } | undefined;
  if (!usuario) {
    res.status(404).json({ codigo: 'NAO_ENCONTRADO', mensagem: 'Usuário não encontrado.' });
    return;
  }
  const novoEstado = usuario.ativo === 1 ? 0 : 1;
  db.prepare("UPDATE usuarios SET ativo = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?").run(novoEstado, id);
  if (novoEstado === 0) db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(id);
  res.json({ ativo: novoEstado === 1 });
});
