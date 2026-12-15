import {DatabaseSync} from 'node:sqlite'
import {generateKeyPairSync} from 'node:crypto'
import {readFileSync,mkdtempSync} from 'node:fs'
import {join,extname} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:http'
import {build} from '../tools/pages.mjs'
import {api} from '../server/v5.mjs'

export function fixture(){
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync('server/v5.sql','utf8'))
  db.exec(readFileSync('server/friends.sql','utf8'))
  db.exec(readFileSync('server/friends-v63.sql','utf8'))
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'})
  const env={SIGNING_PEM:privateKey.export({format:'pem',type:'pkcs8'}),DB:{
    prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)})})
  }}
  return {env,db,publicKey}
}
if(process.argv[1]?.endsWith('pages-fixture.mjs')){
  const {env,publicKey}=fixture()
  const folder=mkdtempSync(join(tmpdir(),'alphilla-v5-'))
  build(folder,publicKey.export({format:'pem',type:'spki'}))
  env.ASSETS={fetch:async()=>new Response(readFileSync(join(folder,'manifest.webmanifest')))}
  if(process.argv.includes('--p0'))console.log(folder)
  const host=createServer(async(req,res)=>{
    const url='http://127.0.0.1:'+host.address().port+req.url
    const path=new URL(url).pathname
    if(path.startsWith('/api/')){
      let body=''
      for await(const chunk of req)body+=chunk
      const out=await api(new Request(url,{method:req.method,headers:req.headers,body:body||undefined}),env)
      res.writeHead(out.status,Object.fromEntries(out.headers))
      return res.end(await out.text())
    }
    const file=path==='/'?'index.html':path.slice(1)
    const type={'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'}[extname(file)]
    if(!type||!/^[-\w]+\.\w+$/.test(file)){res.writeHead(404);return res.end()}
    res.setHeader('Content-Type',type+'; charset=utf-8')
    res.end(readFileSync(join(folder,file)))
  })
  host.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+host.address().port+'/'))
}
