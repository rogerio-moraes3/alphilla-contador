// Execute python tools/version.py a cada publicação após alterar o aplicativo.
const VERSION = '477dcfa186c1ceb5'
const RELEASE=null
const HASHES={}
async function validAsset(url,response){
  if(!response?.ok||response.redirected||(url.endsWith('.js')&&!/javascript/.test(response.headers.get('content-type'))))return false
  const hash=HASHES[url.slice(base.length)||'./']
  if(!hash)return true
  const bytes=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')===hash
}
const PREFIX = 'alphilla-contador-shell-'
const CACHE = PREFIX + VERSION
const FILES = [
  './','app.js','ui.js','db.js','theme.js','history.js','settings.js','style.css','history.css',
  'manifest.webmanifest','icon-192.png','icon-512.png','maskable.png','car.svg',
  'access.js','backup.js','shifts.js','platforms.js','help.js','updates.js'
]
// Somente o servidor de ensaio injeta este prefixo e o acesso simulado.
if (VERSION.startsWith('dev-') || VERSION.startsWith('preview-')) FILES.push('account.js','lease.js','records.js','plans.js','pdf.js','challenge.js','scores.js')
const base = self.registration.scope
const paths = new Set(FILES.map(path => new URL(path,base).href))

self.addEventListener('install', event => {
  // Instala somente quando todos os recursos da versão estiverem disponíveis.
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE)
    await cache.addAll([...paths].map(url=>new Request(url,{cache:'reload'})))
    for(const url of paths){
      const response=await cache.match(url,{ignoreVary:true})
      if(!await validAsset(url,response)){
        await caches.delete(CACHE)
        throw Error('Atualização incompleta')
      }
    }
  })())
})
// A página de recuperação pode substituir a versão travada sem limpar dados.
self.addEventListener('message',event=>{
  if(event.data==='release')event.ports[0]?.postMessage(RELEASE)
  if(event.data==='install-now'&&event.ports[0])event.waitUntil((async()=>{
    const tabs=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(t=>t.url.startsWith(base))
    const ok=tabs.length===1&&tabs[0].id===event.source.id
    event.ports[0].postMessage(ok)
    if(ok)await self.skipWaiting()
  })())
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
    if(!await validAsset(key,response)){
      if(request.mode==='navigate')return response
      return Response.error()
    }
    if(cache){
      try{await cache.put(key,response.clone())}catch{/* A resposta continua utilizável. */}
    }
    return response
  })())
})
