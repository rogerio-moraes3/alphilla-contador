import {view} from './lease.js'
import {api,sync,active,remember,localScore} from './scores.js'
import {escapeHTML,brDate,money,parseMoney} from './ui.js'
import {premium} from './access.js'



const labels={rides:'Corridas',delivery:'Entregas',revenue:'Faturamento',saving:'Economia',profit:'Lucro registrado',goals:'Metas diárias atingidas'}
const count=k=>k==='rides'||k==='delivery'||k==='goals'
const format=(d,value)=>count(d.metric)?value+' '+(value===1?({rides:'corrida',delivery:'entrega',goals:'meta diária atingida'})[d.metric]:labels[d.metric].toLowerCase()):money(value)
const stamp=t=>new Date(t-10800000).toISOString().slice(0,16)
const when=t=>brDate(stamp(t).slice(0,10))+' '+stamp(t).slice(11)
const label=d=>escapeHTML(labels[d.metric]+' · '+when(d.starts)+' a '+when(d.ends)+' · '+format(d,d.goal))
const span=n=>n%1440===0?n/1440+(n===1440?' dia':' dias'):n%60===0?n/60+' h':n+' min'
const policy=m=>m==='first'?'Primeiro total válido recebido pelo servidor que atingir a meta vence. Sem meta atingida, não há vencedor.':'Maior resultado positivo no fim vence, mesmo acima da meta. Empates dividem a posição.'
const explain=m=>({profit:'Saldo positivo de todas as receitas menos despesas do período.',saving:'Soma dos saldos positivos de cada dia.',goals:'Uma meta diária por data, considerando apenas os lançamentos elegíveis.',revenue:'Soma das receitas informadas.'})[m]||'Só conta a atividade indicada. Registros mistos sem tipo definido ficam de fora.'
const btn=(key,title)=>`<button type="button" class="secondary" data-do="${escapeHTML(key)}">${title}</button>`
const nick='<label>Apelido visível aos participantes<input name="nickname" required maxlength="24" autocomplete="off"></label>'
const info='<p class="muted">Até 10 participantes. Horário de Brasília. Resultados manuais, sem verificação das plataformas. Respeite seus limites e faça pausas. Só use com o veículo parado. Não aumente a velocidade ou a jornada.</p>'
const title=d=>d.title||'Desafio de '+labels[d.metric].toLowerCase()
const rules='Vale a partir do aceite e do início, até o horário final de Brasília. Só contam totais sincronizados até o fim. Empate divide a posição. Sair retira o resultado. O organizador pode cancelar sem vencedor.'
const disclosure='Os participantes verão seu apelido e o total automático, inclusive acima da meta no modo de melhor desempenho. Em metas financeiras isso inclui o valor em reais. Nenhum lançamento individual é enviado.'
const permit='<label class="check"><input type="checkbox" name="agree" required> Autorizo compartilhar o total deste desafio.</label>'
const invitation=d=>location.origin+location.pathname+'?convite='+d.id
function message(d){
  const duration=span(Math.ceil((d.ends-d.starts)/60000))
  return [d.organizer+' convidou você para '+title(d)+' no Alphilla Contador!',
    'Tipo · '+labels[d.metric],'Meta · '+format(d,d.goal),
    'Duração · '+duration+' · '+when(d.starts)+' a '+when(d.ends)+' (Brasília)',
    policy(d.mode),'Até '+d.capacity+' participantes, incluindo o organizador. Abra com o veículo parado.',invitation(d)].join('\n')
}
const pending='alphilla.invite'
const invalid=d=>d.cancelled?'Desafio cancelado.':d.closed?'Desafio encerrado.':d.count>=d.capacity&&!d.rows&&!d.participating?'Desafio lotado.':''
let popup
export async function invite(id,ctx){
  if(popup?.open){
    if(popup.dataset.id===id)return
    popup.close()
  }
  popup?.remove()
  const dlg=popup=document.createElement('dialog')
  dlg.dataset.id=id
  dlg.id='invitation'
  document.body.append(dlg)
  const valid=/^[\w-]{32}$/.test(id)
  const clear=()=>{try{
    localStorage.removeItem(pending)
    localStorage.setItem('alphilla.received',id)
    document.querySelector('link[rel=manifest]').href='./manifest.webmanifest'
  }catch{}}
  const draw=s=>{dlg.innerHTML='<div class="stack"><h2>VOCÊ FOI DESAFIADO!</h2>'+s+'<p role="status"></p>'+btn('decline','RECUSAR CONVITE')+'</div>'}
  const portable=valid?'<details><summary>Instalar ou abrir em outro navegador</summary><p>No iPhone ou no navegador do WhatsApp, copie o convite antes de trocar de aplicativo. Abra pelo ícone e cole em Jogos e desafios → Usar convite antes de aceitar.</p><input readonly value="'+escapeHTML(invitation({id}))+'">'+btn('copy','Copiar convite')+'</details>':''
  const status=s=>{const line=dlg.querySelector('[role=status]');line.textContent=s;line.scrollIntoView({block:'nearest'})}
  let rev=0,busy=false,version
  const done=d=>{
    remember(d,true)
    clear();dlg.close()
    ctx.enter(d)
  }
  async function load(){
    if(!dlg.open||busy||dlg.querySelector('#join')&&premium())return
    const turn=++rev
    if(!valid){clear();return draw('<p>Convite inválido.</p>')}
    draw('<p>Conferindo o convite…</p>'+portable)
    if(!view().account||!navigator.onLine)return draw('<p>Convite guardado. Conecte-se e confira seu acesso.</p>'+portable+btn('account','Acesso e planos')+btn('retry','Tentar novamente'))
    try{
      const d=await api('preview',{id})
      if(!dlg.open||turn!==rev)return
      version=d.rules
      const error=invalid(d)
      const details=`<h3>${escapeHTML(title(d))}</h3><p>Organizador · ${escapeHTML(d.organizer||'Indisponível')}</p>
        <p>${label(d)}</p><p>Confirmados · ${d.count} de ${d.capacity}</p><p class="muted">${policy(d.mode)} ${explain(d.metric)} ${rules}</p>`
      if(error){clear();return draw(details+'<strong>'+error+'</strong>')}
      if(!premium())return draw(details+portable+'<p>Ative o Premium ou o teste para participar.</p>'+btn('account','Acesso e planos'))
      if(d.rows){draw(details+'<p>Você já participa.</p>'+btn('view','Abrir desafio'));return}
      draw(details+'<p>'+disclosure+'</p>'+portable+'<form class="stack" id="join">'+nick+permit+'<button class="primary">ACEITAR DESAFIO</button></form>')
    }catch(e){if(turn===rev&&dlg.open)draw('<p>'+escapeHTML(e.message)+'</p>'+portable+btn('retry','Tentar novamente'))}
  }
  dlg.onclick=async e=>{
    const a=e.target.closest('[data-do]')?.dataset.do
    if(!a||busy)return
    if(a==='decline'){clear();dlg.close();return}
    if(a==='account'){dlg.close();ctx.account();return}
    if(a==='retry')return load()
    try{
      if(a==='copy'){dlg.querySelector('input[readonly]').select();await navigator.clipboard.writeText(invitation({id}));status('Convite copiado.')}
      if(a==='view'){const d=await api('read',{id});if(dlg.open){clear();dlg.close();ctx.enter(d)}}
    }catch(e){status(e.message)}
  }
  dlg.onsubmit=async e=>{
    e.preventDefault()
    if(busy)return
    busy=true
    const form=e.target
    form.querySelector('button').disabled=true
    try{done(await api('join',{id,rules:version,nickname:form.elements.nickname.value}))}
    catch(err){status(err.message);form.querySelector('button').disabled=false}
    finally{busy=false}
  }
  dlg.oncancel=e=>{if(busy)e.preventDefault()}
  dlg.onclose=()=>{
    dlg.remove()
    window.removeEventListener('accesschange',load)
    window.removeEventListener('online',load)
  }
  window.addEventListener('accesschange',load)
  window.addEventListener('online',load)
  dlg.showModal()
  await load()
}

let reconnect
const games=()=>'<section class="panel stack"><h2>Jogos de cálculo</h2><p>Somente com o veículo parado. Dados fictícios, sem limite de tempo.</p>'+btn('game-money','Qual é o saldo?')+btn('game-goal','Quanto falta para a meta?')+'</section>'
export async function open(root,ctx,initial){
  root.className='stack'
  let current,busy=false
  const account=view().account
  const forget=id=>remember({id,closed:true},false,account)
  window.removeEventListener('online',reconnect)
  reconnect=async()=>{
    if(!root.isConnected||!premium())return
    const offline=root.querySelector('#offline-score')
    try{
      if(offline&&current){
        await sync()
        const next=await api('read',{id:current.id})
        if(offline.isConnected&&!busy)show(next)
      }else if(root.querySelector('#board'))await refresh()
      else if(root.querySelector('#mine'))await list(root.querySelector('#mine'))
    }catch(e){if(root.isConnected)ctx.notify(e.message)}
  }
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
  async function list(previous){
    if(!previous)current=null
    const offline=!navigator.onLine
    if(!offline&&premium())await sync()
    const {items=[]}=offline?{items:Object.values(active(account))}:await api('list')
    if(previous&&(!previous.isConnected||busy))return
    if(!offline)for(const d of items)remember(d,false,account)
    if(!premium()){
      draw('<section class="stack panel"><h2>Disponível no Premium e no teste ativo</h2>'+items.map(d=>
        '<p>'+label(d)+'</p>'+btn('withdraw-'+d.id,d.owner&&!d.closed?'Encerrar e sair':'Sair e retirar resultado')).join('')+'</section>')
      return
    }
    draw(`<section class="panel stack"><h2 id="mine">Meus desafios</h2>
      ${offline?'<p>Offline · última consulta. Conecte-se para atualizar a classificação.</p>':''}
      ${items.filter(d=>!d.closed).map(d=>btn(d.id,escapeHTML(title(d))+' · '+label(d)+(d.accepted!==d.rules?' · confirmar regras':''))).join('')||'<p>Nenhum desafio.</p>'}
      ${items.some(d=>d.closed)?'<h3>Histórico de desafios</h3>'+items.filter(d=>d.closed).map(d=>btn(d.id,escapeHTML(title(d))+' · '+label(d)+(d.cancelled?' · cancelado':' · resultado final'))).join(''):''}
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
  function create(d){
    clearTimeout(refreshTimer)
    const times=[30,60,120,180,240,360,720,1440,2880,10080,21600,43200]
    const duration=d?Math.ceil((d.ends-d.starts)/60000):1440
    draw(`<form class="panel stack" id="create"><input type="hidden" name="nonce" value="${crypto.randomUUID()}">${d?'':nick}
      <label>Nome do desafio<input name="title" maxlength="48" placeholder="Opcional"></label>
      <label>Início em Brasília · vazio para agora<input type="datetime-local" name="start" ${d?'required':''}></label>
      <label>Duração<select name="duration">${times.map(n=>'<option value="'+n+'">'+span(n)+'</option>').join('')}<option value="custom">Personalizada</option></select></label>
      <div class="stack" id="custom"><label>Quantidade<input name="quantity" type="number" min="1" step="1" value="${duration}"></label>
      <label>Unidade<select name="unit"><option value="1">Minutos</option><option value="60">Horas</option><option value="1440">Dias</option></select></label></div>
      <label>Modalidade<select name="mode"><option value="best">Melhor desempenho até o fim</option><option value="first">Primeiro a atingir a meta</option></select></label>
      <label>Limite incluindo você<input name="capacity" type="number" required min="2" max="10" value="${d?.capacity||10}"></label>
      <label>Meta<select name="metric">${Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
      <label>Objetivo · quantidade ou R$<input required name="goal" inputmode="decimal"></label>
      <p id="explain"></p><p>${rules} ${disclosure}</p>
      <strong>Use apenas com o veículo parado. Prefira metas financeiras e respeite suas pausas. Nunca acelere para competir.</strong>
      ${d?'<p>Os convidados precisarão confirmar as novas regras.</p>':''}${permit}
      <button class="primary">${d?'Salvar regras':'Criar'}</button>${btn('list','Voltar')}</form>`)
    const form=root.querySelector('form'),f=form.elements
    form.dataset.edit=d?'yes':''
    f.duration.value=times.includes(duration)?String(duration):'custom'
    if(d){
      f.namedItem('title').value=d.title
      f.start.value=stamp(d.starts)
      f.mode.value=d.mode
      f.metric.value=d.metric
      f.goal.value=count(d.metric)?d.goal:(d.goal/100).toFixed(2).replace('.',',')
    }
    form.onchange=()=>{
      root.querySelector('#custom').hidden=f.quantity.disabled=f.duration.value!=='custom'
      f.quantity.required=!f.quantity.disabled
      root.querySelector('#explain').textContent=explain(f.metric.value)+' '+policy(f.mode.value)
    }
    form.onchange()
  }
  let ticker
  function countdown(d){
    clearInterval(ticker)
    const anchor=performance.now()
    function tick(){
      const el=root.querySelector('#countdown')
      if(!el||d!==current||!root.isConnected){clearInterval(ticker);return}
      const now=d.now+performance.now()-anchor
      const future=now<d.starts
      const left=Math.ceil(((future?d.starts:d.ends)-now)/1000)
      if(left<=0){
        el.textContent='Prazo encerrado. Conferindo o resultado no servidor…'
        clearInterval(ticker)
        refresh()
        return
      }
      if(!future)root.querySelector('[data-do=edit]')?.remove()
      el.textContent=(future?'Começa em ':'Termina em ')+(left>=86400?Math.floor(left/86400)+'d ':'')+
        [Math.floor(left/3600)%24,Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':')
    }
    ticker=setInterval(tick,1000)
    tick()
  }
  let refreshTimer
  function show(d,accepted=false){
    clearTimeout(refreshTimer)
    if(!root.isConnected)return
    current=d
    remember(d,accepted,account)
    const me=d.rows.find(x=>x.me),value=me?.score||0
    const position=n=>1+d.rows.filter(x=>(x.score||0)>n).length
    const pos=position(value)
    const enabled=active(account)[d.id]?.membership===d.membership&&!!d.joined
    if(!d.closed&&d.accepted!==d.rules){
      draw(`<section class="stack panel"><h2>Regras alteradas</h2><p>${escapeHTML(title(d))} · ${label(d)} · Até ${d.capacity} participantes</p>
        <p>${policy(d.mode)} ${rules} ${explain(d.metric)} ${disclosure}</p>
        ${btn('enable','Aceitar novas regras e autorizar envio')}${btn('leave','Recusar e sair')}</section>`)
      return
    }
    if(d.closed&&!current.cancelled&&d.finished>0&&d.finished>=Date.now()-60000)ctx.notify('Desafio encerrado. Resultado disponível.')
    const winners=d.rows.filter(x=>x.winner).map(x=>escapeHTML(x.nickname))
    const heading=d.cancelled?'Desafio cancelado':d.closed?'Resultado final':'Classificação'
    draw(`<section class="panel stack" id="board"><h2>${escapeHTML(title(d))}</h2>
      <p>Organizador · ${escapeHTML(d.organizer||'Indisponível')} · ${d.count}/${d.capacity} confirmados</p>
      <p>${label(d)}</p>
      ${d.cancelled?'<p>Cancelado sem vencedor.</p>':`
      ${d.closed?'<p>'+(d.finished>0?'Fim · '+when(d.finished)+' · ':'')+(winners.length?'Vitória · '+winners.join(', '):'Sem vencedor')+'</p>':'<strong id="countdown"></strong>'}
      ${me?`
      <strong>Você · ${pos}º · ${format(d,value)}</strong><progress value="${value}" max="${d.goal}"></progress>
      <p>${value>=d.goal?'🏅 Meta conquistada':'Faltam '+format(d,d.goal-value)}</p>`:'<p>Sem resultado individual confirmado.</p>'}
      <h3>${heading}</h3>
      ${d.rows.map(({nickname,score,me})=>{
        const place=position(score||0)
        const medal=d.closed&&score>0?['🥇','🥈','🥉'][place-1]||'':''
        return '<div><b>'+medal+place+'º · '+escapeHTML(nickname)+(me?' (você)':'')+'</b> · '+format(d,score||0)+'</div>'
      }).join('')}`}
      <p class="muted">${policy(d.mode)} ${explain(d.metric)} ${rules}</p>
      ${d.closed?(me&&!d.cancelled?btn('result','Compartilhar meu resultado'):''):(enabled?'<p>Sincronização automática ativa neste aparelho.</p>':'<p>'+disclosure+'</p>'+btn('enable','Autorizar resultados automáticos'))+
        btn('read','Atualizar classificação')+btn('link','Convidar por link')}
      <div class="stack" id="choice"></div>
      ${d.owner&&!d.closed?(d.now<d.starts?btn('edit','Editar regras'):'')+btn('cancelRoom','Cancelar desafio'):btn('exit',d.closed?'Ocultar do meu histórico':'Sair e retirar meu resultado')}
      ${btn('list','Meus desafios')}</section>`)
    if(!d.closed){countdown(d);refreshTimer=setTimeout(refresh,12000)}
  }
  async function refresh(){
    const d=current
    if(!root.isConnected||!root.querySelector('#board')||!d||d.closed)return
    clearTimeout(refreshTimer)
    if(!busy&&!document.hidden&&navigator.onLine&&premium()&&!root.querySelector('#choice').children.length){
      try{
        await sync()
        const next=await api('read',{id:d.id})
        if(root.isConnected&&!busy&&current===d&&root.querySelector('#board')&&!root.querySelector('#choice').children.length)return show(next)
      }catch{}
    }
    refreshTimer=setTimeout(refresh,12000)
  }
  function accept(d){
    ctx.notify('Participação confirmada.')
    show(d)
  }
  root.onsubmit=e=>{
    e.preventDefault()
    const form=e.target, data=Object.fromEntries(new FormData(form))
    run(async()=>{
      if(form.id==='invite'){
        const id=data.link.trim().match(/(?:^|[?#])convite=([\w-]{32})$/)?.[1]||data.link.trim()
        if(/^[\w-]{32}$/.test(id))localStorage.setItem(pending,id)
        return invite(id,{enter:accept,account:ctx.account})
      }
      const {nickname,metric,goal,title,mode}=data
      const starts=data.start?Date.parse(data.start+':00-03:00'):null
      const minutes=data.duration==='custom'?Number(data.quantity)*Number(data.unit):Number(data.duration)
      const edit=form.dataset.edit
      show(await api(edit?'edit':'create',{...(edit?{id:current.id,rules:current.rules}:{nonce:data.nonce}),starts,minutes,mode,capacity:Number(data.capacity),nickname,title,metric,goal:count(metric)?Number(goal):parseMoney(goal)}),true)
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
      if(a==='edit')return create(current)
      if(a==='result'){
        const me=current.rows.find(x=>x.me)
        const place=me.place
        const text='Meu resultado no Alphilla Contador · '+place+'º lugar'+(me.winner?' · Vitória!':'')+(count(current.metric)?' · '+format(current,me.score):'')
        choice.innerHTML='<p>'+escapeHTML(text)+'</p>'+btn('sendResult','Compartilhar agora')+btn('cancel','Voltar')
        return
      }
      if(a==='sendResult'){
        const text=choice.querySelector('p').textContent
        if(navigator.share)return navigator.share({text})
        await navigator.clipboard.writeText(text)
        return ctx.notify('Resultado copiado.')
      }
      if(a==='invite')return draw('<form id="invite" class="panel stack"><label>Link de convite<input name="link" required></label><button class="primary">Ver desafio</button></form>')
      if(a==='link'){
        const text=message(current)
        choice.innerHTML='<label>Convite individual<textarea readonly rows="6"></textarea></label>'+btn('copyMessage','Copiar mensagem')+btn('cancel','Voltar')
        choice.querySelector('textarea').value=text
        if(navigator.share)await navigator.share({title:title(current),text})
        else await navigator.clipboard.writeText(text)
        return
      }
      if(a==='copyMessage'){
        choice.querySelector('textarea').select()
        await navigator.clipboard.writeText(message(current))
        return ctx.notify('Mensagem copiada.')
      }
      if(a==='enable'){
        const d=await api('enable',{id,rules:current.rules})
        remember(d,true);await sync()
        return show(await api('read',{id}))
      }
      if(a==='cancel')return show(current)
      if(['exit','cancelRoom'].includes(a)){
        choice.innerHTML=btn(a==='exit'?'leave':'cancelConfirm',a==='exit'?'Confirmar saída':'Confirmar cancelamento')+btn('cancel','Voltar')
        choice.scrollIntoView({block:'nearest'})
        return
      }
      if(a==='leave'){await api('leave',{id});forget(id);return list()}
      if(a==='cancelConfirm')return show(await api('cancel',{id}))
      if(!navigator.onLine){
        const d=active(account)[a==='read'?id:a]
        if(!d)throw Error('Conecte-se para consultar a classificação.')
        current=d
        draw('<h2 id="offline-score">'+label(d)+'</h2><p>Offline · progresso local · '+format(d,await localScore(d))+'</p><p>Reconecte antes do encerramento para sincronizar.</p>'+btn('list','Voltar'))
        return
      }
      await sync()
      return show(await api('read',{id:a==='read'?id:a}))
    })
  }
  if(initial)accept(initial)
  else await run(list)
}
