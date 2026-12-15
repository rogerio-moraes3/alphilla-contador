import assert from 'node:assert/strict'
import { generateKeyPairSync,verify } from 'node:crypto'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import handler from '../api/[path].mjs'
import {build} from '../tools/preview.mjs'
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'})
const env=Object.assign(process.env,{VERCEL_ENV:'preview',SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fake-public',
 SUPABASE_SECRET_KEY:'server-only-fixture',SIGNING_PEM:privateKey.export({format:'pem',type:'pkcs8'})})
const folder=mkdtempSync(join(tmpdir(),'alphilla-test-'))
build(folder,env)
const html=readFileSync(join(folder,'index.html'),'utf8')
assert.ok(html.includes('alphilla-preview')&&!html.includes('PRIVATE KEY')&&!html.includes(env.SUPABASE_SECRET_KEY))
assert.throws(()=>build(folder,{...env,VERCEL_ENV:'production'}))
const user={id:'fixture-user',email_confirmed_at:'2026-01-01'}
let checked=false
global.fetch=async(url,{body,headers})=>{
  assert.ok(url.startsWith(env.SUPABASE_URL))
  const data=JSON.parse(body||'{}')
  if(url.endsWith('/verify')&&data.token!=='123456')return new Response('{}',{status:403})
  if(url.includes('/rpc/')){
    assert.equal(headers.apikey,env.SUPABASE_SECRET_KEY)
    assert.equal(data.u,user.id)
    checked=true
    return Response.json({server_now:100,trial_end:604800100,state:'FREE_TRIAL_ACTIVE'})
  }
  if(url.endsWith('/user'))return Response.json(user)
  return Response.json({access_token:'session',refresh_token:'refresh',expires_in:300,user})
}
async function call(op,body={},origin='https://local.invalid'){
 const res={status(n){this.code=n;return this},setHeader(k,v){this[k]=v},json(p){this.data=p}}
 await handler({url:'/api/'+op,method:'POST',body,cookies:{'__Host-access_token':'session'},
 headers:{host:'local.invalid',origin,'content-type':'application/json'}},res)
 return res
}
assert.equal((await call('otp',{email:'a@example.invalid'})).data.sent,true)
assert.equal((await call('login',{email:'a@example.invalid',code:'999999'})).code,400)
const login=await call('login',{email:'a@example.invalid',code:'123456'})
assert.ok(login['Set-Cookie'].every(c=>c.includes('HttpOnly')&&c.includes('Secure')))
const {lease,account}=login.data
const [a,b,s]=lease.split('.')
assert.equal(account,user.id)
assert.ok(verify('sha256',Buffer.from(a+'.'+b),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(s,'base64url')))
assert.equal((await call('restore',{account:'other'})).data.account,user.id)
assert.equal((await call('trial',{},'https://other.invalid')).code,403)
assert.equal((await call('intent',{route:'PREMIUM_DIRECT'})).code,409)
assert.equal((await call('simulate')).code,400)
assert.ok(checked)
console.log('OK preview, OTP simulado, cookies, identidade, ES256, origem e cobrança bloqueada')
