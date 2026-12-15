import {test} from 'node:test'
import assert from 'node:assert/strict'
import {verify,createHmac} from 'node:crypto'
import {fixture} from './pages-fixture.mjs'
import {api,settle} from '../server/v5.mjs'
const origin='https://local.invalid'
const t=Date.now()
function client(env,provider){
  let cookie=''
  return async(path,data={},now=t,status=200)=>{
    const read=path==='access'
    const r=await api(new Request(origin+'/api/'+path,{method:read?'GET':'POST',
      headers:{origin,cookie,'content-type':'application/json'},body:read?undefined:JSON.stringify(data)}),env,provider,now)
    assert.equal(r.status,status,path)
    const set=r.headers.get('set-cookie')
    if(set){assert.match(set,/Secure; HttpOnly; SameSite=Strict/);cookie=set.split(';')[0]}
    return r.json()
  }
}
test('Teste anônimo assinado de 168 h, sem renovação nem ativação por parâmetro',async()=>{
  const {env,publicKey}=fixture(),call=client(env)
  const g=await call('trial',{state:'PREMIUM_LIFETIME'})
  const [head,body,sig]=g.lease.split('.')
  assert.ok(verify('sha256',Buffer.from(head+'.'+body),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(sig,'base64url')))
  assert.equal(g.trial_end,t+604800000)
  assert.equal((await call('trial',{},t+22)).trial_end,g.trial_end)
  assert.equal((await call('access',{},g.trial_end-1)).state,'FREE_TRIAL_ACTIVE')
  assert.equal((await call('access',{},g.trial_end)).lease,null)
  await call('intent',{},t,409)
  await call('transfer',{},t,409)
  await call('simulate',{},t,409)
  assert.equal((await api(new Request(origin+'/api/trial',{method:'POST'}),env)).status,403)
})
test('Basic, Pix, duplicidade, upgrade, recuperação única e estornos',async()=>{
  const {env}=fixture()
  let order
  const provider={upgradeProtected:true,checkout:o=>{order=o;return 'https://checkout.invalid'}}
  const call=client(env,provider),other=client(env),third=client(env)
  const {trial_end:end}=await call('trial')
  const upgrade={route:'BASIC_TO_PREMIUM'}
  await call('intent',upgrade,t,409)
  const basic={route:'BASIC_DIRECT',...await call('basic',{},end)}
  await call('intent',basic,end)
  assert.equal(order.amount,2990)
  const pay=(r,provider,status)=>settle(env.DB,{r,provider,status})
  const base=order.reference
  await pay(base,'pix','pending')
  assert.equal((await call('access',{},end)).lease,null)
  await call('intent',basic,end,409)
  await pay(base,'pix','approved')
  await pay(base,'pix','approved')
  assert.equal((await call('access',{},end)).state,'BASIC_LIFETIME')
  await call('intent',upgrade,end)
  assert.equal(order.base_ref,base)
  assert.equal(order.amount,2000)
  assert.equal((await pay(order.reference,'pix','approved')).state,'review')
  await pay(order.reference,'up','approved')
  const expired=await call('transfer',{},end)
  await third('recover',expired,end+600000,409)
  const code=await call('transfer',{},end)
  assert.equal((await other('recover',code,end)).state,'PREMIUM_LIFETIME')
  await third('recover',code,end,409)
  await call('access',{},end,401)
  await pay(order.reference,'up','refunded')
  await pay(order.reference,'up','approved')
  assert.equal((await other('access',{},end)).state,'BASIC_LIFETIME')
  await pay(base,'pix','chargeback')
  assert.equal((await other('access',{},end)).lease,null)
})
for(const route of ['PREMIUM_POPUP','PREMIUM_DIRECT'])test(route+' com webhook e API de pedidos simulados',async()=>{
  const {env}=fixture()
  const secret='synthetic'
  Object.assign(env,{CAKTO_WEBHOOK_SECRET:secret,CAKTO_MERCHANT_ID:'shop',
    ['CAKTO_'+route+'_PRODUCT_ID']:'product',['CAKTO_'+route+'_OFFER_ID']:'offer'})
  let order
  const provider={upgradeProtected:true,checkout:o=>{order=o;return 'https://checkout.invalid'},token:'fake',
    findVerifiedIntent:async()=>order,
    resolveBinding:async()=>({orderId:'o',merchant:'shop',offer:'offer',account:order.account,reference:order.reference}),
    transport:async()=>Response.json({id:'o',currency:'BRL',type:'unique',product:{id:'product'},offer_type:'main',
      discount:'0.00',amount:route==='PREMIUM_POPUP'?'39.90':'49.90',baseAmount:route==='PREMIUM_POPUP'?'39.90':'49.90',paidAt:new Date(t).toISOString(),status:'paid'})}
  const call=client(env,provider)
  await call('trial')
  if(route==='PREMIUM_POPUP')await call('intent',{route},t,409)
  await call('intent',{route,...(route==='PREMIUM_POPUP'?await call('basic'):{})})
  const body=JSON.stringify({event:'purchase_approved',secret,data:{id:'o'}})
  const ts=String(Math.floor(Date.now()/1000))
  const deliver=()=>api(new Request(origin+'/api/webhook',{method:'POST',body,headers:{
    'x-cakto-timestamp':ts,'x-cakto-signature':'v1='+createHmac('sha256',secret).update(ts+'.'+body).digest('hex')}}),env,provider)
  for(let i=0;i<2;i++)assert.equal((await (await deliver()).json()).state,'approved')
  assert.equal((await call('access')).state,'PREMIUM_LIFETIME')
})
