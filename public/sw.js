// Execute python tools/version.py a cada publicação após alterar o aplicativo.
const VERSION = '032506d34c55aa18'
const PREFIX = 'alphilla-contador-shell-'
const CACHE = PREFIX + VERSION
const FILES = [
  './','app.js','ui.js','db.js','theme.js','history.js','settings.js','style.css','history.css',
  'manifest.webmanifest','icon-192.png','icon-512.png','maskable.png','car.svg',
  'access.js','backup.js','shifts.js','platforms.js','help.js'
]
// Somente o servidor de ensaio injeta este prefixo e o acesso simulado.
if (VERSION.startsWith('dev-') || VERSION.startsWith('preview-')) FILES.push('account.js','lease.js','records.js','plans.js','pdf.js')
const base = self.registration.scope
const paths = new Set(FILES.map(path => new URL(path,base).href))

self.addEventListener('install', event => {
  // Instala somente quando todos os recursos da versão estiverem disponíveis.
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll([...paths].map(url => new Request(url,{cache:'reload'})))))
})
self.addEventListener('activate', event => {
  // A versão anterior continua até a última janela aberta ser fechada.
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const {request} = event
  if (request.method !== 'GET' || !request.url.startsWith(base)) return
  const url = new URL(request.url)
  url.search = ''
  // Pages redireciona index.html. Navegações offline exigem a resposta final sem redirecionamento.
  const key = url.href === base + 'index.html' ? base : url.href
  if (!paths.has(key)) return
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(key)) || fetch(request)))
})
