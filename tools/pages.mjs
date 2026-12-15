import {cpSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash,createPublicKey} from 'node:crypto'
export function build(folder,pem){
  if(existsSync(folder+'/index.html'))throw Error('Use uma pasta de saída vazia.')
  const jwk=createPublicKey(pem.replaceAll('\\n','\n')).export({format:'jwk'})
  if(jwk.crv!=='P-256')throw Error('Chave incompatível')
  const key=JSON.stringify(jwk)
  const tag=createHash('sha256').update(key).digest('hex').slice(0,16)
  cpSync('public',folder,{recursive:true})
  const edit=(name,fn)=>writeFileSync(folder+'/'+name,fn(readFileSync(folder+'/'+name,'utf8')))
  edit('index.html',s=>s.replace('<head>',`<head><link rel="modulepreload" href="./lease.js"><meta name="alphilla-preview" content="v6.1"><meta name="alphilla-key" content='${key}'>`))
  edit('sw.js',s=>s.replace("const VERSION = '","const VERSION = 'preview-"+tag+"-"))
  writeFileSync(folder+'/_routes.json',JSON.stringify({version:1,include:['/api/*'],exclude:[]}))
  writeFileSync(folder+'/_headers','/*\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  X-Robots-Tag: noindex\n')
}
if(process.argv[1]?.endsWith('pages.mjs'))build('dist',process.env.PUBLIC_PEM)
