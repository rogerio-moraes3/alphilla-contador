// Laboratório isolado. A identidade e o adquirente são simulados exclusivamente no servidor.
import { DatabaseSync } from 'node:sqlite'
import { createHash, generateKeyPairSync, createPrivateKey, createPublicKey, randomBytes, sign } from 'node:crypto'
import { challenges } from './challenges.mjs'
import { fakeProvider } from './provider-fixture.mjs'

import {PRODUCT,ROUTES} from '../public/plans.js'
const DAY = 86400000
const INTENT_TTL = 15 * 60000
const ACCOUNTS = new Set(['ana', 'bia', 'caio', 'expirada'])
const opaque = () => randomBytes(32).toString('base64url')
const hash = s => createHash('sha256').update(s).digest('hex')
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
const wantsSelection = route => route === 'PREMIUM_POPUP' || route === 'BASIC_DIRECT'

export function requireThat(condition, message, status = 409) {
  if (!condition) throw Object.assign(new Error(message), { status })
}

export function commercial({ path = ':memory:', clock } = {}) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS signing (id INTEGER PRIMARY KEY, pem TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS trials (account TEXT, product TEXT, activated INTEGER NOT NULL,
      PRIMARY KEY(account, product));
    CREATE TABLE IF NOT EXISTS selections (selection TEXT PRIMARY KEY, account TEXT NOT NULL,
      created INTEGER NOT NULL, used_by TEXT);
    CREATE TABLE IF NOT EXISTS intents (
      reference TEXT PRIMARY KEY, account TEXT NOT NULL, route TEXT NOT NULL,
      created INTEGER NOT NULL, expires INTEGER NOT NULL, selection TEXT UNIQUE REFERENCES selections,
      base_ref TEXT REFERENCES intents, status TEXT NOT NULL, order_id TEXT UNIQUE);
    CREATE INDEX IF NOT EXISTS by_account ON intents(account, status);
    CREATE TABLE IF NOT EXISTS events (event_id TEXT PRIMARY KEY, reference TEXT NOT NULL,
      provider_id TEXT NOT NULL, outcome TEXT NOT NULL, received INTEGER NOT NULL);
  `)
  const get = (sql, ...values) => db.prepare(sql).get(...values)
  const run = (sql, ...values) => db.prepare(sql).run(...values)
  // O relógio alternativo só é injetado pelo teste em processo. A API não recebe datas.
  const now = clock ?? (() => get("SELECT round(unixepoch('now','subsec')*1000) AS ts").ts)
  function transaction(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action(now())
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const signingKey = transaction(time => {
    run('INSERT OR IGNORE INTO trials VALUES (?,?,?)', 'expirada', PRODUCT, time - 8*DAY)
    let row = get('SELECT pem FROM signing WHERE id=1')
    if (!row) {
      const pair = generateKeyPairSync('ec',{ namedCurve:'P-256' })
      const pem = pair.privateKey.export({format:'pem', type:'pkcs8'})
      run('INSERT INTO signing VALUES (1,?)',pem)
      return pair.privateKey
    }
    return createPrivateKey(row.pem)
  })
  const publicKey = createPublicKey(signingKey).export({format:'jwk'})
  const fixtures = fakeProvider(db)
  const group = challenges(db,requireThat)
  function challenge(token,params){
    const account=accountOf(token)
    return transaction(time=>{
      const state=decision(account,time).state
      const exit=['list','leave','close','withdraw'].includes(params.action)
      requireThat(exit||['FREE_TRIAL_ACTIVE','PREMIUM_LIFETIME'].includes(state),'Acesso Premium necessário.',403)
      return group(account,time,params)
    })
  }

  const order = ref => get('SELECT * FROM intents WHERE reference=?',ref)
  function owner(ref, account) {
    const row = order(ref)
    requireThat(row && row.account === account,'Pedido indisponível nesta conta.',403)
    return row
  }
  function accountOf(token, required = true) {
    const account = token && get('SELECT account FROM sessions WHERE digest=? AND expires>?',hash(token),now())?.account
    if (required) requireThat(account, 'Entre na conta de teste para continuar.',401)
    return account || null
  }
  function login(account, previous) {
    requireThat(ACCOUNTS.has(account),'Conta fictícia inválida.',401)
    const token = opaque()
    transaction(time => {
      run('DELETE FROM sessions WHERE expires<=? OR digest=?',time,hash(previous || ''))
      run('INSERT INTO sessions VALUES (?,?,?)',hash(token),account,time+30*DAY)
    })
    return token
  }
  function logout(token) {
    if (token) run('DELETE FROM sessions WHERE digest=?',hash(token))
  }
  function rights(account) {
    const rows = db.prepare("SELECT * FROM intents WHERE account=? AND status='approved'").all(account)
    const basic = rows.find(row => row.route === 'BASIC_DIRECT')
    const premium = rows.find(row => row.route === 'PREMIUM_DIRECT' || row.route === 'PREMIUM_POPUP'
      || (row.route === 'BASIC_TO_PREMIUM' && basic && row.base_ref === basic.reference))
    return {basic,premium}
  }
  function decision(account,time) {
    if (!account) return {state:'SIGNED_OUT',trial_end:null}
    const trial = get('SELECT activated FROM trials WHERE account=? AND product=?',account,PRODUCT)
    const trial_end = trial ? trial.activated + 7 * DAY : null
    const {basic,premium} = rights(account)
    const past = get("SELECT 1 FROM intents WHERE account=? AND status IN ('refunded','chargeback','review')",account)
    const state = premium ? 'PREMIUM_LIFETIME' : basic ? 'BASIC_LIFETIME'
      : trial && time < trial_end ? 'FREE_TRIAL_ACTIVE'
      : trial || past ? 'EXPIRED_READ_ONLY' : 'NOT_ACTIVATED'
    return { state,trial_end }
  }
  function signedLease(account, state, trial_end, time) {
    const exp = state === 'FREE_TRIAL_ACTIVE' ? trial_end : time + 30 * DAY
    const header = encode({alg:'ES256',typ:'ACT',v:1})
    const payload = encode({v:1,aud:PRODUCT,sub:account,state,iat:time,exp,trial_end})
    const data = header + '.' + payload
    const signature = sign('sha256',Buffer.from(data),{key:signingKey,dsaEncoding:'ieee-p1363'})
    return data + '.' + signature.toString('base64url')
  }
  function pending(account,time) {
    // A expiração de uma intenção ainda não utilizada não prova que um Pix já emitido falhou.
    // Conservar o pedido do provedor até obter um desfecho, sem abrir uma segunda cobrança.
    return get(`SELECT * FROM intents WHERE account=? AND status='pending'
      AND (expires>? OR order_id IS NOT NULL)`,account,time)
  }
  const summary = row => row ? { reference:row.reference,route:row.route,amount:ROUTES[row.route],
    currency:'BRL',expires_at:row.expires } : null
  function access(token,required = false) {
    const account = accountOf(token,required)
    const server_now = now()
    const {state,trial_end} = decision(account,server_now)
    const allowed = ['FREE_TRIAL_ACTIVE','BASIC_LIFETIME','PREMIUM_LIFETIME'].includes(state)
    const lease = allowed ? signedLease(account,state,trial_end,server_now) : null
    const lastIntent = account ? summary(pending(account,server_now)) : null
    return {dev:true,account,state,server_now,trial_end,lease,publicKey,lastIntent}
  }
  function activate(token) {
    const account = accountOf(token)
    transaction(time => {
      if (decision(account,time).state === 'NOT_ACTIVATED') {
        run('INSERT INTO trials VALUES (?,?,?) ON CONFLICT(account,product) DO NOTHING',account,PRODUCT,time)
      }
    })
    return access(token,true)
  }
  function eligible(account, route, baseRef = null) {
    const {basic,premium} = rights(account)
    if (premium) return false
    if (route === 'BASIC_TO_PREMIUM') return Boolean(basic && (!baseRef || basic.reference === baseRef))
    return !basic
  }
  function selectBasic(token) {
    const account = accountOf(token)
    return transaction(time => {
      requireThat(eligible(account,'BASIC_DIRECT') && !pending(account,time),'Basic indisponível para esta conta.')
      const selection = opaque()
      run('INSERT INTO selections VALUES (?,?,?,NULL)',selection,account,time)
      return {selection}
    })
  }
  function createIntent(token, route, selection = null) {
    const account = accountOf(token)
    requireThat(typeof route === 'string' && Object.hasOwn(ROUTES,route),'Oferta desconhecida.',400)
    return transaction(time => {
      requireThat(eligible(account,route),'A conta não tem direito a essa oferta.',403)
      requireThat(!pending(account,time),'Já existe um pedido pendente. Verifique o pagamento antes de continuar.')
      const reference = opaque()
      if (wantsSelection(route)) {
        requireThat(typeof selection === 'string','Escolha Basic antes de continuar.',403)
        const used = run(`UPDATE selections SET used_by=? WHERE selection=? AND account=?
          AND used_by IS NULL AND created>? AND created<=?`,reference,selection,account,time-INTENT_TTL,time)
        requireThat(used.changes === 1,'Seleção inválida, usada ou expirada.',403)
      } else requireThat(selection === null,'Seleção inesperada.',400)
      const base = route === 'BASIC_TO_PREMIUM' ? rights(account).basic.reference : null
      run("INSERT INTO intents VALUES (?,?,?,?,?,?,?,'pending',NULL)",
        reference,account,route,time,time+INTENT_TTL,selection,base)
      return summary(order(reference))
    })
  }
  function validContext(row) {
    if (!wantsSelection(row.route)) return !row.selection
    const selected = get('SELECT * FROM selections WHERE selection=?',row.selection)
    return selected && selected.account === row.account && selected.used_by === row.reference
      && selected.created <= row.created && selected.created + INTENT_TTL > row.created
  }

  // Uma entrega só ocorre depois de autenticar o aviso e reconfirmar o pedido no provedor.
  // Nenhum dado de retorno do navegador tem valor de prova.
  function reconcile(envelope) {
    const event = fixtures.verify(envelope)
    requireThat(event,'Aviso inválido.',403)
    const canonical = fixtures.lookup(event.order_id)
    requireThat(canonical && canonical.reference === event.reference,'Referência divergente.',409)
    return transaction(time => {
      const row = order(event.reference)
      requireThat(row,'Pedido não identificado.',404)
      if (get('SELECT 1 FROM events WHERE event_id=?',event.id)) return 'duplicate'
      const outcome = result => {
        run('INSERT INTO events VALUES (?,?,?,?,?)',event.id,row.reference,event.order_id,result,time)
        return result
      }
      const valid = canonical.account === row.account && canonical.merchant === 'fixture-merchant'
        && canonical.currency === 'BRL' && canonical.product === PRODUCT
        && canonical.sku === row.route && canonical.amount === ROUTES[row.route]
        && (!row.order_id || row.order_id === canonical.order_id)
        && !get('SELECT 1 FROM intents WHERE order_id=? AND reference<>?',canonical.order_id,row.reference)
        && validContext(row)
      if (!valid) return outcome('review')
      if (['refunded','chargeback','review','failed'].includes(row.status)) return outcome('terminal')
      const status = canonical.status
      if (row.status === 'approved' && !['refunded','chargeback'].includes(status)) return outcome('unchanged')
      if (!['approved','pending','failed','refunded','chargeback'].includes(status)) return outcome('review')
      if (status === 'approved' && (!Number.isSafeInteger(canonical.paid_at)
        || canonical.paid_at < row.created || canonical.paid_at >= row.expires || canonical.paid_at > time
        || !eligible(row.account,row.route,row.base_ref))) {
        run("UPDATE intents SET status='review',order_id=? WHERE reference=?",canonical.order_id,row.reference)
        return outcome('review')
      }
      run('UPDATE intents SET status=?,order_id=? WHERE reference=?',status,canonical.order_id,row.reference)
      if (['refunded','chargeback'].includes(status) && row.route === 'BASIC_DIRECT') {
        // O adicional depende da compra Basic original, não pode se vincular a uma recompra.
        run("UPDATE intents SET status='review' WHERE base_ref=? AND status IN ('approved','pending')",row.reference)
      }
      return outcome(status)
    })
  }
  function simulate(token,reference,status) {
    const account = accountOf(token)
    requireThat(typeof reference === 'string','Informe o pedido.',400)
    const row = owner(reference,account)
    requireThat(['pending','approved','failed','refunded','chargeback'].includes(status),'Estado inválido.',400)
    // Teste de elegibilidade antes de qualquer tentativa de pagamento do simulador.
    if (status === 'approved' && row.status !== 'approved') {
      requireThat(row.status === 'pending' && now() < row.expires && eligible(account,row.route,row.base_ref),
        'Pedido encerrado, expirado ou inelegível.')
    }
    const envelope = fixtures.capture(reference,status,now())
    const result = reconcile(envelope)
    return {...access(token,true),result}
  }
  return {
    challenge,login,logout,activate,access,selectBasic,createIntent,simulate,publicKey,close:()=>db.close(),
    // Apenas testes em processo podem manipular o provedor e eventos, sem rota HTTP correspondente.
    testing:{fixtures,reconcile,order}
  }
}
