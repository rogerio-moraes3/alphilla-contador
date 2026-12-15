import {cpSync, readFileSync,writeFileSync} from 'node:fs'
import {createPublicKey,createHash} from 'node:crypto'
export function build(out,env) {
  if(env.VERCEL_ENV!=='preview')throw Error('Apenas preview')
  for(const k of ['SIGNING_PEM','SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SECRET_KEY'])
    if(!env[k])throw Error('Configuração ausente: '+k)
  const jwk=createPublicKey(env.SIGNING_PEM.replaceAll('\\n','\n')).export({format:'jwk'})
  if(jwk.crv!=='P-256')throw Error('Chave incompatível')
  cpSync('public',out,{recursive:true})
  const edit=(file,fn)=>writeFileSync(out+'/'+file,fn(readFileSync(out+'/'+file,'utf8')))
  const key=JSON.stringify(jwk)
  edit('index.html',s=>s.replace('<head>',`<head><meta name="alphilla-preview" content="v4"><meta name="alphilla-key" content='${key}'>`))
  edit('sw.js',s=>s.replace("const VERSION = '","const VERSION = 'preview-"+createHash('sha256').update(key).digest('hex').slice(0,12)+"-"))
}
if(process.argv[1]?.endsWith('preview.mjs'))build('dist',process.env)
