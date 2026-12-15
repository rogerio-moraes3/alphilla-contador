import {statusLabel} from './access.js'
import {escapeHTML as esc} from './ui.js'
const release=JSON.parse(document.querySelector('meta[name=release]')?.content||'null')
const id=r=>r.version+' · '+r.build
let deferred,showing=false
function send(sw,message){
  return new Promise((ok,fail)=>{
    const ch=new MessageChannel()
    const timer=setTimeout(()=>fail(Error('Reabra o aplicativo para concluir.')),5000)
    ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();ok(e.data)}
    sw.postMessage(message,[ch.port2])
  })
}
function safe(){
  const $=id=>document.getElementById(id)
  return !$('home').inert&&$('ride').hidden&&!$('expense-amount').value&&!$('description').value&&
    $('restore-row').hidden&&!document.querySelector('dialog[open]')&&
    ($('admin').hidden||!!$('check-update')||!!$('offline'))&&!document.querySelector('[data-saving],#spend button:disabled,#ride button:disabled')
}
export async function offer(reg,manual=false){
  const sw=reg.waiting
  if(!sw||showing||(!manual&&deferred===sw))return
  if(!safe()){
    if(manual)throw Error('Conclua o lançamento antes de atualizar.')
    return
  }
  showing=true
  try{
    const r=await send(sw,'release')
    if(!r||!safe()||reg.waiting!==sw)return
    const dialog=document.createElement('dialog')
    dialog.id='new-version'
    dialog.innerHTML=`<div class="stack"><h2>NOVA ATUALIZAÇÃO DISPONÍVEL</h2><b>${esc(id(r))}</b>
      <p>${esc(r.news)}</p><p>${esc(r.fix)}</p><p role="status"></p>
      <button class="primary">Atualizar agora</button><button class="secondary">Atualizar mais tarde</button></div>`
    document.body.append(dialog)
    dialog.onclose=()=>{deferred=sw;dialog.remove();showing=false}
    dialog.querySelector('.secondary').onclick=()=>dialog.close()
    dialog.querySelector('.primary').onclick=async()=>{
      const status=dialog.querySelector('[role=status]')
      const buttons=dialog.querySelectorAll('button')
      const block=e=>e.preventDefault()
      dialog.oncancel=block
      buttons.forEach(b=>b.disabled=true)
      const reload=()=>location.reload()
      navigator.serviceWorker.addEventListener('controllerchange',reload,{once:true})
      try{
        status.textContent='Atualizando…'
        if(!await send(sw,'install-now'))throw Error('Feche as outras janelas do contador e tente novamente.')
      }catch(e){
        navigator.serviceWorker.removeEventListener('controllerchange',reload)
        status.textContent=e.message
        dialog.oncancel=null
        buttons.forEach(b=>b.disabled=false)
      }
    }
    dialog.showModal()
  }finally{showing=!!document.getElementById('new-version')}
}
export function about(root,open){
  root.className='panel stack'
  const summary=release?esc(id(release)):'Ambiente local'
  root.innerHTML=`<h2>Alphilla Contador</h2><strong id="installed">Versão ${summary}</strong>
    <p>${release?esc(release.date):''}</p><p id="license-info"></p>
    <button id="check-update" class="primary">Verificar atualizações</button><p role="status"></p>
    <details><summary>Histórico de atualizações</summary>
    ${release?'<p>'+summary+' · '+esc(release.news)+' '+esc(release.fix)+'</p>':''}
    <p>6.2 · Jogos, medalhas e desafios entre amigos.</p>
    <p>6.1 · Recuperação de cache e exclusão de plataformas com histórico preservado.</p>
    <p>6.0 · Plataformas personalizadas, perfis e PDF.</p></details>
    <button class="secondary" data-nav="backup">Backup e restauração</button>
    <button class="secondary" data-nav="help">Suporte</button>`
  const license=()=>{root.querySelector('#license-info').textContent='Plano e licença · '+(statusLabel()==='Teste ativo'?'Premium em teste · 7 dias grátis':statusLabel()||'Uso local')}
  license()
  for(const b of root.querySelectorAll('[data-nav]'))b.onclick=()=>open(b.dataset.nav)
  root.querySelector('#check-update').onclick=async()=>{
    const line=root.querySelector('[role=status]')
    line.textContent='Verificando…'
    try{
      const reg=await navigator.serviceWorker.getRegistration()
      if(!reg)throw Error('O acesso offline ainda não está pronto.')
      if(!reg.waiting){
        if(!navigator.onLine)throw Error('Conecte-se para verificar atualizações.')
        await reg.update()
      }
      if(reg.waiting){line.textContent='Atualização disponível.';await offer(reg,true)}
      else if(reg.installing){
        line.textContent='Baixando e verificando…'
        const worker=reg.installing
        worker.addEventListener('statechange',()=>{
          if(worker.state==='redundant')line.textContent='Falha na verificação. A versão atual foi mantida.'
          if(worker.state==='installed')line.textContent='Atualização disponível.'
        })
      }else line.textContent='Versão atualizada.'
    }catch(e){line.textContent=e.message}
    if(root.isConnected)license()
  }
}
