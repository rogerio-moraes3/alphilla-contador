import {createHash} from 'node:crypto'
const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'})
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)
export async function friends(db,user,now,data,active,reply,deny){
 const q=(s,...args)=>db.prepare(s).bind(...args)
 const {action,first,last,metric,goal,score,nonce}=data
 const today=local.format(new Date(now))
 if(!active&&!['list','withdraw'].includes(action))return deny('Acesso Premium necessário.',403)
 const end=c=>!!c.closed||c.last<today
 if(action==='list'){
   const {results}=await q('SELECT m.id,m.first,m.last,m.metric,m.goal,m.owner,c.closed FROM friend_scores m JOIN friend_scores c ON c.id=m.id AND c.owner=1 WHERE m.account=? AND m.present=1 ORDER BY m.last DESC LIMIT 100',user).all()
   return reply({items:results.map(m=>({...m,closed:end(m)}))})
 }
 let id=data.id
 const nickname=typeof data.nickname==='string'?data.nickname.trim():''
 const limit='(SELECT count(*) FROM friend_scores WHERE account=? AND present=1)<100'
 if(['create','join'].includes(action)&&!/^[-\p{L}\d _.]{1,24}$/u.test(nickname))return deny('Confira seu apelido.')
 if(action==='create'){
   if(!date(first)||!date(last)||last<today||first>last||Date.parse(last)-Date.parse(first)>365*86400000||
      !['rides','delivery','revenue','saving'].includes(metric)||!Number.isSafeInteger(goal)||goal<1||goal>999999999||
      typeof nonce!=='string'||!/^[-a-f0-9]{36}$/.test(nonce))return deny('Confira o período e a meta.')
   id=createHash('sha256').update(user+':'+nonce).digest('base64url').slice(0,32)
   await q('INSERT OR IGNORE INTO friend_scores(id,account,owner,nickname,first,last,metric,goal) SELECT ?,?,1,?,?,?,?,? WHERE '+limit,id,user,nickname,first,last,metric,goal,user).run()
 }
 if(typeof id!=='string'||!/^[-\w]{32}$/.test(id))return deny('Convite inválido.')
 const owner=()=>q('SELECT * FROM friend_scores WHERE id=? AND owner=1',id).first()
 const c=await owner()
 if(!c)return deny('Convite indisponível.',404)
 const mine=c.account===user
 const info={id,first:c.first,last:c.last,metric:c.metric,goal:c.goal,closed:end(c),today}
 if(action==='join'&&!info.closed){
   await q(`INSERT OR IGNORE INTO friend_scores(id,account,owner,nickname,first,last,metric,goal)
    SELECT id,?,0,?,first,last,metric,goal FROM friend_scores WHERE id=? AND owner=1 AND closed=0
    AND (SELECT count(*) FROM friend_scores WHERE id=?)<10 AND ${limit}`,user,nickname,id,id,user).run()
 }
 const member=await q('SELECT 1 AS ok FROM friend_scores WHERE id=? AND account=? AND present=1',id,user).first()
 if(!member)return action==='preview'?reply(info):deny('Sem acesso, apelido ocupado ou grupo completo.',403)
 if(action==='withdraw'||action==='leave'){
   if(mine)await q("UPDATE friend_scores SET closed=1,present=0,score=NULL,nickname='' WHERE id=? AND owner=1",id).run()
   else await q('DELETE FROM friend_scores WHERE account=? AND id=?',user,id).run()
   return reply({left:true})
 }
 if(action==='close'){
   if(!mine)return deny('Só o criador pode encerrar.',403)
   await q('UPDATE friend_scores SET closed=1 WHERE id=? AND owner=1',id).run()
 }else if(action==='update'){
   if(info.closed||today<c.first||!Number.isSafeInteger(score)||score<0||score>c.goal)return deny('Resultado ou prazo inválido.')
   const ok=await q('UPDATE friend_scores SET score=? WHERE id=? AND account=? AND present=1 AND EXISTS(SELECT 1 FROM friend_scores WHERE id=? AND owner=1 AND closed=0) RETURNING id',score,id,user,id).first()
   if(!ok)return deny('Desafio encerrado.')
 }else if(!['create','preview','join','read'].includes(action))return deny('Ação inválida.')
 const {results}=await q('SELECT nickname,score FROM friend_scores WHERE id=? AND present=1 ORDER BY score DESC,nickname',id).all()
 return reply({...info,owner:mine,closed:end(await owner()),rows:results})
}
