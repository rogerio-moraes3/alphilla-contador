from v3 import start, simulator
from smoke import *
from compare import stats

with simulator() as url,sync_playwright() as pw:
    b=pw.chromium.launch()
    with b.new_context(**MOBILE) as ctx:
        p=start(ctx,url,'ana')
        ctx.set_offline(True)
        c=ctx.new_cdp_session(p)
        c.send('Emulation.setCPUThrottlingRate',{'rate':4})
        samples=[]
        for i in range(5):
            p.reload(wait_until='commit')
            samples.append(p.evaluate('''()=>new Promise(resolve=>{
              function ready(){
                const home=document.querySelector('#home')
                if(home && !home.inert && document.querySelector('[data-plus]')) resolve(performance.now())
                else requestAnimationFrame(ready)
              }
              ready()
            })'''))
            tap(p,'[data-plus="99"]')
            count(p,'99',i+1)
        print('OK abertura offline com autorização de teste em 5 recargas',stats(samples))
        tap(p,'#settings')
        tap(p,'[data-section=shifts]')
        tap(p,'[name=enabled]')
        tap(p,'#schedule button')
        until(p,"async()=> (await (await import('./db.js')).getPrefs()).schedule?.enabled")
        assert p.evaluate('''async()=>{
          const db=await import('./db.js')
          const data=await db.backup()
          await db.savePrefs({schedule:{enabled:false,start:'11:00',end:'14:30'}})
          await db.restore(data)
          if(!(await db.getPrefs()).schedule.enabled)return false
          data.prefs.schedule.start="48:00"
          try {db.validateBackup(data)}catch{return true}
          return false
        }''')
        print('OK agenda restaurada e horário inválido recusado')
    b.close()
