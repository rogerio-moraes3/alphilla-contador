"""Testes com IndexedDB real, em um perfil descartável do Chromium.
Executar com python tests/db.py após instalar Playwright para Python e o Chromium.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

MODULE = Path(__file__).resolve().parents[1] / "public" / "db.js"


def session(playwright, directory):
    browser = playwright.chromium.launch_persistent_context(
        directory, headless=True, locale="pt-BR", timezone_id="America/Sao_Paulo"
    )
    page = browser.new_page()
    page.route("http://localhost:8812/", lambda r: r.fulfill(
        content_type="text/html", body="<!doctype html><title>Testes</title>"))
    page.route("http://localhost:8812/db.js", lambda r: r.fulfill(
        content_type="text/javascript", path=MODULE))
    page.goto("http://localhost:8812/")
    page.evaluate("async () => {window.db = await import('./db.js')}")
    return browser, page


with sync_playwright() as playwright, TemporaryDirectory() as directory:
    browser, page = session(playwright, directory)
    page.evaluate(r"""
    async () => {
      // A versão 1 já continha dados e ainda não possuía índices compostos.
      const d = '2024-02-29'
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('alphilla-contador', 1)
        req.onupgradeneeded = () => {
          const entries = req.result.createObjectStore('entries', {keyPath:'id'})
          entries.createIndex('date', 'date')
          entries.add({id:'old',type:'ride',date:d,time:'09:15:00',amount:650,description:'',platform:'Uber',created:1})
          req.result.createObjectStore('goals',{keyPath:'date'}).add({date:d,rides:1,revenue:35000,goalType:'rides'})
          req.result.createObjectStore('settings')
        }
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {req.result.close();resolve()}
      })
      const check = (cond, msg) => {if(!cond) throw Error(msg)}
      const fail = async (fn, msg) => {
        try {await fn()} catch {return}
        throw Error('Deveria recusar ' + msg)
      }
      const pref = await db.init()
      check(!pref.values && pref.rides===40 && pref.revenue===35000 && !pref.hidden.length,'preferências iniciais')
      check((await db.day(d)).entries[0].amount===650,'migração')
      check((await db.undoRide(d,'Uber')).id==='old','índices migrados')
      check(await db.undoRide(d,'Uber')===null,'limite inferior')
      const mt = new Date('2027-01-01T02:59:59Z'), next = new Date(+mt+1000)
      check(db.localDate(mt)==='2026-12-31' && db.localTime(mt)==='23:59:59','fuso horário')
      check(db.localDate(next)==='2027-01-01' && db.localTime(next)==='00:00:00','virada de ano')
      check((await db.savePrefs({goalType:'revenue',revenue:52100})).values,'ligar registro de valor')
      check(!(await db.savePrefs({values:false,hidden:['99']})).values,'desligar registro de valor')
      check((await db.day(d)).goal.rides===1 && (await db.day()).goal.revenue===52100,'preservar meta anterior')
      const ride = {type:'ride',platform:'99',date:d,time:'14:00'}
      const burst = await Promise.all(Array.from({length:40}, (_,i)=>db.putEntry({...ride,amount:i})))
      check(new Set(burst.map(e=>e.id)).size===40,'IDs únicos')
      check((await db.undoRide(d,'99')).amount===39,'ordem de gravação')
      const older = await db.putEntry({...ride, time:'11:00'})
      check((await db.undoRide(d,'99')).amount===38,'ordem de horário')
      await fail(()=>db.setCount(d,'99',2,['other']), 'alteração concorrente')
      const full=(await db.day(d)).entries
      await fail(()=>db.setCount(d,'99',2,null,[{...full[0],amount:987},...full.slice(1)]),'edição concorrente')
      await db.setCount(d,'99',2,null,full)
      await fail(()=>db.restoreEntry(full),'desfazer parcialmente duplicado')
      check((await db.day(d)).entries.length===2,'restauração atômica')
      await db.restoreEntry(full.slice(0,-2))
      check(JSON.stringify((await db.day(d)).entries)===JSON.stringify(full),'desfazer ajuste')
      await db.setCount(d,'99',2,(await db.day(d)).entries.map(e=>e.id))
      check((await db.day(d)).entries[1].id===older.id,'corrigir quantidade')
      await db.setCount(d,'Particular',8)
      check((await db.day(d)).entries.filter(e=>e.amount===null).length===9,'quantidade sem faturamento')
      const changed = await db.putEntry({id:older.id,platform:'inDrive',amount:2950,date:'2024-03-01'})
      check(changed.created===older.created && changed.platform==='inDrive','edição sem cópia')
      const before = await db.range(d,'2024-03-01')
      check(before.entries.length===10 && before.entries[0].amount===2950,'período inclusivo')
      const expense = await db.putEntry({type:'expense',amount:1299,date:d,description:'=1+2;"Café"'})
      await db.putEntry({type:'expense',amount:990,date:d})
      await fail(()=>db.putEntry({type:'expense',amount:null}), 'despesa vazia')
      await fail(()=>db.putEntry({...ride,amount:0.1}), 'fração de centavo')
      await fail(()=>db.putEntry({...ride,date:'2023-02-29'}), 'dia inexistente')
      await fail(()=>db.putEntry({...ride,time:'24:00'}), 'hora inexistente')
      const all = JSON.parse(JSON.stringify(await db.backup()))
      const part = await db.backup(d,d)
      const csv = db.toCSV(part)
      check(csv.startsWith('\uFEFFData;') && csv.includes('29/02/2024') && csv.includes('12,99;"\'=1+2;""Café""\"'),'CSV')
      check(csv.includes('Corrida;99;0,00;') && csv.includes('Corrida;Particular;;'),'zero e ausente distintos')
      await db.removeEntry(expense.id)
      await fail(()=>db.putEntry(expense),'edição de item já removido')
      await db.savePrefs({values:true})
      await db.restore(part)
      await db.restore(part)
      check((await db.getPrefs()).values && (await db.backup()).entries.length===12,'restauração parcial idempotente')
      const colliding = structuredClone(part)
      colliding.entries[0].id=changed.id
      await fail(()=>db.restore(colliding),'conflito com outra data')
      check((await db.backup()).entries.length===12,'rollback de conflito')
      for (const mutate of [
        b=>b.entries.push(b.entries[0]), b=>b.entries[0].amount=-1,
        b=>b.entries[0].created=Number.MAX_SAFE_INTEGER, b=>b.prefs.hidden=['falsa'], b=>b.version=17, b=>b.goals=[]
      ]) {
        const bad = structuredClone(all)
        mutate(bad)
        await fail(()=>db.restore(bad),'arquivo corrompido')
      }
      await db.setCount(d,'Particular',0)
      await db.restore(all)
      await db.restore(all)
      check(!(await db.getPrefs()).values && (await db.backup()).entries.length===12,'restauração completa idempotente')
    }
    """)
    browser.close()
    browser, page = session(playwright, directory)
    assert page.evaluate("async () => (await db.backup()).entries.length") == 12
    assert page.evaluate("async () => (await db.getPrefs()).hidden") == ["99"]
    print("OK - IndexedDB, migração, concorrência, calendário, edição, CSV, JSON, rollback e reinício.")
    browser.close()
