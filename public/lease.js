import { enabled, cloud } from './access.js'

// A autorização local é uma concessão assinada e temporária, distinta da compra.
// Nenhum dado operacional, cookie ou chave privada entra no backup do motorista.
const CACHE = 'alphilla.dev.grant.v1'
const CLOCK = 'alphilla.dev.clock.v1'
const SIGNOUT = 'logout'
const TRIAL = 'FREE_TRIAL_ACTIVE'
const READ = 'EXPIRED_READ_ONLY'
const ACTIVE = new Set([TRIAL,'BASIC_LIFETIME','PREMIUM_LIFETIME'])
const day = 86400000
const base = {state:'SIGNED_OUT',account:null,trial_end:null}
let current = base, key, revision = 0, pending = false, lastIntent
let offset = 0, high = 0, issued = 0, anchor = 0, invalid = false, lastLabel
let cached = null, lastSync = 0
const notify = () => {
  lastLabel = label()
  window.dispatchEvent(new Event('accesschange'))
}
function read(name) {
  try { return localStorage.getItem(name) } catch { return null }
}
function save(name, value) {
  try {
    if (value == null) localStorage.removeItem(name)
    else localStorage.setItem(name,value)
  } catch { /* Sem cópia persistente, revalidar na próxima abertura. */ }
}
function store(value) {
  cached = value
  save(CACHE,value)
}
function mark() {
  if (current.exp && !invalid) {
    now()
    if (high > Number(read(CLOCK))) save(CLOCK, String(high))
  }
}
function now() {
  const wall = Date.now() + offset
  const elapsed = issued + performance.now() - anchor
  high = Math.max(high,wall,elapsed)
  // Um relógio local não é inviolável. Se houver recuo, exigir o servidor.
  if (wall + 5000 < high) invalid = true
  return high
}
export function writable() {
  return !!current.exp && now() < current.exp && !invalid
}
export const premium = () => writable() && [TRIAL,'PREMIUM_LIFETIME'].includes(current.state)
export function label() {
  if (invalid) return 'Confira o relógio e reconecte'
  if (!current.account) return 'Somente leitura'
  if (!writable()) {
    if (current.state === 'NOT_ACTIVATED') return 'Teste disponível'
    if (current.state === READ) return current.trial_end ? 'Teste encerrado' : 'Somente leitura'
    if (current.state === TRIAL) return 'Teste encerrado'
    return 'Reconecte para validar'
  }
  if (current.state === TRIAL) return 'Teste ativo'
  return current.state === 'BASIC_LIFETIME' ? 'Basic vitalício' : 'Premium vitalício'
}
export function view() {
  const {state,account,trial_end,exp} = current
  return {state,account,trial_end,exp,active:writable(),label:label(),invalid,lastIntent}
}

const bytes = str => Uint8Array.from(atob(str.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const decode = str => JSON.parse(new TextDecoder().decode(bytes(str)))
async function verify(token, account) {
  const [head,body,signature,...extra] = token.split('.')
  const header = decode(head)
  if (extra.length || header.v !== 1 || header.typ !== 'ACT' || header.alg !== 'ES256') throw Error()
  key ??= crypto.subtle.importKey('jwk',
    JSON.parse(document.querySelector('meta[name="alphilla-key"]').content),
    {name:'ECDSA',namedCurve:'P-256'}, false, ['verify'])
  const ok = await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},await key,
    bytes(signature),new TextEncoder().encode(head + '.' + body))
  if (!ok) throw Error()
  const {v,aud,sub,state,iat,exp,trial_end} = decode(body)
  if (v !== 1 || aud !== 'alphilla-contador' || !account || sub !== account ||
      !ACTIVE.has(state) || !Number.isSafeInteger(iat) || !Number.isSafeInteger(exp) ||
      exp <= iat || exp - iat > 30 * day ||
      (state === TRIAL && (!Number.isSafeInteger(trial_end) || exp > trial_end || exp - iat > 7 * day))) throw Error()
  return {account:sub,state,trial_end,exp,iat}
}

async function resume(snapshot) {
  const id = ++revision
  cached = snapshot
  current = base
  lastIntent = null
  invalid = false
  try {
    if (snapshot && snapshot !== SIGNOUT) {
      const {token,account,lag=0} = JSON.parse(snapshot)
      const proof = await verify(token,account)
      if (revision !== id) return
      anchor = performance.now()
      issued = proof.iat
      offset = Number.isSafeInteger(lag) && lag>=0 && lag<=600000 ? lag : 0
      const prior = Number(read(CLOCK))
      high = Math.max(issued,prior)
      invalid = !Number.isFinite(prior) || prior < issued
      current = proof
      mark()
    }
  } catch { /* A ausência de uma assinatura válida permite apenas leitura. */ }
  if (revision === id) notify()
}

export async function request(path, data) {
  if (!enabled || !['access','otp','login','trial','restore','logout','basic','intent','simulate','transfer','recover','challenge'].includes(path)) {
    throw Error('Simulador indisponível.')
  }
  let response
  try {
    response = await fetch('/api/' + path,{
      method:data ? 'POST' : 'GET', cache:'no-store',credentials:'same-origin',
      mode:'same-origin',redirect:'error',referrerPolicy:'strict-origin',
      ...(data && {headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),
      signal:AbortSignal.timeout(8000)
    })
  } catch { throw Error('Sem conexão com o serviço. Confira o acesso e tente novamente.') }
  const payload = await response.json()
  if (!response.ok) {
    if (response.status === 401) {
      ++revision
      current = base
      store(null)
      notify()
    }
    throw Error(payload.message || 'Não foi possível validar esta operação.')
  }
  return payload
}

export async function reconcile(path='access', data) {
  if (path === 'logout') {
    current = base
    invalid = false
    store(SIGNOUT)
    notify()
  } else if (path === 'access' && cached === SIGNOUT) {
    return reconcile('logout',{})
  }
  const id = ++revision
  pending = true
  lastSync = Date.now()
  try {
    const result = await request(path,data)
    if (id !== revision) return
    const {dev,account,state,server_now,trial_end,lease} = result
    let next
    try {
      if (dev !== !cloud || !Number.isSafeInteger(server_now) ||
          (path === 'login' && !cloud && account !== data.account) ||
          (path === 'logout' && account !== null) ||
          (!cloud && ['trial','simulate','restore'].includes(path) && current.account !== account)) throw Error()
      if (ACTIVE.has(state)) {
        next = await verify(lease,account)
        if (next.state !== state || next.iat > server_now + 5000 || server_now >= next.exp ||
            next.trial_end !== trial_end) throw Error()
      } else {
        if (lease || ![READ,'NOT_ACTIVATED','SIGNED_OUT'].includes(state)) throw Error()
        next = {account,state,trial_end}
      }
    } catch {
      if (id === revision) {
        current = base
        store(null)
        notify()
      }
      throw Error('Não foi possível confirmar a autorização. Reconecte para validar.')
    }
    if (id !== revision) return
    current = next
    if(cloud && state.endsWith('_LIFETIME'))sessionStorage.removeItem('alphilla.pending')
    lastIntent = result.lastIntent
    // Compensa somente atraso moderado medido na validação online.
    // Nunca subtrair tempo do relógio local nem mudar o vencimento assinado.
    const lag = server_now - Date.now()
    offset = lag>0 && lag<=600000 ? lag : 0
    issued = high = server_now
    anchor = performance.now()
    invalid = false
    save(CLOCK,String(high))
    store(lease ? JSON.stringify({token:lease,account,lag:offset}) : null)
    notify()
    return result
  } finally { pending = false }
}

function refresh() {
  if (pending || !navigator.onLine || document.hidden) return
  const first = cloud && !current.account && !read(CLOCK) && !cached
  const run = () => first ? reconcile('trial',{}) : reconcile()
  const task = first && navigator.locks ? navigator.locks.request('alphilla-start',run) : run()
  task.catch(()=>{})
}
export async function start() {
  if (!enabled) return
  await resume(read(CACHE))
  window.addEventListener('storage',event => {
    if (event.key === CACHE || !event.key) resume(read(CACHE))
  })
  window.addEventListener('pagehide',mark)
  window.addEventListener('online',refresh)
  if(cloud) window.addEventListener('pageshow',()=>{if(sessionStorage.getItem('alphilla.pending'))refresh()})
  document.addEventListener('visibilitychange', () => {
    mark()
    if (!document.hidden && (invalid || Date.now() - lastSync > 60000 || (cloud && !writable()))) refresh()
  })
  setInterval(() => {
    mark()
    if (lastLabel !== label()) notify()
    if (Date.now() - lastSync > (cloud ? 21600000 : 900000)) refresh()
  },15000)
  // A validação em segundo plano não bloqueia a abertura ou o registro.
  refresh()
}
