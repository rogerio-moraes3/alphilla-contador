import {createHash,randomUUID} from 'node:crypto'
const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'})
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
export async function friends(db,user,now,data,active,reply,deny){
 const q=(s,...args)=>db.prepare(s).bind(...args)
 const {action,metric,goal,score,nonce,mode='best',capacity=10}=data
 let {first,last,starts,minutes}=data
 const scheduled=minutes!==undefined
 starts=scheduled?(starts??now):Date.parse(first+'T00:00:00-03:00')
 const ends=scheduled?starts+minutes*60000:Date.parse(last+'T00:00:00-03:00')+86400000
 if(scheduled&&Number.isSafeInteger(starts)&&Number.isSafeInteger(ends)&&starts>=now&&ends<253402300800000){
   first=local.format(new Date(starts));last=local.format(new Date(ends-1))
 }else if(scheduled)return deny('Escolha um início futuro ou deixe em branco para começar agora.')
 const today=local.format(new Date(now))
 if(!active&&!['list','withdraw','preview'].includes(action))return deny('Acesso Premium necessário.',403)
 const end=c=>!!c.closed||now>=c.ends
 const finish=filter=>q('UPDATE friend_scores SET closed=1,finished=ends WHERE owner=1 AND closed=0 AND ends<=? AND '+filter[0],now,filter[1]).run()
 if(action==='list'){
   await finish(['id IN (SELECT id FROM friend_scores WHERE account=? AND present=1)',user])
   const {results}=await q('SELECT m.id,c.first,c.last,c.metric,c.goal,c.starts,c.ends,c.capacity,c.rules,m.accepted,c.mode,c.finished,m.owner,c.closed,c.title,c.nickname AS organizer,m.joined,m.membership,m.revision,m.score FROM friend_scores m JOIN friend_scores c ON c.id=m.id AND c.owner=1 WHERE m.account=? AND m.present=1 ORDER BY c.closed ASC,c.ends DESC',user).all()
   return reply({items:results.map(m=>({...m,today,now,cancelled:m.closed===2,closed:end(m)}))})
 }
 let id=data.id
 const title=typeof data.title==='string'?data.title.trim():''
 if(title.length>48||/[\u0000-\u001f<>]/.test(title))return deny('Confira o nome do desafio.')
 const nickname=typeof data.nickname==='string'?data.nickname.trim():''
 const limit='(SELECT count(*) FROM friend_scores m JOIN friend_scores c ON c.id=m.id AND c.owner=1 WHERE m.account=? AND m.present=1 AND c.closed=0)<100'
 if(['create','join'].includes(action)&&!/^[-\p{L}\d _.]{1,24}$/u.test(nickname))return deny('Confira seu apelido.')
 if(['create','edit'].includes(action)){
   if(!date(first)||!date(last)||last<today||first>last||ends<=now||
      !['first','best'].includes(mode)||!Number.isInteger(capacity)||capacity<2||capacity>10||
      (scheduled&&(!Number.isSafeInteger(minutes)||minutes<1))||
      !['rides','delivery','revenue','saving','profit','goals'].includes(metric)||!Number.isSafeInteger(goal)||goal<1||goal>999999999)
      return deny('Confira o período, limite e meta.')
 }
 if(action==='create'){
   if(typeof nonce!=='string'||!/^[-a-f0-9]{36}$/.test(nonce))return deny('Convite inválido.')
   id=createHash('sha256').update(user+':'+nonce).digest('base64url').slice(0,32)
   await q('INSERT OR IGNORE INTO friend_scores(id,account,owner,nickname,first,last,metric,goal,title,joined,membership,score,starts,ends,capacity,mode) SELECT ?,?,1,?,?,?,?,?,?,?,?,0,?,?,?,? WHERE '+limit,id,user,nickname,first,last,metric,goal,title,now,randomUUID(),starts,ends,capacity,mode,user).run()
 }
 if(typeof id!=='string'||!/^[-\w]{32}$/.test(id))return deny('Convite inválido.')
 const owner=()=>q('SELECT * FROM friend_scores WHERE id=? AND owner=1',id).first()
 let c=await owner()
 if(c&&!c.closed&&now>=c.ends){await finish(['id=?',id]);c=await owner()}
 if(!c)return deny('Convite indisponível.',404)
 const mine=c.account===user
 if(action==='edit'){
   if(!mine||end(c)||now>=c.starts||!scheduled||starts<=now||data.rules!==c.rules)return deny('Regras bloqueadas ou alteradas.')
   const updated=await q(`UPDATE friend_scores SET starts=?,ends=?,first=?,last=?,capacity=?,mode=?,title=?,metric=?,goal=?,
    rules=rules+1,accepted=rules+1,joined=?,membership=?,score=0 WHERE owner=1 AND id=? AND starts>? AND closed=0 AND rules=? RETURNING *`,
    starts,ends,first,last,capacity,mode,title,metric,goal,now,randomUUID(),id,now,c.rules).first()
   if(!updated)return deny('Regras bloqueadas.')
   c=updated
 }
 const size=async()=> (await q('SELECT count(*) n FROM friend_scores WHERE id=? AND present=1 AND accepted=?',id,c.rules).first()).n
 const info={id,now,starts:c.starts,ends:c.ends,capacity:c.capacity,mode:c.mode,rules:c.rules,finished:c.finished,title:c.title,organizer:c.nickname,cancelled:c.closed===2,count:await size(),first:c.first,last:c.last,metric:c.metric,goal:c.goal,closed:end(c),today}
 if(['join','enable'].includes(action)&&data.rules!==c.rules)return deny('Regras alteradas. Abra o convite novamente.')
 if(action==='join'&&info.closed)return deny(info.cancelled?'Desafio cancelado.':'Desafio encerrado.')
 if(action==='join'){
   await q(`INSERT OR IGNORE INTO friend_scores(id,account,owner,nickname,first,last,metric,goal,joined,membership,score,accepted)
    SELECT id,?,0,?,first,last,metric,goal,?,?,0,rules FROM friend_scores WHERE id=? AND owner=1 AND closed=0 AND rules=?
    AND (SELECT count(*) FROM friend_scores WHERE id=? AND present=1 AND accepted=?)<capacity AND ${limit}`,user,nickname,now,randomUUID(),id,c.rules,id,c.rules,user).run()
 }
 const member=await q('SELECT joined,membership,revision,score,accepted FROM friend_scores WHERE id=? AND account=? AND present=1',id,user).first()
 if(!member)return action==='preview'?reply(info):deny(info.count>=c.capacity?'Desafio lotado.':'Sem acesso ou apelido ocupado.',403)
 if(!active&&action==='preview')return reply({...info,participating:true})
 if(action==='enable'&&info.closed)return deny('Desafio encerrado.')
 if(action==='enable'&&!info.closed&&(!member.joined||member.accepted!==c.rules)){
   const ok=await q(`UPDATE friend_scores SET joined=?,membership=?,score=0,accepted=? WHERE id=? AND account=? AND present=1
     AND EXISTS(SELECT 1 FROM friend_scores WHERE id=? AND owner=1 AND closed=0 AND rules=?)
     AND (accepted=? OR (SELECT COUNT(*) FROM friend_scores WHERE id=? AND present=1 AND accepted=?)<?) RETURNING id`,
     now,randomUUID(),c.rules,id,user,id,c.rules,c.rules,id,c.rules,c.capacity).first()
   if(!ok)return deny('Desafio lotado ou regras alteradas.')
 }
 if(action==='withdraw'||action==='leave'){
   if(end(c)){
     await q('UPDATE friend_scores SET present=0 WHERE account=? AND id=?',user,id).run()
     await q("UPDATE friend_results SET nickname='Participante retirado' WHERE account=? AND id=?",user,id).run()
   }else if(mine)await q("UPDATE friend_scores SET closed=2,finished=?,present=0,score=NULL,nickname='' WHERE id=? AND owner=1 AND closed=0",now,id).run()
   else await q('DELETE FROM friend_scores WHERE account=? AND id=?',user,id).run()
   return reply({left:true})
 }
 if(action==='cancel'){
   if(!mine)return deny('Só o criador pode encerrar.',403)
   if(!end(c))await q('UPDATE friend_scores SET closed=?,finished=? WHERE id=? AND owner=1 AND closed=0',2,now,id).run()
 }else if(action==='update'){
   if((c.mode==='first'&&score>c.goal)||member.accepted!==c.rules||!member.joined||data.membership!==member.membership||!Number.isSafeInteger(data.revision)||info.closed||now<c.starts||!Number.isSafeInteger(score)||score<0||score>Number.MAX_SAFE_INTEGER)return deny('Resultado ou prazo inválido.')
   const ok=await q('UPDATE friend_scores SET score=?,posted=?,revision=revision+1 WHERE id=? AND account=? AND membership=? AND revision=? AND present=1 AND EXISTS(SELECT 1 FROM friend_scores WHERE id=? AND owner=1 AND closed=0 AND rules=? AND starts<=? AND ends>?) RETURNING id',score,now,id,user,data.membership,data.revision,id,c.rules,now,now).first()
   if(!ok)return deny('Resultado alterado. Atualize o desafio.')
   return reply({revision:member.revision+1,score,closed:end(await owner())})
 }else if(!['create','preview','join','read','enable','edit'].includes(action))return deny('Ação inválida.')
 const current=await owner()
 const {results}=current.closed===1?
   await q('SELECT nickname,score,place,winner,account=? AS me FROM friend_results WHERE id=? ORDER BY place,nickname',user,id).all():
   await q('SELECT nickname,score,account=? AS me FROM friend_scores WHERE id=? AND present=1 AND accepted=? ORDER BY COALESCE(score,0) DESC,nickname',user,id,current.rules).all()
 const own=await q('SELECT joined,membership,revision,score,accepted FROM friend_scores WHERE id=? AND account=? AND present=1',id,user).first()
 if(!own||current.rules!==c.rules)return deny('Participação ou regras alteradas.',403)
 return reply({...info,...own,owner:mine,count:results.length,finished:current.finished,closed:end(current),cancelled:current.closed===2,rows:own.accepted===current.rules?results:[]})
}
