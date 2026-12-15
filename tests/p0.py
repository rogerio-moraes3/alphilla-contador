"""Reprodução isolada da V6, atualização na mesma origem e regressão offline."""
from v6 import *
from access_ui import statuses
import subprocess
from pathlib import Path
import re

def run_p0(b,url,folder=None):
 c=b.new_context(**MOBILE)
 p=c.new_page()
 errors=[]
 c.on('weberror',lambda e:errors.append(str(e.error)))
 p.set_default_timeout(10000)
 if folder:
    fresh={f.name:f.read_bytes() for f in folder.iterdir() if f.is_file()}
    for f in ['platforms.js','settings.js','app.js','db.js','style.css','history.js','index.html','sw.js']:
        data=subprocess.check_output(['git','show','bc1a661:public/'+f])
        if f=='index.html':
            head=fresh[f].split(b'<meta charset')[0].replace(b'content="v6.3"',b'content="v6"')
            data=head+b'<meta charset'+data.split(b'<meta charset',1)[1]
        if f=='sw.js':
            tag=re.search(rb'preview-[0-9a-f]+-',fresh[f])[0]
            data=data.replace(b"const VERSION = '",b"const VERSION = '"+tag)
        (folder/f).write_bytes(data)
 p.goto(url)
 ready(p);allowed(p,True)
 until(p,"()=>!!navigator.serviceWorker.controller",timeout=45000)
 c.set_offline(True)
 user=statuses(p)
 def check_user():
    current=statuses(p)
    for k in ['account','trial_end','state']:assert user[k]==current[k],k
 def click(sel):p.locator(sel).click()
 def home():
    expect(p.locator('#home:not([inert])')).to_be_visible()
    expect(p.locator('#balance')).not_to_be_empty()
 def menu():
    click('#settings');click('[data-section=platforms]')
    expect(p.locator('#add-platform')).to_be_visible()
 def back():
    expect(p.locator('[data-section=platforms]')).to_be_visible()
    click('#back');home()
 def add(name):
    if p.locator('#empty-add:visible').count():click('#empty-add')
    else:menu();click('#add-platform')
    p.fill('[name=brand]',name);click('#content form .primary');back()
    expect(p.locator('#cards')).to_contain_text(name)
 def drop(key):
    menu()
    click('.line:has(input[value="'+key+'"]) [data-edit]')
    click('#remove-platform');click('#confirm-yes');back()
    expect(p.locator('[data-plus="'+key+'"]')).to_have_count(0)
 def restore(key):
    menu();click('#content details summary');click('[data-restore="'+key+'"]');back()
    expect(p.locator('[data-plus="'+key+'"]')).to_be_visible()
 def seed():
    p.evaluate("""async()=>{const d=await import('./db.js')
    await d.savePrefs({rides:17})
    await d.putEntry({type:'ride',platform:'Uber',amount:2750})
    await d.putEntry({type:'expense',amount:410,description:'Café'})}""")
    p.reload();home()
    totals(p,'27,50','4,10','23,40')
 seed()
 if folder:
    menu();click('input[value=Uber]');click('#save-platforms');back()
    add('Rogério');menu();click('#back');back();p.reload();home()
    print('V6 sem falha na sequência normal. Injetando inconsistências no perfil descartável.')
    before=backup(p)
    p.evaluate("""async()=>{const db=await new Promise(r=>{const q=indexedDB.open('alphilla-contador');q.onsuccess=()=>r(q.result)})
      const tx=db.transaction('settings','readwrite'),s=tx.objectStore('settings'),q=s.get('prefs')
      q.onsuccess=()=>{let v=q.result;v.catalog=v.catalog.filter(x=>x.id!=='Uber');s.put(v,'prefs')}
      await new Promise(r=>tx.oncomplete=r);db.close()}""")
    p.reload()
    expect(p.locator('#home')).to_contain_text('Armazenamento indisponível')
    p.evaluate("""async()=>{const cache=await caches.open((await caches.keys())[0]);await cache.delete(new URL('./app.js',location.href).href)}""")
    p.reload()
    assert p.evaluate("document.querySelector('#home').inert&&!document.querySelector('#cards').children.length&&!document.querySelector('#balance').textContent")
    print('V6 catálogo incompleto bloqueou início. Módulo ausente reproduziu tela inerte.')
    for name,data in fresh.items():(folder/name).write_bytes(data)
    c.set_offline(False)
    # SW antigo serve db.js da V6, mas busca app.js da V6.3 pela rede.
    # A recuperação precisa acontecer sem link manual ou segunda abertura.
    p.goto(url,wait_until='commit')
    expect(p.locator('meta[name=alphilla-preview][content="v6.3"]')).to_have_count(1,timeout=30000)
    home();allowed(p,True);check_user()
    expect(p.locator('#cards')).to_contain_text('Rogério')
    c.set_offline(True)
    p.reload();home();check_user()
    for k in ['entries','goals','shifts']:assert backup(p)[k]==before[k]
    restore('Uber')
    print('Atualização V6 → V6.3, mesma sessão, prazo, metas, registros e reabertura offline OK')
    custom=next(x['id'] for x in backup(p)['prefs']['catalog'] if x['name']=='Rogério')
    drop(custom);restore(custom)
 else:
    drop('Uber');add('Rogério');menu();click('#back');back();restore('Uber')
    custom=next(x['id'] for x in backup(p)['prefs']['catalog'] if x['name']=='Rogério')
 for key in ['Uber','99','inDrive']:
    drop(key);p.reload();home();restore(key)
 drop('Uber')
 for key in ['99','inDrive','Particular']:drop(key)
 click('[data-plus="'+custom+'"]')
 count(p,custom,1)
 click('[data-minus="'+custom+'"]');click('#pick [value=cancel]');count(p,custom,1)
 drop(custom)
 expect(p.locator('#empty-add')).to_be_visible()
 totals(p,'27,50','4,10','23,40')
 add('Águia São José')
 add('Táxi Açúcar')
 menu()
 for key in p.locator('.line input').all():key.uncheck()
 click('#save-platforms');back()
 expect(p.locator('#empty-add')).to_be_visible()
 menu();click('.line:first-of-type input');click('#save-platforms');back()
 restore(custom)
 for i in range(3):
    menu();click('.line:has(input[value="'+custom+'"]) [data-edit]')
    p.fill('[name=brand]','Rogério '+str(i))
    click('[data-color="#fbbf24"]');click('#content form .primary');back()
    add('Serviço '+str(i))
    key=next(x['id'] for x in backup(p)['prefs']['catalog'] if x['name']=='Serviço '+str(i))
    drop(key)
    click('#settings');click('[data-theme-choice='+('light' if i%2==0 else 'dark')+']')
    click('[data-section=profile]');p.select_option('#profile',['driver','both','delivery'][i])
    click('#content button.primary');back()
    p.reload();home();check_user()
 data=backup(p)
 assert len(data['entries'])==3
 p.evaluate("async data=>{const d=await import('./db.js');await d.restore(data);await d.restore(data)}",data)
 p.close();p=c.new_page();p.goto(url);home();check_user()
 assert backup(p)['entries']==data['entries']
 assert backup(p)['prefs']==data['prefs']
 totals(p,'27,50','4,10','23,40')
 click('#settings');click('[data-section=history]');click('#report-pdf')
 with p.expect_download() as event:p.get_by_text('Salvar PDF',exact=True).click()
 doc=pymupdf.open(stream=event.value.path().read_bytes(),filetype='pdf')
 assert doc[0].get_images()
 assert not errors,errors
 print('OK originais, personalizadas, ocultação, reativação, perfil, tema, edição, exclusão, PDF, backup e erros JS',errors)
 c.close()

if __name__=='__main__':
 with Popen(['node','tests/pages-fixture.mjs','--p0'],stdout=PIPE,text=True) as proc:
    try:
        folder=Path(proc.stdout.readline().strip())
        assert folder.name.startswith('alphilla-v5-')
        url=proc.stdout.readline().strip()
        with sync_playwright() as pw:
            b=pw.chromium.launch(channel='chrome')
            run_p0(b,url,folder)
            b.close()
    finally:proc.terminate()
