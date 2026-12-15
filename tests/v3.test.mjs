import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac,randomBytes} from 'node:crypto'
import {commercial} from '../server/commercial.mjs'
import {verifyDelivery,checkoutConfig} from '../server/cakto.mjs'

test('Assinatura Cakto sobre bytes originais, repetição, validade e configuração bloqueada',()=>{
  const secret=randomBytes(32).toString('hex')
  const raw=Buffer.from(JSON.stringify({secret,event:'purchase_approved',data:{id:'synthetic'}}))
  const ts='1797250000',now=Number(ts)*1000
  const headers={'x-cakto-timestamp':ts,'x-cakto-signature':'v1='+createHmac('sha256',secret).update(ts+'.').update(raw).digest('hex')}
  const ok=verifyDelivery(raw,headers,secret,now)
  assert.equal(ok.orderId,'synthetic')
  assert.deepEqual(ok,verifyDelivery(raw,headers,secret,now))
  for(const check of [()=>verifyDelivery(Buffer.concat([raw,Buffer.from(' ')]),headers,secret,now),
    ()=>verifyDelivery(raw,headers,secret,now+301000),()=>verifyDelivery(raw,headers,'invalid',now)])assert.throws(check)
  assert.equal(checkoutConfig({}).missing.length,13)
  assert.equal(checkoutConfig({}).enabled,false)
})

test('Desafios exigem autorização, limitam progresso, restringem acesso e encerram na data',t=>{
  let now=Date.parse('2026-12-14T18:00:00Z')
  const s=commercial({clock:()=>now})
  t.after(()=>s.close())
  const a=s.login('ana'),b=s.login('bia'),c=s.login('caio')
  const call=(token,action,data={})=>s.challenge(token,{action,...data})
  const form={nickname:'Ana',first:'2026-12-14',last:'2026-12-15',metric:'revenue',goal:5000}
  assert.throws(()=>call(a,'create',form))
  s.activate(a);s.activate(b);s.activate(c)
  assert.throws(()=>call(a,'create',{...form,last:'2026-12-13'}))
  const {id}=call(a,'create',form)
  assert.equal(call(b,'preview',{id}).rows,undefined)
  assert.throws(()=>call(c,'read',{id}))
  assert.throws(()=>call(b,'join',{id,nickname:'<script>'}))
  call(b,'join',{id,nickname:'Bia'})
  assert.throws(()=>call(b,'join',{id,nickname:'Bia2'}))
  assert.throws(()=>call(b,'close',{id}))
  assert.throws(()=>call(b,'update',{id,score:5500}))
  assert.equal(call(b,'update',{id,score:4200}).rows[0].nickname,'Bia')
  call(b,'leave',{id})
  assert.equal(call(a,'read',{id}).rows.length,1)
  now+=2*86400000
  assert.equal(call(a,'read',{id}).closed,true)
  assert.throws(()=>call(a,'update',{id,score:10}))
})

test('Pedido reconfirmado por interface de teste, titular, preço e estorno',async()=>{
  const {inspectOrder}=await import('../server/cakto.mjs')
  const env={CAKTO_MERCHANT_ID:'loja',CAKTO_BASIC_TO_PREMIUM_PRODUCT_ID:'p',CAKTO_BASIC_TO_PREMIUM_OFFER_ID:'o'}
  const intent={route:'BASIC_TO_PREMIUM',account:'ana',reference:'ref',created:1,expires:10000,base_ref:'base'}
  const order={id:'ord',currency:'BRL',type:'unique',product:{id:'p'},offer_type:'main',discount:'0.00',baseAmount:'20.00',amount:'20.00',
    paidAt:new Date(5000).toISOString(),status:'paid'}
  const proof={orderId:'ord',merchant:'loja',offer:'o',account:'ana',reference:'ref',activeBasic:'base'}
  const inspect=async()=> (await inspectOrder({orderId:'ord'},intent,{env,token:'ficticio',
    resolveBinding:async()=>proof,transport:async()=>({ok:true,json:async()=>order})})).state
  assert.equal(await inspect(),'approved')
  proof.activeBasic=null
  assert.equal(await inspect(),'review')
  order.status='refunded'
  assert.equal(await inspect(),'refunded')
  proof.account='bia'
  assert.equal(await inspect(),'review')
  proof.account='ana';order.baseAmount='19.90'
  assert.equal(await inspect(),'review')
})
