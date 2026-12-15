const email='alphillacontador@gmail.com'
export function guide(install){
 if(document.getElementById('guide'))return
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 const embedded=/WhatsApp|Instagram|FBAN|FBAV|TikTok|Bytedance|; wv\)/i.test(navigator.userAgent+' '+document.referrer)
 const dlg=document.createElement('dialog')
 dlg.id='guide'
 const steps=ios?['Abra este link no Safari.','Toque em Compartilhar.','Selecione Adicionar à Tela de Início.','Confirme em Adicionar.']:
 ['No Chrome, toque em ⋮ no canto superior direito.','Selecione Instalar aplicativo ou Adicionar à tela inicial.','Confirme a instalação.','Abra pelo ícone na tela inicial.']
 dlg.innerHTML=`<div class="stack"><img src="./car.svg" width="48" alt=""><h2>Instale o Alphilla Contador no seu ${ios?'iPhone':'celular'}.</h2>
 ${embedded?'<b>Abra no navegador externo antes de instalar.</b>':''}
 ${steps.map((s,i)=>'<p><b class="lime">'+(i+1)+'.</b> '+s+'</p>').join('')}
 <p class="muted">Instale primeiro e abra pelo ícone antes de ativar. No iPhone, o Safari e o app podem usar espaços separados. Exporte o backup JSON antes de mudar de navegador. Se o histórico não aparecer, restaure a cópia. Transfira a licença paga em Acesso e planos.</p>
 <button class="primary" id="now" ${install.prompt?'':'hidden'}>Instalar agora</button><button class="secondary" id="later">Fechar</button></div>`
 document.body.append(dlg)
 dlg.onclose=()=>dlg.remove()
 dlg.querySelector('#later').onclick=()=>dlg.close()
 dlg.querySelector('#now').onclick=()=>{const p=install.prompt;install.prompt=null;dlg.close();p?.prompt()}
 dlg.showModal()
 try{localStorage.setItem('install-guide','1')}catch{}
}
export function help(root,ctx,account){
 root.className='panel stack'
 root.innerHTML=`<details open><summary>Como utilizar o aplicativo</summary><p>Com o veículo parado, use + para registrar e − para escolher o que corrigir. Ative Sim para informar valores. Toque no rodapé para conferir os lançamentos. Exporte backups regularmente.</p></details>
 <button class="secondary" id="guide-open">Instalar aplicativo</button>
 <button class="secondary" id="recover-access">Recuperar acesso</button>
 <p>Sua opinião é importante para nós. Ajude-nos a construir um aplicativo cada vez melhor para motoristas e entregadores.</p>
 ${['Dúvida','Sugestão de melhoria','Relato de problema'].map((s,i)=>`<a class="mail" href="mailto:${email}?subject=${encodeURIComponent('Alphilla Contador — '+s)}">${['Dúvidas e atendimento','Sugestões de melhoria','Relatar um problema'][i]}</a>`).join('')}
 <span>${email}</span><button id="copy-email" class="secondary">Copiar e-mail</button>`
 root.querySelector('#copy-email').onclick=async()=>{try{await navigator.clipboard.writeText(email);ctx.notify('E-mail copiado.')}catch{ctx.notify('Selecione o endereço para copiar.')}}
 root.querySelector('#guide-open').onclick=()=>guide(ctx.install)
 root.querySelector('#recover-access').onclick=account
}
