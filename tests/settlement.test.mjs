import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac,randomUUID} from 'node:crypto'
import {fixture} from './pages-fixture.mjs'
import {privateBridge} from '../server/bridge.mjs'
import {api,settle} from '../server/v5.mjs'
import {orderToken} from '../server/cakto.mjs'
import {ROUTES} from '../public/plans.js'

const plans=['BASIC_DIRECT','PREMIUM_DIRECT','PREMIUM_POPUP']
const credentials=()=>({CAKTO_CLIENT_ID:randomUUID(),CAKTO_CLIENT_SECRET:randomUUID()})
test('OAuth exige apenas read orders e reutiliza a autorização em memória',async()=>{
  let n=0
  for(const scope of ['read write orders','orders','','read products orders','read orders']){
    const get=orderToken(credentials(),async()=>{
      n++
      return Response.json({access_token:randomUUID(),token_type:'Bearer',scope,expires_in:3600})
    })
    if(scope==='read orders'){
      const [a,b]=await Promise.all([get(),get()])
      assert.ok(a===b&&b===await get())
    }else await assert.rejects(get())
  }
  assert.equal(n,5)
})
async function setup(route){
  const {env,db}=fixture(),origin='https://example.invalid'
  const now=Date.now(),buyer=randomUUID()
  Object.assign(env,credentials(),{CAKTO_WEBHOOK_SECRET:randomUUID(),CAKTO_MERCHANT_ID:'seller'})
  for(const key of plans){
    const prefix='CAKTO_'+key+'_'
    env[prefix+'PRODUCT_ID']=key.split('_')[0]
    env[prefix+'OFFER_ID']=key
    env[prefix+'CHECKOUT_URL']='https://pay.cakto.com.br/test_'+key
  }
  const proof={orderId:randomUUID(),merchant:'seller',verifiedBuyer:true,offer:route}
  const amount=(ROUTES[route]/100).toFixed(2)
  const order={id:proof.orderId,product:{id:route.split('_')[0]},customer:{id:buyer},
    currency:'BRL',type:'unique',baseAmount:amount,amount,discount:null,offer_type:'main',
    commissions:[{type:'producer',userId:'seller'}],paidAt:new Date(now).toISOString()}
  const identity={lookup:async id=>id===proof.orderId?proof:null,
    matchesBuyer:async(p,c)=>p===proof&&c.id===buyer}
  const provider=privateBridge(env,identity,async(url,opts)=>{
    assert.equal(opts.redirect,'error')
    if(url==='https://api.cakto.com.br/public_api/token/'){
      assert.equal(opts.method,'POST')
      assert.ok(opts.body.get('client_id')===env.CAKTO_CLIENT_ID)
      return Response.json({token_type:'Bearer',access_token:randomUUID(),scope:'read orders',expires_in:600})
    }
    assert.equal(url,'https://api.cakto.com.br/public_api/orders/'+proof.orderId+'/')
    assert.ok(opts.headers.Authorization.startsWith('Bearer '))
    return Response.json(order)
  })
  function device(){
    let cookie=''
    return async(path,data={},expected=200)=>{
      const get=path==='access'
      const r=await api(new Request(origin+'/api/'+path,{method:get?'GET':'POST',
        headers:{origin,cookie,'content-type':'application/json'},body:get?undefined:JSON.stringify(data)}),env,provider,now)
      assert.equal(r.status,expected,path)
      if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
      return r.json()
    }
  }
  const call=device()
  proof.account=(await call('trial')).account
  const chosen=route==='PREMIUM_DIRECT'?{}:await call('basic')
  const start=await call('intent',{route,...chosen})
  proof.reference=order.sck=new URL(start.url).searchParams.get('sck')
  const send=async(event,status,fields={})=>{
    order.status=status
    const key=env.CAKTO_WEBHOOK_SECRET,ts=String(Math.floor(Date.now()/1000))
    const body=JSON.stringify({secret:key,event,data:{id:order.id,offer:{id:route},product:order.product,...fields}})
    const signature=createHmac('sha256',key).update(ts+'.'+body).digest('hex')
    const r=await api(new Request(origin+'/api/webhook',{method:'POST',body,
      headers:{'x-cakto-timestamp':ts,'x-cakto-signature':'v1='+signature}}),env,provider)
    return (await r.json()).state
  }
  return {call,device,order,send,count:()=>db.prepare('SELECT COUNT(*) AS n FROM paid').get().n}
}
for(const plan of plans)test(plan+' · Pix, aprovação simultânea, transferência e estorno',async()=>{
  const {call,send,count,device}=await setup(plan)
  assert.equal(await send('pix_gerado','waiting_payment'),'pending')
  assert.equal(await send('purchase_approved','processing'),'review')
  assert.equal(count(),0)
  assert.equal(await send('pix_expirado','canceled'),'failed')
  await Promise.all(Array.from({length:6},async()=>assert.equal(await send('purchase_approved','paid'),'approved')))
  assert.equal(count(),1)
  await call('intent',{route:'BASIC_TO_PREMIUM'},409)
  const second=device(),code=await call('transfer')
  assert.equal((await second('recover',code)).state,plan==='BASIC_DIRECT'?'BASIC_LIFETIME':'PREMIUM_LIFETIME')
  await device()('recover',code,409)
  await call('access',{},401)
  assert.equal(await send('refund_requested','refund_requested'),'review')
  assert.equal(count(),1)
  assert.equal(await send('refund','refunded'),'refunded')
  assert.equal(await send('purchase_approved','paid'),'refunded')
  assert.equal(count(),0)
  assert.equal((await second('access')).state,'FREE_TRIAL_ACTIVE')
})
test('Total, comprador, vendedor e oferta divergentes não concedem acesso',async()=>{
  const {order,send,count}=await setup('BASIC_DIRECT')
  for(const patch of [{amount:'0.01'},{amount:null},{customer:{id:'different'}},{commissions:[]},{sck:'other'},{offer:{id:'other'}}]){
    const copy={...order}
    Object.assign(order,patch)
    assert.equal(await send('purchase_approved','paid'),'review')
    Object.assign(order,copy)
    delete order.offer
  }
  assert.equal(await send('purchase_approved','paid',{offer:{id:'other'}}),'review')
  assert.equal(count(),0)
})
test('Recusa, estorno antes da aprovação, MED e chargeback prevalecem sobre replay',async()=>{
  for(const status of ['refunded','MED','prechargeback','chargedback']){
    const {send,count}=await setup('BASIC_DIRECT')
    await send('purchase_refused','refused')
    if(status!=='refunded')await send('purchase_approved','paid')
    const reversal=status==='refunded'?'refund':'chargeback'
    assert.equal(await send(reversal,status),status==='refunded'?'refunded':'chargeback')
    await send('purchase_approved','paid')
    assert.equal(count(),0)
  }
})

test('Pix tardio e segunda tentativa não concedem dois planos para a mesma instalação',async()=>{
  const {env,db}=fixture()
  db.exec(`INSERT INTO installs(id,session_hash,trial_end) VALUES('test','hash',0);
    INSERT INTO purchases(reference,account,route,created,expires,provider,state,amount) VALUES
    ('first','test','BASIC_DIRECT',1,2,'A','failed',2990),
    ('next','test','PREMIUM_DIRECT',1,2,'B','pending',4990)`)
  const pay=(r,provider)=>settle(env.DB,{r,provider,status:'approved'})
  assert.equal((await pay('first','A')).state,'approved')
  assert.equal((await pay('next','B')).state,'review')
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM paid').get().n,1)
})
