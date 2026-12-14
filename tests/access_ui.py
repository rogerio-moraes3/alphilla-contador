"""Valida apenas o simulador local com contas, pedidos e perfis descartáveis."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from contextlib import contextmanager
from subprocess import Popen, PIPE

from playwright.sync_api import expect, sync_playwright
from smoke import MOBILE, ready, tap, count, totals, backup, download, until


@contextmanager
def simulator():
    with TemporaryDirectory() as directory:
        proc = Popen(['node', 'server/dev.mjs', '0'], cwd=Path(__file__).resolve().parents[1],
                     stdout=PIPE, text=True, env={**os.environ,'ALPHILLA_DEV_DIR':directory})
        try:
            url = proc.stdout.readline().strip()
            assert url.startswith('http://127.0.0.1:'), url
            yield url
        finally:
            proc.terminate()
            proc.wait(timeout=5)
            proc.stdout.close()


def allowed(page, expected):
    until(page, "async expected => (await import('./access.js')).canWrite() === expected", expected)


def access(page):
    tap(page, '#settings')
    tap(page, '[data-section="account"]')


def action(page, name):
    tap(page, '#account-' + name)


def login(page, name):
    page.select_option('#account-user',name)
    action(page,'login')
    expect(page.locator('#account-state')).to_be_visible()


def state(page, title):
    expect(page.locator('#account-state')).to_have_text(title)


def go_home(page):
    tap(page,'#back')
    tap(page,'#back')
    ready(page)


def statuses(page):
    return page.evaluate("async () => (await import('./lease.js')).view()")


def test_access(ctx,url):
    calls = []
    def request(req):
        assert req.url.startswith((url,'blob:','data:')), req.url
        if '/api/' in req.url:
            calls.append((req.url,req.post_data or ''))
    ctx.on('request',request)
    page = ctx.new_page()
    page.goto(url)
    ready(page)
    until(page,"() => !!navigator.serviceWorker.controller")
    allowed(page,False)
    tap(page,'[data-plus="99"]')
    count(page,'99',0)
    access(page)
    login(page,'ana')
    state(page,'Teste disponível')
    allowed(page,False)
    action(page,'trial')
    state(page,'Teste ativo')
    allowed(page,True)
    trial_end = statuses(page)['trial_end']
    go_home(page)
    n = len(calls)
    tap(page,'[data-plus="99"]')
    count(page,'99',1)
    tap(page,'#expense-tab')
    page.fill('#expense-amount','7,42')
    page.fill('#description','fixture-privada')
    tap(page,'#save-expense')
    totals(page,'0,00','7,42','-7,42')
    assert len(calls)==n, 'Requisição durante lançamento'
    assert all('fixture-privada' not in body and '742' not in body for _,body in calls)
    ctx.set_offline(True)
    page.reload()
    ready(page)
    allowed(page,True)
    tap(page,'[data-plus="Uber"]')
    count(page,'Uber',1)
    saved = backup(page)
    assert len(saved['entries']) == 3
    assert not any(field in str(saved) for field in ('lease','account','trial_end','alphillaDev'))
    assert not page.evaluate("""async () => (await Promise.all((await caches.keys()).map(async k =>
      (await caches.open(k)).keys()))).flat().some(r=>r.url.includes('/api/'))""")
    print('OK  Ativação, persistência, registro offline, privacidade e cache')
    page.evaluate("""expiration => {Date.now = () => expiration}""",trial_end)
    allowed(page,False)
    assert page.evaluate("""async () => {
      const db = await import('./db.js')
      const id = (await db.backup()).entries[0].id
      for (const change of [()=>db.putEntry({id,amount:99}),()=>db.removeEntry(id),
        ()=>db.undoRide(db.localDate(),'99'),()=>db.setCount(db.localDate(),'99',4),
        ()=>db.putEntry({type:'expense',amount:440}),()=>db.savePrefs({rides:55}),()=>db.changeShift()]) {
        try {await change(); return false} catch(e) {if(!/Somente leitura/.test(e.message)) throw e}
      }
      return true
    }""")
    tap(page,'#settings')
    tap(page,'[data-section="history"]')
    expect(page.locator('.hist-entries button')).to_have_count(3)
    tap(page,'#back')
    tap(page,'[data-section="backup"]')
    data = download(page,'#export-json')
    assert json.loads(data)['entries']==saved['entries']
    assert 'fixture-privada' in download(page,'#export-csv').decode('utf-8-sig')
    page.set_input_files('#restore-file',{'name':'dados.json','mimeType':'application/json','buffer':data})
    tap(page,'#confirm-yes')
    expect(page.locator('[data-section="backup"]')).to_be_visible()
    assert backup(page)['entries']==saved['entries']
    allowed(page,False)
    page.reload()
    ready(page)
    allowed(page,False)
    ctx.set_offline(False)
    allowed(page,True)
    assert statuses(page)['trial_end']==trial_end
    print('OK  Fronteira do trial, gravações bloqueadas, histórico, CSV, JSON, restauração e recuo do relógio')
    ctx.set_offline(True)
    original = page.evaluate("localStorage.getItem('alphilla.dev.grant.v1')")
    for bad in ('token', 'account'):
        page.evaluate("""field => {
          const k = 'alphilla.dev.grant.v1', item = JSON.parse(localStorage.getItem(k))
          if(field === 'token') {
            const p = item.token.split('.')
            p[2]=(p[2][0] === 'A' ? 'B' : 'A') + p[2].slice(1)
            item.token=p.join('.')
          } else item.account='bia'
          localStorage.setItem(k,JSON.stringify(item))
        }""", bad)
        page.reload()
        ready(page)
        allowed(page,False)
        page.evaluate("value => localStorage.setItem('alphilla.dev.grant.v1',value)",original)
    page.reload()
    ready(page)
    allowed(page,True)
    ctx.set_offline(False)
    other = ctx.new_page()
    other.goto(url)
    ready(other)
    allowed(other,True)
    access(page)
    action(page,'logout')
    allowed(page,False)
    allowed(other,False)
    other.close()
    login(page,'ana')
    state(page,'Teste ativo')
    assert statuses(page)['trial_end']==trial_end
    action(page,'logout')
    login(page,'expirada')
    state(page,'Teste encerrado')
    allowed(page,False)
    print('OK  Assinatura inválida, conta divergente, logout em duas abas e nova entrada sem reiniciar trial')
    action(page,'basic')
    expect(page.locator('#account-offer')).to_contain_text('24,90')
    action(page,'decline')
    expect(page.locator('#content h3')).to_contain_text('19,90')
    action(page,'pending')
    expect(page.locator('#account-payment')).to_contain_text('pendente')
    allowed(page,False)
    page.reload()
    ready(page)
    access(page)
    expect(page.locator('#account-payment')).to_contain_text('pendente')
    allowed(page,False)
    action(page,'approved')
    state(page,'Basic vitalício')
    allowed(page,True)
    action(page,'cancel')
    expect(page.locator('#account-upgrade')).to_contain_text('10,00')
    action(page,'upgrade')
    action(page,'approved')
    state(page,'Premium vitalício')
    action(page,'refunded')
    state(page,'Basic vitalício')
    action(page,'logout')
    login(page,'bia')
    expect(page.locator('#account-upgrade')).to_have_count(0)
    action(page,'basic')
    action(page,'offer')
    expect(page.locator('#content h3')).to_contain_text('24,90')
    action(page,'approved')
    state(page,'Premium vitalício')
    action(page,'restore')
    state(page,'Premium vitalício')
    ctx.set_offline(True)
    page.reload()
    ready(page)
    allowed(page,True)
    info = statuses(page)
    assert info['state'] == 'PREMIUM_LIFETIME'
    page.evaluate("end => { Date.now = () => end }",info['exp'])
    allowed(page,False)
    page.reload()
    ready(page)
    allowed(page,False)
    ctx.set_offline(False)
    allowed(page,True)
    access(page)
    state(page,'Premium vitalício')
    ctx.set_offline(True)
    action(page,'logout')
    allowed(page,False)
    page.reload()
    ready(page)
    allowed(page,False)
    ctx.set_offline(False)
    until(page, "() => !localStorage.getItem('alphilla.dev.grant.v1')")
    allowed(page,False)
    access(page)
    print('OK  Retomada do Pix, licença paga offline, expiração, renovação online e saída offline')
    login(page,'caio')
    action(page,'premium')
    expect(page.locator('#content h3')).to_contain_text('29,90')
    action(page,'failed')
    allowed(page,False)
    action(page,'premium')
    action(page,'approved')
    state(page,'Premium vitalício')
    action(page,'chargeback')
    allowed(page,False)
    assert backup(page)['entries']==saved['entries']
    print('OK  Quatro rotas de teste, Pix pendente, falha, recuperação, upgrade, reembolso e contestação')
    with ctx.browser.new_context(**MOBILE) as fresh:
        fresh.on('request',request)
        device = fresh.new_page()
        device.goto(url)
        ready(device)
        allowed(device,False)
        access(device)
        login(device,'bia')
        action(device,'restore')
        state(device,'Premium vitalício')
        allowed(device,True)
        assert not backup(device)['entries']
        print('OK  Recuperação de licença sem transporte de lançamentos para outro perfil')


if __name__ == '__main__':
    with simulator() as url, sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            with browser.new_context(**MOBILE) as ctx:
                ctx.set_default_timeout(5000)
                errors=[]
                ctx.on('weberror',lambda e: errors.append(str(e.error)))
                test_access(ctx,url)
                assert not errors,errors
        finally:
            browser.close()
