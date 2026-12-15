import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {fixture} from './pages-fixture.mjs'
import {friends} from '../server/friends.mjs'
import {points} from '../public/scores.js'
function room(){
 const {env,db}=fixture()
 const start=Date.UTC(2026,11,15,16,30),time={now:start}
 const args={nickname:'Ana',nonce:randomUUID(),title:'Turno A',metric:'rides',goal:3,minutes:30,capacity:2}
 const call=(user,action,data={})=>friends(env.DB,user,time.now,{action,...data},true,r=>r,error=>({error}))
 const score=(user,m,value)=>call(user,'update',{id:m.id,membership:m.membership,revision:m.revision,score:value})
 return {call,time,args,start,score,db}
}
test('Prazos livres, regras antes do início e reconfirmação do convidado',async()=>{
 const {call,time,args,start,score}=room()
 for(const minutes of [30,60,120,180,240,360,720,1440,2880,10080,21600,43200,73]){
   const c=await call('a','create',{...args,minutes,nonce:randomUUID()})
   assert.equal(c.ends-c.starts,minutes*60000)
 }
 const c=await call('a','create',{...args,starts:start+120000})
 const join={id:c.id,rules:1,nickname:'Lia'}
 const peer=await call('b','join',join)
 assert.ok((await score('b',peer,1)).error)
 const edit={...args,id:c.id,rules:1,starts:start+60000,mode:'first',metric:'profit',goal:100}
 assert.ok((await call('b','edit',edit)).error)
 const changed=await call('a','edit',edit)
 assert.equal(changed.rules,2);assert.equal(changed.count,1)
 assert.ok((await call('c','join',join)).error)
 assert.ok((await call('b','enable',join)).error)
 const confirmed=await call('b','enable',{id:c.id,rules:2})
 assert.equal(confirmed.count,2)
 assert.notEqual(confirmed.membership,peer.membership)
 assert.ok((await call('c','join',{...join,rules:2,nickname:'Carlos'})).error)
 time.now=changed.starts
 assert.ok((await call('a','edit',{...edit,rules:2,starts:time.now+60000})).error)
 assert.ok((await score('b',peer,100)).error)
 assert.equal((await score('b',confirmed,100)).closed,true)
})
test('Primeiro a atingir a meta congela o ranking e rejeita envio concorrente',async()=>{
 const {call,args,score,time}=room()
 const a=await call('a','create',{...args,mode:'first'})
 const id=a.id,b=await call('b','join',{id,rules:1,nickname:'Lia'})
 const both=await Promise.all([score('a',a,3),score('b',b,3)])
 assert.equal(both.filter(x=>x.closed).length,1)
 const x=await call('a','read',{id}),y=await call('b','read',{id})
 assert.equal(x.finished,time.now)
 assert.equal(x.rows.filter(r=>r.winner).length,1)
 assert.deepEqual(x.rows.map(r=>r.score),[3,0])
 assert.deepEqual(x.rows.map(r=>r.nickname),y.rows.map(r=>r.nickname))
 assert.ok((await score('b',b,7)).error)
})
for(const mode of ['best','first'])test('Prazo, empate, edição, atraso offline e histórico · '+mode,async()=>{
 const {call,args,score,time}=room()
 const a=await call('a','create',{...args,mode})
 const id=a.id,b=await call('b','join',{id,rules:1,nickname:'Lia'})
 const n=mode==='best'?9:2
 await score('a',a,1)
 await score('a',{...a,revision:1},n)
 await score('b',b,n)
 time.now=a.ends
 assert.ok((await score('a',{...a,revision:2},0)).error)
 const result=await call('b','read',{id})
 assert.equal(result.finished,a.ends)
 assert.deepEqual(result.rows.map(x=>x.place),[1,1])
 assert.equal(result.rows.filter(x=>x.winner).length,mode==='best'?2:0)
 await call('a','leave',{id})
 assert.deepEqual((await call('b','read',{id})).rows.map(x=>x.score),[n,n])
 assert.equal((await call('b','list')).items[0].closed,true)
})
test('Cancelamento não premia nem permite entrada',async()=>{
 const {call,args}=room()
 const {id}=await call('a','create',args)
 assert.equal((await call('a','cancel',{id})).cancelled,true)
 assert.ok((await call('b','join',{id,rules:1,nickname:'Lia'})).error)
})
test('Fonte local única, edição, exclusão e seis métricas respeitam início e aceite',()=>{
 const start=new Date(2026,11,15,12).getTime()
 const d={starts:start,joined:start+1000,ends:start+86400000*2,mode:'best',goal:2}
 const row={date:'2026-12-15',time:'12:00:02',created:start+2000,type:'ride',amount:1200}
 const entries=[row,{...row,activity:'delivery',amount:400},{...row,type:'expense',amount:300},
   {...row,date:'2026-12-16',created:start+86401000,type:'expense',amount:100},
   {...row,time:'11:00:00'},{...row,created:start},{...row,created:d.ends}]
 const calc=metric=>points({...d,metric},entries,d.ends,[{date:row.date,goalType:'rides',rides:2}])
 assert.deepEqual(['rides','delivery','revenue','profit','saving','goals'].map(calc),[1,1,1600,1200,1300,1])
 row.amount=300;assert.equal(calc('revenue'),700)
 entries.shift();assert.equal(calc('goals'),0);assert.equal(calc('rides'),0)
})
test('Migração de desafios V6.2 mantém pontuação e congela resultados antigos',()=>{
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync('server/friends.sql','utf8'))
 db.exec("INSERT INTO friend_scores VALUES ('a','x',1,'Ana','2026-12-01','2026-12-02','rides',5,4,1,1)")
 db.exec(readFileSync('server/friends-v63.sql','utf8'))
 assert.equal(db.prepare('SELECT score FROM friend_results').get().score,4)
 assert.equal(db.prepare('SELECT joined FROM friend_scores').get().joined,0)
 db.close()
})
test('Aparelho três minutos atrasado ou adiantado em desafio de um minuto',()=>{
 const t=new Date(2026,11,15,12).getTime()
 const ride={date:'2026-12-15',time:'12:00:01',created:t+1000,type:'ride'}
 for(const offset of [-187000,187000]){
   const server=t+offset
   const d={offset,joined:server,starts:server,ends:server+60000,metric:'rides'}
   assert.equal(points(d,[{...ride,created:t-1},ride,{...ride,created:t+60001}],t+70000),1)
 }
})
