from v6 import *
from access_ui import statuses
from pathlib import Path
import hashlib

def release_test(b,url,folder):
 with b.new_context(**MOBILE) as c:
    errors=[]
    c.on('weberror',lambda e:errors.append(str(e.error)))
    p=c.new_page()
    p.set_default_timeout(12000)
    p.goto(url);ready(p);allowed(p,True)
    until(p,'()=>!!navigator.serviceWorker.controller',timeout=30000)
    def click(sel):p.locator(sel).click()
    def about():
        click('#settings');click('[data-section=about]')
        expect(p.locator('#license-info')).to_contain_text('Premium')
    about()
    expect(p.locator('#installed')).to_contain_text('6.2')
    click('#check-update')
    expect(p.locator('#content [role=status]')).to_contain_text('atualizada')
    click('#back');click('#back')
    click('[data-plus=Uber]');count(p,'Uber',1)
    before=backup(p);user=statuses(p)
    click('#expense-tab')
    p.fill('#expense-amount','12,34')
    p.fill('#description','Rascunho')
    index=folder/'index.html';sw=folder/'sw.js'
    old=index.read_bytes()
    build=p.evaluate("JSON.parse(document.querySelector('meta[name=release]').content).build").encode()
    modified=old.replace(b'6.2',b'6.3-test').replace(build,b'abcdef012345')
    digest=lambda data:hashlib.sha256(data).hexdigest().encode()
    script=sw.read_bytes().replace(b'6.2',b'6.3-test').replace(digest(old),digest(modified))
    script=script.replace(build,b'abcdef012345').replace(b'preview-',b'preview-next-',1)
    sw.write_bytes(script+b'\n// interrupted')
    # O arquivo incorreto precisa impedir a troca.
    def update():
        p.evaluate("async()=>{const reg=await navigator.serviceWorker.ready;await reg.update()}")
        until(p,"async()=>!(await navigator.serviceWorker.ready).installing",timeout=30000)
    update()
    assert p.evaluate('async()=>!(await navigator.serviceWorker.ready).waiting')
    index.write_bytes(modified)
    sw.write_bytes(script)
    update()
    until(p,'async()=>!!(await navigator.serviceWorker.ready).waiting')
    expect(p.locator('#new-version')).to_have_count(0)
    expect(p.locator('#description')).to_have_value('Rascunho')
    click('#save-expense')
    expect(p.locator('#new-version')).to_contain_text('6.3-test')
    click('#new-version .secondary')
    expect(p.locator('#new-version')).to_have_count(0)
    about();click('#check-update')
    expect(p.locator('#new-version')).to_be_visible()
    previous=backup(p)
    with p.expect_navigation(timeout=25000):click('#new-version .primary')
    ready(p);allowed(p,True)
    expect(p.locator('#toast')).to_contain_text('Atualização concluída')
    c.set_offline(True);p.reload();ready(p)
    about();expect(p.locator('#installed')).to_contain_text('6.3-test')
    for k in ['account','trial_end','state']:assert user[k]==statuses(p)[k]
    for k in ['entries','prefs','goals','shifts']:assert previous[k]==backup(p)[k]
    assert len(previous['entries'])==len(before['entries'])+1
    assert not errors,errors
    print('OK atualização recusada por hash, nova tentativa, rascunho, adiar, aplicar, aviso, versão, dados e licença offline')
def product(b,url):
 with b.new_context(**MOBILE) as c,b.new_context(**MOBILE) as peer:
    errors=[]
    for x in [c,peer]:x.on('weberror',lambda e:errors.append(str(e.error)))
    def launch(ctx,link):
        p=ctx.new_page();p.set_default_timeout(15000)
        p.goto(link);ready(p)
        until(p,"async()=> (await import('./access.js')).premium()",timeout=30000)
        until(p,'()=>!!navigator.serviceWorker.controller',timeout=45000)
        return p
    p=launch(c,url)
    def menu(p,k):
        p.locator('#settings').click();p.locator('[data-section='+k+']').click()
    p.evaluate("""async()=>{
      const db=await import('./db.js')
      await db.savePrefs({rides:2})
      await db.putEntry({platform:'Uber',type:'ride',amount:2010})
      await db.savePrefs({profile:'delivery'})
      db.configure(await db.getPrefs())
      await db.putEntry({platform:'99',type:'ride',amount:1000})
      await db.putEntry({type:'expense',amount:310,description:'Lanche'})
    }""")
    p.reload();ready(p)
    c.set_offline(True)
    menu(p,'records')
    for label in ['Bronze · conquistada','Sequência atual · 1','27,00','Entregas','Corridas']:
        expect(p.locator('#content')).to_contain_text(label,timeout=15000)
    p.locator('#back').click();p.locator('[data-section=history]').click()
    p.locator('#income-pdf').click()
    with p.expect_download() as dl:p.get_by_text('Salvar PDF',exact=True).click()
    assert pymupdf.open(stream=dl.value.path().read_bytes(),filetype='pdf')[0].get_images()
    p.locator('#back').click()
    p.locator('[data-section=challenge]').click()
    def act(page,key):page.locator('[data-do="'+key+'"]').click()
    for game in ['game-goal','game-money']:
        act(p,game)
        for i in range(3):
            p.locator('[data-do^=answer-]').first.click()
            if i<2:act(p,'next')
        expect(p.locator('#content')).to_contain_text('de 3')
        act(p,'list')
    print('OK dois jogos offline')
    c.set_offline(False)
    act(p,'create')
    p.fill('[name=nickname]','Ana')
    p.select_option('[name=metric]','delivery')
    p.fill('[name=goal]','3');p.locator('#create .primary').click()
    p.evaluate('navigator.share=async()=>{}')
    act(p,'link')
    link=p.locator('#choice input').input_value()
    q=launch(peer,link);menu(q,'challenge')
    q.fill('[name=nickname]','Luís')
    q.locator('#join .primary').click()
    expect(q.locator('#content')).to_contain_text('Ana')
    c.set_offline(True)
    act(p,'previewScore');act(p,'send')
    expect(p.locator('#content')).to_contain_text('pendentes')
    c.set_offline(False)
    until(q,"async()=>{const r=await (await import('./lease.js')).request('challenge',{action:'read',id:location.search||"+json.dumps(link.split('=')[-1])+"});return r.rows[0].score===1}",timeout=15000)
    act(q,'read');expect(q.locator('#content')).to_contain_text('1º · Ana')
    act(q,'exit');act(q,'leave')
    expect(q.locator('#content')).to_contain_text('Nenhum desafio')
    p.locator('#back').click();p.locator('[data-section=challenge]').click()
    act(p,link.split('=')[-1]);act(p,'end');act(p,'close')
    expect(p.locator('#content')).to_contain_text('Resultado final')
    assert not errors,errors
    print('OK medalhas, recordes, lucro, PDF de receitas offline, dois contextos, convite, envio offline, classificação, saída e encerramento')
if __name__=='__main__':
 with Popen(['node','tests/pages-fixture.mjs','--p0'],stdout=PIPE,text=True) as proc:
    try:
        folder=Path(proc.stdout.readline().strip())
        assert folder.name.startswith('alphilla-v5-')
        url=proc.stdout.readline().strip()
        with sync_playwright() as pw:
            b=pw.chromium.launch(channel='chrome')
            product(b,url)
            release_test(b,url,folder)
            b.close()
    finally:proc.terminate()
