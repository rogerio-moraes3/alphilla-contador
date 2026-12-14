"""Proteção local do histórico com dois endereços HTTP descartáveis e sem rede externa."""
import json
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from smoke import MOBILE, backup, download, launch, server, tap, until


def select(page, contents, target="#restore-file"):
    page.set_input_files(target, {"name": "copia.json", "mimeType": "application/json", "buffer": contents})


def compare(a, b):
    for field in ("entries", "shifts", "goals", "prefs"):
        assert a[field] == b[field], field


def menu(page):
    tap(page, '[data-section="backup"]')
    expect(page.locator("#requested")).not_to_be_empty()


def populate(page):
    page.evaluate("""async () => {
      const d = await import('./db.js')
      await d.putEntry({type:'ride', platform:'99', amount:0})
      await d.putEntry({type:'ride', platform:'Particular', amount:null})
      await d.putEntry({type:'expense', amount:1070, description:'lavagem', date:'2026-12-11'})
      await d.changeShift()
      await (await import('./backup.js')).dailyCopy()
    }""")
    tap(page, "#settings")
    menu(page)
    expect(page.locator("#daily")).to_be_visible()
    expect(page.locator("#due")).to_be_visible()
    tap(page, "#reminder")
    expect(page.locator("#due")).to_be_hidden()
    tap(page, "#reminder")
    expect(page.locator("#due")).to_be_visible()
    source = backup(page)
    data = download(page, "#export-json")
    compare(source, json.loads(data))
    expect(page.locator("#requested")).not_to_contain_text("nenhuma")
    expect(page.locator("#verified")).to_contain_text("nenhuma")
    expect(page.locator("#external")).to_contain_text("nenhuma")
    select(page, data + b" ", "#verify-file")
    expect(page.locator("#verify-status")).to_contain_text("não corresponde")
    expect(page.locator("#declare")).to_be_hidden()
    select(page, data, "#verify-file")
    expect(page.locator("#verify-status")).to_contain_text("SHA-256")
    expect(page.locator("#external")).to_contain_text("nenhuma")
    tap(page, "#declare")
    expect(page.locator("#external")).not_to_contain_text("nenhuma")
    expect(page.locator("#due")).to_be_hidden()
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    print("OK   Dados com valor zero e ausente, jornada, lembrete, SHA-256 e declaração externa separada")
    return data


def reject(page, data):
    source = json.loads(data)
    bad = json.loads(data)
    bad["entries"][0]["id"] = "nao_e_uuid"
    dup = json.loads(data)
    dup["entries"].append(dup["entries"][0])
    bad_day = json.loads(data)
    bad_day["entries"][0]["date"] = "2026-02-29"
    bad_time = json.loads(data)
    bad_time["exportedAt"] = "2026-02-29T10:11:12.000Z"
    invalid = [
        (data[:-2], "incompleto"),
        (json.dumps(bad).encode(), "Identificador"),
        (json.dumps(dup).encode(), "duplicados"),
        (json.dumps(bad_day).encode(), "inválido"),
        (json.dumps(bad_time).encode(), "Data de exportação"),
        (b"", "32 MiB"),
    ]
    for raw, msg in invalid:
        select(page, raw)
        expect(page.locator("#restore-status")).to_contain_text(msg)
        expect(page.locator("#confirmation")).to_be_hidden()
        compare(source, backup(page))
    page.evaluate("""() => {
      const dt = new DataTransfer()
      dt.items.add(new File([new ArrayBuffer(32*1024*1024+1)],'large.json'))
      const input = document.getElementById('restore-file')
      input.files = dt.files
      input.dispatchEvent(new Event('change'))
    }""")
    expect(page.locator("#restore-status")).to_contain_text("32 MiB")
    until(page, "()=>!document.getElementById('restore-file').closest('[inert]')")
    page.select_option("#export-period", "range")
    part = json.loads(download(page, "#export-json"))
    assert len(part["entries"]) == 2
    part["entries"][0]["id"] = next(row["id"] for row in source["entries"] if row["type"] == "expense")
    select(page, json.dumps(part).encode())
    expect(page.locator("#restore-status")).to_contain_text("fora do período")
    compare(source, backup(page))
    select(page, data)
    expect(page.locator("#question")).to_contain_text(re.compile(r"Corridas. 2.*Despesas. 1"))
    expect(page.locator("#question")).to_contain_text("SHA-256")
    compare(json.loads(download(page, "#safety-copy")), source)
    tap(page, "#confirm-no")
    expect(page.locator("#restore-status")).to_be_hidden()
    compare(source, backup(page))
    print("OK   Truncamento, UUID, duplicata, tamanho, colisão parcial, prévia e proteção antes da troca")


def recover(page, data):
    select(page, data)
    expect(page.locator("#question")).to_be_visible()
    page.evaluate("""async () => {
      const db = await import('./db.js')
      await db.putEntry({type:'ride', platform:'Uber', amount:1025})
    }""")
    tap(page, "#confirm-yes")
    expect(page.locator("#restore-status")).to_contain_text("mudaram")
    newer = backup(page)
    assert len(newer["entries"]) == 4
    tap(page, "#daily")
    expect(page.locator("#question")).to_contain_text("Removidos: 1")
    tap(page, "#confirm-yes")
    menu(page)
    compare(json.loads(data), backup(page))
    tap(page, "#undo")
    tap(page, "#confirm-yes")
    menu(page)
    compare(newer, backup(page))
    print("OK   Escrita concorrente preservada, restauração diária e recuperação prévia offline")

    legacy = json.loads(data)
    del legacy["shifts"]
    select(page, json.dumps(legacy).encode())
    expect(page.locator("#question")).to_contain_text("Arquivo antigo")
    tap(page, "#confirm-yes")
    menu(page)
    compare(json.loads(data), backup(page))
    tap(page, "#undo")
    tap(page, "#confirm-yes")
    menu(page)
    compare(newer, backup(page))
    page.evaluate("""async () => {
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('alphilla-contador-protection')
        req.onsuccess = () => {
          const tx = req.result.transaction('items','readwrite')
          const store = tx.objectStore('items')
          const get = store.get('daily')
          get.onsuccess = () => store.put({...get.result,sha:'hash_adulterado'},'daily')
          tx.oncomplete = () => { req.result.close(); resolve() }
          tx.onabort = () => reject(tx.error)
        }
      })
    }""")
    tap(page, "#daily")
    expect(page.locator("#restore-status")).to_contain_text("não corresponde")
    compare(newer, backup(page))
    print("OK   JSON antigo mantém jornadas e cópia diária corrompida é rejeitada")


def migrate(page, data):
    assert not backup(page)["entries"]
    tap(page, "#settings")
    menu(page)
    select(page, data)
    tap(page, "#confirm-yes")
    menu(page)
    compare(json.loads(data), json.loads(download(page, "#export-json")))
    current = backup(page)
    origin = urlsplit(page.url)
    cdp = page.context.new_cdp_session(page)
    cdp.send("Storage.overrideQuotaForOrigin", {"origin": f"{origin.scheme}://{origin.netloc}", "quotaSize": 1024})
    select(page, data)
    tap(page, "#confirm-yes")
    expect(page.locator("#restore-status")).to_contain_text(re.compile("espaço", re.I))
    compare(current, backup(page))
    cdp.detach()
    print("OK   Migração entre duas origens locais, reexportação e recusa sob cota simulada de 1 KiB")


def main():
    with server() as (_, old), server() as (_, new), sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            with browser.new_context(**{**MOBILE, "viewport": {"width": 320, "height": 568}}) as ctx:
                ctx.set_default_timeout(6500)
                errors = []
                ctx.on("weberror", lambda e: errors.append(str(e.error)))
                page = launch(ctx, old)
                until(page, "()=>!!navigator.serviceWorker.controller", timeout=10000)
                ctx.set_offline(True)
                contents = populate(page)
                reject(page, contents)
                recover(page, contents)
                ctx.set_offline(False)
                dest = launch(ctx, new)
                migrate(dest, contents)
                assert len(backup(page)["entries"]) == 4
                assert not errors, errors
        finally:
            browser.close()


if __name__ == "__main__":
    main()
