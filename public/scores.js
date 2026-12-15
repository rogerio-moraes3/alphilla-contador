import {range} from './db.js'
import {request,view} from './lease.js'
import {premium} from './access.js'
export const api=(action,data={})=>request('challenge',{action,...data})
export const dayStart=date=>Date.parse(date+'T00:00:00-03:00')
export const endOf=d=>d.ends??dayStart(d.last)+86400000
export function points(d,entries,now=Date.now(),goals=[]){
  // Converte o intervalo oficial para o relógio que gravou o histórico.
  const offset=d.offset??0
  const start=Math.max(d.joined,d.starts??dayStart(d.first))-offset,end=Math.min(now+1,endOf(d)-offset)
  let sum=0
  const days=new Map()
  for(const r of entries){
    const time=Date.parse(r.date+'T'+r.time)
    if(!(time>=Math.floor(start/1000)*1000&&time<end&&r.created>=start&&r.created<end))continue
    const daily=days.get(r.date)||{rides:0,revenue:0,expense:0}
    if(r.type==='expense')daily.expense+=r.amount
    else {daily.revenue+=r.amount??0;daily.rides++}
    days.set(r.date,daily)
    if(r.type==='expense'){if(d.metric==='profit')sum-=r.amount}
    else if(d.metric==='rides'||d.metric==='delivery')sum+=Number((r.activity||'driver')===(d.metric==='rides'?'driver':'delivery'))
    else sum+=r.amount??0
  }
  if(d.metric==='goals')sum=goals.filter(g=>days.has(g.date)&&days.get(g.date)[g.goalType]>=g[g.goalType]).length
  if(d.metric==='saving')sum=[...days.values()].reduce((n,x)=>n+Math.max(0,x.revenue-x.expense),0)
  return Math.max(0,d.mode==='first'?Math.min(d.goal,sum):sum)
}
const key=account=>'alphilla.participating.'+account
export function active(account=view().account){
  try{return JSON.parse(localStorage.getItem(key(account)))||{}}catch{return {}}
}
export function remember(d,consent=false,account=view().account){
  const state=active(account)
  if(d.closed||!d.joined||d.rules!==d.accepted)delete state[d.id]
  else if(consent||state[d.id]?.membership===d.membership){
    const {id,first,last,metric,goal,revision,score,joined,membership,title,starts,ends,mode,rules,accepted,capacity}=d
    if(state[id]?.membership===membership&&state[id].revision>revision)return
    // A resposta do aceite fornece um limite conservador. Não mover o corte em cada leitura.
    const offset=(state[id]?.membership===membership?state[id].offset:null)??(d.now-Date.now())
    if(!Number.isFinite(offset))return
    state[id]={offset,id,first,last,metric,goal,revision,score,joined,membership,title,starts,ends,mode,rules,accepted,capacity}
  }else return
  if(Object.keys(state).length){
    localStorage.setItem(key(account),JSON.stringify(state))
    localStorage.setItem('alphilla.auto','1')
  }else localStorage.removeItem(key(account))
}
const date=t=>new Date(t).toISOString().slice(0,10)
export async function localScore(d){
  const low=Math.max(d.starts??dayStart(d.first),d.joined)-(d.offset||0)
  if(Date.now()<low)return 0
  const from=date(low-86400000),to=date(Math.min(Date.now(),endOf(d)-(d.offset||0))+86400000)
  const {entries,goals}=await range(from,to)
  return points(d,entries,Date.now(),goals)
}
let running,again
async function push(){
  const account=view().account
  if(!account||!premium()||!navigator.onLine)return
  const ok=()=>premium()&&view().account===account
  for(const d of Object.values(active(account))){
    const serverNow=Date.now()+(d.offset||0)
    if(serverNow>=endOf(d)){
      const final=await api('read',{id:d.id}).catch(()=>null)
      if(final?.closed){remember(final,false,account);window.dispatchEvent(new Event('challenge-end'))}
      continue
    }
    if(serverNow<d.starts)continue
    let score=await localScore(d)
    if(score===d.score||!ok())continue
    try{
      const r=await api('update',{id:d.id,score,revision:d.revision,membership:d.membership})
      remember({...d,...r},false,account)
      if(r.closed)window.dispatchEvent(new Event('challenge-end'))
    }catch{
      if(!ok()||!navigator.onLine)return
      const fresh=await api('read',{id:d.id}).catch(()=>null)
      if(!fresh)continue
      if(fresh.closed||fresh.membership!==d.membership)remember({id:d.id,closed:true},false,account)
      else if(fresh.revision!==d.revision){remember(fresh,false,account);again=true}
    }
  }
}
export function sync(){
  if(running){again=true;return running}
  running=(async()=>{do{again=false;await push()}while(again)})().finally(()=>{running=null})
  return running
}
