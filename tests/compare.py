"""Compara a base de produção e o worktree sem tocar no checkout original.
Perfil móvel emulado, HTTP em loopback sem compressão e service worker real.
"""
import subprocess
import math
import hashlib
from smoke import *

BASE="11ba4e1"
N=5

def base_files():
    names=subprocess.check_output(["git","ls-tree","--name-only",BASE+":public"],text=True).splitlines()
    return {n:subprocess.check_output(["git","show",BASE+":public/"+n]) for n in names if not n.startswith('.')}

def stats(numbers):
    return dict(median=round(statistics.median(numbers),2),
                p95=round(sorted(numbers)[math.ceil(.95*len(numbers))-1],2), maximum=round(max(numbers),2))

def benchmark(browser,files):
    paths=[]
    def get(self):
        key=urlsplit(self.path).path.removeprefix(PREFIX) or 'index.html'
        if key not in files: return self.send_error(404)
        data=files[key]
        self.send_response(200)
        self.send_header('Content-Type',self.guess_type(key))
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        paths.append(key)
        self.wfile.write(data)
    Handler.do_GET=get
    def opened(page,url):
        page.goto(url,wait_until="commit")
        return page.evaluate("""() => new Promise((resolve,reject)=>{
          function check(){
            if(performance.now()>15000) return reject(Error('Contador indisponível'))
            const home=document.getElementById('home')
            if(home && !home.inert && document.querySelector('[data-count]')?.textContent){
              resolve(performance.now())
            }else requestAnimationFrame(check)
          }
          check()
        })""")
    rows=[]
    with server() as (_,url):
        for _ in range(N):
            with browser.new_context(**MOBILE) as ctx:
                paths.clear()
                page=ctx.new_page()
                page.on("console",lambda msg: print("Console",msg.text) if msg.type=="error" else None)
                ctx.on("requestfailed",lambda r:print(r.url,r.failure))
                session=ctx.new_cdp_session(page)
                session.send("Emulation.setCPUThrottlingRate",{"rate":4})
                session.send('Runtime.enable')
                cold=opened(page,url)
                boot=page.evaluate(r"""() => [...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
                  .filter(e=>/\.(js|css)$|\/$/.test(e.name)).map(e=>[e.name.split('/').pop()||'index.html',e.encodedBodySize,e.transferSize])""")
                ready(page)
                try: until(page,'() => !!navigator.serviceWorker.controller',timeout=20000)
                except AssertionError:
                    print(paths,page.evaluate("async () => (await navigator.serviceWorker.getRegistrations()).map(x=>[x.scope,x.installing?.state,x.active?.state,x.waiting?.state])"),page.url)
                    raise
                shell=sum(len(files[p]) for p in paths)
                assert set(paths)==set(files)-{'lease.js','account.js','records.js','challenge.js','scores.js','plans.js','pdf.js','recuperar.html','recuperar.js'}
                if 'access.js' in files:
                    assert not set(r[0] for r in boot)&{'history.js','settings.js','shifts.js','backup.js'}
                logs=len(paths)
                heap=session.send('Runtime.getHeapUsage')['usedSize']
                ctx.set_offline(True)
                warm=opened(page,url)
                assert page.evaluate("!navigator.onLine")
                timings=page.evaluate("""async () => {
                  const count=document.querySelector('[data-count="99"]'), button=document.querySelector('[data-plus="99"]')
                  const samples=[]
                  for(let i=1;i<=20;i++){
                    const t=performance.now()
                    await new Promise((resolve,reject)=>{
                      const timeout=setTimeout(()=>reject(Error('Falha no registro')),4000)
                      const obs=new MutationObserver(()=>{
                        if(+count.textContent===i){clearTimeout(timeout);obs.disconnect();resolve()}
                      })
                      obs.observe(count,{childList:true})
                      button.click()
                    })
                    samples.push(performance.now()-t)
                  }
                  return samples
                }""")
                assert len(backup(page)['entries'])==20
                assert len(paths)==logs
                page.reload()
                count(page,'99',20)
                print('perfil',len(rows)+1,'abertura',round(cold),'ms, offline',round(warm),'ms')
                rows.append(dict(heap_bytes=heap,cold_ms=cold,offline_ms=warm,taps_ms=timings,
                    starter_resources=boot,initial_body=sum(row[1] for row in boot),
                    initial_browser_transfer=sum(row[2] for row in boot),
                    server_bytes_to_sw=shell,server_requests=logs))
    static=[p for p in files if p.endswith(('.js','.css','.html'))]
    return dict(all_bytes=sum(map(len,files.values())),web_bytes=sum(len(files[p]) for p in static),
                web_count=len(static),taps_ms=stats([t for r in rows for t in r['taps_ms']]),
                **{k:stats([r[k] for r in rows]) for k in ('heap_bytes','initial_body','initial_browser_transfer','cold_ms','offline_ms','server_bytes_to_sw','server_requests')},samples=rows)

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        output={'version':browser.version,'viewport':SCREEN,'cpu_rate':4,'base':BASE,'runs':N}
        for label,files in [('before',base_files()),('after',{p.name:p.read_bytes() for p in PUBLIC.iterdir() if p.is_file() and not p.name.startswith('.')})]:
            result=benchmark(browser,files)
            print(label,{k:v for k,v in result.items() if k!='samples'})
            result['sha256']={n:hashlib.sha256(data).hexdigest() for n,data in files.items()}
            output[label]=result
        browser.close()
    folder=Path('evidence')
    folder.mkdir(exist_ok=True)
    (folder/'v63.json').write_text(json.dumps(output,indent=2)+'\n',encoding='utf-8')
