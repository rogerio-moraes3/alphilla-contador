from smoke import *
from access_ui import simulator,access,login,action,allowed,go_home

def start(ctx,url,user):
    p=ctx.new_page()
    p.goto(url)
    ready(p)
    until(p,'() => !!navigator.serviceWorker.controller',timeout=15000)
    access(p)
    login(p,user)
    action(p,'trial')
    allowed(p,True)
    go_home(p)
    return p

def menu(p,k):
    tap(p,'#settings')
    tap(p,'[data-section='+k+']')

def do(p,k):
    tap(p,'[data-do="'+k+'"]')

def check(ctx,peer,url):
    p=start(ctx,url,'ana')
    ctx.set_offline(True)
    menu(p,'shifts')
    expect(p.locator('#schedule [name=enabled]')).not_to_be_checked()
    tap(p,'#schedule [name=enabled]')
    expect(p.locator('#planned')).to_contain_text('9h 0min')
    p.fill('#schedule [name=start]','22:30')
    p.fill('#schedule [name=end]','05:15')
    expect(p.locator('#planned')).to_contain_text('6h 45min')
    tap(p,'#schedule button')
    until(p,"async()=> (await (await import('./db.js')).getPrefs()).schedule?.enabled")
    p.reload()
    ready(p)
    menu(p,'shifts')
    expect(p.locator('#planned')).to_contain_text('6h 45min')
    tap(p,'#back');tap(p,'#back')
    print('OK previsão desligada por padrão, duração, meia-noite e recarga offline')
    expect(p.locator('#balance')).to_have_class('zero')
    tap(p,'[data-values=true]')
    for i,name in enumerate(PLATFORMS):
        tap(p,'[data-plus="'+name+'"]')
        p.fill('#ride-amount',str(i+1)+',25')
        tap(p,'#save-ride')
        expect(p.locator('.platform:has([data-plus="'+name+'"]) small')).to_contain_text(str(i+1)+',25')
    totals(p,'11,00','0,00','11,00')
    expect(p.locator('#balance')).to_have_class('lime')
    tap(p,'#expense-tab')
    for n,cls in [('11','zero'),('3','negative')]:
        p.fill('#expense-amount',n)
        tap(p,'#save-expense')
        expect(p.locator('#balance')).to_have_class(cls)
    tap(p,'[data-report=ride]')
    expect(p.locator('[data-list] [data-row]')).to_have_count(4)
    ctx.set_offline(False)
    q=ctx.new_page()
    q.goto(url)
    ready(q)
    allowed(q,True)
    tap(q,'[data-values=false]')
    tap(q,'[data-plus=Uber]')
    expect(p.locator('[data-list] [data-row]')).to_have_count(5)
    tap(p,'#back')
    tap(p,'[data-report=expense]')
    tap(q,'#expense-tab')
    q.fill('#expense-amount','2,00')
    tap(q,'#save-expense')
    expect(p.locator('[data-results]')).to_contain_text('16,00')
    tap(p,'#back')
    q.close()
    ctx.set_offline(True)
    awaitable=p.evaluate('''async()=>{
      const db=await import('./db.js')
      const row=(await db.day()).entries[0]
      await db.putEntry({...row,amount:400})
      let refused=0
      for(const fn of [()=>db.putEntry(row,row),()=>db.removeEntry(row.id,row)])try{await fn()}catch{refused++}
      const d=new Date();d.setDate(d.getDate()-1)
      await db.putEntry({type:'ride',date:db.localDate(d),platform:'99',amount:500})
      return refused
    }''')
    assert awaitable==2
    print('OK três saldos, quatro subtotais, atualização entre abas e proteção concorrente')
    p.reload()
    ready(p)
    tap(p,'[data-plus=Uber]')
    expect(p.locator('#toast')).to_contain_text('Novo recorde',timeout=15000)
    menu(p,'records')
    expect(p.locator('#preview')).to_contain_text('6 corridas',timeout=15000)
    expect(p.locator('#preview')).not_to_contain_text('R$')
    p.evaluate('''()=>{navigator.share=async d=>{window.card=d.files[0].type};navigator.canShare=()=>true}''')
    tap(p,'#share')
    assert p.evaluate('window.card')=='image/png'
    tap(p,'#share-money')
    expect(p.locator('#preview')).to_contain_text('11,00')
    assert download(p,'#download').startswith(b'\x89PNG')
    tap(p,'#back');tap(p,'#back')
    print('OK recordes offline, aviso, PNG e compartilhamento simulado com valor opcional')
    ctx.set_offline(False)
    allowed(p,True)
    menu(p,'challenge')
    do(p,'create')
    p.fill('#create [name=nickname]','Ana')
    p.fill('#create [name=goal]','10')
    tap(p,'#create button.primary')
    do(p,'link')
    link=p.locator('#choice input').input_value()
    do(p,'previewScore')
    do(p,'send')
    expect(p.locator('#content')).to_contain_text('60%')
    other=start(peer,link,'bia')
    menu(other,'challenge')
    other.fill('#join [name=nickname]','Bia')
    tap(other,'#join button.primary')
    expect(other.locator('#content')).to_contain_text('Ana')
    do(p,'read')
    expect(p.locator('#content')).to_contain_text('Bia')
    do(other,'exit');do(other,'leave')
    expect(other.locator('#content')).to_contain_text('Nenhum desafio')
    do(p,'end');do(p,'close')
    expect(p.locator('#content')).to_contain_text('Resultado final')
    print('OK criação, link, duas contas, progresso, classificação, saída e encerramento')

if __name__=='__main__':
    with simulator() as url,sync_playwright() as pw:
        b=pw.chromium.launch()
        with b.new_context(**MOBILE) as ctx,b.new_context(**MOBILE) as peer:
            errors=[]
            for c in [ctx,peer]:
                c.set_default_timeout(8000)
                c.on('weberror',lambda e:errors.append(str(e.error)))
            check(ctx,peer,url)
            assert not errors,errors
        b.close()
