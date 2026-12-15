import { enabled, statusLabel, premium } from './access.js'
import { $, icon, parseMoney } from './ui.js'
import { applyTheme } from './theme.js'
import { unit, PLATFORMS, localDate, day, getPrefs, savePrefs } from './db.js'

const sections = {
  ...(enabled ? {account:'Acesso e planos'} : {}),
  ...(enabled ? {records:'Recordes e compartilhamento'} : {}),
  ...(enabled?{challenge:'Jogos e desafios'}:{}),
  shifts:'Jornada', goals:'Meta diária', history:'Histórico e pesquisa', editor:'Editar lançamentos',
  platforms:'Minhas plataformas', profile:'Como você trabalha?', backup:'Backup e exportação', help:'Ajuda e suporte',about:'Sobre o Alphilla Contador'
}
let direct = '', onRefresh
window.addEventListener('accesschange', () => {
  if (!premium() && section==='records' && !$('admin').hidden) menu()
  if ($('access-status')) $('access-status').textContent = statusLabel()
})
let context, section, nestedBack, busy = false
function menu() {
  onRefresh = null
  section = null
  setTimeout(()=>document.dispatchEvent(new Event('update-safe')),0)
  nestedBack = null
  window.scrollTo(0,0)
  $('page-title').textContent = 'Configurações'
  const theme = document.documentElement.dataset.theme
  $('content').innerHTML = `<div class="stack">
    <div class="panel theme-picker" role="group" aria-labelledby="theme-label">
      <h3 id="theme-label">Tema</h3>
      <div>
        <button data-theme-choice="light" aria-pressed="${theme === 'light'}">${icon('light')}Claro</button>
        <button data-theme-choice="dark" aria-pressed="${theme === 'dark'}">${icon('dark')}Escuro</button>
      </div>
    </div>
    ${enabled ? '<p class="muted" id="access-status"></p>' : ''}
    <nav class="panel menu">${Object.entries(sections).map(([key,name]) =>
      `<button data-section="${key}">${icon(key)}${name}${icon('next')}</button>`).join('')}</nav>
    <button id="install" class="primary" ${context.install.prompt ? '' : 'hidden'}>${icon('backup')} Instalar Alphilla Contador</button>
    <div class="notice">
      <p>Os registros financeiros ficam neste aparelho. Atualizações normais preservam os dados. Perda, formatação, troca de aparelho ou exclusão do armazenamento podem exigir um backup externo. Recuperar a licença não recupera o histórico financeiro.</p>
      <p id="reminder" hidden></p><p id="offline" role="status"></p>
    </div></div>`
  for (const button of document.querySelectorAll('[data-theme-choice]')) {
    button.onclick = async () => {
      try {
        const prefs = await savePrefs({theme:button.dataset.themeChoice})
        applyTheme(prefs.theme)
        await context.changed()
      } catch (error) { context.report(error) }
    }
  }
  for (const button of document.querySelectorAll('[data-section]')) {
    button.onclick = () => navigate(button.dataset.section).catch(context.report)
  }
  $('install').onclick = async event => {
    const offer = context.install.prompt
    if (!offer) return
    event.currentTarget.hidden = true
    context.install.prompt = null
    await offer.prompt()
  }
  if(location.hash.startsWith('#convite='))document.querySelector('[data-section=challenge]')?.append(' · Convite')
  if (enabled) $('access-status').textContent = statusLabel()
  const reminder = $('reminder')
  import('./backup.js').then(m => m.reminderText()).then(text => {
    if (text) { reminder.textContent = text; reminder.hidden = false }
  }).catch(console.warn)
  const note = $('offline')
  note.textContent = 'Preparando o acesso offline…'
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(() => { note.textContent = 'Pronto para usar offline.' })
    navigator.serviceWorker.getRegistration().then(reg => {
      if (reg?.waiting) note.textContent = 'Atualização pronta. Feche e reabra o app para ativá-la.'
    })
  } else note.textContent = 'Este navegador não oferece acesso offline.'
}
export function refreshReport() { if (!document.hidden) onRefresh?.() }
export const showChallenge=d=>navigate('challenge',d)
export function openSettings(ctx, kind) {
  $('admin').classList.toggle('quick',!!kind)
  direct = kind==='add-platform'?'':kind
  context = ctx
  $('admin').hidden = false
  $('home').hidden = true
  if(kind==='challenge'){direct='';navigate('challenge',ctx.board).catch(context.report)}
  else if(kind==='add-platform')navigate('platforms',true).catch(context.report)
  else if (kind==='account') navigate('account').catch(context.report)
  else if (direct) navigate('history').catch(context.report)
  else menu()
}
export function closeSettings() {
  $('admin').classList.remove('quick')
  direct = ''
  section = null
  nestedBack = onRefresh = null
  $('content').replaceChildren()
  $('admin').hidden = true
  $('home').hidden = false
  window.scrollTo(0,0)
}
export function goBack(fromDevice = false) {
  if (busy) return true
  if (nestedBack) nestedBack()
  else if (section && !direct) menu()
  else if (fromDevice === true) return false
  else context.close()
  return true
}
function confirmAction(message, restoring = false) {
  return new Promise(resolve => {
    const dlg = $('confirmation')
    $('confirm-title').textContent = restoring ? 'Substituir dados locais?' : 'Confirmar exclusão'
    $('question').textContent = message
    $('safety-copy').hidden = !restoring
    $('safety-copy').textContent = 'Exportar backup atual'
    $('safety-copy').onclick = async () => {
      const btn = $('safety-copy')
      btn.disabled = $('confirm-yes').disabled = true
      try {
        const { exportFile } = await import('./backup.js')
        await exportFile('json')
        btn.textContent = 'Backup solicitado · baixar novamente'
      } catch { btn.textContent = 'Falha ao exportar. Tentar novamente' }
      finally { btn.disabled = $('confirm-yes').disabled = false }
    }
    $('confirm-yes').textContent = restoring ? 'Restaurar' : 'Excluir'
    $('confirm-yes').onclick = () => dlg.close('yes')
    $('confirm-no').onclick = () => dlg.close('no')
    dlg.returnValue = ''
    dlg.onclose = () => resolve(dlg.returnValue === 'yes')
    dlg.showModal()
  })
}
async function navigate(key,add=false) {
  section = key
  const root = document.createElement('div')
  $('content').replaceChildren(root)
  $('page-title').textContent = direct && key!=='account' ? (direct === 'ride' ? 'Receitas' : 'Despesas') : sections[key]
  window.scrollTo(0,0)
  if(key==='about'){
    const m=await import('./updates.js')
    if(root.isConnected)m.about(root,k=>navigate(k).catch(context.report))
    return
  }
  if(key==='challenge'){
    const m=await import('./challenge.js')
    if(root.isConnected)await m.open(root,{...context,account:()=>navigate('account')},add||null)
    return
  }
  if(key==='help'){
    const m=await import('./help.js')
    if(root.isConnected)m.help(root,context,()=>navigate('account'))
    return
  }
  if(key==='records') {
    if (!premium()) {
      root.innerHTML='<section class="stack panel"><h2>Disponível no Premium e no teste ativo</h2><button class="primary">Acesso e planos</button></section>'
      root.querySelector('button').onclick=()=>navigate('account').catch(context.report)
      return
    }
    const module = await import('./records.js')
    if (root.isConnected && premium()) await module.open(root,context)
    return
  }
  if (key === 'editor' || key === 'history') {
    const { openHistory, openEditor } = await import('./history.js')
    if (!root.isConnected) return
    const open = key === 'history' ? openHistory : openEditor
    await open(root, { ...context, back:goBack, confirm:confirmAction, setBack:fn => { nestedBack = fn },
      onRefresh:fn => { onRefresh = fn }
    }, direct)
  } else if (['shifts','account','backup'].includes(key)) {
    const open = key === 'shifts' ? (await import('./shifts.js')).openShifts :
      key === 'account' ? (await import('./account.js')).openAccount : (await import('./backup.js')).openBackup
    if (root.isConnected) await open(root, { ...context, back:goBack, confirm:confirmAction,
      setBusy:value => { busy = value } })
  } else {
    const prefs = await getPrefs()
    if (!root.isConnected) return
    if (key === 'goals') {
      const { goal } = await day()
      if (root.isConnected) goalsPage(root,goal)
    } else if(key==='profile'||key==='platforms'){
      const m=await import('./platforms.js')
      if(root.isConnected)m.open(root,prefs,key,save,()=>navigate('history'),confirmAction,add)
    }
  }
}
async function save(patch) {
  if (busy) return
  busy = true
  try {
    await savePrefs(patch)
    await context.changed()
    menu()
  } catch (error) { context.report(error) }
  finally { busy = false }
}
function goalsPage(root,goal) {
  root.innerHTML = `<form id="goals-form" class="panel stack" autocomplete="off">
    <label>Meta principal<select id="goal-type">
      <option value="rides">Quantidade de ${unit(true)}</option>
      <option value="revenue">Faturamento em reais</option>
    </select></label>
    <label>Quantidade de ${unit(true)}<input id="goal-rides" type="number" inputmode="numeric" min="1" max="9999" required value="${goal.rides}"></label>
    <label>Faturamento (R$)<input id="goal-revenue" inputmode="decimal" required value="${(goal.revenue/100).toFixed(2).replace('.',',')}"></label>
    <p class="muted" id="goal-note"></p>
    <button class="primary" id="save-goal">Salvar meta</button></form>`
  const type = $('goal-type')
  type.value = goal.goalType
  type.onchange = () => {
    $('goal-note').textContent = type.value === 'revenue'
      ? 'A meta usa o faturamento bruto e ativa o registro de valores. Despesas não reduzem o progresso.'
      : 'Todos os registros do dia contam para a meta, inclusive as que estão sem valor informado.'
  }
  type.onchange()
  $('goals-form').onsubmit = event => {
    event.preventDefault()
    const revenue = parseMoney($('goal-revenue').value)
    if (!revenue) return context.notify('Informe uma meta de faturamento maior que zero.')
    save({ goalType:type.value, rides:Number($('goal-rides').value), revenue,
      ...(type.value === 'revenue' ? {values:true} : {}) })
  }
}
