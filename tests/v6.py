from smoke import *
from access_ui import allowed
from subprocess import Popen,PIPE
import pymupdf
def run(b,url):
 with b.new_context(**MOBILE) as c:
    errors=[]
    p=c.new_page()
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(7000)
    p.goto(url)
    expect(p.locator('#guide')).to_contain_text('Chrome')
    tap(p,'#later')
    ready(p)
    allowed(p,True)
    until(p,"()=>!!navigator.serviceWorker.controller",timeout=45000)
    c.set_offline(True)
    p.reload()
    ready(p)
    assert not p.locator('#guide').count()
    assert p.evaluate("getComputedStyle(document.querySelector('.led')).animationIterationCount")== '2'
    p.emulate_media(reduced_motion='reduce')
    assert p.evaluate("getComputedStyle(document.querySelector('.led')).animationName")=='none'
    for w,h in [(320,640),(360,800),(393,850)]:
        p.set_viewport_size(dict(width=w,height=h))
        print(w,p.evaluate("()=>{const t=document.querySelector('.brand h1'),s=document.querySelector('#settings');return [t.scrollWidth,t.clientWidth,s.offsetWidth,s.offsetHeight,document.body.scrollHeight,innerHeight,getComputedStyle(document.querySelector('#summary div span')).textDecorationLine,getComputedStyle(document.querySelector('[data-values=false]'),':before').backgroundColor]}"))
        assert p.evaluate("""()=>{const t=document.querySelector('.brand h1'),s=document.querySelector('#settings'),a=document.querySelector('#income-tab'),z=document.querySelector('#expense-tab')
        return t.scrollWidth<=t.clientWidth+2&&s.offsetHeight>=48&&s.offsetWidth>=48&&Math.abs((a.getBoundingClientRect().left+z.getBoundingClientRect().right)/2-innerWidth/2)<2&&document.body.scrollHeight<=innerHeight+1&&getComputedStyle(document.querySelector('#summary div span')).textDecorationLine==='underline'&&getComputedStyle(document.querySelector('[data-values=false]'),':before').backgroundColor==='rgb(155, 214, 255)'}"""),w
    print('OK título, engrenagem, seletores, saldo e movimento')
    def menu(section):
        tap(p,'#settings')
        tap(p,'[data-section='+section+']')
    def back():
        expect(p.locator('[data-section=help]')).to_be_visible()
        tap(p,'#back')
    for role,label in [('delivery','entregas'),('driver','corridas'),('both','registros')]:
        menu('profile')
        p.select_option('#profile',role)
        tap(p,'#content button.primary')
        back()
        expect(p.locator('#goal-label')).to_contain_text(label)
    for name in ['iFood','Keeta','Pop Drive']:
        menu('platforms')
        tap(p,'#add-platform')
        if name=='Pop Drive':p.fill('[name=brand]',name)
        else:p.select_option('[name=suggest]',name)
        tap(p,'#content form .primary')
        back()
        expect(p.locator('#cards')).to_contain_text(name)
    initial=backup(p)
    custom=initial['prefs']['catalog'][-1]['id']
    menu('platforms')
    tap(p,'.line:last-of-type [data-move="-1"]')
    tap(p,'#save-platforms')
    back()
    assert backup(p)['prefs']['catalog'][-2]['id']==custom
    print('OK três perfis, iFood, Keeta, Pop Drive e ordem')
    for key in ['Uber',custom,'99']:
        p.evaluate("""async key=>{
         const d=await import('./db.js')
         for(let i=1;i<=11;i++)await d.putEntry({type:'ride',platform:key,amount:key==='99'?null:i*100})
         }""",key)
        p.reload()
        ready(p)
        count(p,key,11)
        minus='[data-minus="'+key+'"]'
        before=backup(p)['entries']
        third=[x for x in before if x['platform']==key][8]
        tap(p,minus)
        tap(p,'#pick [value=cancel]')
        assert backup(p)['entries']==before
        tap(p,minus)
        tap(p,'#pick .primary')
        expect(p.locator('[data-row]')).to_have_count(11)
        tap(p,'[data-row="8"]')
        tap(p,'[data-delete]')
        expect(p.locator('#question')).to_contain_text(' 3 ')
        tap(p,'#confirm-no')
        assert backup(p)['entries']==before
        tap(p,'[data-delete]')
        tap(p,'#confirm-yes')
        expect(p.locator('#restore-row')).to_be_visible()
        assert backup(p)['entries']==[x for x in before if x!=third]
        p.evaluate("()=>{let b=document.querySelector('#restore-row button');b.click();b.click()}")
        expect(p.locator('#restore-row')).to_be_hidden()
        assert backup(p)['entries']==before
        tap(p,'[data-row="8"]')
        expect(p.locator('[name=amount]')).to_have_value('' if key=='99' else '3,00')
        p.fill('[name=amount]','27,50')
        tap(p,'#content form .primary')
        expect(p.locator('[data-row="8"]')).to_contain_text('27,50')
        third['amount']=2750
        assert backup(p)['entries']==before
        tap(p,'#back')
        count(p,key,11)
        print('OK 3/11, cancelar, excluir, desfazer duplo e editar',key[:5])
    menu('platforms')
    row='[data-id="'+custom+'"]'
    p.locator('.line').filter(has_text='Pop Drive').locator('[data-edit]').tap()
    p.fill('[name=brand]','Pop Centro')
    tap(p,'[data-color="#fbbf24"]')
    tap(p,'#content form .primary')
    back()
    expect(p.locator('#cards')).to_contain_text('Pop Centro')
    for flag in [False,True]:
        menu('platforms')
        tap(p,'input[value="'+custom+'"]')
        tap(p,'#save-platforms')
        back()
        expect(p.locator('[data-plus="'+custom+'"]')).to_be_visible(visible=flag)
        totals(p,'208,50','0,00','208,50')
    data=backup(p)
    p.evaluate("async data=>{const d=await import('./db.js');await d.restore(data);await d.restore(data)}",data)
    p.reload()
    ready(p)
    assert backup(p)['entries']==data['entries']
    menu('history')
    tap(p,'#report-pdf')
    with p.expect_download() as event:p.get_by_text('Salvar PDF',exact=True).tap()
    doc=pymupdf.open(stream=event.value.path().read_bytes(),filetype='pdf')
    assert len(doc)>=1 and doc[0].get_images()
    p.evaluate("()=>{navigator.canShare=()=>true;navigator.share=async d=>window.shared=d.files[0].type}")
    p.get_by_text('Compartilhar pelo WhatsApp',exact=True).tap()
    assert p.evaluate('window.shared')=='application/pdf'
    tap(p,'#back')
    tap(p,'[data-section=help]')
    expect(p.locator('a.mail[href^="mailto:alphillacontador@gmail.com"]')).to_have_count(3)
    p.evaluate("()=>{navigator.clipboard.writeText=async text=>window.copied=text}")
    tap(p,'#copy-email')
    assert p.evaluate('window.copied')=='alphillacontador@gmail.com'
    tap(p,'#guide-open')
    expect(p.locator('#guide')).to_be_visible()
    assert not errors,errors
    print('OK renomear, cor, ocultar, totais, restaurar, PDF, compartilhamento e cópia simulados, mailto e ajuda')
 with b.new_context(**{**MOBILE,'user_agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'}) as c:
    p=c.new_page()
    p.goto(url)
    expect(p.locator('#guide')).to_contain_text('Safari')
    print('OK instruções iPhone em Chromium')
if __name__=='__main__':
 with Popen(['node','tests/pages-fixture.mjs'],stdout=PIPE,text=True) as proc:
    try:
        url=proc.stdout.readline().strip()
        with sync_playwright() as pw:
            b=pw.chromium.launch()
            run(b,url)
            b.close()
    finally:proc.terminate()
