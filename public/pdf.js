import {premium} from './access.js'
import {titleOf,typeName} from './db.js'
import {money,brDate} from './ui.js'

// Cada página A4 é desenhada localmente. Os streams JPEG preservam acentos e nomes Unicode.
export function generate(s,[start,end],detail=false){
 const days=1+(Date.parse(end)-Date.parse(start))/86400000
 const groups=new Map(),kinds=new Map()
 for(const x of s.rows){
  const exp=x.type==='expense',map=exp?groups:kinds
  const name=exp?x.description.trim()||'Sem descrição':typeName(x.activity)
  map.set(name,(map.get(name)||0)+(exp?x.amount:1))
 }
 const {rides,revenue,expenses}=s.all,net=revenue-expenses
 const rows=[['Resumo do período'],['Registros',rides],...kinds,['Receitas',money(revenue)],['Despesas',money(expenses)],['Saldo',money(net)],['Sem valor informado',s.missing],['Ticket médio',s.ticket==null?'—':money(s.ticket)],['Dias com meta atingida (sem filtros)',s.reached]]
 for(const [criterion,n,v] of [['corridos',days,s.all],['trabalhados',s.complete.size,s.worked]]){
  if(n)rows.push(['Médias por dia · '+n+' dias '+criterion],['Registros',(v.rides/n).toLocaleString('pt-BR',{maximumFractionDigits:2})],...['Receitas','Despesas','Saldo'].map((label,i)=>[label,money(Math.round([v.revenue,v.expenses,v.revenue-v.expenses][i]/n))]))
 }
 rows.push(['Receitas por plataforma'])
 for(const [key,v] of Object.entries(s.platforms))if(v.rides)rows.push([titleOf(key)+' ('+v.rides+')',money(v.revenue)])
 rows.push(['Despesas por descrição'])
 for(const [label,total] of groups)rows.push([label,money(total)])
 if(!groups.size)rows.push(['Sem despesas',money(0)])
 if(detail){
   const revenueRows=s.rows.filter(x=>x.type==='ride')
   if(revenueRows.length>700)throw Error('Selecione um período menor para o PDF detalhado (até 700 registros por arquivo).')
   rows.splice(0,rows.length,['Registros de receitas'],['Total informado',money(revenue)],['Registros',rides],['Sem valor informado',s.missing])
   for(const x of revenueRows)rows.push([brDate(x.date)+' '+x.time.slice(0,5)+' · '+titleOf(x.platform),x.amount==null?'Não informado':money(x.amount)])
 }
 const c=document.createElement('canvas')
 c.width=1190;c.height=1684
 const g=c.getContext('2d'),pages=Math.ceil(rows.length/28)
 const parts=[],offsets=[0]
 let size=0
 function add(x){if(typeof x==='string')x=new TextEncoder().encode(x);parts.push(x);size+=x.length}
 function obj(n,body,stream){
  offsets[n]=size
  add(n+' 0 obj\n'+body)
  if(stream){add('\nstream\n');add(stream);add('\nendstream')}
  add('\nendobj\n')
 }
 add('%PDF-1.4\n')
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>')
 obj(2,'<< /Type /Pages /Count '+pages+' /Kids ['+Array.from({length:pages},(_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>')
 for(let i=0;i<pages;i++){
  const rect=(y,h,color)=>{g.fillStyle=color;g.fillRect(0,y,c.width,h)}
  rect(0,c.height,'white');rect(0,158,'#121212')
  g.font='bold 42px sans-serif';g.fillStyle='#a3e635';g.fillText('ALPHILLA CONTADOR',58,70)
  g.font='30px sans-serif';g.fillStyle='white';g.fillText(brDate(start)+' a '+brDate(end)+'   /   '+(i+1)+' de '+pages,58,126)
  rows.slice(i*28,i*28+28).forEach(([label,value],j)=>{
   const y=185+j*50
   rect(y,50,value===undefined?'#dff5b6':j%2?'#f3f5f6':'white')
   g.fillStyle='#151c21';g.font=(value===undefined?'bold ':'')+'26px sans-serif'
   g.fillText(label.replace(/\s+/g,' ').slice(0,70)+(label.length>70?'…':''),58,y+34,715)
   if(value!==undefined){g.textAlign='right';g.fillText(String(value),1132,y+34,340);g.textAlign='left'}
  })
  g.font='23px sans-serif';g.fillText('Dados autodeclarados conforme filtros da consulta. Sem valor de comprovante oficial de renda.',54,1640,1080)
  const img=Uint8Array.from(atob(c.toDataURL('image/jpeg',.87).split(',')[1]),x=>x.charCodeAt(0))
  const id=3+i*3,cmd='q 595 0 0 842 0 0 cm /Img Do Q'
  obj(id,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Img ${id+2} 0 R >> >> /Contents ${id+1} 0 R >>`)
  obj(id+1,'<< /Length '+cmd.length+' >>',cmd)
  obj(id+2,'<< /Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+img.length+' >>',img)
 }
 const xref=size
 add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
 for(const offset of offsets.slice(1))add(String(offset).padStart(10,'0')+' 00000 n \n')
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n')
 return new File(parts,'Alphilla-'+start+'-'+end+'.pdf',{type:'application/pdf'})
}
export function show(btn,stats,bounds,ctx){
 const file=generate(stats,bounds,btn.id==='income-pdf')
 const box=document.createElement('section')
 box.className='panel stack'
 box.innerHTML='<p>Inclui valores financeiros. Escolha o destino no menu do aparelho.</p>'
 const save=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file);a.download=file.name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 for(const label of ['Salvar PDF','Compartilhar pelo WhatsApp','Compartilhar por e-mail','Compartilhar']){
  const b=document.createElement('button')
  b.className='secondary';b.textContent=label
  b.onclick=async()=>{
   if(!premium())return ctx.notify('Verifique sua licença Premium.')
   if(label==='Salvar PDF')return save()
   try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Alphilla Contador'});return}}
   catch(e){if(e.name==='AbortError')return}
   save();ctx.notify('PDF baixado. Anexe o arquivo manualmente.')
  }
  box.append(b)
 }
 btn.replaceWith(box)
}
