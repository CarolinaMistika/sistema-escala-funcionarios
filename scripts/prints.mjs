/**
 * Gera os prints das telas para o README em docs/prints/.
 *
 * Uso (com o sistema no ar — npm run dev:all):
 *   node scripts/prints.mjs
 *
 * Usa o Chrome instalado na máquina (playwright-core, sem baixar navegador).
 * Entra como gerente para as telas de gestão e como ana.souza para as de
 * funcionário (configura o autenticador dela se ainda não tiver).
 */
import { chromium } from 'playwright-core';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, existsSync } from 'node:fs';
import Database from 'better-sqlite3';

const BASE = process.env.PRINTS_BASE_URL ?? 'http://localhost:5173';
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAIDA = path.join(DIR, 'docs', 'prints');
const DB = path.join(DIR, 'server', 'data', 'escala.db');

mkdirSync(SAIDA, { recursive: true });

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(segredo) {
  const bits = segredo.replace(/=+$/, '').split('').map((c) => B32.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = Buffer.from(bits.match(/.{1,8}/g).map((b) => parseInt(b.padEnd(8, '0'), 2)));
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = crypto.createHmac('sha1', bytes).update(buf).digest();
  const o = h[19] & 0xf;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1e6).toString().padStart(6, '0');
}

const segredoDe = (nomeUsuario) => {
  const db = new Database(DB, { readonly: true });
  const linha = db.prepare('SELECT totp_secreto, totp_pendente FROM usuarios WHERE nome_usuario = ?').get(nomeUsuario);
  db.close();
  return linha?.totp_secreto ?? linha?.totp_pendente ?? null;
};

async function login(page, usuario, senha) {
  await page.goto(`${BASE}/login`);
  const campos = page.locator('form input');
  await campos.nth(0).fill(usuario);
  await campos.nth(1).fill(senha);
  await page.locator('form button[type=submit]').click();
  const segredo = segredoDe(usuario);
  if (segredo) {
    await page.locator('form input').nth(2).waitFor({ timeout: 5000 });
    await page.locator('form input').nth(2).fill(totp(segredo));
    await page.locator('form button[type=submit]').click();
  } else {
    // Sem autenticador ainda: prepara e confirma um agora (fluxo de primeiro acesso).
    await page.waitForURL('**/configurar-autenticador', { timeout: 8000 });
    const preparar = await page.evaluate(async () => (await fetch('/api/auth/autenticador/preparar')).json());
    const campo = page.locator('input').last();
    await campo.fill(totp(preparar.segredo));
    await page.locator('button[type=submit], form button').last().click();
  }
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 8000 });
}

async function capturar(page, rota, arquivo) {
  await page.goto(`${BASE}${rota}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SAIDA, arquivo), fullPage: true });
  console.log('print:', arquivo);
}

if (!existsSync(DB)) {
  console.log('Banco não encontrado — suba o sistema e rode a massa de dados antes.');
  process.exit(1);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });

// Tela de entrada (sem login).
await capturar(page, '/login', '01-login.png');

// Gestão: gerente / senha1234 (usuário de demonstração da massa).
await login(page, 'gerente', 'senha1234');
for (const [rota, arquivo] of [
  ['/', '02-home.png'],
  ['/escala', '03-escala.png'],
  ['/funcionarios', '04-funcionarios.png'],
  ['/turnos', '05-turnos.png'],
  ['/padroes', '06-padroes.png'],
  ['/feriados', '07-feriados.png'],
  ['/aprovacoes', '08-aprovacoes.png'],
  ['/ponto-equipe', '09-ponto-equipe.png'],
  ['/analise', '10-analise.png'],
  ['/notificacoes', '11-notificacoes.png'],
  ['/configuracoes', '12-configuracoes.png'],
]) {
  await capturar(page, rota, arquivo);
}
// Análise em modo gráficos.
await page.goto(`${BASE}/analise`);
await page.locator('[role=tab]', { hasText: 'Gráficos' }).click();
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(SAIDA, '13-analise-graficos.png'), fullPage: true });
console.log('print: 13-analise-graficos.png');

// Funcionário: ana.souza / senha1234 — encerra a sessão da gestão primeiro.
await page.context().clearCookies();
await login(page, 'ana.souza', 'senha1234');
for (const [rota, arquivo] of [
  ['/', '14-home-funcionario.png'],
  ['/minha-escala', '15-minha-escala.png'],
  ['/ponto', '16-marcar-ponto.png'],
  ['/meu-ponto', '17-meu-ponto.png'],
  ['/solicitacoes', '18-solicitacoes.png'],
]) {
  await capturar(page, rota, arquivo);
}

await browser.close();
console.log(`Pronto — prints em ${SAIDA}`);
