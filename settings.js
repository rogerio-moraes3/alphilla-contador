import { $, icon, brDate, parseMoney } from './ui.js'
import { applyTheme } from './theme.js'
import { PLATFORMS, localDate, day, getPrefs, savePrefs, backup, validateBackup, restore, toCSV } from './db.js'

const sections = {
  goals:'Meta diária', history:'Histórico e pesquisa', editor:'Editar lançamentos',
  platforms:'Plataformas e filtros', backup:'Backup e exportação'
}
let context, section, nestedBack, installPrompt, busy = false
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  installPrompt = event
  if ($('install')) $('install').hidden = false
})
window.addEventListener('appinstalled', () => {
  installPrompt = null
  if ($('install')) $('install').hidden = true
})
function menu() {
  section = null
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
    <nav class="panel menu">${Object.entries(sections).map(([key,name]) =>
      `<button data-section="${key}">${icon(key)}${name}${icon('next')}</button>`).join('')}</nav>
    <button id="install" class="primary" ${installPrompt ? '' : 'hidden'}>${icon('backup')} Instalar Alphilla Contador</button>
    <div class="notice">
      <p>Seus dados ficam neste aparelho. Limpar os dados do navegador ou do aplicativo pode apagar seus registros. Faça backups regularmente.</p>
      <p id="offline" role="status"></p>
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
    if (!installPrompt) return
    event.currentTarget.hidden = true
    await installPrompt.prompt()
    installPrompt = null
  }
  const note = $('offline')
  note.textContent = 'Preparando o acesso offline…'
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(() => { note.textContent = 'Pronto para usar offline.' })
    navigator.serviceWorker.getRegistration().then(reg => {
      if (reg?.waiting) note.textContent = 'Atualização pronta. Feche e reabra o app para ativá-la.'
    })
  } else note.textContent = 'Este navegador não oferece acesso offline.'
}
export function openSettings(ctx) {
  context = ctx
  $('admin').hidden = false
  $('home').hidden = true
  menu()
}
export function closeSettings() {
  $('content').replaceChildren()
  $('admin').hidden = true
  $('home').hidden = false
  window.scrollTo(0,0)
}
export function goBack(fromDevice = false) {
  if (busy) return true
  if (nestedBack) nestedBack()
  else if (section) menu()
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
    $('safety-copy').onclick = async () => {
      const btn = $('safety-copy')
      btn.disabled = $('confirm-yes').disabled = true
      try {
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
async function navigate(key) {
  section = key
  const root = document.createElement('div')
  $('content').replaceChildren(root)
  $('page-title').textContent = sections[key]
  window.scrollTo(0,0)
  if (key === 'editor' || key === 'history') {
    const { openHistory, openEditor } = await import('./history.js')
    if (!root.isConnected) return
    const open = key === 'history' ? openHistory : openEditor
    await open(root, { ...context, back:goBack, confirm:confirmAction, setBack:fn => { nestedBack = fn } })
  } else if (key === 'backup') backupPage(root)
  else {
    const prefs = await getPrefs()
    if (!root.isConnected) return
    if (key === 'goals') {
      const { goal } = await day()
      if (root.isConnected) goalsPage(root,goal)
    } else platformsPage(root,prefs)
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
      <option value="rides">Quantidade de corridas</option>
      <option value="revenue">Faturamento em reais</option>
    </select></label>
    <label>Quantidade de corridas<input id="goal-rides" type="number" inputmode="numeric" min="1" max="9999" required value="${goal.rides}"></label>
    <label>Faturamento (R$)<input id="goal-revenue" inputmode="decimal" required value="${(goal.revenue/100).toFixed(2).replace('.',',')}"></label>
    <p class="muted" id="goal-note"></p>
    <button class="primary" id="save-goal">Salvar meta</button></form>`
  const type = $('goal-type')
  type.value = goal.goalType
  type.onchange = () => {
    $('goal-note').textContent = type.value === 'revenue'
      ? 'A meta usa o faturamento bruto e ativa o registro de valores. Despesas não reduzem o progresso.'
      : 'Todas as corridas do dia contam para a meta, inclusive as que estão sem valor informado.'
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
function platformsPage(root, prefs) {
  root.innerHTML = `<div class="stack">
    <div class="panel">
      <h3>Exibir na tela principal</h3>
      ${PLATFORMS.map((p,i) => `<label class="check brand-${i}">${p}<input type="checkbox" role="switch" value="${p}" ${prefs.hidden.includes(p) ? '' : 'checked'}></label>`).join('')}
      <p class="muted">Ocultar uma plataforma mantém as corridas e os valores nos totais.</p>
    </div>
    <button class="primary" id="save-platforms">Salvar plataformas</button>
    <button class="secondary" id="filters">Filtrar o histórico</button>
  </div>`
  $('save-platforms').onclick = () => save({hidden:[...root.querySelectorAll('input:not(:checked)')].map(box => box.value)})
  $('filters').onclick = async () => {
    await navigate('history')
    const filter = document.querySelector('.hist-filters')
    if (filter) filter.open = true
  }
}
async function exportFile(format,start,end) {
  const data = await backup(start,end)
  const csv = format === 'csv'
  const blob = new Blob([csv ? toCSV(data) : JSON.stringify(data)],{
    type:csv ? 'text/csv;charset=utf-8' : 'application/json'
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'alphilla-contador-' + (start ? start + '-a-' + end : 'completo-' + localDate()) + '.' + format
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href),60000)
}
function backupPage(root) {
  root.innerHTML = `<div class="stack">
    <section class="stack panel">
      <h2>Exportar dados</h2>
      <label>Período<select id="export-period">
        <option value="all">Todo o histórico</option><option value="range">Período personalizado</option>
      </select></label>
      <div class="stack" id="export-range" hidden>
        <label>Data inicial<input type="date" id="from" value="${localDate()}"></label>
        <label>Data final<input type="date" id="until" value="${localDate()}"></label>
      </div>
      <button class="primary" id="export-json">Exportar backup JSON</button>
      <button class="secondary" id="export-csv">Exportar planilha CSV</button>
      <p class="muted">O JSON inclui os lançamentos, as metas e as preferências. Guarde uma cópia fora do aparelho. Use o CSV para consultar os dados em planilhas.</p>
    </section>
    <section class="stack panel"><h2>Restaurar backup</h2>
      <p class="muted">Escolha um arquivo JSON do Alphilla Contador. Você poderá revisar a substituição antes de confirmar.</p>
      <input id="restore-file" type="file" accept=".json,application/json" hidden>
      <button class="secondary" id="restore-button">Escolher arquivo JSON</button>
      <p class="muted" id="restore-status" role="status" hidden></p>
    </section>
  </div>`
  $('export-period').onchange = event => { $('export-range').hidden = event.target.value === 'all' }
  for (const format of ['csv','json']) {
    const btn = $('export-' + format)
    btn.onclick = async () => {
      btn.disabled = true
      const all = $('export-range').hidden
      try { await exportFile(format,all ? null : $('from').value, all ? null : $('until').value) }
      catch (error) { context.report(error) }
      finally { btn.disabled = false }
    }
  }
  const file = $('restore-file'), status = $('restore-status')
  $('restore-button').onclick = () => file.click()
  file.onchange = async () => {
    const selected = file.files[0]
    file.value = ''
    if (!selected || busy) return
    busy = true
    root.inert = true
    status.hidden = false
    status.textContent = 'Verificando arquivo…'
    try {
      const data = validateBackup(JSON.parse(await selected.text()))
      const scope = data.start === null ? 'Todos os lançamentos, metas e preferências deste aparelho serão substituídos.'
        : `Serão substituídos os lançamentos e as metas de ${brDate(data.start)} a ${brDate(data.end)}. As demais datas e preferências serão mantidas.`
      const message = `${scope}\n\nO arquivo contém ${data.entries.length} lançamento(s). Esta ação não pode ser desfeita.`
      if (!await confirmAction(message,true)) { status.hidden = true; return }
      status.textContent = 'Restaurando dados… Mantenha o aplicativo aberto.'
      await restore(data)
      await context.changed()
      menu()
      context.notify('Backup restaurado.')
    } catch (err) {
      status.textContent = err.name === 'Error' ? err.message : 'Não foi possível restaurar este arquivo. Confira o backup e o espaço livre.'
    } finally { busy = false; root.inert = false }
  }
}
