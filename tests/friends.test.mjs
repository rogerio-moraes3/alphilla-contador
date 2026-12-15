import {test} from 'node:test'
import assert from 'node:assert/strict'
import {api} from '../server/v5.mjs'
import {fixture} from './pages-fixture.mjs'
import {randomUUID} from 'node:crypto'

for(const metric of ['rides','delivery','revenue','saving'])test('Participação autenticada, privacidade e limite de dez · '+metric,async()=>{
 const {env,db}=fixture(),origin='https://example.invalid'
 let now=Date.UTC(2026,11,15,16)
 async function device(){
   let cookie=''
   async function call(data,expected=200,path='challenge'){
     const r=await api(new Request(origin+'/api/'+path,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(data)}),env,null,now)
     assert.equal(r.status,expected)
     if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
     return r.json()
   }
   await call({action:'list'},401)
   await call({},200,'trial')
   return call
 }
 const owner=await device(),other=await device()
 const args={action:'create',metric,goal:10,first:'2026-12-15',last:'2026-12-26',nickname:'Ana',nonce:randomUUID()}
 const {id}=await owner(args)
 assert.equal((await owner(args)).id,id)
 assert.ok(!(await other({action:'preview',id})).rows)
 await other({action:'read',id},403)
 const members=await Promise.all(Array.from({length:9},device))
 await Promise.all(members.map((call,i)=>call({action:'join',rules:1,nickname:'Pessoa '+i,id})))
 await other({action:'join',rules:1,nickname:'Extra',id},403)
 await members[0]({action:'cancel',id},403)
 await members[0]({action:'update',score:100,id},409)
 const joined=await members[0]({action:'read',id})
 assert.equal(joined.joined,now)
 assert.equal((await members[0]({action:'join',rules:1,nickname:'Outro',id})).membership,joined.membership)
 const update={action:'update',score:7,id,membership:joined.membership,revision:0}
 await members[0](update)
 await members[0](update,409)
 const board=await owner({action:'read',id})
 assert.equal(board.rows.length,10)
 assert.deepEqual(board.rows[0],{nickname:'Pessoa 0',score:7,me:0})
 await members[1]({action:'leave',id})
 await other({action:'join',rules:1,nickname:'Outra',id})
 await owner({action:'cancel',id})
 await other({action:'update',id,score:1},409)
 now+=8*86400000
 await other({action:'read',id},403)
 await other({action:'withdraw',id})
 assert.equal(db.prepare('SELECT COUNT(*) n FROM friend_scores').get().n,10)
 db.close()
})
