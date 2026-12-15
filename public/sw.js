// Execute python tools/version.py a cada publicação após alterar o aplicativo.
const VERSION = 'ebc8fd73594ab1dd'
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
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE)
    await cache.addAll([...paths].map(url=>new Request(url,{cache:'reload'})))
    for(const url of paths){
      const response=await cache.match(url,{ignoreVary:true})
      if(!response?.ok||response.redirected||
        (url.endsWith('.js')&&!/javascript/.test(response.headers.get('content-type'))))
        throw Error('Atualização incompleta')
    }
  })())
})
// A página de recuperação pode substituir a versão travada sem limpar dados.
self.addEventListener('message',event=>{
  if(event.data==='activate-repair'&&event.source?.url?.startsWith(base+'recuperar'))
    event.waitUntil(self.skipWaiting())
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
  event.respondWith((async()=>{
    let cache
    try{
      cache=await caches.open(CACHE)
      const hit=await cache.match(key,{ignoreVary:true})
      if(hit?.ok&&!hit.redirected)return hit
    }catch{/* A rede ainda pode suprir uma falha de leitura do cache. */}
    const response=await fetch(key,{cache:'reload'})
    if(cache&&response.ok&&!response.redirected&&(!key.endsWith('.js')||/javascript/.test(response.headers.get('content-type')))){
      try{await cache.put(key,response.clone())}catch{/* A resposta continua utilizável. */}
    }
    return response
  })())
})
