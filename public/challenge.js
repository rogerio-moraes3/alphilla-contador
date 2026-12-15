import {cloud} from './access.js'
import {request,view} from './lease.js'
import {range} from './db.js'
import {escapeHTML,brDate,money,parseMoney} from './ui.js'
import {premium} from './access.js'

const api=(action,data={})=>request('challenge',{action,...data})
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
const labels={rides:'Corridas',delivery:'Entregas',revenue:'Faturamento',saving:'Economia (saldo positivo)'}
const count=k=>k==='rides'||k==='delivery'
const format=(d,value)=>count(d.metric)?value+' '+labels[d.metric].toLowerCase():money(value)
const label=d=>escapeHTML(labels[d.metric]+' · '+brDate(d.first)+' a '+brDate(d.last)+' · '+format(d,d.goal))
const btn=(key,title)=>`<button type="button" class="secondary" data-do="${escapeHTML(key)}">${title}</button>`
const nick='<label>Apelido visível aos participantes<input name="nickname" required maxlength="24" autocomplete="off"></label>'
const info='<p class="muted">Até 10 participantes. Horário de Brasília. Resultados manuais, sem verificação das plataformas. Respeite seus limites e faça pausas. O ranking para na meta.</p>'
let reconnect
const games=()=>'<section class="panel stack"><h2>Jogos de cálculo</h2><p>Somente com o veículo parado. Dados fictícios, sem limite de tempo.</p>'+btn('game-money','Qual é o saldo?')+btn('game-goal','Quanto falta para a meta?')+'</section>'
export async function open(root,ctx){
  root.className='stack'
  let current,score,busy=false
  const account=view().account
  const key='alphilla.challenge.'+account
  const load=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
  const store=state=>localStorage.setItem(key,JSON.stringify(state))
  const check=()=>{if(!account||account!==view().account||!premium())throw Error('Confira a licença neste aparelho.')}
  async function sync(){
    check()
    for(const [id,score] of Object.entries(load().queue||{})){
      try{await api('update',{id,score})}catch{continue}
      const state=load()
      if(state.queue?.[id]===score){delete state.queue[id];store(state)}
    }
  }
  function forget(id){
    const state=load()
    if(state.queue)delete state.queue[id]
    state.items=state.items?.filter(x=>x.id!==id)
    store(state)
  }
  window.removeEventListener('online',reconnect)
  reconnect=()=>{if(root.isConnected&&premium())run(async()=>{await sync();if(current&&root.querySelector('#choice'))show(await api('read',{id:current.id}))})}
  window.addEventListener('online',reconnect)
  function draw(html){
    root.innerHTML=info+html
  }
  async function run(fn){
    if(busy)return
    busy=true
    try {await fn()}
    catch(e){ctx.notify(e.message);if(!root.children.length)draw(btn('list','Tentar novamente')+(premium()?games():''))}
    finally{busy=false}
  }
  async function list(){
    current=null
    const offline=!navigator.onLine
    if(!offline&&premium())await sync()
    const {items=[]}=offline?load():await api('list')
    if(!offline&&account)store({...load(),items})
    if(!premium()){
      draw('<section class="stack panel"><h2>Disponível no Premium e no teste ativo</h2>'+items.map(d=>
        '<p>'+label(d)+'</p>'+btn('withdraw-'+d.id,d.owner&&!d.closed?'Encerrar e sair':'Sair e retirar resultado')).join('')+'</section>')
      return
    }
    draw(`<section class="panel stack"><h2>Meus desafios</h2>
      ${offline?'<p>Offline · última consulta. Conecte-se para atualizar a classificação.</p>':''}
      ${Object.keys(load().queue||{}).length?'<p>Envios pendentes. Reconecte e abra Desafios para sincronizar.</p>'+btn('discard','Cancelar envios pendentes'):''}
      ${items.map(d=>btn(d.id,label(d)+(d.closed?' · encerrado':''))).join('')||'<p>Nenhum desafio.</p>'}
      ${btn('create','Criar desafio')}${btn('invite','Usar convite')}</section>`+games())
  }
  let mode,round,hits,answer
  function play(){
    const cash=mode==='game-money', goal=10+Math.floor(Math.random()*30)
    answer=2+Math.floor(Math.random()*(goal-2))
    const display=n=>cash?money(n*100):n
    const question=cash?'Receita de '+display(goal)+' e despesa de '+display(goal-answer)+'. Qual é o saldo?':
      'Meta de '+goal+' corridas. Já fez '+(goal-answer)+'. Quantas faltam?'
    const start=answer-Math.floor(Math.random()*3)
    draw('<section class="panel stack"><h2>Rodada '+(++round)+' de 3</h2><p>'+question+'</p>'+
      [start,start+1,start+2].map(n=>btn('answer-'+n,display(n))).join('')+btn('list','Sair do jogo')+'</section>')
  }
  function create(){
    draw(`<form class="panel stack" id="create"><input type="hidden" name="nonce" value="${crypto.randomUUID()}">${nick}
      <label>Período<select name="period"><option value="day">Hoje</option><option value="week">Esta semana</option><option value="custom">Personalizado</option></select></label>
      <label>Início<input name="first" required type="date"></label><label>Fim<input name="last" required type="date"></label>
      <label>Meta<select name="metric"><option value="rides">Corridas</option><option value="delivery">Entregas</option><option value="revenue">Faturamento (R$)</option><option value="saving">Economia · saldo positivo (R$)</option></select></label>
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
    if(d.rows&&account){
      const {rows,...info}=d,state=load()
      state.items=[info,...(state.items||[]).filter(x=>x.id!==d.id)]
      store(state)
    }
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
    check()
    const {entries}=await range(current.first,current.last<today()?current.last:today())
    const total=entries.reduce((n,r)=>{
      if(r.type==='expense')return current.metric==='saving'?n-r.amount:n
      if(count(current.metric))return n+Number((r.activity||'driver')===(current.metric==='rides'?'driver':'delivery'))
      return n+(r.amount??0)
    },0)
    score=Math.max(0,Math.min(total,current.goal))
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
      show(await api('create',{nonce:data.nonce,first,last,nickname,metric,goal:count(metric)?Number(goal):parseMoney(goal)}))
    })
  }
  root.onclick=e=>{
    const a=e.target.closest('[data-do]')?.dataset.do
    if(!a)return
    if(!premium()){
      if(a.startsWith('withdraw-') && confirm('Sair do desafio e retirar seu resultado? Se você criou o desafio, ele será encerrado.'))run(async()=>{
        await api('withdraw',{id:a.slice(9)});forget(a.slice(9))
        await list()
      })
      return
    }
    run(async()=>{
      const id=current?.id, choice=root.querySelector('#choice')
      if(a.startsWith('game-')){mode=a;round=hits=0;return play()}
      if(a==='next')return play()
      if(a.startsWith('answer-')){
        const ok=Number(a.slice(7))===answer
        if(ok)hits++
        return draw('<section class="panel stack"><h2>'+(ok?'Acertou!':'Resposta correta · '+(mode==='game-money'?money(answer*100):answer))+'</h2><p>Acertos · '+hits+' de '+round+'</p>'+
          (round===3?btn(mode,'Jogar novamente'):btn('next','Próxima rodada'))+btn('list','Voltar')+'</section>')
      }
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
      if(a==='cancel')return current.rows?show(current):list()
      if(a==='previewScore')return previewScore()
      if(a==='discard'){store({...load(),queue:{}});return list()}
      if(a==='send'){
        check()
        if(!navigator.onLine){
          store({...load(),queue:{...load().queue,[id]:score}})
          return list()
        }
        const d=await api('update',{id,score})
        forget(id);return show(d)
      }
      if(a==='end'||a==='exit'){
        choice.innerHTML=btn(a==='end'?'close':'leave',a==='end'?'Confirmar encerramento':'Confirmar saída')+btn('cancel','Cancelar')
        choice.scrollIntoView({block:'nearest'})
        return
      }
      if(a==='leave'){await api('leave',{id});forget(id);return list()}
      if(a==='close')return show(await api('close',{id}))
      if(!navigator.onLine){
        const d=load().items?.find(x=>x.id===(a==='read'?id:a))
        if(!d||d.closed||d.last<today()||d.first>today())throw Error('Conecte-se para consultar a classificação.')
        current=d
        draw('<h2>'+label(d)+'</h2><p>Offline · progresso local. Ao confirmar, o total ficará salvo até a sincronização.</p><div class="stack" id="choice"></div>'+btn('list','Voltar'))
        return previewScore()
      }
      return show(await api('read',{id:a==='read'?id:a}))
    })
  }
  const token=location.hash.match(/^#convite=([\w-]{32})$/)?.[1]
  if(token && premium()&&navigator.onLine){
    await run(async()=>{show(await api('preview',{id:token}));history.replaceState(history.state,'',location.pathname)})
  }else await run(list)
}
