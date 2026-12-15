// Adaptador inativo. A verificação nunca concede licença por si só.
// https://docs.cakto.com.br/conceitos/webhooks
import {createHmac,timingSafeEqual,createHash} from 'node:crypto'
import {ROUTES} from '../public/plans.js'

// Usar exclusivamente uma credencial de leitura de pedidos. Sem cache persistente.
export function orderToken(env,transport=fetch){
  let cached,until=0,inFlight
  async function obtain(){
    const {CAKTO_CLIENT_ID:client_id,CAKTO_CLIENT_SECRET:client_secret}=env
    if(!client_id||!client_secret)throw Error('Acesso não configurado')
    const response=await transport('https://api.cakto.com.br/public_api/token/',{
      method:'POST',body:new URLSearchParams({client_id,client_secret}),
      headers:{'Content-Type':'application/x-www-form-urlencoded'},redirect:'error',
      cache:'no-store',signal:AbortSignal.timeout(8000)})
    if(!response.ok)throw Error('Autenticação indisponível')
    const data=await response.json()
    const scopes=new Set(String(data.scope).trim().split(/\s+/))
    if(scopes.size!==2||!scopes.has('read')||!scopes.has('orders')||
      data.token_type!=='Bearer'||typeof data.access_token!=='string'||!data.access_token||
      !Number.isFinite(data.expires_in)||data.expires_in<=0)throw Error('Autorização incompatível')
    cached=data.access_token
    until=Date.now()+Math.max(0,Math.min(3600,data.expires_in)-60)*1000
    return cached
  }
  return async()=>Date.now()<until?cached:(inFlight??=obtain().finally(()=>{inFlight=null}))
}

export function checkoutConfig(env) {
  const missing=['CAKTO_CLIENT_ID','CAKTO_CLIENT_SECRET','CAKTO_WEBHOOK_SECRET','CAKTO_MERCHANT_ID']
    .filter(k=>!env[k]?.trim())
  const offers=new Set()
  for(const key of Object.keys(ROUTES).filter(k=>k!=='BASIC_TO_PREMIUM')){
    const prefix='CAKTO_'+key+'_'
    for(const k of ['PRODUCT_ID','OFFER_ID','CHECKOUT_URL'])if(!env[prefix+k]?.trim())missing.push(prefix+k)
    const id=env[prefix+'OFFER_ID'], url=env[prefix+'CHECKOUT_URL']
    if(id && offers.has(id)) throw Error('Oferta repetida')
    offers.add(id)
    if(url&&new URL(url).protocol!=='https:')throw Error('Checkout sem HTTPS')
  }
  return {missing,enabled:false}
}

export function verifyDelivery(bytes,headers,secret,now=Date.now()) {
  const ts=headers['x-cakto-timestamp'], signature=headers['x-cakto-signature']
  const reject=()=>{throw Error('Aviso inválido')}
  if(!Buffer.isBuffer(bytes)||bytes.length>262144||!secret||!/^\d{10}$/.test(ts)||
     Math.abs(now/1000-Number(ts))>300||!/^v1=[a-f0-9]{64}$/i.test(signature))reject()
  const digest=createHmac('sha256',secret).update(ts+'.').update(bytes).digest()
  if(!timingSafeEqual(digest,Buffer.from(signature.slice(3),'hex')))reject()
  const payload=JSON.parse(bytes.toString('utf8'))
  const supplied=Buffer.from(typeof payload.secret==='string'?payload.secret:'')
  const local=Buffer.from(secret)
  if(local.length!==supplied.length||!timingSafeEqual(local,supplied))reject()
  const {event,data}=payload
  if(payload.test||payload.is_test||data?.test||data?.is_test||data?.subscription||data?.smart_installment||
    ['pix','boleto','card','picpay'].filter(k=>data?.[k]!=null).length>1)reject()
  if(!['purchase_approved','purchase_refused','refund','chargeback','pix_gerado','boleto_gerado','pix_expirado','refund_requested'].includes(event)
     || typeof data?.id!=='string'||!/^[\w-]{1,100}$/.test(data.id))reject()
  // Apenas a referência para consulta. Não registrar o corpo, e-mail ou segredo.
  return {orderId:data.id,event,offer:data.offer?.id,product:data.product?.id,key:createHash('sha256').update(bytes).digest('hex')}
}

// API somente leitura. Exige token do servidor e prova independente de associação.
// Não registra corpo ou comprador. O consumidor deve persistir e reconciliar a decisão.
export async function inspectOrder(delivery, intent, {token,env,resolveBinding,transport=fetch}) {
  const id=delivery.orderId
  const route=intent.route
  const review={state:'review'}
  if(!token||!Object.hasOwn(ROUTES,route)||!intent.account||!intent.reference||
     !/^[\w-]{1,100}$/.test(id)||!env.CAKTO_MERCHANT_ID||!resolveBinding)return review
  if(typeof token==='function')token=await token()
  if(!token)return review
  const res=await transport('https://api.cakto.com.br/public_api/orders/'+id+'/',{
    headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)})
  if(!res.ok)throw Error('Pedido indisponível. Reconciliar novamente.')
  const order=await res.json()
  const prefix='CAKTO_'+route+'_'
  const product=env[prefix+'PRODUCT_ID'], offer=env[prefix+'OFFER_ID']
  if(order.test||order.is_test||order.subscription||order.smart_installment||!product||!offer||order.id!==id||order.currency!=='BRL'||order.type!=='unique'||
     order.product?.id!==product||(order.offer!=null&&order.offer.id!==offer)||order.offer_type!=='main'||Number(order.discount)!==0||
     !/^\d+(\.\d{1,2})?$/.test(String(order.baseAmount))||
     Math.round(Number(order.baseAmount)*100)!==ROUTES[route])return review
  if(order.status==='paid'&&(!['string','number'].includes(typeof order.amount)||
     !/^\d+(\.\d{1,2})?$/.test(String(order.amount))||
     Math.round(Number(order.amount)*100)!==ROUTES[route]))return review
  const proof=await resolveBinding(order)
  if(!proof||proof.merchant!==env.CAKTO_MERCHANT_ID||proof.account!==intent.account||
    proof.reference!==intent.reference||proof.offer!==offer||proof.orderId!==id)return review
  const state=({paid:'approved',refunded:'refunded',chargedback:'chargeback',prechargeback:'chargeback',
    canceled:'failed',MED:'chargeback',refused:'failed',blocked:'failed',waiting_payment:'pending',processing:'pending',authorized:'pending',retrying:'pending',partially_paid:'pending'})[order.status]
  if(!state||typeof state!=='string')return review
  const paid=Date.parse(order.paidAt)
  if(state==='approved' && (!Number.isFinite(paid)||!Number.isFinite(intent.created)||
    !Number.isFinite(intent.expires)||paid<intent.created||paid>=intent.expires||
    (route==='BASIC_TO_PREMIUM'&&(!intent.base_ref||proof.activeBasic!==intent.base_ref))))return review
  return {orderId:id,reference:intent.reference,state,paidAt:Number.isFinite(paid)?paid:null}
}

// Somente servidor. Sem endpoint público ou checkout ativo no preview.
export async function processDelivery(bytes,headers,services) {
  const delivery=verifyDelivery(bytes,headers,services.env.CAKTO_WEBHOOK_SECRET)
  const intent=await services.findVerifiedIntent(delivery.orderId,delivery)
  if(!intent)return {state:'review'}
  const order=await inspectOrder(delivery,intent,services)
  if(order.state==='review')return order
  if(['refund','chargeback'].includes(delivery.event)&&!['refunded','chargeback'].includes(order.state))return {state:'review'}
  if(delivery.event==='purchase_approved'&&order.state==='pending')return {state:'review'}
  if(order.state==='approved'&&delivery.event!=='purchase_approved')return {state:'review'}
  return services.rpc('alphilla_settle',{r:order.reference,provider:order.orderId,
    status:order.state,event_key:delivery.key})
}
