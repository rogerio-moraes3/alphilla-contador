// Servidor de desenvolvimento exclusivamente em loopback. Não usar em produção.
import { createServer as httpServer } from 'node:http'
import { readFileSync, mkdirSync, realpathSync } from 'node:fs'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { commercial, requireThat } from './commercial.mjs'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const mime = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript',
  '.webmanifest':'application/manifest+json', '.png':'image/png', '.svg':'image/svg+xml' }

function json(response,data,status = 200) {
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Cookie'})
  response.end(JSON.stringify(data))
}
async function input(req) {
  requireThat(req.headers['content-type']?.split(';')[0] === 'application/json','Use JSON.',415)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    requireThat(size <= 2048,'Corpo muito extenso.',413)
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch { requireThat(false,'JSON inválido.',400) }
  requireThat(body && typeof body === 'object' && !Array.isArray(body),'JSON inválido.',400)
  return body
}

async function requestAPI(req,res,service,path) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)alphillaDev=([\w-]{43})(?:;|$)/)?.[1]
  if (req.method === 'GET' && path === '/api/key') return json(res,{publicKey:service.publicKey})
  if (req.method === 'GET' && path === '/api/access') return json(res,service.access(token))
  requireThat(req.method === 'POST','Método inválido.',405)
  requireThat(req.headers.origin === 'http://' + req.headers.host,'Origem inválida.',403)
  const allowed = new Map([
    ['/api/login',['account']], ['/api/logout',[]], ['/api/restore',[]],
    ['/api/trial',[]], ['/api/basic',[]], ['/api/challenge',['action','id','nickname','metric','goal','first','last','score']],
    ['/api/intent',['route','selection']],
    ['/api/simulate',['reference','status']]
  ])
  const permitted = allowed.get(path)
  requireThat(permitted,'Rota indisponível.',404)
  const data = await input(req)
  requireThat(Object.keys(data).every(k=>permitted.includes(k)),'Parâmetro inesperado.',400)
  const cookie = (value,seconds) =>
    res.setHeader('Set-Cookie',`alphillaDev=${value}; HttpOnly; Path=/api; SameSite=Strict; Max-Age=${seconds}`)
  switch (path) {
    case '/api/login': {
      const next = service.login(data.account,token)
      cookie(next,2592000)
      return json(res,service.access(next,true))
    }
    case '/api/logout':
      service.logout(token)
      cookie('',0)
      return json(res,service.access(null))
    case '/api/restore': return json(res,service.access(token,true))
    case '/api/trial': return json(res,service.activate(token))
    case '/api/basic': return json(res,service.selectBasic(token))
    case '/api/challenge': return json(res,service.challenge(token,data))
    case '/api/intent': return json(res,service.createIntent(token,data.route,data.selection))
    case '/api/simulate': return json(res,service.simulate(token,data.reference,data.status))
  }
}

function serveStatic(path,res,publicKey) {
  const name = path === '/' ? 'index.html' : path.slice(1)
  const type = mime[extname(name)]
  requireThat(name === basename(name) && /^[A-Za-z0-9_-]+\.[a-z]+$/.test(name) && type,'Arquivo indisponível.',404)
  let body
  try { body = readFileSync(name==='account.js'?join(ROOT,'server','simulator-ui.js'):join(ROOT,'public',name)) }
  catch { requireThat(false,'Arquivo indisponível.',404) }
  const key = JSON.stringify(publicKey)
  if (name === 'index.html') {
    body = body.toString().replace('<head>',`<head>
  <meta name="alphilla-dev" content="local">
  <meta name="alphilla-key" content='${key}'>`)
  }
  if (name === 'sw.js') {
    // A rotação da chave do laboratório invalida o HTML que continha a chave pública antiga.
    const suffix = createHash('sha256').update(key).digest('hex').slice(0,16)
    body = body.toString().replace(/const VERSION = '([^']+)'/,`const VERSION = 'dev-${suffix}-$1'`)
  }
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','Content-Length':Buffer.byteLength(body)})
  res.end(body)
}

// Uma instância sem opções é descartável. Só o CLI escolhe uma pasta persistente.
export function createServer(options = {}) {
  if (process.env.NODE_ENV === 'production') throw Error('Simulador bloqueado em produção.')
  const service = commercial(options)
  const server = httpServer(async (req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Referrer-Policy','no-referrer')
    try {
      const port = server.address().port
      requireThat(['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress)
        && ['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host),'Apenas ambiente local.',403)
      const path = req.url.split('?')[0]
      if (path.startsWith('/api/')) await requestAPI(req,res,service,path)
      else {
        requireThat(['GET','HEAD'].includes(req.method),'Método inválido.',405)
        serveStatic(path,res,service.publicKey)
      }
    } catch (error) {
      const status = error.status || 500
      const message = status === 500 ? 'Erro interno do simulador.' : error.message
      json(res,{error:'DEV_'+status,message},status)
    }
  })
  server.once('close',service.close)
  return server
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.argv[2] || 8787)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Porta inválida.')
  const directory = resolve(process.env.ALPHILLA_DEV_DIR || join(tmpdir(),'alphilla-simulador-v2'))
  mkdirSync(directory,{recursive:true, mode:0o700})
  const real = realpathSync(directory).toLowerCase()
  const checkout = realpathSync(ROOT).toLowerCase()
  if (real === checkout || real.startsWith(checkout+sep)) throw Error('Use uma pasta de teste fora do checkout.')
  const server = createServer({path:join(directory,'dev.sqlite')})
  server.listen(port,'127.0.0.1',()=>console.log(`http://127.0.0.1:${server.address().port}/`))
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>server.close())
}
