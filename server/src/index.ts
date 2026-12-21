import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { executarMigracoes } from './db.js';
import { middlewareErros } from './erros.js';
import { rotasConfiguracoes } from './rotas/configuracoes.js';
import { executarBackupDiario } from './backup.js';
import { rotasAuth } from './rotas/auth.js';
import { anexarUsuario, exigirLogin, limparSessoesVencidas } from './autenticacao.js';

executarMigracoes();
executarBackupDiario();
limparSessoesVencidas();

const app = express();
// Limite alto: atestados e fotos podem ir em base64 no futuro.
app.use(express.json({ limit: '80mb' }));

app.use('/api', anexarUsuario);

// Caminhos que não exigem login: a tela de entrada precisa das rotas de
// autenticação, e as cores do sistema já aparecem antes do login.
function caminhoLivre(req: express.Request): boolean {
  // originalUrl mantém o caminho completo mesmo com o middleware montado em /api.
  const p = req.originalUrl.split('?')[0];
  if (p === '/api/saude') return true;
  if (p.startsWith('/api/auth/')) return true;
  if (p === '/api/configuracoes/tema' && req.method === 'GET') return true;
  return false;
}

app.use('/api', (req, res, next) => {
  if (caminhoLivre(req)) {
    next();
    return;
  }
  exigirLogin(req, res, next);
});

app.get('/api/saude', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', rotasAuth);
app.use('/api/configuracoes', rotasConfiguracoes);

// Modo produção: quando existe a pasta dist/ (frontend buildado), o próprio
// servidor entrega o sistema inteiro — páginas e API na mesma porta. No
// desenvolvimento a pasta não é usada: quem serve o frontend é o Vite.
const diretorioServidor = path.dirname(fileURLToPath(import.meta.url));
const PASTA_DIST = path.resolve(diretorioServidor, '..', '..', 'dist');
const PASTA_CERTS = path.resolve(diretorioServidor, '..', '..', 'certs');
const sistemaEstatico = existsSync(path.join(PASTA_DIST, 'index.html'));

if (sistemaEstatico) {
  app.use(express.static(PASTA_DIST));
  // SPA: qualquer endereço que não seja da API cai na tela principal,
  // que resolve a rota no navegador.
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(PASTA_DIST, 'index.html'));
  });
}

// Erros do Express 4 não capturam exceções assíncronas automaticamente;
// este middleware deve ser o último registrado.
app.use(middlewareErros);

const PORTA = Number(process.env.PORTA ?? process.env.PORTA_API ?? 3001);

// HTTPS com certificados em certs/ (mkcert em dev; em produção o HTTPS
// normalmente vem do proxy reverso à frente do Node).
const caminhoCert = path.join(PASTA_CERTS, 'escala.pem');
const caminhoChave = path.join(PASTA_CERTS, 'escala-key.pem');
const temCertificado = existsSync(caminhoCert) && existsSync(caminhoChave);

if (temCertificado) {
  const certificados = { cert: readFileSync(caminhoCert), key: readFileSync(caminhoChave) };
  https.createServer(certificados, app).listen(PORTA, '0.0.0.0', () => {
    console.log(`Sistema de escala rodando em https://localhost:${PORTA}`);
  });
} else {
  app.listen(PORTA, '0.0.0.0', () => {
    console.log(`Sistema de escala rodando em http://localhost:${PORTA} (sem HTTPS)`);
  });
}
