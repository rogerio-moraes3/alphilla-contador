import { unit,localDate, day, scanRides,goalsBefore } from './db.js'
import { money, brDate } from './ui.js'
import { premium } from './access.js'

const titles={rides:'Registros',driver:'Corridas',delivery:'Entregas',revenue:'Faturamento',profit:'Lucro registrado'}
const blank=()=>({rides:0,driver:0,delivery:0,revenue:0,profit:0})
function add(d,row){
  if(row.type==='expense'){d.profit-=row.amount;return}
  d.rides++
  const kind=row.activity||'driver'
  if(kind!=='both')d[kind]++
  d.revenue+=row.amount??0
  d.profit+=row.amount??0
}
const hit=(d,g)=>d&&d[g.goalType]>=g[g.goalType]
const ordinal=date=>Date.parse(date)/86400000
// O worker envia apenas máximos e contagens locais.
if(typeof document==='undefined')self.onmessage=async({data:today})=>{
  try{
    const days=new Map(),best={}
    await scanRides(today,row=>{
      if(!days.has(row.date))days.set(row.date,blank())
      add(days.get(row.date),row)
    })
    for(const [date,d] of days)for(const k of Object.keys(d)){
      if(d[k]>0&&(!best[k]||d[k]>best[k].value||d[k]===best[k].value&&date>best[k].date))best[k]={date,value:d[k]}
    }
    let streak=0,longest=0,last=-1,hits=0
    for(const g of await goalsBefore(today)){
      if(!hit(days.get(g.date),g))continue
      const n=ordinal(g.date)
      hits++;streak=last===n-1?streak+1:1;last=n;longest=Math.max(longest,streak)
    }
    self.postMessage({best,longest,hits,streak:last===ordinal(today)-1?streak:0})
  }catch{self.postMessage(null)}
}
let cache, date, announced={}, revision=0
function previous(today,reset) {
  if (!cache || reset || date!==today) {
    if(date!==today) announced={}
    date=today
    cache=new Promise((resolve,reject)=>{
      const worker=new Worker(import.meta.url,{type:'module'})
      const done=value=>{
        worker.terminate()
        if (value) resolve(value)
        else {cache=null;reject(Error('Falha ao consultar os recordes.'))}
      }
      worker.onmessage=e=>done(e.data)
      worker.onerror=()=>done(null)
      worker.postMessage(today)
    })
  }
  return cache
}
async function summary(reset) {
  const today=localDate()
  const [history,{entries,goal}]=await Promise.all([previous(today,reset),day(today)])
  const {best:past}=history,current=blank(),best={...past}
  for(const row of entries)add(current,row)
  const extra=+hit(current,goal),streak=history.streak+extra
  const longest=Math.max(history.longest,streak),hits=history.hits+extra
  for(const key of Object.keys(current))if(current[key]>(past[key]?.value||0))best[key]={value:current[key],date:today}
  return {today,past,current,best,goal,hits,streak,longest}
}
export async function checkRecord(notify,reset) {
  const id=++revision
  if(reset){cache=null;return}
  if(!premium())return
  const {today,best,past,current}=await summary(false)
  if(id!==revision || !premium())return
  const wins=[]
  for(const k of Object.keys(current)) {
    if(best[k]?.date===today && past[k] && !announced[k]){
      wins.push(titles[k].toLowerCase())
      announced[k]=true
    }
  }
  if (wins.length) notify('Novo recorde de '+wins.join(' e ')+'!')
}
export async function open(root,ctx){
  root.className='stack'
  root.textContent='Consultando recordes locais…'
  const {today,best,current,goal,hits,streak,longest}=await summary(true)
  if(!root.isConnected || !premium())return
  const goalHit=current[goal.goalType]>=goal[goal.goalType]
  const value=(key,n)=>key==='rides'?n+' '+unit(true):['driver','delivery'].includes(key)?String(n):money(n)
  const record=key=>best[key]?value(key,best[key].value)+' · '+brDate(best[key].date):'Sem registro'
  root.innerHTML=`<section class="stack panel"><h2>Recordes pessoais</h2>
    ${Object.keys(current).map(k=>`<div><h3>${titles[k]}</h3><strong>${record(k)}</strong><p>Hoje · ${value(k,current[k])}</p>
      <p class="muted">${!best[k]?'':best[k].value===current[k]?'Melhor marca alcançada':'Diferença de '+value(k,best[k].value-current[k])}</p></div>`).join('')}
    <p class="muted">Lucro registrado é o saldo das receitas e despesas informadas. Serviços marcados como ambas entram só em registros.</p></section>
    <section class="stack panel"><h2>Medalhas e conquistas</h2>
    <p>Metas atingidas · ${hits} dias</p><p>Sequência atual · ${streak} dias. Melhor · ${longest} dias.</p>
    <p>${[[1,'Bronze'],[5,'Prata'],[10,'Ouro']].map(([n,label])=>label+' · '+(hits>=n?'conquistada':n+' dias com meta')).join(' / ')}</p>
    <p class="muted">Totais dos lançamentos manuais. Use o celular apenas com o veículo parado.</p></section>
    <section class="stack panel"><h2>Compartilhar meu dia</h2>
    <label class="check">Incluir faturamento<input id="share-money" type="checkbox"></label>
    <canvas width="900" height="670" role="img" aria-label="Prévia do cartão" style="width:100%;border-radius:14px"></canvas>
    <p class="muted" id="preview"></p><button class="primary" id="share">Compartilhar</button>
    <button class="secondary" id="whatsapp">WhatsApp · enviar texto</button>
    <button class="secondary" id="download">Salvar imagem</button></section>`
  const canvas=root.querySelector('canvas'), g=canvas.getContext('2d')
  const send=root.querySelector('#share'), download=root.querySelector('#download')
  let image,text,version=0
  function draw(){
    const id=++version
    const include=root.querySelector('#share-money').checked
    const lines=[current.rides+' '+unit(true),goalHit?'Meta diária atingida':'Meta em andamento','Recorde · '+record('rides')]
    if(include) lines.push('Hoje · '+money(current.revenue),'Recorde · '+record('revenue'))
    lines.push('Dados manuais · sem verificação das plataformas')
    text=['Alphilla Contador · '+brDate(today),...lines].join('\n')
    root.querySelector('#preview').textContent=text
    g.fillStyle='#121212';g.fillRect(0,0,900,670)
    const line=(s,y,size,color)=>{g.fillStyle=color;g.font='bold '+size+'px system-ui';g.fillText(s,48,y,805)}
    line('ALPHILLA CONTADOR     /     '+brDate(today),75,32,'#a3e635')
    lines.forEach((s,i)=>line(s,i===lines.length-1?615:200+i*81,i===0?76:i===lines.length-1?28:36,i===1?'#a3e635':'#fff'))
    send.disabled=download.disabled=true
    canvas.toBlob(blob=>{
      if(id!==version || !blob)return
      image=new File([blob],'alphilla-'+today+'.png',{type:'image/png'})
      send.disabled=download.disabled=false
    })
  }
  root.querySelector('#share-money').onchange=draw
  download.onclick=()=>{
    if(!premium())return
    const a=document.createElement('a')
    a.href=URL.createObjectURL(image);a.download=image.name;a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
  root.querySelector('#whatsapp').onclick=()=>{
    if(premium() && navigator.onLine)window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener,noreferrer')
    else ctx.notify('Use Salvar imagem para enviar depois.')
  }
  send.onclick=async()=>{
    if(!premium())return
    try{
      if(navigator.share) await navigator.share(navigator.canShare?.({files:[image]})?{files:[image]}:{text})
      else {await navigator.clipboard.writeText(text);ctx.notify('Resumo copiado. Cole no aplicativo desejado.')}
    }catch(e){if(e.name!=='AbortError')ctx.notify('Use Salvar imagem para enviar o cartão.')}
  }
  draw()
}
