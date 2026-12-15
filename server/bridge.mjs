import {orderToken} from './cakto.mjs'
import {ROUTES} from '../public/plans.js'

// Exclusivo do servidor. Um identificador de rastreamento não autentica o comprador.
export function privateBridge(env,identity,transport=fetch){
  if(!identity?.lookup||!identity.matchesBuyer||!env.CAKTO_CLIENT_ID||!env.CAKTO_CLIENT_SECRET||!env.CAKTO_MERCHANT_ID||!env.CAKTO_WEBHOOK_SECRET)return null
  const catalog=new Map(),ids=new Set(),links=new Set()
  for(const route of ['BASIC_DIRECT','PREMIUM_DIRECT','PREMIUM_POPUP']){
    const key='CAKTO_'+route+'_'
    const offer=env[key+'OFFER_ID'],product=env[key+'PRODUCT_ID'],url=env[key+'CHECKOUT_URL']
    if(!offer||!product||ids.has(offer)||links.has(url)||!/^https:\/\/pay\.cakto\.com\.br\/[\w-]+$/.test(url))return null
    ids.add(offer);links.add(url)
    catalog.set(route,{offer,product,url})
  }
  if(catalog.get('PREMIUM_POPUP').product!==catalog.get('PREMIUM_DIRECT').product)return null
  return {
    upgradeProtected:false,
    async checkout(intent){
      const target=catalog.get(intent.route)
      if(!target||intent.amount!==ROUTES[intent.route])throw Error('Oferta indisponível')
      const url=new URL(target.url)
      url.searchParams.set('sck',intent.reference)
      return url.href
    },
    async findVerifiedIntent(orderId,event){
      const binding=await identity.lookup(orderId)
      if(!binding||binding.orderId!==orderId||!binding.verifiedBuyer)return null
      const intent=await env.DB.prepare('SELECT * FROM purchases WHERE reference=? AND account=?').bind(binding.reference,binding.account).first()
      const target=catalog.get(intent?.route)
      if(!target||target.offer!==event.offer||target.product!==event.product||intent.amount!==ROUTES[intent.route])return null
      return intent
    },
    transport,token:orderToken(env,transport),
    async resolveBinding(order){
      const proof=await identity.lookup(order.id)
      if(!proof?.verifiedBuyer||order.sck!==proof.reference||!order.commissions?.some(x=>x.type==='producer'&&String(x.userId)===env.CAKTO_MERCHANT_ID))return null
      if(!order.customer||await identity.matchesBuyer(proof,order.customer)!==true)return null
      return proof
    }
  }
}
