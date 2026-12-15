// Todos os valores financeiros são centavos inteiros. null = valor não informado.
export const BASE = Object.freeze(['99', 'inDrive', 'Uber', 'Particular'])
export const PLATFORMS=[...BASE]
export const catalog=p=>p.catalog||BASE.map(id=>({id,name:id,color:'',kind:'auto'}))
let labels=new Map(),profile='driver'
export function configure(p){
  const list=catalog(p)
  labels=new Map(list.map(x=>[x.id,x]))
  PLATFORMS.splice(0,PLATFORMS.length,...labels.keys())
  profile=p.profile||'driver'
}
export const titleOf=id=>labels.get(id)?.name||id
export const colorOf=id=>labels.get(id)?.color||''
export const unit=(many=false)=>profile==='delivery'?(many?'entregas':'entrega'):profile==='both'?(many?'registros':'registro'):(many?'corridas':'corrida')
export function activity(id){
  const k=labels.get(id)?.kind
  return k==='delivery'||k==='driver'||k==='both'?k:profile
}
export const typeName=k=>k==='delivery'?'Entrega':k==='both'?'Registro':'Corrida'
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s/g,'')
export const archived=id=>labels.get(id)?.archived===true
const validPlatform=id=>typeof id==='string'&&(BASE.includes(id)||/^p-[a-f0-9-]{36}$/.test(id))
function checkedCatalog(list){
  const ids=new Set(),names=new Set()
  const out=list.map(({id,name,color,kind,archived})=>{
    check(validPlatform(id)&&!ids.has(id))
    check(typeof name==='string'&&name.trim()===name&&name.length>0&&name.length<=48&&!/[\x00-\x1f]/.test(name))
    check(!names.has(normalize(name)),'Já existe uma plataforma com esse nome.')
    check(typeof color==='string'&&(!color||/^#[a-f0-9]{6}$/i.test(color))&&['driver','delivery','both','auto'].includes(kind))
    ids.add(id);names.add(normalize(name))
    check(archived===undefined||typeof archived==='boolean')
    return {id,name,color,kind,...(archived?{archived:true}:{})}
  })
  return out
}
export const defaults = Object.freeze({
  values: false, hidden: Object.freeze([]), goalType: 'rides', rides: 40, revenue: 35000, theme: 'dark'
})
const NAME = 'alphilla-contador'
const FORMAT = 1
const LAST_MS = 253402300799999 // 31/12/9999, 23h59min59s999 UTC
const ALL = ['entries', 'goals', 'settings']
const ARCHIVE = [...ALL, 'shifts']
let allowed = () => typeof document === 'undefined' || !document.querySelector('meta[name="alphilla-dev"],meta[name="alphilla-preview"]')
export function setWritePolicy(checkAccess) { allowed = checkAccess }
function requireWrite() {
  check(allowed(), 'Somente leitura. Veja seu acesso em Configurações.')
}
const pad = n => String(n).padStart(2, '0')
export function localDate(d = new Date()) {
  return [String(d.getFullYear()).padStart(4, '0'), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
export function localTime(d = new Date()) {
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':')
}

function check(ok, text = 'Dados inválidos. Confira os campos.') {
  if (!ok) throw new Error(text)
}
function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000')) return false
  const d = new Date(date + 'T00:00:00Z')
  return !isNaN(+d) && d.toISOString().slice(0, 10) === date
}
function bounds(start, end) {
  check(validDate(start) && validDate(end) && start <= end, 'Período inválido.')
  return IDBKeyRange.bound(start, end)
}
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
function goalFields({ goalType, rides, revenue }) {
  check(['rides', 'revenue'].includes(goalType) && integer(rides, 1, 9999)
    && integer(revenue, 1, 999999999), 'Confira as metas de corridas e faturamento.')
  return { goalType, rides, revenue }
}
function preferences(prefs) {
  // Instalações e backups anteriores à escolha de tema usam o visual original.
  const { values, hidden, theme = defaults.theme } = prefs
  check(theme === 'light' || theme === 'dark', 'Tema inválido.')
  const list=checkedCatalog(catalog(prefs))
  check(typeof values === 'boolean' && Array.isArray(hidden)
    && hidden.every(p => list.some(x=>x.id===p)) && new Set(hidden).size === hidden.length)
  const result = { values, hidden: [...hidden], theme, ...goalFields(prefs) }
  if(prefs.catalog)result.catalog=list
  if(prefs.profile){check(['driver','delivery','both'].includes(prefs.profile));result.profile=prefs.profile}
  if (prefs.schedule !== undefined) {
    const {enabled, start, end} = prefs.schedule
    const valid = t => typeof t === 'string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t)
    check(typeof enabled === 'boolean' && valid(start) && valid(end) && start !== end,'Confira os horários da jornada.')
    result.schedule = {enabled,start,end}
  }
  return result
}
function validateEntry({ id, type, platform, amount, description, date, time, created, activity:kind }, ids=PLATFORMS) {
  check(typeof id === 'string' && /^[\w-]{1,128}$/.test(id) && integer(created, 0, LAST_MS))
  check(validDate(date) && typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time),
    'Confira a data e o horário.')
  check(typeof description === 'string' && description.length <= 4096, 'Descrição inválida ou muito longa.')
  if (type === 'ride') {
    check(ids.includes(platform), 'Plataforma inválida.')
    check(amount === null || integer(amount, 0, 999999999), 'Valor da corrida inválido.')
  } else {
    check(type === 'expense' && platform === '')
    check(integer(amount, 1, 999999999), 'Informe uma despesa maior que zero.')
  }
  check(kind===undefined||['delivery','both','driver'].includes(kind))
  return { id, type, platform, amount, description, date, time, created,...(kind?{activity:kind}:{}) }
}

let connection
function open() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 3)
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result
      if (oldVersion < 1) {
        db.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date')
        db.createObjectStore('goals', { keyPath: 'date' })
        db.createObjectStore('settings')
      }
      if (oldVersion < 2) {
        // Novos índices são preenchidos a partir dos registros já existentes.
        const entries = request.transaction.objectStore('entries')
        entries.createIndex('platformDate', ['platform', 'date', 'time', 'created'])
        entries.createIndex('typeDate', ['type', 'date'])
      }
      if (oldVersion < 3) {
        const shifts = db.createObjectStore('shifts', { keyPath:'id' })
        shifts.createIndex('date', 'date')
        shifts.createIndex('start', 'start', {unique:true})
        shifts.createIndex('active', 'active', {unique:true})
      }
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = db.onclose = () => { connection = undefined; db.close() }
      resolve(db)
    }
  }).catch(error => { connection = undefined; throw error })
  return connection
}
function read(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
// Uma edição, seus metadados e a meta do dia são gravados na mesma transação.
// Só confirmamos a operação na interface após o commit do IndexedDB.
async function run(stores, write, action) {
  const db = await open()
  const tx = write ? db.transaction(stores, 'readwrite', { durability: 'strict' })
    : db.transaction(stores, 'readonly')
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error || new Error('Operação interrompida.'))
  })
  try {
    const result = await action(Object.fromEntries(stores.map(name => [name, tx.objectStore(name)])))
    await done
    return result
  } catch (error) {
    try { tx.abort() } catch { /* transação já encerrada */ }
    await done.catch(() => {})
    if (error.name === 'AbortError' && tx.error) error = tx.error
    if (error.name === 'QuotaExceededError') throw new Error('Sem espaço para salvar. Libere espaço no dispositivo.')
    if (error.name === 'ConstraintError') throw new Error('O backup contém lançamentos já existentes fora do período. Nada foi alterado.')
    throw error
  }
}
const prefsOf = async settings => preferences((await read(settings.get('prefs'))) || defaults)
async function snapshot({ settings, goals }, date, save = true) {
  const existing = await read(goals.get(date))
  if (existing) return existing
  let prior
  if (date < localDate()) prior = (await read(goals.openCursor(IDBKeyRange.upperBound(date), 'prev')))?.value
  const goal = { date, ...goalFields(prior || await prefsOf(settings)) }
  if (save) goals.put(goal)
  return goal
}
export async function init() {
  navigator.storage?.persist?.().catch(() => {})
  return run(['settings', 'goals'], true, async stores => {
    await snapshot(stores, localDate())
    return prefsOf(stores.settings)
  })
}
// Antes do primeiro desenho, reconcilie referências da V6 em uma transação.
// O cursor salta para a próxima plataforma sem ler as corridas individualmente.
function referenced(entries){
  return new Promise((resolve,reject)=>{
    const ids=new Set(), q=entries.index('platformDate').openKeyCursor()
    q.onerror=()=>reject(q.error)
    q.onsuccess=()=>{
      const c=q.result
      if(!c)return resolve(ids)
      const id=c.key[0]
      if(validPlatform(id))ids.add(id)
      c.continue([id,[]])
    }
  })
}
function recoverCatalog(raw,refs){
  const list=[],ids=new Set(),names=new Set()
  const add=(source,missing=false)=>{
    const id=source?.id
    if(!validPlatform(id)||ids.has(id))return
    const base=BASE.includes(id)?id:'Recuperada '+(list.length+1)
    let name=typeof source.name==='string'?source.name.trim():''
    if(!name||name.length>48||/[\x00-\x1f]/.test(name))name=base
    const original=name
    for(let i=2;names.has(normalize(name));i++)name=original.slice(0,38)+' ('+i+')'
    names.add(normalize(name));ids.add(id)
    const kind=['auto','driver','delivery','both'].includes(source.kind)?source.kind:'auto'
    const color=typeof source.color==='string'&&/^#[a-f0-9]{6}$/i.test(source.color)?source.color:''
    list.push({id,name,kind,color,...(missing||source.archived===true?{archived:true}:{})})
  }
  const original=Array.isArray(raw.catalog)?raw.catalog:catalog(defaults)
  for(const item of original)add(item)
  const hidden=Array.isArray(raw.hidden)?[...new Set(raw.hidden.filter(validPlatform))]:[]
  for(const id of [...hidden,...refs])add({id},true)
  const repaired={...defaults,...raw,hidden,catalog:list}
  if(typeof repaired.values!=='boolean')repaired.values=defaults.values
  if(!['dark','light'].includes(repaired.theme))repaired.theme=defaults.theme
  if(!['rides','revenue'].includes(repaired.goalType))repaired.goalType=defaults.goalType
  if(!integer(repaired.rides,1,9999))repaired.rides=defaults.rides
  if(!integer(repaired.revenue,1,999999999))repaired.revenue=defaults.revenue
  if(repaired.schedule!==undefined){
    try{preferences({...defaults,schedule:repaired.schedule})}catch{delete repaired.schedule}
  }
  if(!['both','driver','delivery'].includes(repaired.profile))delete repaired.profile
  return preferences(repaired)
}
export function startup(){
  const date=localDate()
  return run(ALL,true,async stores=>{
    const {settings,entries}=stores
    const [raw,done,rows]=await Promise.all([read(settings.get('prefs')),read(settings.get('catalog61')),read(entries.index('date').getAll(date))])
    let config
    try{config=preferences(raw??defaults)}catch{/* preservar o original antes do reparo */}
    if(!done||!config||rows.some(x=>x.type==='ride'&&!catalog(config).some(p=>p.id===x.platform))){
      const refs=await referenced(entries)
      if(!config||[...refs].some(id=>!catalog(config).some(x=>x.id===id))){
        config=recoverCatalog(raw??defaults,refs)
        if(raw&&!await read(settings.get('before61')))settings.put(raw,'before61')
        settings.put(config,'prefs')
      }
      settings.put(true,'catalog61')
    }
    const goal=await snapshot(stores,date)
    try{goalFields(goal)}catch{
      settings.put(goal,'before61-goal-'+date)
      Object.assign(goal,goalFields(config))
      stores.goals.put(goal)
    }
    return {config,date,upgraded:!!done,data:{entries:rows.sort(latest),goal}}
  })
}
export const getPrefs = () => run(['settings'], false, ({ settings }) => prefsOf(settings))
export function savePrefs(patch) {
  if (['goalType','rides','revenue','schedule','catalog','profile'].some(key => key in patch)) requireWrite()
  const date = localDate()
  return run(['settings', 'goals'], true, async ({ settings, goals }) => {
    const old = await prefsOf(settings)
    if(patch.original)check(patch.original===JSON.stringify([catalog(old),old.hidden]),'Lista alterada em outra aba. Reabra as plataformas.')
    const next = preferences({ ...old, ...patch })
    if (patch.catalog) check(catalog(old).every(item=>next.catalog?.some(x=>x.id===item.id)), 'Lista alterada. Reabra as plataformas.')
    if (next.goalType === 'revenue' && old.goalType !== 'revenue') next.values = true
    settings.put(next, 'prefs')
    if (['goalType', 'rides', 'revenue'].some(key => key in patch)) {
      goals.put({ date, ...goalFields(next) })
    }
    return next
  })
}

const desc = (a, b) => a < b ? 1 : a > b ? -1 : 0
const latest = (a, b) => desc(a.date, b.date) || desc(a.time, b.time) || desc(a.created, b.created) || desc(a.id, b.id)
export function day(date = localDate()) {
  check(validDate(date), 'Data inválida.')
  const today = date === localDate()
  return run(ALL, today, async stores => {
    const [entries, goal] = await Promise.all([
      read(stores.entries.index('date').getAll(date)), snapshot(stores, date, today)
    ])
    return { entries: entries.sort(latest), goal }
  })
}
async function select({ entries, goals }, keyRange) {
  const [rows, targets] = await Promise.all([
    read(entries.index('date').getAll(keyRange)), read(goals.getAll(keyRange))
  ])
  return { entries: rows.sort(latest), goals: targets.reverse() }
}
export function range(start, end) {
  const keyRange = bounds(start, end)
  return run(['entries', 'goals'], false, stores => select(stores, keyRange))
}

// Desempata toques gravados no mesmo milissegundo, inclusive entre abas.
async function reserve(settings, n) {
  const last = await read(settings.get('last'))
  const first = Math.max(Date.now(), last <= LAST_MS - n ? last + 1 : 0)
  settings.put(first + n - 1, 'last')
  return first
}
export function putEntry(input, expected) {
  requireWrite()
  const now = new Date()
  return run(ALL, true, async stores => {
    const { entries, settings } = stores
    const previous = input.id ? await read(entries.get(input.id)) : null
    if (expected) check(JSON.stringify(previous) === JSON.stringify(expected), 'Registro alterado. Volte e confira antes de editar.')
    check(!input.id || previous, 'Lançamento já removido. Atualize a consulta.')
    const row = {
      platform: '', description: '', amount: null, date: localDate(now), time: localTime(now),
      ...previous, ...input, id: previous?.id ?? crypto.randomUUID(),
      created: previous?.created ?? await reserve(settings, 1)
    }
    if (typeof row.time === 'string' && row.time.length === 5) row.time += ':00'
    if(row.type==='ride'&&(!previous||previous.platform!==row.platform))row.activity=activity(row.platform)
    if(row.type==='ride'&&previous?.platform!==row.platform)check(catalog(await prefsOf(settings)).some(p=>p.id===row.platform&&!p.archived),'Plataforma alterada. Atualize a tela.')
    const entry = validateEntry(row)
    await snapshot(stores, entry.date)
    if (previous) entries.put(entry)
    else entries.add(entry)
    return entry
  })
}
export function removeEntry(id, expected) {
  requireWrite()
  return run(['entries'], true, async ({ entries }) => {
    if (expected) check(JSON.stringify(await read(entries.get(id))) === JSON.stringify(expected),
      'Registro alterado. Volte e confira antes de excluir.')
    await read(entries.delete(id))
  })
}
export function restoreEntry(entry){
  requireWrite()
  return run(ALL,true,async stores=>{
    const prefs=await prefsOf(stores.settings)
    const known=catalog(prefs).map(x=>x.id)
    const rows=(Array.isArray(entry)?entry:[entry]).map(x=>validateEntry(x,known))
    for(const date of new Set(rows.map(row=>row.date)))await snapshot(stores,date)
    for(const row of rows)stores.entries.add(row)
  })
}
function platformRange(date, platform) {
  check(PLATFORMS.includes(platform) && validDate(date))
  return IDBKeyRange.bound([platform, date], [platform, date, []])
}
export function undoRide(date, platform) {
  requireWrite()
  const keyRange = platformRange(date, platform)
  return run(['entries'], true, async ({ entries }) => {
    const cursor = await read(entries.index('platformDate').openCursor(keyRange, 'prev'))
    if (!cursor) return null
    cursor.delete()
    return cursor.value
  })
}
export function setCount(date, platform, count, expectedIds, expectedRows) {
  requireWrite()
  const keyRange = platformRange(date, platform)
  check(integer(count, 0, 9999), 'Informe uma quantidade de 0 a 9.999.')
  const time = localTime()
  return run(ALL, true, async stores => {
    const { entries, settings } = stores
    check(catalog(await prefsOf(settings)).some(p=>p.id===platform&&!p.archived),'Atualize as plataformas.')
    const index=entries.index('platformDate')
    const rows=expectedRows && (await read(index.getAll(keyRange))).reverse()
    if(rows)check(JSON.stringify(rows)===JSON.stringify(expectedRows),'Registros alterados. Confira novamente.')
    const ids=rows?rows.map(x=>x.id).reverse():await read(index.getAllKeys(keyRange))
    if (expectedIds) {
      const existing = new Set(expectedIds)
      check(ids.length === existing.size && ids.every(id => existing.has(id)),
        'Os lançamentos mudaram. Confira a quantidade e tente novamente.')
    }
    const delta = count - ids.length
    if (delta > 0) {
      await snapshot(stores, date)
      const created = await reserve(settings, delta)
      for (let i = 0; i < delta; i++) {
        entries.add({ id: crypto.randomUUID(), type: 'ride', platform, date, time, activity:activity(platform),
          amount: null, description: '', created: created + i })
      }
    } else {
      for (let i = count; i < ids.length; i++) entries.delete(ids[i])
    }
    return count
  })
}

function validateShift({id,date,start,end}) {
  check(typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))
  check(validDate(date) && integer(start,0,LAST_MS) && (end === null || integer(end,start,LAST_MS)))
  return {id,date,start,end,...(end === null ? {active:1} : {})}
}
export function recentShifts() {
  return run(['shifts'],false,async ({shifts}) => {
    const rows = []
    await new Promise((resolve,reject) => {
      const request = shifts.index('start').openCursor(null,'prev')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor || rows.length >= 30) return resolve()
        rows.push(cursor.value)
        cursor.continue()
      }
    })
    return rows
  })
}
export function changeShift(activeId) {
  requireWrite()
  const now = Date.now()
  return run(['shifts'],true,async ({shifts}) => {
    const active = await read(shifts.index('active').get(1))
    check(active?.id === activeId, 'A jornada mudou em outra janela. Confira o horário.')
    if (active) {
      check(now >= active.start, 'Confira o relógio do aparelho antes de encerrar.')
      shifts.put(validateShift({...active,end:now}))
    } else {
      const last = (await read(shifts.index('start').openCursor(null,'prev')))?.value
      check(!last || (now > last.start && now >= last.end), 'Confira a hora da última jornada.')
      shifts.add(validateShift({id:crypto.randomUUID(),date:localDate(new Date(now)),start:now,end:null}))
    }
  })
}
async function archive(stores,keyRange) {
  const [prefs, shifts, data] = await Promise.all([prefsOf(stores.settings),
    read(stores.shifts.index('date').getAll(keyRange)), select(stores,keyRange)])
  return {prefs,shifts,...data}
}
export function backup(start = null, end = null) {
  const keyRange = start === null && end === null ? undefined : bounds(start, end)
  return run(ARCHIVE, false, async stores => ({
    app: NAME, version: FORMAT, exportedAt: new Date().toISOString(), start, end,
    ...await archive(stores,keyRange)
  }))
}
export function validateBackup(obj) {
  try {
    check(obj?.app === NAME && obj.version === FORMAT)
    const { start, end, exportedAt } = obj
    const full = start === null && end === null
    check(full || (validDate(start) && validDate(end) && start <= end))
    check(typeof exportedAt === 'string' && !isNaN(Date.parse(exportedAt)))
    check(Array.isArray(obj.entries) && Array.isArray(obj.goals))
    const inside = date => full || (date >= start && date <= end)
    const dates = new Set()
    const goals = obj.goals.map(item => {
      const { date } = item
      check(validDate(date) && inside(date) && !dates.has(date))
      dates.add(date)
      return { date, ...goalFields(item) }
    })
    const ids = new Set()
    const prefs=preferences(obj.prefs)
    const known=catalog(prefs).map(x=>x.id)
    const entries = obj.entries.map(item => {
      const entry = validateEntry(item,known)
      check(!ids.has(entry.id) && dates.has(entry.date))
      ids.add(entry.id)
      return entry
    })
    const result = { app: NAME, version: FORMAT, exportedAt, start, end, entries, goals, prefs }
    if ('shifts' in obj) {
      check(Array.isArray(obj.shifts))
      result.shifts = obj.shifts.map(validateShift)
      for (const shift of result.shifts) {
        check(inside(shift.date) && !ids.has(shift.id))
        ids.add(shift.id)
      }
      validateTimeline(result.shifts)
    }
    return result
  } catch {
    throw new Error('Backup inválido, incompatível ou com registros duplicados. Nada foi alterado.')
  }
}
function validateTimeline(rows) {
  const sorted = [...rows].sort((a,b) => a.start-b.start)
  for (let i=1; i<sorted.length; i++) {
    const prev = sorted[i-1]
    check(prev.end !== null && prev.end <= sorted[i].start && prev.start < sorted[i].start, 'Conflito entre jornadas.')
  }
}
export function restore(obj, expected) {
  const { start, end, entries, goals, prefs, shifts } = validateBackup(obj)
  return run(ARCHIVE, true, async stores => {
    if (expected) {
      const current = await archive(stores)
      for (const key of ['entries','prefs','goals','shifts']) {
        check(JSON.stringify(current[key]) === JSON.stringify(expected[key]), 'Os dados mudaram. Confira o arquivo e tente novamente.')
      }
    }
    // Arquivos antigos não contêm jornadas. Mantemos as atuais nesse caso.
    if (shifts) {
      if (start === null) stores.shifts.clear()
      else {
        const ids = await read(stores.shifts.index('date').getAllKeys(bounds(start,end)))
        for (const id of ids) stores.shifts.delete(id)
        validateTimeline([...await read(stores.shifts.getAll()),...shifts])
      }
      for (const row of shifts) stores.shifts.add(row)
    }
    if (start === null) {
      stores.entries.clear()
      stores.goals.clear()
      stores.settings.clear()
      stores.settings.put(prefs, 'prefs')
    } else {
      const current=await prefsOf(stores.settings), list=catalog(current)
      const added=catalog(prefs).filter(x=>!list.some(y=>y.id===x.id))
      if(added.length)stores.settings.put(preferences({...current,catalog:[...list,...added]}),'prefs')
      // Arquivo parcial mantém as preferências e todos os dias fora do período.
      const keyRange = bounds(start, end)
      const ids = await read(stores.entries.index('date').getAllKeys(keyRange))
      for (const id of ids) stores.entries.delete(id)
      stores.goals.delete(keyRange)
    }
    for (const goal of goals) stores.goals.add(goal)
    let last = 0
    for (const entry of entries) {
      stores.entries.add(entry)
      last = Math.max(last, entry.created)
    }
    const previous = start === null ? 0 : (await read(stores.settings.get('last'))) ?? 0
    if (last > previous) stores.settings.put(last, 'last')
  })
}
function quoted(value) {
  // Impede que uma descrição livre vire fórmula no Excel ou LibreOffice.
  const safe = /^\s*[=+\-@]|^[\t\r\n]/.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}
const decimal = cents => cents == null ? '' : Math.floor(cents / 100) + ',' + pad(cents % 100)
export function toCSV({ entries, goals, prefs={} }) {
  const names=new Map(catalog(prefs).map(x=>[x.id,x.name]))
  const byDate = new Map(goals.map(g => [g.date, g]))
  const lines = ['Data;Hora;Tipo;Plataforma;Valor (R$);Descrição;Meta de corridas;Meta de faturamento (R$);ID']
  for (const e of entries) {
    const goal = byDate.get(e.date)
    lines.push([e.date.split('-').reverse().join('/'), e.time, e.type === 'ride' ? typeName(e.activity) : 'Despesa',
      BASE.includes(e.platform)&&names.get(e.platform)===e.platform?e.platform:quoted(names.get(e.platform)||e.platform), decimal(e.amount), quoted(e.description), goal?.goalType === 'rides' ? goal.rides : '',
      goal?.goalType === 'revenue' ? decimal(goal.revenue) : '', quoted(e.id)].join(';'))
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

// Leitura em blocos no Worker de recordes. Não guarda descrições no resumo.
export const goalsBefore=date=>run(['goals'],false,({goals})=>read(goals.getAll(IDBKeyRange.upperBound(date,true))))
export async function scanRides(before,visit) {
  let cursor
  do {
    const block=await run(['entries'],false,({entries})=>
      read(entries.getAll(cursor ? IDBKeyRange.lowerBound(cursor,true) : undefined,512)))
    for (const row of block) if(row.date < before) visit(row)
    cursor=block.length===512 ? block[511].id : null
  } while(cursor)
}
