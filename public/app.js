import * as storage from './db.js'
const { startup,archived,PLATFORMS, localDate, day, getPrefs, putEntry, configure, BASE, unit, activity, typeName, titleOf, colorOf, restoreEntry, savePrefs, setWritePolicy } = storage
import { cloud, canWrite, initAccess, premium } from './access.js'
import { $, icon, money, brDate, parseMoney } from './ui.js'
import { applyTheme } from './theme.js'

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache:'none' })
    .then(reg=>{
      const show=()=>{if(reg.waiting&&navigator.serviceWorker.controller)
        import('./updates.js').then(m=>m.offer(reg)).catch(()=>{})}
      reg.addEventListener('updatefound',()=>{
        const sw=reg.installing
        sw?.addEventListener('statechange',()=>{if(sw.state==='installed')setTimeout(show,0)})
      })
      window.addEventListener('online',()=>reg.update().catch(()=>{}))
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)show()})
      document.addEventListener('update-safe',show)
      setTimeout(show,500)
    })
    .catch(() => notify('Modo offline indisponível. Reconecte e reabra o app.'))
}
let writing=0
function track(task){
  writing++
  document.body.dataset.saving=''
  task.finally(()=>{
    if(!--writing){
      delete document.body.dataset.saving
      document.dispatchEvent(new Event('update-safe'))
    }
  }).catch(()=>{})
}
let prefs, displayedDate, currentGoal, revision = 0, toastTimer, pendingForm = false
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday:'long' })
const percent = new Intl.NumberFormat('pt-BR', { maximumFractionDigits:1 })
const sync = 'BroadcastChannel' in window ? new BroadcastChannel('alphilla-contador') : null
const cards = new Map()
setWritePolicy(canWrite)
function writable() {
  if (canWrite()) return true
  if (cloud) showAdmin('account')
  else notify('Somente leitura. Consulte seu acesso em Configurações.')
  return false
}
let copying = false, dayEmpty = false
function scheduleCopy() {
  if (copying) return
  copying = true
  const task = () => import('./backup.js').then(m => m.dailyCopy()).catch(console.warn).finally(() => { copying = false })
  if ('requestIdleCallback' in window) requestIdleCallback(task,{timeout:10000})
  else setTimeout(task,3000)
}

function notify(message) {
  clearTimeout(toastTimer)
  $('toast').textContent = message
  $('toast').hidden = false
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3200)
}
function undo(data){
  const rows=Array.isArray(data)?data:[data], entry=rows[0]
  const bar=$('restore-row'),button=document.createElement('button')
  button.textContent='DESFAZER'
  bar.replaceChildren(rows.length>1?rows.length+' registros excluídos — '+titleOf(entry.platform):'Registro excluído — '+(titleOf(entry.platform)||'Despesa')+' — '+(entry.amount==null?'sem valor':money(entry.amount)),button)
  bar.hidden=false
  const hide=()=>{if(button.isConnected){bar.hidden=true;bar.replaceChildren()}}
  const timer=setTimeout(hide,10000)
  button.onclick=async()=>{
    if(button.disabled)return
    button.disabled=true
    try{await restoreEntry(rows);clearTimeout(timer);hide();await changed();admin?.refreshReport();notify('Registro restaurado.')}
    catch(e){report(e);button.disabled=false}
  }
}
function report(error) {
  console.error(error)
  notify(error.name === 'Error' ? error.message : 'Falha no armazenamento local. Confira o espaço disponível e tente de novo.')
}
function prepare() {
  $('settings').innerHTML = icon('gear')
  $('back').innerHTML = icon('back')
}
let layoutKey
function buildCards(){
  const key=JSON.stringify([prefs.catalog,prefs.profile])
  if(layoutKey===key)return
  configure(prefs)
  const next=new Map(),fragment=document.createDocumentFragment()
  for (const name of PLATFORMS) {
    if(archived(name))continue
    const i=BASE.indexOf(name)
    const card = document.createElement('article')
    card.className = 'platform panel'
    card.innerHTML = `<div><span class="platform-name brand-${i}">${name}</span><small hidden></small></div>
      <button data-minus="${name}" aria-label="Remover última corrida de ${name}">${icon('minus')}</button>
      <strong data-count="${name}" aria-live="polite"></strong>
      <button data-plus="${name}" aria-label="Adicionar corrida de ${name}">${icon('plus')}</button>`
    const text=card.querySelector('span')
    text.textContent=titleOf(name)
    text.classList.toggle('long',text.textContent.length>10)
    text.style.color=colorOf(name)
    card.querySelector('[data-minus]').ariaLabel='Corrigir ou excluir registro de '+titleOf(name)
    card.querySelector('[data-plus]').ariaLabel='Adicionar '+unit()+' de '+titleOf(name)
    next.set(name,card)
    fragment.append(card)
  }
  const empty=document.createElement('div')
  empty.id='empty';empty.className='panel empty stack';empty.hidden=true
  empty.innerHTML='<p>Adicione uma plataforma ou reative uma em Minhas plataformas.</p><button class="primary" id="empty-add">Adicionar plataforma</button>'
  fragment.append(empty)
  $('cards').replaceChildren(fragment)
  cards.clear()
  for(const [id,card] of next)cards.set(id,card)
  layoutKey=key
}
function render({ entries, goal }, date) {
  if (date !== displayedDate || (dayEmpty && entries.length)) setTimeout(scheduleCopy,3500)
  dayEmpty = !entries.length
  if (displayedDate && date !== displayedDate) admin?.refreshReport()
  displayedDate = date
  currentGoal = goal
  const dow = weekday.format(new Date(date + 'T12:00:00'))
  $('date').textContent = brDate(date) + ' · ' + dow[0].toUpperCase() + dow.slice(1)
  buildCards()
  const totals = Object.fromEntries(PLATFORMS.map(p => [p,{count:0, amount:0}]))
  let count = 0, income = 0, spent = 0, expenses = 0
  for (const e of entries) {
    if (e.type === 'ride') {
      count++
      totals[e.platform]??={count:0,amount:0}
      totals[e.platform].count++
      totals[e.platform].amount += e.amount ?? 0
      income += e.amount ?? 0
    } else {
      expenses++
      spent += e.amount
    }
  }
  for (const [name,card] of cards) {
    const n = totals[name].count
    const value = card.querySelector('strong')
    value.textContent = n
    value.className = n >= 1000 ? 'thousands' : n >= 100 ? 'many' : ''
    const subtotal = card.querySelector('small')
    subtotal.textContent = money(totals[name].amount)
  }
  $('spent').textContent = money(spent)
  $('expense-count').textContent = expenses === 1 ? '1 despesa registrada' : expenses + ' despesas registradas'
  for (const [id,amount] of [['total-income',income],['total-expense',spent],['balance',income-spent]]) {
    const block = $(id)
    block.textContent = money(amount)
    if (id === 'balance') block.className = amount < 0 ? 'negative' : amount ? 'lime' : 'zero'
    block.classList.toggle('long',block.textContent.length > 9)
    block.classList.toggle('wide',block.textContent.length > 11)
  }
  const financial = goal.goalType === 'revenue'
  const n = financial ? income : count
  const target = goal[goal.goalType]
  const rate = n * 100 / target
  $('goal').classList.toggle('revenue',financial)
  $('goal-label').textContent = financial ? 'Meta de faturamento' : 'Total de '+unit(true)+' hoje'
  $('rides-today').textContent = financial ? count+' '+unit(count!==1) : ''
  $('current').textContent = financial ? money(income) : count
  $('target').textContent = financial ? money(target) : target
  $('percentage').textContent = percent.format(n < target ? Math.min(rate,99.9) : rate) + '%'
  $('bar').value = Math.min(100,rate)
  $('remaining').classList.toggle('achieved',n >= target)
  if (n >= target) {
    $('remaining').textContent = 'META DIÁRIA ATINGIDA!'
  } else {
    const left = target - n
    $('remaining').innerHTML = financial ? 'Faltam <b>' + money(left) + '</b>' :
      left === 1 ? 'Falta <b>1</b> '+unit() : 'Faltam <b>' + left + '</b> '+unit(true)
  }
  renderMode()
}
function renderMode() {
  for (const button of document.querySelectorAll('[data-values]')) {
    button.setAttribute('aria-pressed', String(button.dataset.values === String(prefs.values)))
  }
  for (const [name,card] of cards) {
    card.hidden = prefs.hidden.includes(name)
    card.querySelector('small').hidden = !prefs.values
  }
  const visible=[...cards.values()].filter(card=>!card.hidden).length
  $('cards').classList.toggle('extra',visible>4)
  $('empty').hidden = visible>0
  $('warning').hidden = prefs.values || currentGoal?.goalType !== 'revenue'
}
async function refresh(withPrefs = false) {
  const id = ++revision
  const date = localDate()
  const [data, config] = await Promise.all([day(date), withPrefs ? getPrefs() : null])
  if (revision !== id) return
  if (config) {
    prefs = config
    applyTheme(prefs.theme)
  }
  render(data,date)
}
let recordTimer
function recordsChanged(invalidate = false) {
  if (!premium()) return
  clearTimeout(recordTimer)
  recordTimer = setTimeout(() => import('./records.js')
    .then(m => m.checkRecord(notify,invalidate)).catch(console.warn),350)
}
let scoreTimer
function queueScore(){
  try{
    if(!cloud||!premium()||!localStorage.getItem('alphilla.auto')||!navigator.onLine)return
    clearTimeout(scoreTimer)
    scoreTimer=setTimeout(()=>import('./scores.js').then(m=>m.sync()).catch(()=>{}),650)
  }catch{}
}
function changed() {
  queueScore()
  sync?.postMessage('changed')
  return refresh(true).then(() => recordsChanged(!$('admin').hidden)).catch(report)
}
function checkDate(force = false) {
  if (prefs && (force || localDate() !== displayedDate)) refresh(force).catch(report)
}
function resetRide() {
  $('ride').reset()
  $('ride').hidden = true
  $('register').hidden = false
}
function switchTab(income) {
  if (pendingForm) return
  resetRide()
  $('income-tab').setAttribute('aria-pressed',String(income))
  $('expense-tab').setAttribute('aria-pressed',String(!income))
  $('income').hidden = !income
  $('expense').hidden = income
  checkDate()
}
function rideForm(platform) {
  $('platform').textContent = titleOf(platform)
  $('platform').dataset.id=platform
  $('platform').style.color=colorOf(platform)
  const noun=typeName(activity(platform)).toLowerCase()
  $('ride').querySelector('h2').firstChild.nodeValue=(noun==='registro'?'Novo ':'Nova ')+noun+' '
  $('ride').querySelector('label').firstChild.nodeValue='Valor (R$)'
  $('save-ride').textContent='Salvar '+noun
  $('platform').className = 'brand-' + BASE.indexOf(platform)
  $('register').hidden = true
  $('ride').hidden = false
  $('ride-amount').focus({preventScroll:true})
}
function readAmount(field, expense) {
  const value = parseMoney(field.value)
  if (value === null || (expense && value === 0)) {
    field.focus()
    notify(expense ? 'Informe uma despesa maior que zero.' : 'Informe um valor em reais e centavos.')
    return null
  }
  return value
}
async function saveForm(form, entry) {
  if (pendingForm || !writable()) return
  pendingForm = true
  const buttons = form.querySelectorAll('button')
  buttons.forEach(button => button.disabled = true)
  try {
    await putEntry(entry)
    if (form === $('ride')) resetRide()
    else { form.reset(); document.activeElement?.blur() }
    await changed()
  } catch (error) { report(error) }
  finally {
    pendingForm = false
    document.dispatchEvent(new Event('update-safe'))
    buttons.forEach(button => button.disabled = false)
  }
}
$('income-tab').onclick = () => switchTab(true)
$('expense-tab').onclick = () => switchTab(false)
$('cards').onclick = event => {
  const button = event.target.closest('button')
  if (!button || !writable()) return
  if(button.id==='empty-add')return showAdmin('add-platform')
  const { plus, minus } = button.dataset
  if (plus && prefs.values) return rideForm(plus)
  if(minus){
    const dlg=$('pick')
    if(dlg.open)return
    dlg.returnValue=''
    dlg.onclose=()=>{if(dlg.returnValue==='pick')showAdmin('ride',minus)}
    dlg.showModal()
    return
  }
  const operation = putEntry({type:'ride',platform:plus,amount:null})
  track(operation.then(changed).catch(report))
}
document.querySelector('.switch').onclick = event => {
  const choice = event.target.closest('button')
  if (!choice) return
  const values = choice.dataset.values === 'true'
  if (prefs.values === values) return
  prefs.values = values
  renderMode()
  track(savePrefs({ values }).then(changed).catch(err => { report(err); checkDate(true) }))
}
$('cancel-ride').onclick = resetRide
$('no-value').onclick = () => saveForm($('ride'), {type:'ride',platform:$('platform').dataset.id,amount:null})
$('ride').onsubmit = event => {
  event.preventDefault()
  const amount = readAmount($('ride-amount'), false)
  if (amount !== null) saveForm($('ride'), {type:'ride',platform:$('platform').dataset.id,amount})
}
$('spend').onsubmit = event => {
  event.preventDefault()
  const amount = readAmount($('expense-amount'), true)
  if (amount !== null) saveForm($('spend'), {type:'expense',description:$('description').value.trim(),amount})
}
$('expense-amount').onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); $('description').focus() }
}
// O navegador pode oferecer instalação antes da primeira visita às configurações.
let admin, opening = false
const install = { prompt:null }
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  install.prompt = event
  if($('now'))$('now').hidden=false
  if ($('install')) $('install').hidden = false
})
window.addEventListener('appinstalled', () => {
  install.prompt = null
  if ($('install')) $('install').hidden = true
})
async function showAdmin(reportType = '',filter='',board) {
  if (pendingForm || opening) return
  opening = true
  try {
    admin ??= await import('./settings.js')
    if(board&&!$('admin').hidden)return admin.showChallenge(board)
    if (pendingForm || !$('admin').hidden) return
    history.pushState({settings:true},'')
    admin.openSettings({board,filter,undo,notify,changed,report,install,close:() => history.back()},reportType)
  } catch {
    if(!$('admin').hidden)admin?.closeSettings()
    notify('Configurações indisponíveis. Reconecte e reabra o aplicativo.')
  }
  finally { opening = false }
}
$('settings').onclick = () => showAdmin()
for (const button of document.querySelectorAll('[data-report]')) {
  button.onclick = () => showAdmin(button.dataset.report)
}
$('back').onclick = () => admin?.goBack()
window.addEventListener('popstate', () => {
  if ($('admin').hidden) return
  if (admin.goBack(true)) history.pushState({settings:true},'')
  else { admin.closeSettings(); checkDate(true) }
})
document.addEventListener('pointerdown', () => navigator.storage?.persist?.().catch(()=>{}), {once:true})
document.addEventListener('click', () => checkDate(),true)
document.addEventListener('submit', () => checkDate(),true)
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDate(true) })
for (const event of ['focus','pageshow']) window.addEventListener(event, () => checkDate(true))
if (sync) sync.onmessage = () => { checkDate(true); admin?.refreshReport(); recordsChanged(true) }
document.addEventListener('visibilitychange', () => admin?.refreshReport())
setInterval(() => { if (!document.hidden) checkDate() },1000)
prepare()
// Se app.js faltou no cache V6, o SW antigo pode combinar este arquivo
// com db.js da V6. Não abrir o banco nem gravar com versões misturadas.
if(!startup||!archived){
  location.replace('./recuperar.html')
}else try {
  const [initial]=await Promise.all([startup(),initAccess().catch(report)])
  prefs=initial.config
  applyTheme(prefs.theme)
  render(initial.data,initial.date)
  navigator.storage?.persist?.().catch(()=>{})
  $('home').inert = false
  try{
    const info=JSON.parse(document.querySelector('meta[name=release]')?.content||'null')
    if(info){
      const old=localStorage.getItem('alphilla.build')
      if(old!==info.build){
        localStorage.setItem('alphilla.build',info.build)
        if(old||initial.upgraded)notify('Atualização concluída · '+info.version)
      }
    }
  }catch{}
  function invitation(resume=false){
    if(!cloud)return false
    const url=new URL(location.href)
    let id=url.searchParams.get('convite')??(url.hash.startsWith('#convite=')?url.hash.slice(9):null)
    try{
      const received=url.searchParams.get('recebido')
      if(received!==null){
        url.searchParams.delete('recebido')
        history.replaceState(history.state,'',url)
        if(localStorage.getItem('alphilla.received')!==received){
          id=received
          localStorage.setItem('alphilla.received',received)
        }
      }
      if(id!==null){
        if(/^[\w-]{32}$/.test(id)){
          localStorage.setItem('alphilla.invite',id)
          if(!received&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches)
            document.querySelector('link[rel=manifest]').href='./api/invite.webmanifest?id='+id
        }
        url.searchParams.delete('convite');url.hash=''
        history.replaceState(history.state,'',url)
      }else if(resume)id=localStorage.getItem('alphilla.invite')
    }catch{}
    if(id===null)return false
    $('guide')?.close()
    import('./challenge.js').then(m=>m.invite(id,{
      account:()=>showAdmin('account'),enter:d=>showAdmin('challenge','',d)
    })).catch(report)
    return true
  }
  window.addEventListener('hashchange',()=>invitation())
  window.addEventListener('accesschange',()=>{queueScore();if(premium()&&!$('invitation'))invitation(true)})
  window.addEventListener('challenge-end',()=>notify('Desafio encerrado. Confira o resultado em Jogos e desafios.'))
  window.addEventListener('online',queueScore)
  window.addEventListener('pageshow',queueScore)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueScore()})
  queueScore()
  try{
    if(!invitation(true)&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches&&!localStorage.getItem('install-guide')){
      import('./help.js').then(m=>{if($('admin').hidden&&!document.querySelector('dialog[open]'))m.guide(install)}).catch(()=>{})
    }
  }catch{}
} catch (error) {
  console.error(error)
  $('home').inert = false
  $('home').innerHTML = '<div class="panel stack"><h2>Armazenamento indisponível</h2><p>Não apague os dados. Feche outras abas do app e tente novamente.</p><button class="primary">Tentar de novo</button></div>'
  $('home').querySelector('button').onclick = () => location.reload()
}
