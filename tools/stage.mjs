import {build} from './pages.mjs'
import {join,dirname} from 'node:path'
import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs'
const out=process.argv[2]
mkdirSync(out)
build(out,process.env.PUBLIC_PEM)
const worker=join(out,'_worker.js')
for(const path of ['functions/api/[path].js','public/plans.js','server/cakto.mjs','server/v5.mjs','server/bridge.mjs','server/friends.mjs']){
  const dst=join(worker,path)
  mkdirSync(dirname(dst),{recursive:true})
  copyFileSync(path,dst)
}
writeFileSync(join(worker,'index.js'),`import {onRequest} from './functions/api/[path].js'
export default {fetch(request,env){
  return new URL(request.url).pathname.startsWith('/api/')?onRequest({request,env}):env.ASSETS.fetch(request)
}}`)
