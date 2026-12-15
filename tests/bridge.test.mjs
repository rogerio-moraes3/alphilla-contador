import {test} from 'node:test'
import assert from 'node:assert/strict'
import {privateBridge} from '../server/bridge.mjs'
import {fixture} from './pages-fixture.mjs'
import {settle,api} from '../server/v5.mjs'
test('Integração privada exige prova independente e não fornece upgrade estático',async()=>{
  const {env}=fixture()
  const proof={orderId:'abc',verifiedBuyer:false}
  const identity={lookup:async()=>proof,matchesBuyer:async(_,buyer)=>buyer.verified===true}
  env.CAKTO_CLIENT_ID=env.CAKTO_CLIENT_SECRET=crypto.randomUUID()
  assert.equal(privateBridge(env,identity),null)
  env.CAKTO_MERCHANT_ID='test'
  env.CAKTO_WEBHOOK_SECRET='synthetic'
  for(const r of ['BASIC_DIRECT','PREMIUM_DIRECT','PREMIUM_POPUP']){
    env['CAKTO_'+r+'_PRODUCT_ID']=r.split('_')[0]
    env['CAKTO_'+r+'_OFFER_ID']=r
    env['CAKTO_'+r+'_CHECKOUT_URL']='https://pay.cakto.com.br/test_'+r
  }
  assert.equal(privateBridge(env,null),null)
  const provider=privateBridge(env,identity)
  await assert.rejects(provider.checkout({route:'BASIC_TO_PREMIUM',amount:2000}))
  const origin='https://local.invalid'
  let cookie=''
  async function call(path,data={}){
    const response=await api(new Request(origin+'/api/'+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)}),env,provider)
    assert.equal(response.status,200)
    if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0]
    return response.json()
  }
  proof.account=(await call('trial')).account
  const {url}=await call('intent',{route:'BASIC_DIRECT',...await call('basic')})
  proof.reference=new URL(url).searchParams.get('sck')
  const event={offer:'BASIC_DIRECT',product:'BASIC'}
  assert.equal(await provider.findVerifiedIntent('abc',event),null)
  proof.verifiedBuyer=true
  assert.equal(await provider.findVerifiedIntent('abc',{...event,offer:'other'}),null)
  assert.equal((await provider.findVerifiedIntent('abc',event)).amount,2990)
  const order={customer:{verified:true},id:'abc',sck:proof.reference,commissions:[{type:'producer',userId:'test'}]}
  assert.equal(await provider.resolveBinding({...order,sck:'other'}),null)
  assert.equal(await provider.resolveBinding({...order,commissions:[]}),null)
  assert.deepEqual(await provider.resolveBinding(order),proof)
  for(const [status,expected] of [['pending'],['failed'],['approved'],['refunded'],['approved','refunded']]){
    const result=await settle(env.DB,{r:proof.reference,provider:'abc',status})
    assert.equal(result.state,expected||status)
  }
})
