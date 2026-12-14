import { recentShifts, changeShift } from './db.js'
import { brDate } from './ui.js'
import { canWrite } from './access.js'

const instant = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',hourCycle:'h23'})
const duration = ms => {
  const seconds = Math.max(0,Math.floor(ms/1000))
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export async function openShifts(root,ctx) {
  let active, busy = false
  root.className = 'stack'
  async function draw() {
    const rows = await recentShifts()
    if (!root.isConnected) return
    active = rows.find(s => s.end === null)
    const completed = rows.filter(s=>s.end !== null)
    root.innerHTML = `<section class="panel stack">
      <h2>${active ? 'Jornada em andamento' : 'Nenhuma jornada aberta'}</h2>
      ${active ? '<p>Início em ' + instant.format(active.start) + '</p><h2 class="lime" id="elapsed"></h2>' : ''}
      <button class="primary" id="shift-action">${active ? 'Encerrar jornada' : 'Iniciar jornada'}</button>
      <p class="muted">A jornada é opcional. Ela continua depois da meia-noite e com o app fechado. Os totais diários seguem o calendário.</p>
      </section>
      <h3>Jornadas recentes</h3>
      ${completed.map(s => `<article class="panel stack">
        <h3>${brDate(s.date)} <span class="lime">(${duration(s.end-s.start)})</span></h3>
        <p>Início em ${instant.format(s.start)}<br>Fim em ${instant.format(s.end)}</p></article>`).join('')
        || '<p class="muted">Nenhuma jornada encerrada.</p>'}`
    tick()
    root.querySelector('#shift-action').onclick = async () => {
      if (busy) return
      if (!canWrite()) return ctx.notify('Somente leitura. Confira seu acesso.')
      busy = true
      try { await changeShift(active?.id); await ctx.changed() }
      catch (error) { ctx.report(error) }
      finally { busy = false; await draw() }
    }
  }
  function tick() {
    if (!active) return
    const diff = Date.now()-active.start
    root.querySelector('#elapsed').textContent = diff < 0 ? 'Confira a hora do aparelho' : duration(diff)
  }
  await draw()
  const timer = setInterval(() => {
    if (!root.isConnected) clearInterval(timer)
    else if (!document.hidden) tick()
  },1000)
}
