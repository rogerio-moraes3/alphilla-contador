import {catalog,BASE} from './db.js'
import {escapeHTML as esc} from './ui.js'
export function open(root,prefs,key,save,history,confirm,add){
 root.className='stack'
 const q=s=>root.querySelector(s)
 if(key==='profile'){
  root.innerHTML='<label>Perfil profissional<select id="profile"><option value="driver">Motorista de aplicativo</option><option value="delivery">Entregador / Motoboy</option><option value="both">Motorista e entregador</option></select></label><p>Escolha o tipo de serviço em Minhas plataformas.</p><button class="primary">Salvar perfil</button>'
  q('select').value=prefs.profile||'driver'
  q('button').onclick=()=>save({profile:q('select').value})
  return
 }
 const active=catalog(prefs).filter(x=>!x.archived)
 const removed=catalog(prefs).filter(x=>x.archived)
 const list=active, hidden=new Set(prefs.hidden.filter(id=>active.some(x=>x.id===id)))
 const original=JSON.stringify([catalog(prefs),prefs.hidden])
 const finish=items=>save({catalog:[...items,...removed],hidden:[...hidden],original})
 function draw(){
  root.innerHTML=`<button class="secondary" id="add-platform">Adicione sua plataforma</button>
  <div class="panel stack">${list.map(({id,name,color},i)=>`
   <div class="line"><label class="check"><span class="brand-${BASE.indexOf(id)}" style="color:${color}">${esc(name)}</span><input type="checkbox" role="switch" value="${id}" ${hidden.has(id)?'':'checked'}></label>
   <button aria-label="Subir" data-move="-1" ${i?'':'disabled'}>↑</button><button aria-label="Descer" data-move="1" ${i+1<list.length?'':'disabled'}>↓</button><button data-edit>Editar</button></div>`).join('')}
   <p class="muted">Ocultar preserva os totais. Salve para aplicar a ordem e a visibilidade.</p>
   <button id="save-platforms" class="primary">Salvar plataformas</button></div>
   ${removed.length?'<details class="panel stack"><summary>Plataformas excluídas</summary>'+removed.map(x=>'<button class="secondary" data-restore="'+x.id+'">Reativar '+esc(x.name)+'</button>').join('')+'</details>':''}
   <button class="secondary" id="filters">Filtrar o histórico</button>`
  root.querySelectorAll('.line').forEach((row,i)=>{
   row.querySelector('input').onchange=({target:t})=>t.checked?hidden.delete(t.value):hidden.add(t.value)
   row.querySelector('[data-edit]').onclick=()=>editor(list[i])
   for(const b of row.querySelectorAll('[data-move]'))b.onclick=()=>{
    list.splice(i+Number(b.dataset.move),0,...list.splice(i,1));draw()
   }
  })
  for(const b of root.querySelectorAll('[data-restore]'))b.onclick=()=>{
    const index=removed.findIndex(x=>x.id===b.dataset.restore)
    if(index<0)return
    const item=removed[index]
    hidden.delete(item.id)
    save({catalog:[...list,{...item,archived:false},...removed.filter(x=>x.id!==item.id)],hidden:[...hidden],original})
  }
  q('#save-platforms').onclick=()=>finish(list)
  q('#filters').onclick=history
  q('#add-platform').onclick=()=>editor()
 }
 function editor(item){
  const data=item||{id:'p-'+crypto.randomUUID(),name:'',color:'#60a5fa',kind:'auto'}
  const options=[...BASE,'iFood','99 Entregas','Keeta','Rappi','Loggi','Lalamove','Pop Drive']
  root.innerHTML=`<form class="panel stack"><h2>${item?'Editar plataforma':'Adicione sua plataforma'}</h2>
  <label ${item?'hidden':''}>Sugestões<select name="suggest"><option value="">Outra plataforma regional</option>${options.filter(n=>!list.some(x=>x.name===n)).map(n=>'<option>'+n+'</option>').join('')}</select></label>
  <label>Nome<input name="brand" required maxlength="48"></label>
  <label>Serviço<select name="kind"><option value="auto">Usar perfil</option><option value="driver">Passageiros</option><option value="delivery">Entregas</option><option value="both">Ambas</option></select></label>
  <div class="colors">${['60a5fa','86efac','fbbf24','fda4af','d8b4fe','67e8f9','fb923c','f472b6'].map(c=>`<button type="button" aria-label="Cor ${c}" data-color="#${c}" style="background:#${c}"></button>`).join('')}</div>
  <h2 id="sample"></h2><button class="primary">Salvar plataforma</button><button type="button" id="cancel">Cancelar</button>
  ${item?'<button type="button" id="remove-platform" class="danger">Excluir plataforma</button>':''}</form>`
  const {brand,kind,suggest}=q('form').elements
  let color=data.color
  brand.value=data.name;kind.value=data.kind
  function preview(){
    q('#sample').textContent=brand.value||'Prévia'
    q('#sample').style.color=color
    for(const b of root.querySelectorAll('[data-color]'))b.setAttribute('aria-pressed',String(b.dataset.color===color))
  }
  suggest.onchange=()=>{brand.value=suggest.value;kind.value=options.indexOf(brand.value)>=4&&brand.value!=='Pop Drive'?'delivery':'auto';preview()}
  brand.oninput=preview
  for(const b of root.querySelectorAll('[data-color]'))b.onclick=()=>{color=b.dataset.color;preview()}
  preview()
  q('#cancel').onclick=draw
  if(item)q('#remove-platform').onclick=async()=>{
    if(!await confirm('Excluir '+item.name+' da lista? O histórico e os valores serão mantidos. Você poderá reativá-la depois.')||!root.isConnected)return
    hidden.delete(item.id)
    finish(list.map(y=>y.id===item.id?{...y,archived:true}:y))
  }
  q('form').onsubmit=e=>{
   e.preventDefault()
   const x={...data,name:brand.value.trim(),color,kind:kind.value}
   finish(item?list.map(y=>y.id===item.id?x:y):[...list,x])
  }
  window.scrollTo(0,0)
 }
 if(add)editor();else draw()
}
