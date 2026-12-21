/* Service worker da Escala de Funcionários.
   Cacheia o aplicativo para abrir rápido e permitir a instalação como
   web app. As chamadas de API nunca passam pelo cache: sempre vão à rede. */

const NOME_CACHE = 'escala-funcionarios-v1';
const ARQUIVOS_BASE = ['/', '/manifest.webmanifest'];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(NOME_CACHE).then((cache) => cache.addAll(ARQUIVOS_BASE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== NOME_CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);

  // API e métodos que alteram dados: sempre direto para a rede.
  if (url.pathname.startsWith('/api') || evento.request.method !== 'GET') {
    return;
  }

  // Estratégia: rede primeiro, cache como reserva (cobre quedas de rede).
  evento.respondWith(
    fetch(evento.request)
      .then((resposta) => {
        if (resposta.ok) {
          const copia = resposta.clone();
          caches.open(NOME_CACHE).then((cache) => cache.put(evento.request, copia));
        }
        return resposta;
      })
      .catch(() =>
        caches.match(evento.request).then((resposta) => {
          if (resposta) return resposta;
          // Navegação sem cache: devolve a base do aplicativo.
          if (evento.request.mode === 'navigate') return caches.match('/');
          return Response.error();
        }),
      ),
  );
});
