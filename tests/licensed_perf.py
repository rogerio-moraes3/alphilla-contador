"""Mede dados fictícios de um motorista no simulador com autorização assinada."""
from access_ui import simulator, access, login, action, allowed, go_home, statuses
from smoke import *
from compare import stats

def run():
    with simulator() as url, sync_playwright() as pw:
        browser=pw.chromium.launch()
        with browser.new_context(**MOBILE) as ctx:
            page=ctx.new_page()
            page.goto(url)
            ready(page)
            until(page,"() => !!navigator.serviceWorker.controller",timeout=15000)
            access(page)
            login(page,'ana')
            action(page,'trial')
            allowed(page,True)
            trial_end=statuses(page)['trial_end']
            go_home(page)
            ctx.set_offline(True)
            # Mesmo volume de lançamentos que 1.095 dias de 40 corridas.
            rows=page.evaluate("""async () => {
              const db=await import('./db.js')
              const data=await db.backup()
              for(let i=1;i<=1095;i++){
                const date=db.localDate(new Date(new Date().setDate(new Date().getDate()-i)))
                data.goals.push({date,goalType:'rides',rides:40,revenue:35000})
                for(let j=0;j<40;j++){
                  data.entries.push({id:crypto.randomUUID(),date,time:'12:00:00',created:Date.now()-i*86400000+j,
                      platform:db.PLATFORMS[j%4],amount:j%3?1590:null,type:'ride',description:''})
                }
              }
              await db.restore(data)
              await (await import('./backup.js')).dailyCopy()
              return data.entries.length
            }""")
            assert rows==43800
            traces=[]
            ctx.on('request',lambda r:traces.append(r.url))
            sess=ctx.new_cdp_session(page)
            sess.send('Emulation.setCPUThrottlingRate',{'rate':4})
            page.reload()
            ready(page)
            allowed(page,True)
            count(page,'99',0)
            trace_api=[r for r in traces if '/api/' in r]
            assert not trace_api
            traces.clear()
            # Mede o clique depois de abrir a base. Espera o contador refletir cada gravação.
            times=page.evaluate("""async () => {
              const output=[], button=document.querySelector('[data-plus="99"]')
              const count=document.querySelector('[data-count="99"]')
              for(let i=1;i<=40;i++){
                const t=performance.now()
                await new Promise((resolve,reject)=>{
                  const deadline=setTimeout(()=>reject(Error('Contador não respondeu')),4000)
                  const observer=new MutationObserver(()=>{
                    if(+count.textContent===i){
                      clearTimeout(deadline)
                      observer.disconnect()
                      resolve()
                    }
                  })
                  observer.observe(count,{childList:true})
                  button.click()
                })
                output.push(performance.now()-t)
              }
              return output
            }""")
            assert not [r for r in traces if '/api/' in r]
            count(page,'99',40)
            layout(page,'meta alcançada')
            assert page.evaluate("async () => (await (await import('./db.js')).day()).entries.length")==40
            page.reload()
            ready(page)
            count(page,'99',40)
            page.evaluate("end=>{Date.now=()=>end-60000}",trial_end)
            allowed(page,True)
            page.evaluate("end=>{Date.now=()=>end}",trial_end)
            allowed(page,False)
            result=dict(browser=browser.version,cpu_rate=4,viewport=SCREEN,offline=True,earlier_entries=rows,
                        taps_ms=stats(times),samples=times,api_requests=0)
            print('OK  43.800 registros anteriores, 40 novas corridas offline com autorização, leitura na expiração',result['taps_ms'])
            out=Path('evidence')
            out.mkdir(exist_ok=True)
            (out/'licensed-v5.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
        browser.close()
if __name__=='__main__':
    run()
