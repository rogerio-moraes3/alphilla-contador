import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createPublicKey, verify } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { commercial } from '../server/commercial.mjs'
import { createServer } from '../server/dev.mjs'

const DAY = 86400000
const first = Date.UTC(2026,11,14,21,45)
const parse = part => JSON.parse(Buffer.from(part,'base64url'))
function fixture(t) {
  let at = first
  const api = commercial({clock:()=>at})
  t.after(api.close)
  const token = api.login('ana')
  const basic = () => api.createIntent(token,'BASIC_DIRECT',api.selectBasic(token).selection)
  const paidBasic = () => {
    const row = basic()
    api.simulate(token,row.reference,'approved')
    return row
  }
  return {api,token,basic,paidBasic,move:delta=>at+=delta,time:()=>at}
}

function claims(response) {
  const [header,body,signature] = response.lease.split('.')
  assert.deepEqual(parse(header),{alg:'ES256',typ:'ACT',v:1})
  const key = createPublicKey({key:response.publicKey,format:'jwk'})
  const check = data => verify('sha256',Buffer.from(data),{key,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64url'))
  assert.equal(check(header+'.'+body),true)
  assert.equal(check(header+'.'+body+'x'),false)
  const payload = parse(body)
  assert.equal(payload.aud,'alphilla-contador')
  assert.equal(payload.v,1)
  assert.equal(payload.sub,response.account)
  assert.equal(payload.state,response.state)
  assert.equal(payload.iat,response.server_now)
  assert.equal(payload.trial_end,response.trial_end)
  return payload
}

test('Ativação explícita de 7 × 24 h com UTC do servidor, sem débito, única por conta e produto', t => {
  const {api,token,move} = fixture(t)
  assert.equal(api.access(null).state,'SIGNED_OUT')
  assert.equal(api.access(null).lease,null)
  assert.throws(()=>api.activate(null))
  assert.throws(()=>api.login('estranha'))
  assert.equal(api.access(token).state,'NOT_ACTIVATED')
  assert.equal(api.access(token).trial_end,null)
  move(DAY)
  const session = api.activate(token)
  assert.equal(session.lastIntent,null)
  assert.equal(session.state,'FREE_TRIAL_ACTIVE')
  assert.equal(session.trial_end,first+8*DAY)
  assert.equal(claims(session).exp,session.trial_end)
  move(7*DAY-60000)
  const other = api.login('ana')
  assert.equal(api.activate(other).trial_end,session.trial_end)
  assert.equal(api.access(token).state,'FREE_TRIAL_ACTIVE')
  move(59999)
  assert.equal(api.access(token).state,'FREE_TRIAL_ACTIVE')
  move(1)
  const expired = api.activate(token)
  assert.equal(expired.state,'EXPIRED_READ_ONLY')
  assert.equal(expired.lease,null)
  assert.equal(expired.lastIntent,null)
  const fresh = api.activate(api.login('bia'))
  assert.equal(fresh.state,'FREE_TRIAL_ACTIVE')
  assert.notEqual(fresh.trial_end,expired.trial_end)
  api.logout(token)
  assert.equal(api.access(token).state,'SIGNED_OUT')
  assert.throws(()=>api.access(token,true))
  assert.equal(api.access(other).state,'EXPIRED_READ_ONLY')
  assert.equal(api.activate(api.login('ana')).trial_end,session.trial_end)
})

for (const [route,amount,license] of [
  ['BASIC_DIRECT',1990,'BASIC_LIFETIME'],['PREMIUM_DIRECT',2990,'PREMIUM_LIFETIME'],
  ['PREMIUM_POPUP',2490,'PREMIUM_LIFETIME'],['BASIC_TO_PREMIUM',1000,'PREMIUM_LIFETIME']
]) test(route+' valida centavos, Pix pendente, aprovação, recuperação, uma única concessão e reembolso',t=>{
  const {api,token,paidBasic,move} = fixture(t)
  const upgrade = route === 'BASIC_TO_PREMIUM'
  if (upgrade) paidBasic()
  const selection = ['BASIC_DIRECT','PREMIUM_POPUP'].includes(route) ? api.selectBasic(token).selection : null
  const intent = api.createIntent(token,route,selection)
  assert.equal(intent.route,route)
  assert.equal(intent.amount,amount)
  assert.equal(intent.currency,'BRL')
  assert.deepEqual(api.access(token).lastIntent,intent)
  assert.throws(()=>api.createIntent(token,route,selection))
  const foreign = api.login('bia')
  assert.throws(()=>api.simulate(foreign,intent.reference,'approved'))
  const pending = api.simulate(token,intent.reference,'pending')
  assert.equal(pending.state,upgrade?'BASIC_LIFETIME':'NOT_ACTIVATED')
  assert.equal(pending.result,'pending')
  const approved = api.simulate(token,intent.reference,'approved')
  assert.equal(approved.state,license)
  assert.equal(approved.lastIntent,null)
  assert.equal(claims(approved).exp,approved.server_now+30*DAY)
  assert.equal(api.simulate(token,intent.reference,'approved').result,'unchanged')
  assert.throws(()=>api.createIntent(token,'PREMIUM_DIRECT'))
  if (license === 'PREMIUM_LIFETIME') assert.throws(()=>api.createIntent(token,'BASIC_TO_PREMIUM'))
  api.logout(token)
  move(31*DAY)
  const again = api.login('ana')
  assert.equal(api.access(again,true).state,license)
  assert.equal(claims(api.access(again)).exp,first+61*DAY)
  const refunded = api.simulate(again,intent.reference,'refunded')
  assert.equal(refunded.state,upgrade?'BASIC_LIFETIME':'EXPIRED_READ_ONLY')
  assert.throws(()=>api.simulate(again,intent.reference,'approved'))
  const late = api.testing.fixtures.capture(intent.reference,'approved',first)
  assert.equal(api.testing.reconcile(late),'terminal')
  assert.equal(api.access(again).state,refunded.state)
})

test('Oferta de R$ 24,90 é exclusiva da escolha Basic e jamais cumulativa',t=>{
  const {api,token,move} = fixture(t)
  const other = api.login('caio')
  assert.throws(()=>api.createIntent(token,'PREMIUM_POPUP'))
  assert.throws(()=>api.createIntent(token,'BASIC_DIRECT'))
  assert.throws(()=>api.createIntent(token,'PRO'))
  const previous = api.selectBasic(token)
  assert.throws(()=>api.createIntent(other,'PREMIUM_POPUP',previous.selection))
  move(15*60000)
  assert.throws(()=>api.createIntent(token,'PREMIUM_POPUP',previous.selection))
  const selection = api.selectBasic(token).selection
  const discounted = api.createIntent(token,'PREMIUM_POPUP',selection)
  assert.equal(discounted.amount,2490)
  assert.throws(()=>api.createIntent(token,'BASIC_DIRECT',selection))
  api.simulate(token,discounted.reference,'failed')
  assert.equal(api.access(token).state,'NOT_ACTIVATED')
  assert.throws(()=>api.createIntent(token,'BASIC_DIRECT',selection))
  const declined = api.selectBasic(token).selection
  const basic = api.createIntent(token,'BASIC_DIRECT',declined)
  assert.equal(basic.amount,1990)
  assert.equal(api.simulate(token,basic.reference,'approved').state,'BASIC_LIFETIME')
})

test('Prazo local vencido não equivale a falha de um Pix já emitido',t=>{
  const {api,token,move} = fixture(t)
  const pix = api.createIntent(token,'PREMIUM_DIRECT')
  api.simulate(token,pix.reference,'pending')
  move(16*60000)
  const reconnected = api.login('ana')
  assert.deepEqual(api.access(reconnected).lastIntent,pix)
  assert.throws(()=>api.createIntent(reconnected,'PREMIUM_DIRECT'))
  assert.throws(()=>api.selectBasic(reconnected))
  assert.equal(api.access(reconnected).lease,null)
  assert.equal(api.simulate(reconnected,pix.reference,'failed').result,'failed')
  assert.equal(api.access(reconnected).lastIntent,null)
  assert.notEqual(api.createIntent(reconnected,'PREMIUM_DIRECT').reference,pix.reference)
})

test('Titularidade é verificada antes da tentativa, na entrega e depois de estornar a base',t=>{
  const {api,token,paidBasic} = fixture(t)
  assert.throws(()=>api.createIntent(token,'BASIC_TO_PREMIUM'))
  const basic = paidBasic()
  assert.throws(()=>api.createIntent(api.login('bia'),'BASIC_TO_PREMIUM'))
  const upgrade = api.createIntent(token,'BASIC_TO_PREMIUM')
  api.simulate(token,upgrade.reference,'pending')
  api.simulate(token,basic.reference,'chargeback')
  assert.equal(api.access(token).state,'EXPIRED_READ_ONLY')
  assert.throws(()=>api.simulate(token,upgrade.reference,'approved'))
  const {fixtures,reconcile,order} = api.testing
  assert.equal(reconcile(fixtures.capture(upgrade.reference,'approved',first)),'terminal')
  assert.equal(order(upgrade.reference).status,'review')
  const again = paidBasic()
  const newUpgrade = api.createIntent(token,'BASIC_TO_PREMIUM')
  assert.equal(api.simulate(token,newUpgrade.reference,'approved').state,'PREMIUM_LIFETIME')
  assert.equal(api.simulate(token,again.reference,'refunded').state,'EXPIRED_READ_ONLY')
  assert.equal(order(newUpgrade.reference).status,'review')
  paidBasic()
  assert.equal(api.access(token).state,'BASIC_LIFETIME')
})

test('Aviso adulterado, replay, confirmação canônica pendente e reembolso fora de ordem',t=>{
  const {api,token,basic} = fixture(t)
  const {fixtures,reconcile} = api.testing
  const {reference} = basic()
  const paid = fixtures.capture(reference,'approved',first)
  assert.throws(()=>reconcile({...paid,signature:'0'.repeat(64)}))
  assert.throws(()=>reconcile({...paid,raw:paid.raw+' '}))
  fixtures.capture(reference,'pending',first)
  assert.equal(reconcile(paid),'pending')
  assert.equal(api.access(token).state,'NOT_ACTIVATED')
  assert.equal(reconcile(paid),'duplicate')
  const refund = fixtures.capture(reference,'refunded',first)
  assert.equal(reconcile(refund),'refunded')
  assert.equal(reconcile(fixtures.capture(reference,'approved',first)),'terminal')
  assert.equal(api.access(token).lease,null)
})

test('Rejeita associação, loja, produto, moeda, valor, SKU e referência divergentes',t=>{
  const {api,token,basic} = fixture(t)
  const {fixtures,reconcile} = api.testing
  const {reference} = basic()
  for (const mismatch of [
    {account:'bia'},{merchant:'outra'},{product:'diferente'},{currency:'USD'},
    {amount:1000},{amount:'1990'},{sku:'PREMIUM_DIRECT'},{sku:'BASIC_TO_PREMIUM'}
  ]) {
    assert.equal(reconcile(fixtures.capture(reference,'approved',first,mismatch)),'review')
    assert.equal(api.access(token).lease,null)
  }
  assert.throws(()=>reconcile(fixtures.capture(reference,'approved',first,{reference:'diferente'})))
  assert.equal(api.access(token).lease,null)
})

test('Confirmação tardia de pagamento válido, aprovação após vencimento e conflito de elegibilidade', t=>{
  const {api,token,move,basic,time} = fixture(t)
  const {fixtures,reconcile} = api.testing
  const {reference} = basic()
  const timely = fixtures.capture(reference,'approved',time())
  move(16*60000)
  assert.equal(reconcile(timely),'approved')
  assert.equal(api.access(token).state,'BASIC_LIFETIME')
  api.simulate(token,reference,'refunded')
  const late = basic()
  move(16*60000)
  assert.equal(reconcile(fixtures.capture(late.reference,'approved',time())),'review')
  assert.equal(api.access(token).lease,null)
  const delayed = api.createIntent(token,'PREMIUM_DIRECT')
  const alreadyPaid = fixtures.capture(delayed.reference,'approved',time())
  move(16*60000)
  const validBasic = basic()
  assert.equal(api.simulate(token,validBasic.reference,'approved').state,'BASIC_LIFETIME')
  assert.equal(reconcile(alreadyPaid),'review')
  api.simulate(token,delayed.reference,'refunded')
  assert.equal(api.access(token).state,'BASIC_LIFETIME')
})

test('SQLite preserva sessão, trial, pedido, chave pública e licença entre reinícios',t=>{
  const dir = mkdtempSync(join(tmpdir(),'alphilla-dev-test-'))
  const path = join(dir,'simulator.sqlite')
  let api = commercial({path})
  t.after(()=>{api.close(); unlinkSync(path); rmdirSync(dir)})
  const token = api.login('ana')
  const active = api.activate(token)
  const p = api.createIntent(token,'PREMIUM_DIRECT')
  api.close()
  api = commercial({path})
  assert.equal(api.access(token).trial_end,active.trial_end)
  assert.deepEqual(api.publicKey,active.publicKey)
  assert.deepEqual(api.access(token).lastIntent,p)
  api.simulate(token,p.reference,'approved')
  api.close()
  api = commercial({path})
  assert.equal(api.access(api.login('ana')).state,'PREMIUM_LIFETIME')
})

test('API local não concede por URL de retorno, troca de conta ou parâmetros forjados', async t=>{
  const server = createServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const origin = 'http://127.0.0.1:'+server.address().port
  const post = (path,body,cookie='',source=origin) => fetch(origin+path,{
    method:'POST',headers:{'Content-Type':'application/json',Origin:source,Cookie:cookie},body:JSON.stringify(body)
  })
  const html = await (await fetch(origin+'/')).text()
  assert.match(html,/name="alphilla-dev" content="local"/)
  assert.match(html,/name="alphilla-key"/)
  assert.equal((await fetch(origin+'/server/dev.mjs')).status,404)
  assert.equal((await post('/api/login',{account:'ana'},'','https://example.invalid')).status,403)
  const login = await post('/api/login',{account:'ana'})
  const rawCookie = login.headers.get('set-cookie')
  assert.match(rawCookie,/HttpOnly.*SameSite=Strict/)
  const cookie = rawCookie.split(';')[0]
  assert.equal(login.headers.get('cache-control'),'no-store')
  assert.equal((await post('/api/trial',{server_now:0},cookie)).status,400)
  assert.equal((await post('/api/trial',{account:'caio'},cookie)).status,400)
  assert.equal((await post('/api/intent',{route:'PREMIUM_DIRECT',amount:1},cookie)).status,400)
  assert.equal((await post('/api/intent',{route:'BASIC_TO_PREMIUM'},cookie)).status,403)
  const redirect = await fetch(origin+'/api/access?status=approved&route=PREMIUM_DIRECT',{headers:{cookie}})
  assert.equal((await redirect.json()).state,'NOT_ACTIVATED')
  assert.equal((await post('/api/trial',{},cookie)).status,200)
  assert.equal((await post('/api/restore',{},cookie)).status,200)
  assert.equal((await post('/api/logout',{},cookie)).status,200)
  assert.equal((await post('/api/restore',{},cookie)).status,401)
})
