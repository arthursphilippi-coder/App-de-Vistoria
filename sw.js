// Faz o app abrir sem internet. Estratégia: mostra o que está guardado e, quando há internet,
// atualiza em segundo plano. Resultado: depois de publicar uma versão nova, ela aparece na
// SEGUNDA abertura do app (sem precisar mexer neste arquivo).
const VERSAO = 'vistoria-v4';
const ARQUIVOS = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './js/app.js', './js/config.js', './js/storage.js', './js/images.js', './js/exporter.js', './js/zip.js', './js/mensagens.js', './js/camera.js', './js/datas.js', './js/carimbo.js', './js/exif.js', './js/cadastro.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];
self.addEventListener('install', (e) => {
  // 'reload': baixa do servidor, sem reaproveitar cópias antigas guardadas pelo navegador
  const novos = ARQUIVOS.map((a) => new Request(a, { cache: 'reload' }));
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(novos)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSAO);
    const guardado = await cache.match(req, { ignoreSearch: true });
    const rede = fetch(req, { cache: 'no-cache' }).then((r) => { if (r && r.ok) cache.put(req, r.clone()); return r; }).catch(() => null);
    if (guardado) { e.waitUntil(rede); return guardado; }
    return (await rede) || new Response('Sem internet e este arquivo ainda não foi guardado.', { status: 503 });
  })());
});
