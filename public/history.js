import {premium} from './access.js'
import * as dbModule from './db.js'
import { BASE,unit,typeName,titleOf,colorOf,PLATFORMS, localDate, localTime, day, range, putEntry, removeEntry, setCount } from './db.js'
import { money, parseMoney, escapeHTML, brDate } from './ui.js'

// Aritmética de datas em UTC para não perder dias ao atravessar o horário de verão.
const numberOfDay = date => Date.parse(date + 'T00:00:00Z') / 86400000
const first = numberOfDay('0001-01-01')
const last = numberOfDay('9999-12-31')
const dateOf = n => new Date(Math.min(last, Math.max(first, n)) * 86400000).toISOString().slice(0, 10)
const valid = date => Number.isInteger(numberOfDay(date)) && dateOf(numberOfDay(date)) === date
const fold = text => text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const two = n => String(n).padStart(2, '0')
const yearOf = n => String(n).padStart(4, '0')

export function periodBounds(period, anchor, end = anchor) {
  if (!valid(anchor)) return null
  if (period === 'custom') return valid(end) && end >= anchor ? [anchor, end] : null
  if (period === 'week') {
    const monday = numberOfDay(anchor) - (numberOfDay(anchor) - first) % 7
    return [dateOf(monday), dateOf(monday + 6)]
  }
  const year = anchor.slice(0, 4)
  if (period === 'month') {
    const month = Number(anchor.slice(5, 7))
    return [anchor.slice(0, 7) + '-01', month === 12 ? year + '-12-31' :
      dateOf(numberOfDay(year + '-' + two(month + 1) + '-01') - 1)]
  }
  if (period === 'year') return [year + '-01-01', year + '-12-31']
  return [anchor, anchor]
}

function move(anchor, period, direction) {
  if (period === 'year') return yearOf(Math.min(9999, Math.max(1, +anchor.slice(0, 4) + direction))) + '-01-01'
  const [start, end] = periodBounds(period, anchor)
  return dateOf(numberOfDay(direction < 0 ? start : end) + direction)
}

const empty = () => ({ rides: 0, revenue: 0, expenses: 0 })
function include(total, entry) {
  if (entry.type === 'ride') {
    total.rides++
    total.revenue += entry.amount ?? 0
  } else total.expenses += entry.amount
}

export function summarize({ entries, goals }, { type = '', platform = '', search = '' } = {}) {
  const complete = new Map()
  for (const entry of entries) {
    if (entry.type !== 'ride') continue
    if (!complete.has(entry.date)) complete.set(entry.date, empty())
    include(complete.get(entry.date), entry)
  }
  const reached = goals.filter(goal => (complete.get(goal.date)?.[goal.goalType] || 0) >= goal[goal.goalType])
  const all = empty(), worked = empty(), rows = []
  const platforms = Object.fromEntries(PLATFORMS.map(p => [p, empty()]))
  const query = fold(search)
  let missing = 0
  for (const entry of entries) {
    if (type && entry.type !== type) continue
    if (platform && entry.platform !== platform) continue
    if (query && (entry.type !== 'expense' || !fold(entry.description || '').includes(query))) continue
    rows.push(entry)
    include(all, entry)
    if (complete.has(entry.date)) include(worked, entry)
    if (entry.type === 'ride') {
      if(!Object.hasOwn(platforms,entry.platform))Object.defineProperty(platforms,entry.platform,{value:empty(),enumerable:true})
      include(platforms[entry.platform], entry)
      if (entry.amount == null) missing++
    }
  }
  const valued = all.rides - missing
  return { rows, all, worked, platforms, missing, complete, reached: reached.length,
    ticket: valued ? Math.round(all.revenue / valued) : null }
}

const currency = amount => amount == null ? 'Não informado' : money(amount)
const archived = dbModule.archived || (()=>false)
const platformLabel = p => `<b class="hist-brand hist-p${BASE.indexOf(p)}" style="color:${colorOf(p)}">${escapeHTML(titleOf(p))}</b>`
const platformOptions = (all=true,current)=>PLATFORMS.filter(p=>all||!archived(p)||p===current).map(p => `<option value="${p}">${escapeHTML(titleOf(p))}</option>`).join('')
const plural=()=>unit(true)[0].toUpperCase()+unit(true).slice(1)
const metric = (label, value, color = '') => `<div class="hist-metric"><span>${label}</span><b class="${color}">${value}</b></div>`
const avgCount = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const avg = (value, days, monetary = true) => !days ? '—' : monetary
  ? money(Math.sign(value) * Math.round(Math.abs(value) / days) || 0) : avgCount.format(value / days)

function report(stats, start, end, goals, filtered) {
  const { all, worked, platforms, missing, complete, reached, ticket } = stats
  const days = numberOfDay(end) - numberOfDay(start) + 1
  const balance = all.revenue - all.expenses
  const goal = days === 1 && goals.find(g => g.date === start)
  const summary = goal ? (goal.goalType === 'rides'
    ? `${complete.get(start)?.rides || 0} / ${goal.rides} ${unit(true)}`
    : `${money(complete.get(start)?.revenue || 0)} / ${money(goal.revenue)}`) : ''
  const averageRow = (label, a, b, monetary) => `<tr><th>${label}</th><td>${avg(a, days, monetary)}</td><td>${avg(b, complete.size, monetary)}</td></tr>`
  return `<section class="panel stack">
    <h3>${days === 1 ? brDate(start) : brDate(start) + ' a ' + brDate(end)}</h3>
    <div class="hist-totals">
      ${metric(plural(), all.rides)}
      ${metric('Receitas', money(all.revenue), 'positive')}
      ${metric('Despesas', money(all.expenses), 'negative')}
      ${metric('Saldo', money(balance), balance < 0 ? 'negative' : balance ? 'hist-accent' : 'zero')}
    </div>
    <table class="hist-table"><thead><tr><th>Plataforma</th><th>${plural()}</th><th>Receitas</th></tr></thead>
      <tbody>${Object.keys(platforms).filter(p=>!archived(p)||platforms[p].rides).map(p => `<tr><th>${platformLabel(p)}</th><td>${platforms[p].rides}</td><td>${money(platforms[p].revenue)}</td></tr>`).join('')}</tbody>
    </table>
    <div class="hist-totals">
      ${metric(plural()+' sem valor informado', missing)}
      ${metric('Ticket médio', ticket == null ? '—' : money(ticket))}
      ${metric('Dias com meta atingida', reached)}
      ${goal ? metric(reached ? 'Meta atingida' : 'Meta do dia', summary, reached ? 'hist-accent' : '') : ''}
    </div>
    <p class="muted hist-note">O ticket médio inclui apenas ${unit(true)} com valor informado.${filtered ? ' A meta considera os registros do dia, sem filtros.' : ''}</p>
  </section>
  ${days === 1 ? '' : `<section class="panel stack">
    <h3>Médias diárias</h3>
    <table class="hist-table">
      <thead><tr><th>Dias</th><th>Corridos<br>(${days})</th><th>Trabalhados<br>(${complete.size})</th></tr></thead>
      <tbody>${averageRow(plural(), all.rides, worked.rides, false)}
      ${averageRow('Receitas', all.revenue, worked.revenue)}
      ${averageRow('Despesas', all.expenses, worked.expenses)}
      ${averageRow('Saldo', balance, worked.revenue - worked.expenses)}</tbody>
    </table>
    <p class="muted hist-note">Dias corridos incluem todo o período. Dias trabalhados incluem somente datas com ${unit()} em qualquer plataforma, mesmo antes dos filtros.</p>
  </section>`}`
}

function renderList(container, rows, edit, page) {
  const limit = 25
  page.index = Math.max(0, Math.min(page.index, Math.ceil(rows.length / limit) - 1))
  const start = page.index * limit
  const visible = rows.slice(start, start + limit)
  container.innerHTML = `<h3>Lançamentos (${rows.length})</h3>
    ${!rows.length ? '<p class="panel muted">Nenhum lançamento encontrado.</p>' :
    `<div class="hist-entries">${visible.map((entry, i) => {
      const expense = entry.type === 'expense'
      const seq=page.filter?typeName(entry.activity)+' '+(rows.length-start-i)+' · ':''
      const title = expense ? escapeHTML(entry.description || 'Despesa sem descrição') : platformLabel(entry.platform)
      return `<button type="button" data-row="${i}">
        <span><strong>${seq}${title}</strong><small class="muted">${brDate(entry.date)} · ${entry.time.slice(0, 5)}</small></span>
        <b class="${expense ? 'negative' : entry.amount == null ? 'muted' : 'positive'}">${currency(entry.amount)}</b>
        <span class="hist-arrow" aria-hidden="true">›</span></button>`
    }).join('')}</div>`}
    ${rows.length > limit ? `<div class="hist-pages"><button class="secondary" type="button" data-step="-1" ${!start ? 'disabled' : ''}>Anterior</button>
    <span>${page.index + 1} / ${Math.ceil(rows.length / limit)}</span>
    <button class="secondary" type="button" data-step="1" ${start + limit >= rows.length ? 'disabled' : ''}>Próxima</button></div>` : ''}`
  container.onclick = event => {
    const button = event.target.closest('button')
    if (!button || button.disabled) return
    if (button.dataset.row != null) edit(visible[+button.dataset.row], page.filter?rows.length-start-Number(button.dataset.row):null)
    if (button.dataset.step) {
      page.index += +button.dataset.step
      renderList(container, rows, edit, page)
      container.scrollIntoView({ block: 'start' })
    }
  }
}

const dateLimits = 'min="0001-01-01" max="9999-12-31"'
const arrows = input => `<div class="hist-date"><button type="button" class="secondary" aria-label="Período anterior" data-shift="-1">‹</button>
  ${input}<button type="button" class="secondary" aria-label="Próximo período" data-shift="1">›</button></div>`

function dateFields(period, anchor, end) {
  if (period === 'custom') return `<div class="pair hist-range">
    <label>Data inicial<input type="date" name="anchor" ${dateLimits} value="${anchor}"></label>
    <label>Data final<input type="date" name="until" ${dateLimits} value="${end}"></label></div>`
  if (period === 'year') return arrows(`<input aria-label="Ano" type="number" name="anchor" min="1" max="9999" inputmode="numeric" value="${anchor.slice(0, 4)}">`)
  if (period === 'month') return arrows(`<input aria-label="Mês e ano" type="month" name="anchor" min="0001-01" max="9999-12" value="${anchor.slice(0, 7)}">`)
  return arrows(`<input aria-label="${period === 'week' ? 'Dia da semana desejada' : 'Data'}" type="date" name="anchor" ${dateLimits} value="${anchor}">`)
}

const filters = `<label>Período<select name="period">
  <option value="day">Dia</option><option value="week">Semana · seg. a dom.</option>
  <option value="month">Mês</option><option value="year">Ano</option>
  <option value="custom">Período personalizado</option></select></label>`
const moreFilters = ()=>`<details class="hist-filters"><summary>Filtros e pesquisa</summary><div class="stack">
  <div class="pair"><label>Tipo<select name="kind">
    <option value="">Todos</option><option value="ride">${plural()}</option><option value="expense">Despesas</option></select></label>
    <label>Plataforma<select name="platform"><option value="">Todas</option>${platformOptions()}</select></label></div>
  <label>Descrição da despesa<input type="search" name="query" placeholder="Ex. combustível" autocomplete="off"></label>
  <button type="button" class="secondary" data-action="clear">Limpar filtros</button>
</div></details>`
const actions = ()=>`<div class="pair"><button type="button" class="primary" data-action="ride">+ ${plural().slice(0,-1)}</button>
  <button type="button" class="secondary" data-action="expense">+ Despesa</button></div>
  <button type="button" class="secondary" data-action="count">Corrigir quantidade de ${unit(true)}</button>`

export function openHistory(root, ctx, kind = '') { return mount(root, ctx, false, kind) }
export function openEditor(root, ctx) { return mount(root, ctx, true) }

function mount(root, ctx, editing, kind = '') {
  const view = document.createElement('div')
  view.className = 'hist stack'
  view.innerHTML = `<form class="panel stack" autocomplete="off">
    ${editing ? '<h3>Data dos lançamentos</h3>' : filters}
    <div data-fields></div>${editing ? actions() : moreFilters()}
    </form>
    <div class="stack" data-results aria-live="polite"></div>
    <section class="stack" data-list></section>`
  root.replaceChildren(view)
  const form = view.querySelector('form'), fields = view.querySelector('[data-fields]')
  const results = view.querySelector('[data-results]'), list = view.querySelector('[data-list]')
  const controls = form.elements
  if (kind) {
    controls.kind.value = kind
    controls.kind.disabled = true
    if (kind === 'ride') controls.query.closest('label').hidden = true
    else controls.platform.closest('label').hidden = true
  }
  if(ctx.filter){
    controls.platform.value=ctx.filter
    form.hidden=true
  }
  const page = { index: 0,filter:ctx.filter }
  let anchor = localDate(), end = anchor, period = 'day', followsToday = !!kind
  let bounds, data, request = 0
  const showFields = () => { fields.innerHTML = dateFields(period, anchor, end) }
  const edit = (entry,no) => detail(root, ctx, view, refresh, entry,undefined,no)
  function draw() {
    if (!data || !bounds || !view.isConnected) return
    if (editing) {
      results.hidden = true
      renderList(list, data.entries, edit, page)
      return
    }
    const type = controls.kind.value, platform = controls.platform.value, search = controls.query.value.trim()
    const filtered = !!(type || platform || search)
    form.querySelector('summary').textContent = filtered ? 'Filtros ativos · editar' : 'Filtros e pesquisa'
    const stats = summarize(data, { type, platform, search })
    if (kind) {
      const rides = kind === 'ride'
      const total = rides ? stats.all.revenue : stats.all.expenses
      results.innerHTML = `<section class="panel stack">
        <h3>${brDate(bounds[0])}${bounds[0] === bounds[1] ? '' : ' a ' + brDate(bounds[1])}</h3>
        ${metric(rides ? 'Receitas' : 'Despesas',money(total),rides ? 'positive' : 'negative')}
        ${rides ? metric(plural(), stats.all.rides) + metric('Sem valor informado', stats.missing) : metric('Gastos', stats.rows.length)}
      </section>`
    } else results.innerHTML = report(stats, ...bounds, data.goals, filtered)
    if(!kind&&premium())for(const detail of (type==='expense'? [false]:[false,true])){
      const btn=document.createElement('button')
      btn.className='secondary'
      btn.id=detail?'income-pdf':'report-pdf'
      btn.textContent=detail?'Registros de receitas em PDF':'Relatório em PDF'
      btn.onclick=async()=>{
        btn.disabled=true
        try{const pdf=await import('./pdf.js');if(btn.isConnected&&premium())await pdf.show(btn,stats,bounds,ctx)}
        catch(e){ctx.report(e)}finally{btn.disabled=false}
      }
      results.append(btn)
    }
    renderList(list, stats.rows, edit, page)
  }
  async function refresh(newDate) {
    if (followsToday && anchor !== localDate()) {
      anchor = end = localDate()
      page.index = 0
      showFields()
    }
    if (editing && newDate && newDate !== anchor) {
      anchor = newDate
      page.index = 0
      showFields()
    }
    const id = ++request
    bounds = periodBounds(period, anchor, end)
    data = null
    list.replaceChildren()
    results.hidden = false
    form.querySelectorAll('[data-action="count"],[data-action="ride"],[data-action="expense"]').forEach(btn => { btn.disabled = !bounds })
    if (!bounds) {
      results.textContent = period === 'custom' ? 'Escolha duas datas em ordem cronológica.' : 'Selecione uma data válida.'
      return
    }
    results.replaceChildren()
    try {
      const result = editing ? await day(anchor) : await range(...bounds)
      if (id !== request || !view.isConnected) return
      data = result
      draw()
    } catch (err) {
      if (id === request) results.textContent = 'Falha ao consultar os lançamentos. Tente novamente.'
      console.error(err)
    }
  }
  function updateDate() {
    followsToday = false
    const input = controls.anchor
    const value = input.value
    anchor = period === 'month' ? value + '-01' : period === 'year' ? yearOf(+value) + '-01-01' : value
    if (!input.validity.valid || !valid(anchor)) anchor = ''
    if (period === 'custom') end = controls.until.value
    page.index = 0
    refresh()
  }
  form.onsubmit = event => { event.preventDefault(); updateDate() }
  form.onchange = event => {
    const name = event.target.name
    if (name === 'query') return
    page.index = 0
    if (name === 'period') {
      followsToday = false
      period = controls.period.value
      if (!valid(anchor)) anchor = localDate()
      if (!valid(end) || end < anchor) end = anchor
      showFields()
      return refresh()
    }
    if (name === 'anchor' || name === 'until') return updateDate()
    if (name === 'kind') {
      if (controls.kind.value !== 'ride') controls.platform.value = ''
      if (controls.kind.value !== 'expense') controls.query.value = ''
    }
    if (name === 'platform' && controls.platform.value) {
      controls.kind.value = 'ride'
      controls.query.value = ''
    }
    draw()
  }
  form.oninput = event => {
    if (event.target.name !== 'query') return
    if (controls.query.value.trim()) {
      controls.kind.value = 'expense'
      controls.platform.value = ''
    }
    page.index = 0
    draw()
  }
  form.onclick = event => {
    const button = event.target.closest('button')
    if (!button || button.disabled) return
    const { shift, action } = button.dataset
    if (shift) {
      followsToday = false
      anchor = move(anchor || localDate(), period, +shift)
      page.index = 0
      showFields()
      return refresh()
    }
    if (action === 'clear') {
      controls.kind.value = kind
      controls.platform.value = controls.query.value = ''
      page.index = 0
      return draw()
    }
    if (action === 'count') {
      if (data) detail(root, ctx, view, refresh, { type: 'count', date: anchor }, data.entries)
      return
    }
    if (action === 'ride' || action === 'expense') edit({ type: action, date: anchor, time: localTime() })
  }
  showFields()
  if (ctx.onRefresh) {
    ctx.onRefresh(() => { if (view.isConnected) return refresh() })
  }
  return refresh()
}

const platformField = current=>`<label>Plataforma<select required name="platform">${platformOptions(false,current)}</select></label>`
function fieldsFor(entry) {
  const ride = entry.type === 'ride'
  if (entry.type === 'count') return `
    <h2>Corrigir quantidade</h2>
    <p class="muted">${brDate(entry.date)}</p>
    ${platformField()}
    <p data-current></p>
    <label>Nova quantidade<input name="count" type="number" min="0" max="9999" required inputmode="numeric"></label>
    <p class="muted hist-note">Ao aumentar, serão criados registros individuais sem valor informado. Ao diminuir, os registros mais recentes e seus respectivos valores serão excluídos.</p>`
  return `<h2>${entry.id ? 'Editar' : 'Nova'} ${ride ? unit() : 'despesa'}</h2>
    ${ride ? platformField(entry.platform) : ''}
    <label>Valor (R$)${ride ? ' · opcional' : ''}
      <input name="amount" type="text" inputmode="decimal" placeholder="0,00" ${ride ? '' : 'required'}></label>
    ${ride ? '<p class="muted hist-note">Deixe em branco se o valor não foi informado.</p>' :
      '<label>Descrição (opcional)<textarea name="description" maxlength="4096" rows="2"></textarea></label>'}
    <div class="pair hist-range">
      <label>Data<input type="date" name="date" ${dateLimits} value="${entry.date}" required></label>
      <label>Horário<input type="time" name="time" step="1" value="${entry.time}" required></label>
    </div>`
}

function scrollParent(element) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (['scroll', 'auto'].includes(getComputedStyle(node).overflowY)) return node
  }
  return document.scrollingElement
}

function detail(root, ctx, view, refresh, entry, entries,no) {
  const scroller = scrollParent(view), previousScroll = scroller.scrollTop
  const form = document.createElement('form')
  form.className = 'hist panel stack'
  form.autocomplete = 'off'
  const count = entry.type === 'count', ride = entry.type === 'ride'
  const noun = ride ? unit() : 'despesa'
  form.innerHTML = `${fieldsFor(entry)}
    <p role="alert" class="negative" hidden></p>
    <button type="submit" class="primary">${count ? 'Salvar quantidade' : 'Salvar ' + noun}</button>
    <button type="button" class="secondary" data-cancel>Cancelar</button>
    ${entry.id ? `<button type="button" class="danger" data-delete>Excluir ${noun}</button>` : ''}`
  if(no){
    form.querySelector('h2').textContent=typeName(entry.activity)+' '+no+' · '+titleOf(entry.platform)+' · '+entry.time.slice(0,5)
    const submit=form.querySelector('[type=submit]')
    submit.textContent='Editar valor'
    form.querySelector('[data-delete]').textContent='Excluir registro'
    for(const key of ['platform','date','time'])form.elements[key].closest('label').hidden=true
  }
  const inputs = form.elements
  const error = form.querySelector('[role="alert"]')
  let pending = false, matching
  if (count) {
    inputs.platform.onchange = () => {
      matching = entries.filter(e => e.platform === inputs.platform.value)
      inputs.count.value = matching.length
      form.querySelector('[data-current]').textContent = 'Quantidade atual — ' + matching.length
    }
    inputs.platform.onchange()
  } else {
    if (ride) inputs.platform.value = entry.platform || inputs.platform.options[0]?.value || ''
    else inputs.description.value = entry.description || ''
    if (entry.amount != null) inputs.amount.value = (entry.amount / 100).toFixed(2).replace('.', ',')
  }
  root.replaceChildren(form)
  scroller.scrollTop = 0

  async function close(updated, newDate) {
    if (pending || !form.isConnected) return
    ctx.setBack(null)
    root.replaceChildren(view)
    if (updated || ctx.onRefresh) await refresh(newDate)
    if (view.isConnected) scroller.scrollTop = previousScroll
  }
  const cancel = () => close(false)
  ctx.setBack(cancel)
  form.querySelector('[data-cancel]').onclick = cancel
  if (entry.id) form.querySelector('[data-delete]').onclick = () => save(true)
  form.onsubmit = event => { event.preventDefault(); save(false) }

  async function save(deleting) {
    if (pending) return
    pending = true
    error.hidden = true
    const fields = [...inputs]
    for (const field of fields) field.disabled = true
    let newDate = entry.date
    try {
      if (deleting) {
        const title = ride ? typeName(entry.activity)+' '+(no||entry.id.slice(0,8))+' de '+titleOf(entry.platform) : 'despesa'
        const value = entry.amount == null ? 'sem valor informado' : 'de ' + money(entry.amount)
        if (!await ctx.confirm(`Excluir ${title} ${value} em ${brDate(entry.date)} às ${entry.time.slice(0, 5)}?`)) return
        await removeEntry(entry.id,entry)
      } else if (count) {
        const next = Number(inputs.count.value), platform = inputs.platform.value
        if (next < matching.length) {
          const removed = matching.slice(0, matching.length - next)
          const total = removed.reduce((sum, row) => sum + (row.amount ?? 0), 0)
          const text = removed.length === 1 ? 'o registro mais recente' : 'os ' + removed.length + ' registros mais recentes'
          if (!await ctx.confirm(`Excluir ${text} de ${titleOf(platform)} em ${brDate(entry.date)}? A receita será reduzida em ${money(total)}.`)) return
        }
        await setCount(entry.date, platform, next, null, matching)
        if(next<matching.length)ctx.undo(matching.slice(0,matching.length-next))
      } else {
        const raw = inputs.amount.value.trim()
        const amount = raw ? parseMoney(raw) : null
        if (!(ride && !raw) && (!Number.isSafeInteger(amount) || amount < (ride ? 0 : 1) || amount > 999999999)) {
          throw new Error(ride ? 'Confira o valor do registro.' : 'Informe uma despesa maior que zero.')
        }
        newDate = inputs.date.value
        await putEntry({ ...entry, date: newDate, time: inputs.time.value,
          platform: ride ? inputs.platform.value : '', description: ride ? '' : inputs.description.value.trim(), amount }, entry.id ? entry : null)
      }
    } catch (err) {
      error.textContent = err.message || 'Falha ao salvar. Tente novamente.'
      error.hidden = false
      return
    } finally {
      pending = false
      for (const field of fields) field.disabled = false
    }
    if(deleting)ctx.undo(entry)
    else ctx.notify(count ? 'Quantidade atualizada.' : 'Lançamento salvo.')
    ctx.changed()
    await close(true, newDate)
  }
}
