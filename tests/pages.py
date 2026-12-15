from smoke import *
from access_ui import allowed, statuses, access, action, go_home
from subprocess import Popen, PIPE
from compare import stats

with Popen(['node','tests/pages-fixture.mjs'],stdout=PIPE,text=True) as proc:
    try:
        url=proc.stdout.readline().strip()
        assert url.startswith('http://127.0.0.1:')
        with sync_playwright() as pw:
            b=pw.chromium.launch()
            with b.new_context(**MOBILE) as ctx:
                p=ctx.new_page()
                p.set_default_timeout(6500)
                errors=[]
                p.on('pageerror',lambda err:errors.append(str(err)))
                cdp=ctx.new_cdp_session(p)
                cdp.send('Emulation.setCPUThrottlingRate',{'rate':4})
                p.add_init_script('window.wall=Date.now.bind(Date); Date.now=()=>wall()-190000')
                p.goto(url)
                ready(p)
                allowed(p,True)
                until(p,"()=>!!navigator.serviceWorker.controller")
                assert p.evaluate("async()=>{const r=await caches.match(location.origin+'/');return !!r&&!r.redirected}")
                print('Trial ativo',p.evaluate('performance.now()'))
                end=statuses(p)['trial_end']
                assert not p.locator('input[type=email]').count()
                access(p)
                action(p,'basic')
                expect(p.locator('#account-offer')).to_contain_text('39,90')
                expect(p.locator('#account-decline')).to_contain_text('29,90')
                action(p,'offer')
                expect(p.locator('#content')).to_contain_text('Checkout desativado')
                go_home(p)
                ctx.set_offline(True)
                times=[]
                p.add_init_script('''new MutationObserver((_,obs)=>{
                  if(document.querySelector('#home:not([inert]) [data-plus]')){
                    window.readyAt=performance.now()
                    obs.disconnect()
                  }
                }).observe(document,{subtree:true,attributes:true,attributeFilter:['inert']})''')
                for i in range(5):
                    p.reload()
                    ready(p)
                    allowed(p,True)
                    times.append(p.evaluate('window.readyAt'))
                print('Reabertura offline licenciada (ms)',stats(times))
                calls=[]
                p.on('request',lambda r:calls.append(r.url) if '/api/' in r.url else None)
                tap(p,'[data-plus=Uber]')
                count(p,'Uber',1)
                assert not calls
                p.evaluate("()=>{Date.now=()=>wall()-250000}")
                allowed(p,False)
                assert statuses(p)['invalid']
                p.reload()
                ready(p)
                allowed(p,True)
                p.evaluate("end=>{Date.now=()=>end}",end)
                allowed(p,False)
                tap(p,'[data-plus=Uber]')
                expect(p.locator('#account-state')).to_contain_text('Teste encerrado')
                expect(p.locator('#page-title')).to_have_text('Acesso e planos')
                tap(p,'#back')
                ready(p)
                count(p,'Uber',1)
                assert len(backup(p)['entries'])==1
                assert not errors,errors
                print('OK trial anônimo, oferta, bloqueio do checkout, offline, expiração e preservação')
            b.close()
    finally:
        proc.terminate()
