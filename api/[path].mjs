import {createPrivateKey,sign} from 'node:crypto'
import {ROUTES,PRODUCT} from '../public/plans.js'
const env=process.env
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
function grant(account,{state,server_now:iat,trial_end}){
  const exp=state==='FREE_TRIAL_ACTIVE'?trial_end:
    ['PREMIUM_LIFETIME','BASIC_LIFETIME'].includes(state)?iat+30*86400000:0
  if(!exp)return null
  const data=encode({alg:'ES256',typ:'ACT',v:1})+'.'+encode({v:1,aud:PRODUCT,sub:account,state,iat,exp,trial_end})
  return data+'.'+sign('sha256',Buffer.from(data),{key:createPrivateKey(env.SIGNING_PEM.replaceAll('\\n','\n')),dsaEncoding:'ieee-p1363'}).toString('base64url')
}
async function call(path,body,bearer){
  const rpc=path.startsWith('rest/')
  const key=rpc?env.SUPABASE_SECRET_KEY:env.SUPABASE_PUBLISHABLE_KEY
  const res=await fetch(env.SUPABASE_URL+'/'+path,{
    method:body?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000),
    headers:{apikey:key,'Content-Type':'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{})},
    body:body?JSON.stringify(body):undefined})
  if(!res.ok)throw Object.assign(Error('Serviço indisponível'),{code:res.status})
  return res.status===204?null:res.json()
}
function cookies(res,tokens){
  res.setHeader('Set-Cookie',['access_token','refresh_token'].map(k=>
    '__Host-'+k+'='+encodeURIComponent(tokens?.[k]||'')+'; Secure; HttpOnly; Path=/; SameSite=Strict; Max-Age='+
    (tokens?(k==='access_token'?tokens.expires_in:2592000):0)))
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  const op=req.url.split('?')[0].slice(5)
  const fail=(status,message)=>res.status(status).json({message})
  if(env.VERCEL_ENV!=='preview')return fail(403,'Somente homologação.')
  if(req.method!==(op==='access'?'GET':'POST')||
    (req.method==='POST'&&(req.headers.origin!=='https://'+req.headers.host||
    !req.headers['content-type']?.startsWith('application/json'))))return fail(403,'Origem inválida.')
  const data=req.body||{}
  if(!['access','login','otp','logout','trial','basic','intent','restore','challenge'].includes(op)||
     JSON.stringify(data).length>1500)return fail(400,'Pedido inválido.')
  const out={dev:false,account:null,state:'SIGNED_OUT',server_now:Date.now(),trial_end:null,lease:null}
  try{
    let account, token=req.cookies['__Host-access_token']
    if(op==='otp'||op==='login'){
      const email=String(data.email||'').trim().toLowerCase()
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return fail(400,'Confira seu e-mail.')
      if(op==='otp'){
        await call('auth/v1/otp',{email,create_user:true})
        return res.json({sent:true})
      }
      if(!/^\d{6,10}$/.test(data.code))return fail(400,'Confira o código.')
      const session=await call('auth/v1/verify',{email,token:data.code,type:'email'})
      if(!session.user?.email_confirmed_at||!session.access_token)throw Error()
      account=session.user.id
      cookies(res,session)
    }else{
      const refresh=req.cookies['__Host-refresh_token']
      if(!token&&refresh){
        const session=await call('auth/v1/token?grant_type=refresh_token',{refresh_token:refresh})
        cookies(res,session)
        token=session.access_token
      }
      if(op==='logout'){
        cookies(res,null)
        if(token)await call('auth/v1/logout?scope=local',{},token).catch(()=>{})
        return res.json(out)
      }
      if(!token)return op==='access'?res.json(out):fail(401,'Entre novamente.')
      const user=await call('auth/v1/user',null,token)
      if(!user.email_confirmed_at)return fail(401,'Confirme seu e-mail.')
      account=user.id
    }
    if(!account)throw Error()
    if(op==='intent'){
      if(!Object.hasOwn(ROUTES,data.route))return fail(400,'Plano inválido.')
      return fail(409,'Homologação sem cobranças. Nenhum pagamento foi criado.')
    }
    const d={}
    if(op==='challenge')for(const k of ['action','id','nickname','metric','first','last','goal','score']){
      if(Object.hasOwn(data,k))d[k]=data[k]
    }
    const result=await call('rest/v1/rpc/alphilla_v4',{u:account,op,d})
    if(['basic','challenge'].includes(op))return res.json(result)
    return res.json({...out,...result,account,lease:grant(account,result)})
  }catch(e){
    if(e.code===429)return fail(429,'Limite de envio. Aguarde antes de tentar novamente.')
    if(e.code===401)return fail(401,'Sessão expirada. Entre novamente.')
    return fail(400,op==='login'?'Código inválido ou expirado.':'Operação indisponível. Verifique o acesso e tente novamente.')
  }
}
