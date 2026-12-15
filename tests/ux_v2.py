"""Navegação do rodapé, jornadas, filtros, edição, migração e recarga offline."""
from smoke import *
import subprocess

def clock(page,iso):
    page.clock.set_fixed_time(datetime.fromisoformat(iso+"-03:00"))

def test_ui(ctx,url):
    page=ctx.new_page()
    clock(page,"2026-12-31T23:58:00")
    page.goto(url)
    ready(page)
    until(page,"() => !!navigator.serviceWorker.controller")
    # O aviso pode chegar muito antes de a pessoa abrir o menu.
    page.evaluate("""() => {
      const e=new Event('beforeinstallprompt',{cancelable:true})
      e.prompt=()=>{window.promptShown=true}
      window.dispatchEvent(e)
      if(!e.defaultPrevented) throw Error('Instalação ignorada')
    }""")
    assert page.evaluate(r"""async () => {
      const keys=(await Promise.all((await caches.keys()).map(async k =>(await caches.open(k)).keys()))).flat()
      return !keys.some(r=>/\/(lease|account)\.js$/.test(r.url))
    }""")
    for w,h in [(320,568),(360,640),(360,800),(393,873)]:
        page.set_viewport_size(dict(width=w,height=h))
        layout(page,"rodapé")
    ctx.set_offline(True)
    tap(page,'[data-plus="99"]')
    count(page,'99',1)
    tap(page,'[data-values=true]')
    tap(page,'[data-plus="Particular"]')
    page.fill('#ride-amount','15,40')
    tap(page,'#save-ride')
    count(page,'Particular',1)
    subtotal=page.locator('.platform:has([data-plus=Particular]) small')
    expect(subtotal).to_contain_text("15,40")
    tap(page,'#expense-tab')
    page.fill('#expense-amount','3,00')
    page.fill('#description','Café')
    tap(page,'#save-expense')
    totals(page,"15,40","3,00","12,40")
    page.fill('#description','Rascunho')
    take=lambda kind: tap(page, f'[data-report="{kind}"]')
    results=page.locator('[data-results]')
    items=page.locator('[data-list] [data-row]')
    take('ride')
    expect(items).to_have_count(2)
    expect(results).to_contain_text("15,40")
    expect(page.locator("#page-title")).to_have_text("Receitas")
    tap(page,'.hist-filters summary')
    page.select_option('[name=platform]','99')
    expect(items).to_have_count(1)
    expect(results).to_contain_text("0,00")
    tap(page,'[data-action=clear]')
    expect(items).to_have_count(2)
    items.first.tap()
    page.fill('form.hist [name=amount]','28,00')
    tap(page,'form.hist [type=submit]')
    expect(results).to_contain_text('28,00')
    tap(page,'#back')
    expect(page.locator('#description')).to_be_visible()
    expect(page.locator('#description')).to_have_value('Rascunho')
    take('expense')
    expect(items).to_have_count(1)
    expect(results).to_contain_text('3,00')
    expect(items).to_contain_text('Café')
    items.first.tap()
    tap(page,'[data-delete]')
    tap(page,'#confirm-yes')
    expect(results).to_contain_text("0,00")
    expect(items).to_have_count(0)
    page.go_back()
    expect(page.locator('#description')).to_be_visible()
    tap(page,'#income-tab')
    expect(subtotal).to_contain_text('28,00')
    remove_latest(page,'[data-minus=Particular]')
    expect(subtotal).to_contain_text('0,00')
    take('ride')
    expect(items).to_have_count(1)
    expect(results).to_contain_text('0,00')
    tap(page,'#back')
    ready(page)
    tap(page,'[data-plus="Uber"]')
    page.fill('#ride-amount','13,35')
    take('expense')
    expect(results).to_contain_text("0,00")
    tap(page,'#back')
    expect(page.locator('#ride-amount')).to_have_value('13,35')
    tap(page,'#cancel-ride')
    tap(page,'#settings')
    tap(page,'#install')
    assert page.evaluate('window.promptShown===true')
    expect(page.locator('#install')).not_to_be_visible()
    tap(page,'#back')
    print("OK  Cache estático sem módulos comerciais e oferta de instalação simulada antes do menu.")
    print("OK  Relatórios, filtros, edição, exclusão, retorno ao rascunho e subtotal por plataforma offline.")
    def shift():
        tap(page,"#settings")
        tap(page,"[data-section=shifts]")
    shift()
    tap(page,'#shift-action')
    expect(page.locator('#elapsed')).to_have_text('00:00:00')
    page.close()
    page=ctx.new_page()
    clock(page,"2027-01-01T01:13:00")
    page.goto(url)
    count(page,'99',0)
    shift()
    expect(page.locator('#elapsed')).to_have_text('01:15:00')
    tap(page,'#shift-action')
    expect(page.locator('#content')).to_contain_text('01:15:00')
    expect(page.locator('#content')).to_contain_text('31/12/2026')
    expect(page.locator('#content')).to_contain_text('01/01/2027')
    data=backup(page)
    assert len(data['shifts'])==1 and data['shifts'][0]['end']-data['shifts'][0]['start']==4500000
    page.evaluate("""async () => {
      const db=await import('./db.js')
      const saved=await db.backup()
      const legacy=structuredClone(saved)
      delete legacy.shifts
      await db.restore(legacy)
      if ((await db.recentShifts()).length!==1) throw Error('arquivo anterior removeu jornada')
      const part=await db.backup('2026-12-31','2026-12-31')
      await db.restore(part)
      await db.restore(part)
      await db.restore(saved)
      let denied=0
      for (const item of [{...saved,shifts:saved.shifts.concat(saved.shifts)}, {...saved,shifts:[{...saved.shifts[0],end:0}]}]) {
        try {await db.restore(item)}catch {denied++}
      }
      if(denied!==2) throw Error('jornada inválida')
      const race=await Promise.allSettled([db.changeShift(),db.changeShift()])
      if(race.filter(r=>r.status==='fulfilled').length!==1) throw Error('abertura duplicada')
      try {await db.restore(saved,saved); throw Error('restauração concorrente')} catch(e) {if(!e.message.includes('mudaram')) throw e}
      await db.restore(saved)
    }""")
    assert backup(page)['shifts']==data['shifts']
    print("OK  Jornada opcional persistente, 75 minutos na virada de ano, concorrência e restauração.")

def upgrade_and_move(browser):
    original={name:subprocess.check_output(['git','show','cb1bd6e:public/'+name])
              for name in subprocess.check_output(['git','ls-tree','--name-only','cb1bd6e:public'],text=True).splitlines()}
    real=Handler.do_GET
    def version(handler):
        if not getattr(handler.server,'old',False):return real(handler)
        path=urlsplit(handler.path).path[len(PREFIX):] or 'index.html'
        if path not in original:return handler.send_error(404)
        handler.send_response(200)
        handler.send_header("Content-Type",handler.guess_type(path))
        handler.send_header("Content-Length",str(len(original[path])))
        handler.end_headers()
        handler.wfile.write(original[path])
    Handler.do_GET=version
    try:
        with server() as (host,url),server() as (_,destination),browser.new_context(**MOBILE) as ctx:
            host.old=True
            page=launch(ctx,url)
            until(page,"() => !!navigator.serviceWorker.controller",timeout=15000)
            tap(page,'[data-plus=Uber]')
            count(page,'Uber',1)
            tap(page,'[data-values=true]')
            tap(page,'[data-plus=Particular]')
            page.fill('#ride-amount','0,00')
            tap(page,'#save-ride')
            count(page,'Particular',1)
            tap(page,'#expense-tab')
            page.fill('#expense-amount','8,20')
            page.fill('#description','Etanol')
            tap(page,'#save-expense')
            totals(page,'0,00','8,20','-8,20')
            before=backup(page)
            tap(page,'#settings')
            tap(page,'[data-section=backup]')
            file=download(page,'#export-json')
            host.old=False
            page.evaluate('async()=> (await navigator.serviceWorker.ready).update().then(()=>true)')
            until(page,'async()=> !!(await navigator.serviceWorker.ready).waiting',timeout=20000)
            page.close()
            ctx.set_offline(True)
            page=launch(ctx,url)
            expect(page.locator('[data-report=ride]')).to_be_visible()
            assert backup(page)['entries']==before['entries']
            ctx.set_offline(False)
            other=launch(ctx,destination)
            assert not backup(other)['entries']
            tap(other,'#settings')
            tap(other,'[data-section=backup]')
            other.set_input_files('#restore-file',{'name':'old.json','mimeType':'application/json','buffer':file})
            tap(other,'#confirm-yes')
            expect(other.locator('[data-section=backup]')).to_be_visible()
            tap(other,'[data-section=backup]')
            migrated=json.loads(download(other,'#export-json'))
            for key in ['entries','goals','prefs']:assert before[key]==migrated[key],key
            assert backup(page)['entries']==before['entries']
            print('OK  Atualização offline cb1bd6e e migração de JSON entre duas origens locais, com reexportação e conferência.')
    finally:Handler.do_GET=real

if __name__=='__main__':
    with server() as (_,url),sync_playwright() as pw:
        b=pw.chromium.launch()
        with b.new_context(**MOBILE) as ctx:
            ctx.set_default_timeout(5000)
            errors=[]
            ctx.on('weberror',lambda e:errors.append(str(e.error)))
            test_ui(ctx,url)
            assert not errors,errors
        upgrade_and_move(b)
        b.close()
