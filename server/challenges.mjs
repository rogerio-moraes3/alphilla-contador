// Somente totais publicados por iniciativa do participante. Sem dados de lançamentos.
import {randomBytes} from 'node:crypto'
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'})
function date(s){
  return typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
}
export function challenges(db,check){
  db.exec(`
    CREATE TABLE IF NOT EXISTS challenges(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, first TEXT, last TEXT, metric TEXT, goal INTEGER, closed INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS members(
      id TEXT REFERENCES challenges, account TEXT, nickname TEXT, score INTEGER, PRIMARY KEY(id,account), UNIQUE(id,nickname));
    CREATE INDEX IF NOT EXISTS membership ON members(account);
  `)
  const q=s=>db.prepare(s)
  return function(account,now,params){
    const today=calendar.format(new Date(now))
    const {action,metric,goal,first,last}=params
    let id=params.id
    if(action==='list') return {items:q('SELECT c.* FROM challenges c JOIN members m ON c.id=m.id WHERE m.account=? ORDER BY c.rowid DESC').all(account).map(({id,first,last,metric,goal,closed,owner})=>({id,first,last,metric,goal,owner:owner===account,closed:!!closed||today>last}))}
    check(['join','create','preview','read','update','leave','close','withdraw'].includes(action),'Ação inválida.',400)
    let nickname
    if(action==='create'||action==='join'){
      nickname=typeof params.nickname==='string'?params.nickname.trim():''
      check(/^[\p{L}\d _.-]{1,24}$/u.test(nickname),'Escolha um apelido de até 24 letras ou números.')
      check(q('SELECT count(*) AS n FROM members WHERE account=?').get(account).n<100,'Limite de participações alcançado.')
    }
    if(action==='create'){
      check(date(first)&&date(last)&&first<=last&&last>=today&&Date.parse(last)-Date.parse(first)<=365*86400000,'Confira o período de até 366 dias.')
      check(['rides','revenue'].includes(metric)&&Number.isSafeInteger(goal)&&goal>0&&goal<=(metric==='rides'?99999:999999999),'Meta inválida.')
      id=randomBytes(24).toString('base64url')
      q('INSERT INTO challenges VALUES(?,?,?,?,?,?,0)').run(id,account,first,last,metric,goal)
    }
    check(typeof id==='string'&&/^[\w-]{32}$/.test(id),'Convite inválido.',404)
    const c=q('SELECT * FROM challenges WHERE id=?').get(id)
    check(c,'Convite indisponível.',404)
    const owner=c.owner===account
    const ended=!!c.closed||today>c.last
    const details={id,first:c.first,last:c.last,metric:c.metric,goal:c.goal,closed:ended,today}
    const member=q('SELECT * FROM members WHERE id=? AND account=?').get(id,account)
    if(action==='preview'&&!member) return details
    if(action==='join'||action==='create'){
      check(!ended&&!member,'Desafio encerrado ou participação já existente.')
      check(!q('SELECT 1 FROM members WHERE id=? AND nickname=?').get(id,nickname),'Apelido indisponível.')
      check(q('SELECT count(*) AS n FROM members WHERE id=?').get(id).n<50,'Desafio completo.')
      q('INSERT INTO members VALUES(?,?,?,NULL)').run(id,account,nickname)
    }else check(member,'Acesso restrito aos participantes.',403)
    if(action==='withdraw' && owner)q('UPDATE challenges SET closed=1 WHERE id=?').run(id)
    if(action==='leave'||action==='withdraw'){
      check(action==='withdraw'||!owner||ended,'Encerre o desafio antes de sair.')
      q('DELETE FROM members WHERE id=? AND account=?').run(id,account)
      return {left:true}
    }
    if(action==='close'){
      check(owner,'Somente o criador pode encerrar.',403)
      q('UPDATE challenges SET closed=1 WHERE id=?').run(id)
      details.closed=true
    }
    if(action==='update'){
      check(!ended&&today>=c.first,'Fora do período do desafio.')
      check(Number.isSafeInteger(params.score)&&params.score>=0&&params.score<=c.goal,'Progresso inválido.')
      q('UPDATE members SET score=? WHERE id=? AND account=?').run(params.score,id,account)
    }
    const rows=q('SELECT nickname,score FROM members WHERE id=? ORDER BY score DESC,nickname').all(id)
    return {...details,owner,rows}
  }
}
