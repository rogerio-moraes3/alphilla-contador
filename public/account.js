import { enabled, cloud } from './access.js'
import { request, reconcile, view } from './lease.js'
import { escapeHTML, money } from './ui.js'

// Simulação local. Os preços do servidor são conferidos antes de exibir a intenção.
// A autorização só muda pela resposta validada em lease.js.
import { ROUTES as prices } from './plans.js'
const plans = {BASIC_DIRECT:'Basic',PREMIUM_POPUP:'Premium',PREMIUM_DIRECT:'Premium',BASIC_TO_PREMIUM:'Upgrade para Premium'}
const date = time => new Date(time).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',hour12:false})
const button = (id,text,style='secondary') =>
  `<button id="account-${id}" type="button" class="${style}">${text}</button>`
const panel = content => `<section class="panel stack">${content}</section>`
const valid = intent => intent && prices[intent.route] === intent.amount && intent.currency === 'BRL'
const note = cloud ? '<p class="muted">Homologação · pagamentos desativados.</p>' : '<p class="muted">Simulador local com contas fictícias. Nenhuma cobrança será realizada.</p>'
let activeView
window.addEventListener('accesschange', () => activeView?.())

export function openAccount(root,ctx) {
  if (!enabled) return
  let account, selection, order, payment, busy = false, message = ''
  const page = document.createElement('div')
  page.className = 'stack'
  root.replaceChildren(page)

  let email=''
  function login() {
    if(cloud)return panel(`<h2>Entrar ou recuperar acesso</h2>
      <label>E-mail<input id="email" autocomplete="email" type="email" value="${escapeHTML(email)}"></label>
      ${button('otp','Receber código')}
      <label>Código do e-mail<input id="otp" autocomplete="one-time-code" inputmode="numeric"></label>
      ${button('verify','Entrar','primary')}
      <p>A primeira entrada cria sua conta. A licença é recuperada pelo e-mail. O histórico pessoal precisa do backup JSON.</p>`)
    return panel(`<h2>Acesso de teste</h2>
      <label>Conta fictícia<select id="account-user">
        <option value="ana">Ana</option><option value="bia">Bia</option>
        <option value="caio">Caio</option><option value="expirada">Teste vencido</option>
      </select></label>
      ${button('login','Entrar no simulador','primary')}
      <p class="muted">O teste começa somente após ativação. Você pode consultar, exportar e restaurar os dados locais sem entrar.</p>`)
  }
  function details(info) {
    const trial = info.state === 'NOT_ACTIVATED'
    return panel(`<h2 id="account-state">${info.label}</h2>
      <p>${cloud?"Conta verificada":"Conta fictícia de "+escapeHTML(info.account)}</p>
      ${trial ? `<p>Use o aplicativo por 7 dias a partir da ativação, sem cartão ou renovação automática.</p>
        ${button('trial','Ativar 7 dias grátis','primary')}` : ''}
      ${info.active ? `<p class="muted">${info.state === 'FREE_TRIAL_ACTIVE' ? 'Teste até' : 'Autorização offline até'} ${date(info.exp)}.</p>` :
        '<p class="muted">Somente leitura. Histórico, exportação, backup e restauração continuam disponíveis.</p>'}
      ${button('restore','Recuperar acesso')}
      <p class="muted">A recuperação valida a licença online. Seus lançamentos ficam neste navegador. Para trocar de celular, leve o backup JSON.</p>
      ${button('logout','Sair desta conta','')}`)
  }
  function plansPage(info) {
    if (info.invalid || (info.state.endsWith('_LIFETIME') && !info.active)) return ''
    if (info.state === 'PREMIUM_LIFETIME') return ''
    if (info.state === 'BASIC_LIFETIME') return panel(`<h3>Mudar de plano</h3>
      <p>Upgrade em pagamento único para quem possui Basic ativo.</p>
      ${button('upgrade','Premium por ' + money(prices.BASIC_TO_PREMIUM),'primary')}`)
    if (selection) return panel(`<h3>Você escolheu Basic</h3>
      <p>Quer trocar pelo Premium por ${money(prices.PREMIUM_POPUP)} no total? A oferta substitui o Basic.</p><p>Inclui recordes, cartão de desempenho e desafios privados.</p>
      ${button('offer','Premium por ' + money(prices.PREMIUM_POPUP),'primary')}
      ${button('decline','Manter Basic por ' + money(prices.BASIC_DIRECT))}
      ${button('cancel','Voltar aos planos','')}`)
    return panel(`<h3>Simular compra única</h3><p>Planos vitalícios. Sem mensalidade.</p>
      ${button('basic','Basic por ' + money(prices.BASIC_DIRECT))}
      ${button('premium','Premium por ' + money(prices.PREMIUM_DIRECT))}`)
  }
  function simulation() {
    const approved = payment === 'approved'
    return panel(`<h3>${plans[order.route]} por ${money(order.amount)}</h3>
      <p id="account-payment">${approved ? 'Aprovação simulada.' : payment === 'pending' ?
        'Pix simulado pendente. Aguardando confirmação.' : 'Pedido fictício. Nenhum pagamento confirmado.'}</p>
      ${approved ? button('refunded','Simular reembolso') + button('chargeback','Simular contestação') + button('cancel','Voltar à conta','') :
        button('pending','Simular Pix pendente') + button('approved','Simular aprovação','primary') + button('failed','Simular falha')}`)
  }
  function draw() {
    if (!page.isConnected) { activeView = null; return }
    const info = view()
    if (account !== info.account) {
      account = info.account
      selection = order = payment = null
    }
    if (!order && valid(info.lastIntent)) {
      order = info.lastIntent
      payment = 'pending'
    }
    page.innerHTML = note + (message ? `<p role="status">${escapeHTML(message)}</p>` : '') +
      (!account ? login() : (order ? simulation() : plansPage(info)) + details(info))
  }
  activeView = () => { if (!busy) draw() }

  async function createIntent(route) {
    const result = await request('intent',selection ? {route,selection} : {route})
    if (!valid(result) || route !== result.route) throw Error('Pedido divergente. Recupere o acesso para consultar o servidor.')
    selection = null
    order = result
    payment = null
  }
  async function perform(action) {
    if(action==='otp'||action==='verify'){
      email=page.querySelector('#email').value.trim()
      if(action==='verify')return reconcile('login',{email,code:page.querySelector('#otp').value.trim()})
      await request('otp',{email})
      message='Confira seu e-mail.'
      return
    }
    if (action === 'login') return reconcile('login',{account:page.querySelector('#account-user').value})
    if (action === 'cancel') { selection = order = payment = null; return }
    if (action === 'trial' || action === 'logout' || action === 'restore') {
      selection = order = payment = null
      return reconcile(action,{})
    }
    if (action === 'basic') {
      const result = await request('basic',{})
      selection = result.selection
      return
    }
    if (action === 'offer') return createIntent('PREMIUM_POPUP')
    if (action === 'decline') return createIntent('BASIC_DIRECT')
    if (action === 'premium') return createIntent('PREMIUM_DIRECT')
    if (action === 'upgrade') return createIntent('BASIC_TO_PREMIUM')
    if (order && ['pending','approved','failed','refunded','chargeback'].includes(action)) {
      const result = await reconcile('simulate',{reference:order.reference,status:action})
      if (!result) return
      if (result.result !== action) throw Error('Pedido em revisão. Recupere o acesso para consultar a situação da conta.')
      payment = result.result
      if (action !== 'pending' && action !== 'approved') {
        order = null
        message = {failed:'Falha simulada.',refunded:'Reembolso simulado.',chargeback:'Contestação simulada.'}[action]
      }
    }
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
      selection = order = payment = null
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
