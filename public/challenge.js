import {cloud} from './access.js'
import {request} from './lease.js'
import {range} from './db.js'
import {escapeHTML,brDate,money,parseMoney} from './ui.js'
import {premium} from './access.js'

const api=(action,data={})=>request('challenge',{action,...data})
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
const format=(d,value)=>d.metric==='rides'?value+' corridas':money(value)
const label=d=>brDate(d.first)+' a '+brDate(d.last)+' · '+format(d,d.goal)
const btn=(key,title)=>`<button type="button" class="secondary" data-do="${key}">${title}</button>`
const nick='<label>Apelido visível aos participantes<input name="nickname" required maxlength="24" autocomplete="off"></label>'
const info='<p class="muted">Horário de Brasília. Resultados manuais, sem verificação das plataformas. Respeite seus limites e faça pausas. O ranking para na meta.</p>'
export async function open(root,ctx){
  root.className='stack'
  let current,score,busy=false
  function draw(html){
    root.innerHTML=info+html
  }
  async function run(fn){
    if(busy)return
    busy=true
    try {await fn()}
    catch(e){ctx.notify(e.message);if(!root.children.length)draw(btn('list','Tentar novamente'))}
    finally{busy=false}
  }
  async function list(){
    const {items}=await api('list')
    if(!premium()){
      draw('<section class="stack panel"><h2>Disponível no Premium e no teste ativo</h2>'+items.map(d=>
        '<p>'+label(d)+'</p>'+btn('withdraw-'+d.id,d.owner&&!d.closed?'Encerrar e sair':'Sair e retirar resultado')).join('')+'</section>')
      return
    }
    draw(`<section class="panel stack"><h2>Meus desafios</h2>
      ${items.map(d=>btn(d.id,label(d)+(d.closed?' · encerrado':''))).join('')||'<p>Nenhum desafio.</p>'}
      ${btn('create','Criar desafio')}${btn('invite','Usar convite')}</section>`)
  }
  function create(){
    draw(`<form class="panel stack" id="create">${nick}
      <label>Período<select name="period"><option value="day">Hoje</option><option value="week">Esta semana</option><option value="custom">Personalizado</option></select></label>
      <label>Início<input name="first" required type="date"></label><label>Fim<input name="last" required type="date"></label>
      <label>Meta<select name="metric"><option value="rides">Corridas</option><option value="revenue">Faturamento (R$)</option></select></label>
      <label>Objetivo<input required name="goal" inputmode="decimal"></label>
      <button class="primary">Criar</button>${btn('list','Voltar')}</form>`)
    const {period,first,last}=root.querySelector('form').elements
    period.onchange=()=>{
      const d=new Date(today())
      if(period.value==='week') d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7)
      first.value=d.toISOString().slice(0,10)
      if(period.value==='week') d.setUTCDate(d.getUTCDate()+6)
      last.value=d.toISOString().slice(0,10)
      first.readOnly=last.readOnly=period.value!=='custom'
    }
    period.onchange()
  }
  function show(d){
    current=d
    const heading=`<h2>${label(d)}</h2>`
    if(!d.rows){
      draw(`<form class="panel stack" id="join">${heading}${d.closed?'Encerrado':nick+'<p>Entrar divulga seu apelido. Só enviamos o resultado ao confirmar.</p><button class="primary">Entrar no desafio</button>'}${btn('list','Voltar')}</form>`)
      return
    }
    let pos=0
    draw(`<section class="panel stack">${heading}
      <h3>${d.closed?'Resultado final':'Classificação'}</h3>
      ${d.rows.map(({nickname,score},i)=>{
        if(!i||score!==d.rows[i-1].score)pos=i+1
        return `<div><strong>${score==null?'—':pos+'º'} · ${escapeHTML(nickname)}</strong><p>${score==null?'Sem envio':format(d,score)+' · '+Math.floor(100*score/d.goal)+'%'}</p></div>`
      }).join('')}
      ${d.closed?'':btn('read','Atualizar classificação')+btn('link','Convidar por link')+(d.today>=d.first?btn('previewScore','Conferir meu progresso'):'Ainda não começou.')}
      <div class="stack" id="choice"></div>
      ${d.owner&&!d.closed?btn('end','Encerrar desafio'):btn('exit','Sair e retirar meu resultado')}${btn('list','Meus desafios')}</section>`)
  }
  const link=()=>location.origin+location.pathname+'#convite='+current.id
  async function previewScore(){
    const {entries}=await range(current.first,current.today)
    const total=entries.reduce((n,r)=>n+(r.type==='ride'?(current.metric==='rides'?1:r.amount??0):0),0)
    score=Math.min(total,current.goal)
    root.querySelector('#choice').innerHTML=`<p>Publicar ${format(current,score)} para todos os participantes? Apenas o total até a meta será enviado.</p>${btn('send','Confirmar envio')}${btn('cancel','Cancelar')}`
  }
  root.onsubmit=e=>{
    e.preventDefault()
    const form=e.target, data=Object.fromEntries(new FormData(form))
    run(async()=>{
      if(form.id==='join')return show(await api('join',{id:current.id,nickname:data.nickname}))
      if(form.id==='invite'){
        const id=data.link.trim().split('#convite=').pop()
        return show(await api('preview',{id}))
      }
      const {first,last,nickname,metric,goal}=data
      show(await api('create',{first,last,nickname,metric,goal:metric==='rides'?Number(goal):parseMoney(goal)}))
    })
  }
  root.onclick=e=>{
    const a=e.target.closest('[data-do]')?.dataset.do
    if(!a)return
    if(!premium()){
      if(a.startsWith('withdraw-') && confirm('Sair do desafio e retirar seu resultado? Se você criou o desafio, ele será encerrado.'))run(async()=>{
        await api('withdraw',{id:a.slice(9)})
        await list()
      })
      return
    }
    run(async()=>{
      const id=current?.id, choice=root.querySelector('#choice')
      if(a==='list')return list()
      if(a==='create')return create()
      if(a==='invite')return draw('<form id="invite" class="panel stack"><label>Link de convite<input name="link" required></label><button class="primary">Ver desafio</button></form>')
      if(a==='link'){
        choice.innerHTML='<label>Compartilhe apenas com convidados<input readonly></label>'+(cloud?'':'<p>Convite local de homologação.</p>')
        const input=choice.querySelector('input')
        input.value=link();input.select()
        if(navigator.share)await navigator.share({title:'Desafio Alphilla',url:link()})
        else await navigator.clipboard.writeText(link())
        return
      }
      if(a==='cancel')return show(current)
      if(a==='previewScore')return previewScore()
      if(a==='send')return show(await api('update',{id,score}))
      if(a==='end'||a==='exit'){
        choice.innerHTML=btn(a==='end'?'close':'leave',a==='end'?'Confirmar encerramento':'Confirmar saída')+btn('cancel','Cancelar')
        choice.scrollIntoView({block:'nearest'})
        return
      }
      if(a==='leave'){await api('leave',{id});return list()}
      if(a==='close')return show(await api('close',{id}))
      return show(await api('read',{id:a==='read'?id:a}))
    })
  }
  const token=location.hash.match(/^#convite=([\w-]{32})$/)?.[1]
  if(token && premium()){
    history.replaceState(history.state,'',location.pathname)
    await run(async()=>show(await api('preview',{id:token})))
  }else await run(list)
}
