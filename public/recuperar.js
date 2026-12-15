// Rota independente dos módulos da tela inicial. Não toca em preferências ou licença.
async function repair(){
  const reg=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
  if(!reg.installing&&!reg.waiting)await reg.update()
  const next=reg.installing||reg.waiting
  if(next)await new Promise((resolve,reject)=>{
    const check=()=>{
      if(next.state==='installed')next.postMessage('activate-repair')
      if(next.state==='activated')resolve()
      if(next.state==='redundant')reject(Error())
    }
    next.onstatechange=check
    check()
  })
  location.replace('./')
}
const warn=()=>{document.querySelector('[role=status]').textContent='Feche outras janelas do contador, confira a conexão e tente novamente.'}
setTimeout(warn,20000)
repair().catch(warn)
