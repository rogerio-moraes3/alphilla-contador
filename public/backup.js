import { backup, validateBackup, restore, toCSV, localDate } from './db.js'
import { brDate } from './ui.js'

// Banco separado: restaurar o histórico não pode apagar a cópia de segurança.
// Retenção fixa, uma foto diária mais a foto anterior à última substituição.
const limit = 32 * 1024 * 1024
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const now = () => new Date().toISOString()
const display = t => t ? new Date(t).toLocaleString('pt-BR', { hour12:false }) : 'nenhuma'
let opened
async function vault(key, value) {
  if (!opened) opened = new Promise((resolve,reject) => {
    const request = indexedDB.open('alphilla-contador-protection',1)
    request.onupgradeneeded = () => request.result.createObjectStore('items')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = db.onclose = () => { opened = null; db.close() }
      resolve(db)
    }
  }).catch(error => { opened = null; throw error })
  const db = await opened
  return new Promise((resolve,reject) => {
    const tx = db.transaction('items',value === undefined ? 'readonly' : 'readwrite',{durability:'strict'})
    const store = tx.objectStore('items')
    const request = value === undefined ? store.get(key) : store.put(value,key)
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error || new Error('Falha ao guardar a cópia.'))
  })
}

async function hash(bytes) {
  const digest = await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('')
}
async function snapshot(key, data) {
  const blob = new Blob([JSON.stringify(data)],{type:'application/json'})
  if (blob.size > limit) throw new Error('Cópia acima de 32 MiB. Exporte o histórico por períodos.')
  const space = await navigator.storage?.estimate?.()
  if (space && space.quota - space.usage < blob.size + 1024 * 1024) {
    throw new Error('Espaço insuficiente para a cópia de segurança. Libere espaço e tente de novo.')
  }
  await vault(key,{blob, at:now(), sha:await hash(await blob.arrayBuffer())})
}
async function inspect(blob, expectedHash) {
  if (!blob?.size || blob.size > limit) throw new Error('Escolha um JSON de até 32 MiB que não esteja vazio.')
  const bytes = await blob.arrayBuffer()
  const sha = await hash(bytes)
  if (expectedHash && sha !== expectedHash) throw new Error('O arquivo não corresponde à cópia registrada.')
  let source
  try {
    source = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  } catch { throw new Error('JSON inválido ou incompleto. Nada foi alterado.') }
  const data = validateBackup(source)
  if (new Date(data.exportedAt).toISOString() !== data.exportedAt) {
    throw new Error('Data de exportação inválida.')
  }
  // Os JSON publicados na versão 1 usam UUIDs v4 gerados pelo navegador.
  for (const list of [data.entries, data.shifts || []]) {
    if (list.some(row => !uuid.test(row.id))) throw new Error('Identificador de registro inválido.')
  }
  return {data,sha}
}

function preview(data, current, sha) {
  const full = data.start === null
  const inside = date => full || (date >= data.start && date <= data.end)
  const rides = data.entries.filter(row => row.type === 'ride').length
  const kept = new Set()
  for (const type of ['entries','shifts']) {
    for (const row of current[type] || []) {
      if (!data[type] || !inside(row.date)) kept.add(row.id)
    }
  }
  let matches = 0, changed = 0, removed = 0, first = '', last = ''
  for (const type of ['entries','shifts']) {
    if (!data[type]) continue
    const imported = new Map(data[type].map(row => [row.id,row]))
    for (const row of data[type]) {
      if (kept.has(row.id)) throw new Error('ID já usado fora do período ou em uma jornada preservada. Use um backup completo.')
      if (!first || row.date < first) first = row.date
      if (row.date > last) last = row.date
    }
    for (const row of current[type] || []) {
      const incoming = imported.get(row.id)
      if (!inside(row.date)) continue
      if (!incoming) removed++
      else if (JSON.stringify(row) === JSON.stringify(incoming)) matches++
      else changed++
    }
  }
  const dates = !full ? brDate(data.start)+' a '+brDate(data.end) : first
    ? brDate(first)+' a '+brDate(last) : 'Sem lançamentos'
  return [
    dates + '\nCorridas: '+rides+'. Despesas: '+(data.entries.length-rides)+'. Metas: '+data.goals.length+'.',
    data.shifts ? 'Jornadas: '+data.shifts.length+'.' : 'Arquivo antigo sem jornadas.',
    'SHA-256: '+sha.slice(0,16)+'…',
    'Iguais: '+matches+'. Alterados: '+changed+'. Removidos: '+removed+' (corridas, despesas e jornadas).',
    full ? 'Substitui todo o histórico e preferências.' : 'Substitui todo o período, mesmo os dias vazios. Mantém as preferências.',
    'Uma cópia local será salva antes da troca. Guarde também um JSON fora do aparelho.'
  ].join('\n')
}

function errorText(error) {
  if (error.name === 'QuotaExceededError') return 'Sem espaço para a cópia. Libere espaço e tente novamente.'
  return error.name === 'Error' ? error.message : 'Falha na cópia. Confira o arquivo e o armazenamento disponível.'
}

// A validação, o cálculo do hash e a leitura da base inteira ficam fora da
// thread dos toques. A prévia é somente leitura até a confirmação explícita.
async function runTask({kind, file}) {
  if (kind === 'snapshot') {
    const previous = await vault('daily')
    if (previous && localDate(new Date(previous.at)) === localDate()) return true
    const data = await backup()
    if (!data.entries.length && !data.shifts?.length) return false
    await snapshot('daily',data)
    return true
  }
  if (kind === 'verify') {
    const last = await vault('full')
    if (!last) throw new Error('Primeiro solicite a exportação completa em JSON.')
    const {data,sha} = await inspect(file,last.sha)
    if (data.start !== null) throw new Error('Selecione a cópia completa.')
    await vault('verified',{at:now(),sha})
    return sha
  }
  const local = file ? null : await vault(kind)
  const {data,sha} = await inspect(file || local?.blob,local?.sha)
  const current = await backup()
  const question = preview(data,current,sha)
  const approved = await new Promise(resolve => {
    self.onmessage = event => resolve(event.data.approved === true)
    self.postMessage({question})
  })
  if (!approved) return false
  const apply = async () => {
    // Leitura novamente sob trava para que duas abas não disputem o mesmo undo.
    const latest = await backup()
    if (['entries','goals','prefs','shifts'].some(k => JSON.stringify(current[k]) !== JSON.stringify(latest[k]))) {
      throw new Error('Os dados mudaram durante a conferência. Selecione o arquivo novamente.')
    }
    await snapshot('undo',current)
    await restore(data,current)
    return true
  }
  return navigator.locks ? navigator.locks.request('alphilla-restore',apply) : apply()
}
if (typeof document === 'undefined') {
  self.onmessage = async event => {
    try { self.postMessage({result:await runTask(event.data)}) }
    catch (error) { self.postMessage({error:errorText(error)}) }
  }
}
async function task(kind, file, confirm) {
  const worker = new Worker(import.meta.url,{type:'module'})
  try {
    return await new Promise((resolve,reject) => {
      worker.onerror = () => reject(new Error('Não foi possível iniciar a verificação local. Reabra o app.'))
      worker.onmessage = async ({data}) => {
        if (data.error) return reject(new Error(data.error))
        if (!data.question) return resolve(data.result)
        try { worker.postMessage({approved:await confirm(data.question)}) }
        catch (error) { reject(error) }
      }
      worker.postMessage({kind,file})
    })
  } finally { worker.terminate() }
}

let pending, copied, retryAfter = 0, dailyError = ''
export function dailyCopy() {
  const today = localDate()
  if (copied === today || Date.now() < retryAfter) return
  if (!pending) pending = task('snapshot').then(saved => {
    if (saved) copied = today
    dailyError = ''
  }).catch(error => {
    dailyError = errorText(error)
    retryAfter = Date.now() + 900000
  }).finally(() => { pending = null })
  return pending
}
export async function reminderText() {
  try {
    if (await vault('reminder') === false) return ''
    const external = await vault('external')
    if (external && localDate(new Date(external.exportedAt)) === localDate()) return ''
    return 'Backup externo pendente. Confira em Backup e exportação.'
  } catch { return 'Confira o armazenamento em Backup e exportação.' }
}

export async function exportFile(format,start = null,end = null) {
  const data = await backup(start,end)
  const csv = format === 'csv'
  const blob = new Blob([csv ? toCSV(data) : JSON.stringify(data)],{
    type:csv ? 'text/csv;charset=utf-8' : 'application/json'
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'alphilla-contador-' + (start ? start+'-a-'+end : 'completo-'+localDate()) + '.' + format
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href),60000)
  if (!csv && !start) {
    await vault('full',{export_requested_at:now(),exportedAt:data.exportedAt,sha:await hash(await blob.arrayBuffer())})
    if (blob.size > limit) throw new Error('JSON acima de 32 MiB. Para restaurar, exporte também por períodos.')
  }
}

export async function openBackup(root,ctx) {
  root.className = 'stack'
  root.innerHTML = `<section class="stack panel">
    <h2>Exportar dados</h2>
    <label>Período<select id="export-period"><option value="all">Todo o histórico</option>
      <option value="range">Período personalizado</option></select></label>
    <div class="stack" id="export-range" hidden>
      <label>Data inicial<input type="date" id="from" value="${localDate()}"></label>
      <label>Data final<input type="date" id="until" value="${localDate()}"></label>
    </div>
    <button class="primary" id="export-json">Exportar backup JSON</button>
    <button class="secondary" id="export-csv">Exportar planilha CSV</button>
    <p class="muted">O JSON contém dados pessoais em texto legível. Guarde uma cópia segura fora do aparelho. O CSV serve para consultar lançamentos em planilhas.</p>
  </section>
  <section class="stack panel"><h2>Restaurar dados</h2>
    <p class="muted">Selecione um JSON de até 32 MiB. Confira os totais e o período antes de substituir seus dados.</p>
    <input id="restore-file" type="file" accept=".json,application/json" hidden>
    <button class="secondary" id="restore-button">Escolher arquivo JSON</button>
    <p id="restore-status" role="status" hidden></p>
  </section>
  <section class="stack panel"><h2>Backup externo</h2>
    <label class="check">Lembrete diário<input id="reminder" type="checkbox" role="switch"></label>
    <p class="muted" id="due"></p>
    <p id="requested"></p><p id="verified"></p><p id="external"></p>
    <p class="muted">Selecione a última cópia completa salva para conferir o conteúdo. A verificação não comprova onde o arquivo está guardado.</p>
    <input id="verify-file" type="file" accept=".json,application/json" hidden>
    <button class="secondary" id="verify-button">Verificar arquivo salvo</button>
    <button class="secondary" id="declare" hidden>Declaro que guardei esta cópia fora do aparelho</button>
    <p id="verify-status" role="status" hidden></p>
  </section>
  <section class="stack panel"><h2>Cópias neste aparelho</h2>
    <p class="muted">O app guarda uma cópia diária ao ser usado e uma anterior à restauração. A próxima de cada tipo substitui a anterior. Troca, roubo, formatação, limpeza ou uso em janela anônima podem levar à perda de todo o histórico e dessas cópias.</p>
    <p id="daily-error" class="negative" hidden></p>
    <button class="secondary" id="daily" hidden></button>
    <button class="secondary" id="undo" hidden></button>
  </section>`
  const el = id => root.querySelector('#'+id)
  async function refresh() {
    const [last,verified,external,reminder,daily,undo,due] = await Promise.all([
      ...['full','verified','external','reminder','daily','undo'].map(k => vault(k)),reminderText()
    ])
    el('reminder').checked = reminder !== false
    el('due').textContent = due
    el('due').hidden = !due
    el('requested').textContent = 'Exportação completa solicitada · '+display(last?.export_requested_at)
    el('verified').textContent = 'Última verificação de arquivo · '+display(verified?.at)
    el('external').textContent = 'Cópia externa declarada por você · '+display(external?.external_backup_confirmed_at)
    el('declare').hidden = !verified || last?.sha !== verified.sha || external?.sha === verified.sha
    el('daily-error').hidden = !dailyError
    el('daily-error').textContent = dailyError
    for (const [key,item,title] of [['daily',daily,'Restaurar cópia diária'],['undo',undo,'Recuperar dados anteriores']]) {
      el(key).hidden = !item
      if (item) el(key).textContent = title+' de '+display(item.at)
    }
  }
  el('export-period').onchange = event => { el('export-range').hidden = event.target.value === 'all' }
  for (const format of ['csv','json']) {
    const btn = el('export-'+format)
    btn.onclick = async () => {
      btn.disabled = true
      const all = el('export-range').hidden
      try {
        await exportFile(format,all ? null : el('from').value,all ? null : el('until').value)
        await refresh()
      } catch (error) { ctx.report(error) }
      finally { btn.disabled = false }
    }
  }
  el('reminder').onchange = async event => {
    try { await vault('reminder',event.target.checked); await refresh() }
    catch (error) { ctx.report(error) }
  }
  el('declare').onclick = async () => {
    try {
      const last = await vault('full')
      if (!last || last.sha !== (await vault('verified'))?.sha) throw new Error('Verifique o arquivo primeiro.')
      await vault('external',{...last,external_backup_confirmed_at:now()})
      await refresh()
      el('verify-status').textContent = 'Declaração registrada.'
    } catch (error) { ctx.report(error) }
  }
  async function process(kind,file) {
    const verify = kind === 'verify'
    const status = el(verify ? 'verify-status' : 'restore-status')
    status.hidden = false
    status.textContent = 'Conferindo dados…'
    ctx.setBusy(true)
    root.inert = true
    let success = false
    try {
      const result = await task(kind,file,async question => {
        const ok = await ctx.confirm(question,true)
        if (ok) status.textContent = 'Restaurando… Mantenha o app aberto.'
        return ok
      })
      if (verify) status.textContent = 'Arquivo confere com a última exportação. SHA-256: '+result.slice(0,16)+'…'
      else if (result) { await ctx.changed(); success = true }
      else status.hidden = true
      if (!success) await refresh()
    } catch (error) {
      status.textContent = errorText(error)
      status.scrollIntoView({block:'center'})
    } finally { root.inert = false; ctx.setBusy(false) }
    if (success) { ctx.back(); ctx.notify('Backup restaurado.') }
  }
  for (const kind of ['verify','restore']) {
    const input = el(kind+'-file')
    el(kind+'-button').onclick = () => input.click()
    input.onchange = () => {
      const file = input.files[0]
      input.value = ''
      if (file) process(kind,file)
    }
  }
  for (const kind of ['daily','undo']) el(kind).onclick = () => process(kind)
  await refresh()
  const preparing = dailyCopy()
  if (preparing) await preparing.then(refresh)
}
