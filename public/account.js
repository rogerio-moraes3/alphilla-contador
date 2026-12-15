import { enabled } from './access.js'
import { request, reconcile, view } from './lease.js'
import { escapeHTML, money } from './ui.js'

import { ROUTES as prices } from './plans.js'
const date = time => new Date(time).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',hour12:false})
const button = (id,text,style='secondary') =>
  `<button id="account-${id}" type="button" class="${style}">${text}</button>`
const panel = content => `<section class="panel stack">${content}</section>`
const valid = intent => intent && prices[intent.route] === intent.amount && intent.currency === 'BRL'
const note='<p class="muted">Homologação · pagamentos desativados.</p>'
let activeView
window.addEventListener('accesschange', () => activeView?.())

export function openAccount(root,ctx) {
  if (!enabled) return
  let selection, busy = false, message = ''
  const page = document.createElement('div')
  page.className = 'stack'
  root.replaceChildren(page)

  let recovery=''
  function details(info) {
    return panel(`<h2 id="account-state">${info.label}</h2>
      ${info.active ? `<p>${info.state==='FREE_TRIAL_ACTIVE'?'7 dias grátis, sem cartão ou renovação automática. Teste até':'Revalidar online até'} ${date(info.exp)}.</p>`
       : '<p>Somente leitura. Histórico e backup continuam disponíveis. Conecte-se para ativar ou verificar sua licença.</p>'}
      ${button('restore',info.account?'Verificar licença':'Ativar 7 dias grátis','primary')}
      ${info.active && info.state.endsWith('_LIFETIME')?button('transfer','Gerar código para outro aparelho'):''}
      ${recovery?`<p>Guarde em segredo. Válido uma vez por 10 minutos.</p><code style="overflow-wrap:anywhere">${escapeHTML(recovery)}</code>`:''}
      <details><summary>Recuperar licença</summary>
      <p>Abra pelo ícone instalado. Gere um código no aparelho anterior. Recuperar a licença não recupera o histórico. Transfira o histórico separadamente com o backup JSON.</p>
      <label>Código de transferência<input id="transfer-code" autocomplete="off"></label>
      ${button('recover','Ativar neste aparelho')}</details>`)
  }
  function plansPage(info) {
    if (info.invalid || (info.state.endsWith('_LIFETIME') && !info.active)) return ''
    if (info.state === 'PREMIUM_LIFETIME') return ''
    if (info.state === 'BASIC_LIFETIME') return panel('<p>Upgrade para Premium temporariamente indisponível.</p>')
    if (selection) return panel(`<h3>Você escolheu Basic</h3>
      <p>Quer trocar pelo Premium por ${money(prices.PREMIUM_POPUP)} no total? A oferta substitui o Basic.</p><p>Inclui PDF, recordes e compartilhamento de desempenho.</p>
      ${button('offer','Premium por ' + money(prices.PREMIUM_POPUP),'primary')}
      ${button('decline','Manter Basic por ' + money(prices.BASIC_DIRECT))}
      ${button('cancel','Voltar aos planos','')}`)
    return panel(`<h3>Compra única</h3><p>Planos vitalícios. Sem mensalidade.</p>
      ${button('basic','Basic por ' + money(prices.BASIC_DIRECT))}
      ${button('premium','Premium por ' + money(prices.PREMIUM_DIRECT))}`)
  }
  function draw(){
    if(!page.isConnected){activeView=null;return}
    const info=view()
    const state=({open:'Aguardando confirmação',pending:'Pagamento pendente',approved:'Pagamento confirmado',failed:'Pagamento não concluído',refunded:'Reembolsado',chargeback:'Pagamento contestado'})[info.lastIntent?.state]
    const status=state?panel('<p>'+state+' · '+money(info.lastIntent.amount)+'</p>'):''
    page.innerHTML=note+status+(message?`<p role="status">${escapeHTML(message)}</p>`:'')+details(info)+plansPage(info)
  }
  activeView=()=>{if(!busy&&!page.querySelector('details[open]'))draw()}
  async function createIntent(route){
    const result=await request('intent',{route,selection})
    if(!valid(result)||result.route!==route||!result.url||new URL(result.url).protocol!=='https:')throw Error('Checkout indisponível.')
    sessionStorage.setItem('alphilla.pending','1')
    location.assign(result.url)
  }
  async function perform(action){
    if(action==='transfer'){recovery=(await request('transfer',{})).code;return}
    if(action==='recover')return reconcile('recover',{code:page.querySelector('#transfer-code').value.trim()})
    if(action==='restore')return view().account ? reconcile('restore',{}) : reconcile('trial',{})
    if(action==='cancel'){selection=null;return}
    if (action === 'basic') {
      const result = await request('basic',{})
      selection = result.selection
      return
    }
    if (action === 'offer') return createIntent('PREMIUM_POPUP')
    if (action === 'decline') return createIntent('BASIC_DIRECT')
    if (action === 'premium') return createIntent('PREMIUM_DIRECT')

  }
  page.onclick = async event => {
    const el = event.target.closest('button')
    if (!el || busy) return
    busy = true
    message = ''
    page.querySelectorAll('button,select').forEach(control => control.disabled = true)
    try { await perform(el.id.slice(8)) }
    catch (error) {
      message = error.message
      selection = null
    } finally {
      busy = false
      if (page.isConnected) {
        draw()
        window.scrollTo(0,0)
      }
    }
  }
  draw()
}
