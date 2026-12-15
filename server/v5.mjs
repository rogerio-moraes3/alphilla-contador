import {createHash,randomBytes,sign} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {ROUTES} from '../public/plans.js'
import {friends} from './friends.mjs'
import {processDelivery} from './cakto.mjs'

const day=86400000
const random=()=>randomBytes(24).toString('base64url')
const hash=s=>createHash('sha256').update(s).digest('hex')
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
const sql=(db,q,...args)=>db.prepare(q).bind(...args)
const reply=(data,status=200,session)=>Response.json(data,{status,headers:{
  'Cache-Control':'no-store',
  ...(session?{'Set-Cookie':'__Host-alphilla='+session+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=34560000'}:{})
}})
const denied=(message='Operação indisponível.',status=409)=>reply({message},status)
const plan=(db,id)=>sql(db,"SELECT route,reference FROM paid WHERE account=? ORDER BY route='BASIC_DIRECT' LIMIT 1",id).first()

async function grant(env,row,now,session){
  const account=row.id, trial_end=row.trial_end
  const paid=await plan(env.DB,account)
  const state=paid?(paid.route==='BASIC_DIRECT'?'BASIC_LIFETIME':'PREMIUM_LIFETIME'):
    now<trial_end?'FREE_TRIAL_ACTIVE':'EXPIRED_READ_ONLY'
  let lease=null
  if(paid||now<trial_end){
    const exp=paid?now+30*day:trial_end
    const body=encode({v:1,typ:'ACT',alg:'ES256'})+'.'+encode({
      v:1,aud:'alphilla-contador',sub:account,state,iat:now,exp,trial_end
    })
    lease=body+'.'+sign('sha256',Buffer.from(body),{key:env.SIGNING_PEM.replaceAll('\\n','\n'),
      dsaEncoding:'ieee-p1363'}).toString('base64url')
  }
  const lastIntent=await sql(env.DB,'SELECT route,amount,state FROM purchases WHERE account=? ORDER BY created DESC,rowid DESC LIMIT 1',account).first()
  return reply({lastIntent,account,trial_end,state,lease,server_now:now,dev:false},200,session)
}

// A permissão de criar um pedido depende da oferta ou da compra Basic nesta instalação.
export async function reserve(db,row,{route,selection},now){
  if(typeof route!=='string'||!Object.hasOwn(ROUTES,route)||selection!=null&&typeof selection!=='string')return null
  const upgrade=route==='BASIC_TO_PREMIUM'
  const offer=['BASIC_DIRECT','PREMIUM_POPUP'].includes(route)
  const ref=random()
  return sql(db,`INSERT OR IGNORE INTO purchases(reference,account,route,amount,created,expires,used_selection,base_ref)
    SELECT ?,id,?,?,?,?,?,(SELECT reference FROM paid WHERE account=id AND route='BASIC_DIRECT')
    FROM installs WHERE id=? AND session_hash=?
      AND (?=0 OR (selection=? AND offer_until>?))
      AND NOT EXISTS(SELECT 1 FROM paid WHERE account=id AND route!='BASIC_DIRECT')
      AND ?=EXISTS(SELECT 1 FROM paid WHERE account=id AND route='BASIC_DIRECT')
    RETURNING *`,ref,route,ROUTES[route],now,now+day,offer?selection||null:null,row.id,row.session_hash,
    +offer,selection||null,now,+upgrade).first()
}

// Estado canônico por pedido. Novas entregas idênticas são inócuas.
// Um estorno prevalece mesmo se chegar antes da notificação de aprovação.
export async function settle(db,{r,provider,status}){
  if(!r||!provider||!['approved','failed','pending','refunded','chargeback'].includes(status))return {state:'review'}
  const row=await sql(db,`UPDATE OR IGNORE purchases SET provider=?,state=?
    WHERE reference=? AND (provider IS NULL OR provider=?)
    AND (state IN ('open','pending') OR
      (state='failed' AND ? IN ('refunded','chargeback')) OR
      (state='failed' AND ?='approved' AND NOT EXISTS(SELECT 1 FROM paid b WHERE b.account=purchases.account AND (b.route!='BASIC_DIRECT' OR purchases.route!='BASIC_TO_PREMIUM'))) OR (state='approved' AND ? IN ('refunded','chargeback')))
    AND (?!='approved' OR route='BASIC_TO_PREMIUM' OR NOT EXISTS(
      SELECT 1 FROM paid b WHERE b.account=purchases.account AND b.reference!=purchases.reference))
    AND (?!='approved' OR route!='BASIC_TO_PREMIUM' OR EXISTS(
      SELECT 1 FROM paid b WHERE b.account=purchases.account AND b.reference=purchases.base_ref AND b.route='BASIC_DIRECT'))
    RETURNING state`,provider,status,r,provider,status,status,status,status,status).first()
  if(row)return row
  const previous=await sql(db,'SELECT state FROM purchases WHERE reference=? AND provider=?',r,provider).first()
  if(previous&&(previous.state===status||['refunded','chargeback'].includes(previous.state)))return previous
  return {state:'review'}
}

export async function api(request,env,provider=null,now=Date.now()){
  const {pathname,origin}=new URL(request.url)
  const path=pathname.slice(5)
  const db=env.DB
  if(path==='invite.webmanifest'&&request.method==='GET'){
    const id=new URL(request.url).searchParams.get('id')
    if(!id||!/^[-\w]{32}$/.test(id))return denied('Convite inválido.',400)
    const file=await env.ASSETS.fetch(new Request(origin+'/manifest.webmanifest'))
    if(!file.ok)return denied()
    const manifest=await file.json()
    manifest.scope=manifest.id='/'
    manifest.start_url='/?recebido='+id
    for(const icon of manifest.icons)icon.src='/'+icon.src.replace(/^\.\//,'')
    return new Response(JSON.stringify(manifest),{headers:{'Content-Type':'application/manifest+json','Cache-Control':'private,no-store'}})
  }
  if(path==='webhook' && request.method==='POST'){
    if(!provider)return denied('Integração desativada.',503)
    const delivery=await processDelivery(Buffer.from(await request.arrayBuffer()),Object.fromEntries(request.headers),{
      ...provider,env,rpc:(_,args)=>settle(db,args)
    })
    return reply(delivery,delivery.state==='review'?409:200)
  }
  const read=path==='access'
  if(request.method!==(read?'GET':'POST')||(!read && (request.headers.get('origin')!==origin ||
    request.headers.get('content-type')!=='application/json')) ||
    (request.headers.has('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin'))return denied('Origem inválida.',403)
  if(Number(request.headers.get('content-length'))>512)return denied()
  const body=read?'{}':await request.text()
  if(body.length>512)return denied()
  const data=JSON.parse(body)
  const key=request.headers.get('cookie')?.match(/(?:^|; )__Host-alphilla=([\w-]{32})(?:;|$)/)?.[1]
  const row=key && await sql(db,'SELECT * FROM installs WHERE session_hash=?',hash(key)).first()
  if(path==='recover'){
    if(!/^[\w-]{32}$/.test(data.code)||row&&await plan(db,row.id))return denied('Código inválido ou aparelho já licenciado.')
    const session=random()
    const next=await sql(db,`UPDATE installs SET session_hash=?,recovery=NULL,deadline=NULL,selection=NULL
      WHERE recovery=? AND deadline>? AND EXISTS(SELECT 1 FROM paid WHERE account=id) RETURNING *`,
      hash(session),hash(data.code),now).first()
    return next?grant(env,next,now,session):denied('Código inválido ou vencido.')
  }
  if(!row){
    if(path!=='trial'||key)return denied('Licença ausente ou transferida. Confira o acesso.',401)
    const session=random()
    const created=await sql(db,'INSERT INTO installs(id,session_hash,trial_end) VALUES(?,?,?) RETURNING *',
      random(),hash(session),now+7*day).first()
    return grant(env,created,now,session)
  }
  if(path==='challenge'){
    const paid=await plan(db,row.id)
    return friends(db,row.id,now,data,paid?paid.route!=='BASIC_DIRECT':now<row.trial_end,reply,denied)
  }
  if(read||path==='trial'||path==='restore')return grant(env,row,now,key)
  if(path==='transfer'){
    const code=random()
    const changed=await sql(db,`UPDATE installs SET recovery=?,deadline=? WHERE session_hash=?
      AND EXISTS(SELECT 1 FROM paid WHERE account=id) RETURNING id`,hash(code),now+600000,row.session_hash).first()
    return changed?reply({code}):denied()
  }
  if(path==='basic'&&!await plan(db,row.id)){
    const selection=random()
    await sql(db,'UPDATE installs SET selection=?,offer_until=? WHERE session_hash=?',selection,now+900000,row.session_hash).run()
    return reply({selection})
  }
  if(path==='intent'){
    if(!provider)return denied('Homologação sem cobrança. Checkout desativado.')
    if(data.route==='BASIC_TO_PREMIUM'&&provider.upgradeProtected!==true)return denied('Upgrade indisponível.')
    const order=await reserve(db,row,data,now)
    if(!order)return denied('Confira o plano ou o pedido pendente.')
    let url
    try{url=await provider.checkout(order)}
    catch{
      await sql(db,"UPDATE purchases SET state='failed' WHERE reference=? AND state='open' AND provider IS NULL",order.reference).run()
      return denied('Checkout indisponível.')
    }
    return reply({route:order.route,amount:order.amount,currency:'BRL',url})
  }
  return denied()
}
