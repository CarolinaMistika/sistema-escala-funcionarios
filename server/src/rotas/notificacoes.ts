import { Router } from 'express';
import type { Request } from 'express';
import { db } from '../db.js';
import { exigirLogin, type UsuarioSessao } from '../autenticacao.js';
import { naoEncontrado } from '../erros.js';

/** Central de notificações (sino): listar, contar não lidas, marcar lida. */
export const rotasNotificacoes = Router();

function usuarioAtual(req: Request): UsuarioSessao {
  return (req as Request & { usuario?: UsuarioSessao }).usuario as UsuarioSessao;
}

rotasNotificacoes.get('/', exigirLogin, (req, res) => {
  const usuario = usuarioAtual(req);
  const limite = Math.min(100, Number(req.query.limite ?? 50));
  const linhas = db
    .prepare('SELECT id, tipo, titulo, texto, dados_json, lida, criado_em FROM notificacoes WHERE usuario_id = ? ORDER BY id DESC LIMIT ?')
    .all(usuario.id, limite) as {
    id: number;
    tipo: string;
    titulo: string;
    texto: string;
    dados_json: string | null;
    lida: number;
    criado_em: string;
  }[];
  res.json({
    notificacoes: linhas.map((n) => ({
      id: n.id,
      tipo: n.tipo,
      titulo: n.titulo,
      texto: n.texto,
      dados: n.dados_json ? JSON.parse(n.dados_json) : null,
      lida: n.lida === 1,
      criadoEm: n.criado_em,
    })),
  });
});

rotasNotificacoes.get('/nao-lidas', exigirLogin, (req, res) => {
  const { total } = db
    .prepare('SELECT COUNT(*) AS total FROM notificacoes WHERE usuario_id = ? AND lida = 0')
    .get(usuarioAtual(req).id) as { total: number };
  res.json({ total });
});

rotasNotificacoes.post('/:id/lida', exigirLogin, (req, res) => {
  const r = db
    .prepare('UPDATE notificacoes SET lida = 1 WHERE id = ? AND usuario_id = ?')
    .run(Number(req.params.id), usuarioAtual(req).id);
  if (r.changes === 0) throw naoEncontrado('Notificação não encontrada.');
  res.json({ ok: true });
});

rotasNotificacoes.post('/ler-todas', exigirLogin, (req, res) => {
  db.prepare('UPDATE notificacoes SET lida = 1 WHERE usuario_id = ?').run(usuarioAtual(req).id);
  res.json({ ok: true });
});
