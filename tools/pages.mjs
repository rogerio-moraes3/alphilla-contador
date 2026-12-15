import {readdirSync,cpSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {createHash,createPublicKey} from 'node:crypto'
export function build(folder,pem){
  if(existsSync(folder+'/index.html'))throw Error('Use uma pasta de saída vazia.')
  const jwk=createPublicKey(pem.replaceAll('\\n','\n')).export({format:'jwk'})
  if(jwk.crv!=='P-256')throw Error('Chave incompatível')
  const key=JSON.stringify(jwk)
  const tag=createHash('sha256').update(key).digest('hex').slice(0,16)
  cpSync('public',folder,{recursive:true})
  const edit=(name,fn)=>writeFileSync(folder+'/'+name,fn(readFileSync(folder+'/'+name,'utf8')))
  const release=JSON.parse(readFileSync('tools/release.json','utf8'))
  const files=readdirSync(folder).filter(n=>!n.startsWith('.')).sort()
  const hash=createHash('sha256').update(tag).update(JSON.stringify(release))
  for(const file of files)hash.update(file).update(readFileSync(folder+'/'+file))
  release.build=hash.digest('hex').slice(0,12)
  const meta=JSON.stringify(release).replaceAll('&','&amp;').replaceAll("'",'&#39;')
  edit('index.html',s=>s.replace('<head>',`<head><meta name="release" content='${meta}'><link rel="modulepreload" href="./lease.js"><meta name="alphilla-preview" content="v${release.version}"><meta name="alphilla-key" content='${key}'>`))
  const hashes={}
  for(const f of files)if(f!=='sw.js')hashes[f==='index.html'?'./':f]=createHash('sha256').update(readFileSync(folder+'/'+f)).digest('hex')
  edit('sw.js',s=>s.replace("const VERSION = '","const VERSION = 'preview-"+tag+"-"+release.build+"-")
    .replace('const RELEASE=null','const RELEASE='+JSON.stringify(release))
    .replace('const HASHES={}','const HASHES='+JSON.stringify(hashes)))
  writeFileSync(folder+'/_routes.json',JSON.stringify({version:1,include:['/api/*'],exclude:[]}))
  writeFileSync(folder+'/_headers','/*\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  X-Robots-Tag: noindex\n')
}
if(process.argv[1]?.endsWith('pages.mjs'))build('dist',process.env.PUBLIC_PEM)
