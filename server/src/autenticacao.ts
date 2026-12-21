import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.js';

/**
 * Autenticação do sistema.
 *
 * - Senhas: scrypt com sal aleatório (padrão recomendado, nativo do Node).
 *   O banco guarda "sal:hash" em hexadecimal — nunca a senha em si.
 * - Segundo fator (2FA): TOTP RFC 6238, o mesmo dos aplicativos
 *   autenticadores (Google Authenticator, Microsoft Authenticator...).
 *   Funciona totalmente offline: o código é calculado por relógio.
 * - Sessões: token aleatório em cookie httpOnly; no banco fica só o
 *   hash do token, então nem quem lê o banco consegue usar as sessões.
 * - Código de recuperação: guardado também como hash; vale uma única vez.
 */

const DURACAO_SESSAO_HORAS = 12;
export const COOKIE_SESSAO = 'escala_sessao';

// ---------- senha (scrypt) ----------

export function gerarHashSenha(senha: string): string {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(senha, sal, 64).toString('hex');
  return `${sal}:${hash}`;
}

export function verificarSenha(senha: string, armazenado: string): boolean {
  const [sal, hashEsperado] = armazenado.split(':');
  if (!sal || !hashEsperado) return false;
  const hash = crypto.scryptSync(senha, sal, 64);
  const esperado = Buffer.from(hashEsperado, 'hex');
  return hash.length === esperado.length && crypto.timingSafeEqual(hash, esperado);
}

// ---------- código de recuperação ----------

/** Gera um código de recuperação legível: 4 grupos de 4 letras/números. */
export function gerarCodigoRecuperacao(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem caracteres ambíguos (0/O, 1/I)
  const grupos: string[] = [];
  for (let g = 0; g < 4; g++) {
    let grupo = '';
    for (let i = 0; i < 4; i++) {
      grupo += alfabeto[crypto.randomInt(alfabeto.length)];
    }
    grupos.push(grupo);
  }
  return grupos.join('-');
}

export function hashCodigo(codigo: string): string {
  const normalizado = codigo.trim().toUpperCase();
  return crypto.createHash('sha256').update(normalizado).digest('hex');
}

// ---------- TOTP (RFC 6238) ----------

const BASE32_ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function gerarSecretoTotp(): string {
  const bytes = crypto.randomBytes(20);
  let bits = 0;
  let valor = 0;
  let secreto = '';
  for (const byte of bytes) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      secreto += BASE32_ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) secreto += BASE32_ALFABETO[(valor << (5 - bits)) & 31];
  return secreto;
}

function decodificarBase32(secreto: string): Buffer {
  const limpo = secreto.replace(/=+$/, '').toUpperCase();
  let bits = 0;
  let valor = 0;
  const bytes: number[] = [];
  for (const caractere of limpo) {
    const indice = BASE32_ALFABETO.indexOf(caractere);
    if (indice === -1) continue;
    valor = (valor << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function calcularTotp(secreto: string, contador: number): string {
  const chave = decodificarBase32(secreto);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(contador));
  const hmac = crypto.createHmac('sha1', chave).update(buffer).digest();
  const deslocamento = hmac[hmac.length - 1] & 0x0f;
  const codigo =
    ((hmac[deslocamento] & 0x7f) << 24) |
    ((hmac[deslocamento + 1] & 0xff) << 16) |
    ((hmac[deslocamento + 2] & 0xff) << 8) |
    (hmac[deslocamento + 3] & 0xff);
  return String(codigo % 1_000_000).padStart(6, '0');
}

/** Verifica o código de 6 dígitos aceitando 30s de diferença de relógio. */
export function verificarTotp(secreto: string, codigo: string): boolean {
  const agora = Math.floor(Date.now() / 1000 / 30);
  const informado = codigo.trim();
  for (const deslocamento of [0, -1, 1]) {
    if (calcularTotp(secreto, agora + deslocamento) === informado) return true;
  }
  return false;
}

/** URL otpauth:// para gerar o QR code do aplicativo autenticador. */
export function urlTotp(secreto: string, nomeUsuario: string): string {
  const emissor = 'Escala de Funcionários';
  return `otpauth://totp/${encodeURIComponent(emissor)}:${encodeURIComponent(nomeUsuario)}?secret=${secreto}&issuer=${encodeURIComponent(emissor)}`;
}

// ---------- sessões ----------

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface UsuarioSessao {
  id: number;
  nome: string;
  nomeUsuario: string;
  papel: 'admin' | 'gerente' | 'funcionario';
  /** Cadastro de funcionário vinculado (usuários do papel funcionário). */
  funcionarioId: number | null;
  /** true enquanto o usuário não confirmou o autenticador com um código. */
  autenticadorPendente: boolean;
}

export function criarSessao(usuarioId: number): { token: string; expiraEm: Date } {
  const token = crypto.randomBytes(32).toString('hex');
  const expiraEm = new Date(Date.now() + DURACAO_SESSAO_HORAS * 60 * 60 * 1000);
  db.prepare('INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)').run(
    hashToken(token),
    usuarioId,
    expiraEm.toISOString(),
  );
  return { token, expiraEm };
}

export function encerrarSessao(token: string): void {
  db.prepare('DELETE FROM sessoes WHERE token_hash = ?').run(hashToken(token));
}

function buscarSessao(token: string): UsuarioSessao | null {
  const linha = db
    .prepare(
      `SELECT u.id, u.nome, u.nome_usuario AS nomeUsuario, u.papel, u.funcionario_id AS funcionarioId,
              (u.totp_secreto IS NULL) AS autenticadorPendente
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
       WHERE s.token_hash = ? AND s.expira_em > ? AND u.ativo = 1`,
    )
    .get(hashToken(token), new Date().toISOString()) as (Omit<UsuarioSessao, 'autenticadorPendente'> & { autenticadorPendente: number }) | undefined;
  return linha ? { ...linha, autenticadorPendente: Boolean(linha.autenticadorPendente) } : null;
}

export function lerTokenCookie(req: Request): string | null {
  const cabecalho = req.headers.cookie;
  if (!cabecalho) return null;
  for (const parte of cabecalho.split(';')) {
    const [nome, ...resto] = parte.trim().split('=');
    if (nome === COOKIE_SESSAO) return resto.join('=');
  }
  return null;
}

export function definirCookieSessao(res: Response, token: string, expiraEm: Date): void {
  res.cookie(COOKIE_SESSAO, token, {
    httpOnly: true,
    sameSite: 'lax',
    expires: expiraEm,
    path: '/',
    // Em produção (internet, HTTPS) o cookie só viaja criptografado.
    secure: process.env.AMBIENTE === 'producao',
  });
}

/** Adiciona req.usuario quando há sessão válida; nunca bloqueia. */
export function anexarUsuario(req: Request, _res: Response, next: NextFunction): void {
  const token = lerTokenCookie(req);
  if (token) {
    const usuario = buscarSessao(token);
    if (usuario) {
      (req as Request & { usuario?: UsuarioSessao }).usuario = usuario;
    }
  }
  next();
}

const RESPOSTA_NAO_AUTENTICADO = { codigo: 'NAO_AUTENTICADO', mensagem: 'Você precisa entrar no sistema para fazer isso.' };
const RESPOSTA_AUTENTICADOR_PENDENTE = {
  codigo: 'AUTENTICADOR_PENDENTE',
  mensagem: 'Antes de continuar, configure o autenticador no celular e digite o código.',
};

function usuarioDaRequisicao(req: Request): UsuarioSessao | undefined {
  return (req as Request & { usuario?: UsuarioSessao }).usuario;
}

/** Exige sessão válida, mesmo que o autenticador ainda não tenha sido confirmado. */
export function exigirSessao(req: Request, res: Response, next: NextFunction): void {
  if (!usuarioDaRequisicao(req)) {
    res.status(401).json(RESPOSTA_NAO_AUTENTICADO);
    return;
  }
  next();
}

/** Exige usuário logado com o autenticador já confirmado. */
export function exigirLogin(req: Request, res: Response, next: NextFunction): void {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) {
    res.status(401).json(RESPOSTA_NAO_AUTENTICADO);
    return;
  }
  if (usuario.autenticadorPendente) {
    res.status(403).json(RESPOSTA_AUTENTICADOR_PENDENTE);
    return;
  }
  next();
}

/** Exige usuário administrador com o autenticador confirmado. */
export function exigirAdmin(req: Request, res: Response, next: NextFunction): void {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) {
    res.status(401).json(RESPOSTA_NAO_AUTENTICADO);
    return;
  }
  if (usuario.autenticadorPendente) {
    res.status(403).json(RESPOSTA_AUTENTICADOR_PENDENTE);
    return;
  }
  if (usuario.papel !== 'admin') {
    res.status(403).json({ codigo: 'SEM_PERMISSAO', mensagem: 'Somente o administrador pode fazer isso.' });
    return;
  }
  next();
}

/** Exige usuário administrador ou gerente com o autenticador confirmado. */
export function exigirGerente(req: Request, res: Response, next: NextFunction): void {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) {
    res.status(401).json(RESPOSTA_NAO_AUTENTICADO);
    return;
  }
  if (usuario.autenticadorPendente) {
    res.status(403).json(RESPOSTA_AUTENTICADOR_PENDENTE);
    return;
  }
  if (usuario.papel !== 'admin' && usuario.papel !== 'gerente') {
    res.status(403).json({ codigo: 'SEM_PERMISSAO', mensagem: 'Somente o dono ou o gerente pode fazer isso.' });
    return;
  }
  next();
}

// ---------- limite de tentativas ----------

export const MAX_TENTATIVAS = 3;
export const BLOQUEIO_MINUTOS = 15;

/** Minutos restantes de bloqueio para a chave (0 se não estiver bloqueada). */
export function minutosDeBloqueio(chave: string): number {
  const linha = db.prepare('SELECT bloqueado_ate FROM tentativas_login WHERE chave = ?').get(chave) as { bloqueado_ate: string | null } | undefined;
  if (!linha?.bloqueado_ate) return 0;
  const restanteMs = new Date(linha.bloqueado_ate).getTime() - Date.now();
  if (restanteMs <= 0) {
    db.prepare('DELETE FROM tentativas_login WHERE chave = ?').run(chave);
    return 0;
  }
  return Math.ceil(restanteMs / 60000);
}

/** Registra uma falha; ao chegar no limite, bloqueia por BLOQUEIO_MINUTOS. */
export function registrarFalha(chave: string): { bloqueado: boolean; restantes: number } {
  db.prepare('INSERT INTO tentativas_login (chave, falhas) VALUES (?, 1) ON CONFLICT(chave) DO UPDATE SET falhas = falhas + 1').run(chave);
  const { falhas } = db.prepare('SELECT falhas FROM tentativas_login WHERE chave = ?').get(chave) as { falhas: number };
  if (falhas >= MAX_TENTATIVAS) {
    const ate = new Date(Date.now() + BLOQUEIO_MINUTOS * 60000).toISOString();
    db.prepare('UPDATE tentativas_login SET bloqueado_ate = ? WHERE chave = ?').run(ate, chave);
    return { bloqueado: true, restantes: 0 };
  }
  return { bloqueado: false, restantes: MAX_TENTATIVAS - falhas };
}

export function limparTentativas(...chaves: string[]): void {
  const apagar = db.prepare('DELETE FROM tentativas_login WHERE chave = ?');
  for (const chave of chaves) apagar.run(chave);
}

export function mensagemBloqueio(minutos: number): string {
  return `Acesso bloqueado por segurança. Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'} ou peça ao administrador para desbloquear.`;
}

/** Limpa sessões vencidas (chamado na inicialização e periodicamente). */
export function limparSessoesVencidas(): void {
  db.prepare('DELETE FROM sessoes WHERE expira_em <= ?').run(new Date().toISOString());
}
