import { Router } from 'express';
import type { Request } from 'express';
import webpush from 'web-push';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirLogin, type UsuarioSessao } from '../autenticacao.js';

/**
 * Web Push (SDD 2.9): inscrição de dispositivos e envio. As chaves VAPID
 * são geradas uma única vez e ficam nas configurações. Se o envio falhar
 * (ex.: inscrição expirada), a inscrição morta é removida — nunca quebra
 * o fluxo principal.
 */
export const rotasPush = Router();

let vapidConfigurado = false;

function chavesVapid(): { publica: string; privada: string } {
  const ler = (chave: string) =>
    (db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(chave) as { valor: string } | undefined)?.valor;
  let publica = ler('vapid_publica');
  let privada = ler('vapid_privada');
  if (!publica || !privada) {
    const geradas = webpush.generateVAPIDKeys();
    publica = geradas.publicKey;
    privada = geradas.privateKey;
    const gravar = db.prepare('INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor');
    gravar.run('vapid_publica', publica);
    gravar.run('vapid_privada', privada);
    console.log('[push] Chaves VAPID geradas e salvas nas configurações.');
  }
  return { publica, privada };
}

export function configurarWebPush(): void {
  const { publica, privada } = chavesVapid();
  webpush.setVapidDetails('mailto:contato@escala.local', publica, privada);
  vapidConfigurado = true;
}

rotasPush.get('/chave-publica', (_req, res) => {
  res.json({ chavePublica: chavesVapid().publica });
});

const esquemaInscricao = z.object({
  endpoint: z.string().url().max(1000),
  chaves: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

rotasPush.post('/inscrever', exigirLogin, (req, res) => {
  const dados = esquemaInscricao.parse(req.body);
  const usuario = (req as Request & { usuario?: UsuarioSessao }).usuario as UsuarioSessao;
  db.prepare(
    'INSERT INTO push_inscricoes (usuario_id, endpoint, chaves_json) VALUES (?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET usuario_id = excluded.usuario_id, chaves_json = excluded.chaves_json',
  ).run(usuario.id, dados.endpoint, JSON.stringify(dados.chaves));
  res.status(201).json({ ok: true });
});

rotasPush.post('/remover', exigirLogin, (req, res) => {
  const { endpoint } = z.object({ endpoint: z.string().url() }).parse(req.body);
  db.prepare('DELETE FROM push_inscricoes WHERE endpoint = ? AND usuario_id = ?').run(
    endpoint,
    (req as Request & { usuario?: UsuarioSessao }).usuario!.id,
  );
  res.json({ ok: true });
});

/** Envia push para todos os dispositivos inscritos dos usuários. */
export function enviarPush(usuarioIds: number[], payload: { titulo: string; texto: string; url?: string }): void {
  if (!vapidConfigurado || usuarioIds.length === 0) return;
  const marcas = usuarioIds.map(() => '?').join(',');
  const inscricoes = db
    .prepare(`SELECT * FROM push_inscricoes WHERE usuario_id IN (${marcas})`)
    .all(...usuarioIds) as { id: number; endpoint: string; chaves_json: string }[];
  for (const i of inscricoes) {
    const chaves = JSON.parse(i.chaves_json) as { p256dh: string; auth: string };
    webpush
      .sendNotification(
        { endpoint: i.endpoint, keys: { p256dh: chaves.p256dh, auth: chaves.auth } },
        JSON.stringify(payload),
      )
      .catch((erro: { statusCode?: number }) => {
        // 404/410 = inscrição expirada no navegador: limpa para não acumular.
        if (erro.statusCode === 404 || erro.statusCode === 410) {
          db.prepare('DELETE FROM push_inscricoes WHERE id = ?').run(i.id);
        }
      });
  }
}
