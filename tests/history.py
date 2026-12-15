"""Integração do histórico com IndexedDB real em um Chromium descartável."""
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

PUBLIC = Path(__file__).resolve().parents[1] / "public"
URL = "http://localhost:8814/"
FRAME = """<!doctype html><html lang="pt-BR">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="history.css">
<main id="admin"><div id="content"></div></main></html>"""


def page_setup(browser):
    page = browser.new_page(
        viewport={"width": 320, "height": 650}, is_mobile=True, has_touch=True,
        locale="pt-BR", timezone_id="America/Sao_Paulo",
    )
    page.set_default_timeout(4000)
    for path in ["style.css", "history.css"]:
        page.route(URL + path, lambda r: r.fulfill(content_type="text/css", path=PUBLIC / r.request.url.split("/")[-1]))
    page.route(URL, lambda r: r.fulfill(content_type="text/html", body=FRAME))
    for path in ["history.js", "db.js", "ui.js", "access.js"]:
        page.route(URL + path, lambda r: r.fulfill(content_type="text/javascript", path=PUBLIC / r.request.url.split("/")[-1]))
    page.goto(URL)
    page.evaluate("""async () => {
      window.db = await import('./db.js')
      await db.init()
      const hist = await import('./history.js')
      const root = document.querySelector('#content')
      window.answer = false
      window.confirmations = []
      const ctx = {
        changed() {}, notify() {}, undo() {},
        async confirm(text) { confirmations.push(text); return answer },
        setBack(fn) { window.goBack = fn }
      }
      window.showEditor = () => hist.openEditor(root, ctx)
      window.showHistory = () => hist.openHistory(root, ctx)
      await showEditor()
    }""")
    return page


def sizes(page):
    problems = page.evaluate("""() => Array.from(document.querySelectorAll(
      ".hist button, .hist input, .hist select, .hist textarea, .hist summary"
    )).filter(e => e.checkVisibility()).filter(e => {
      const r = e.getBoundingClientRect()
      return r.left < 0 || r.right > innerWidth + 0.1 || r.height < 48 || r.width < 48
    }).map(e => e.outerHTML.slice(0,120))""")
    assert not problems, problems
    assert page.evaluate("document.body.scrollWidth <= window.innerWidth")


def records(page):
    return page.evaluate("async () => (await db.backup()).entries")


def editing(page):
    entry = page.locator(".hist-entries button").first
    submit = page.locator("button[type=submit]")
    count_button = page.locator('[data-action="count"]')
    title = page.locator('[data-list] h3')
    sizes(page)
    page.fill("[name=anchor]", "2024-12-31")
    page.tap("[data-action=ride]")
    sizes(page)
    submit.tap()
    expect(title).to_have_text("Lançamentos (1)")
    initial = records(page)[0]
    assert initial["amount"] is None and initial["platform"] == "99"
    entry.tap()
    page.select_option("[name=platform]", "Particular")
    page.fill("[name=amount]", "12,50")
    page.fill("[name=date]", "2025-01-01")
    page.fill("[name=time]", "23:59:58")
    submit.tap()
    expect(title).to_have_text("Lançamentos (1)")
    updated = records(page)
    assert len(updated) == 1 and updated[0]["id"] == initial["id"]
    assert updated[0]["time"] == "23:59:58" and updated[0]["amount"] == 1250
    assert updated[0]["date"] == "2025-01-01" and updated[0]["platform"] == "Particular"
    assert page.input_value("[name=anchor]") == "2025-01-01"
    page.tap("[data-action=expense]")
    sizes(page)
    page.fill("[name=amount]", "0")
    submit.tap()
    expect(page.locator('[role="alert"]')).to_be_visible()
    page.fill("[name=amount]", "4,50")
    page.fill("[name=description]", "Café <i>teste</i>")
    submit.tap()
    expect(title).to_have_text("Lançamentos (2)")
    assert not page.locator(".hist-entries i").count()
    page.get_by_text("Café <i>teste</i>").tap()
    page.fill("[name=description]", "")
    page.fill("[name=amount]", "1.00")
    page.fill("[name=date]", "2024-12-31")
    page.fill("[name=time]", "09:18")
    submit.tap()
    expect(title).to_have_text("Lançamentos (1)")
    assert len(records(page)) == 2
    assert records(page)[1]["amount"] == 100 and records(page)[1]["time"] == "09:18:00"
    expect(entry).to_contain_text("Despesa sem descrição")
    entry.tap()
    page.tap("[data-delete]")
    assert len(records(page)) == 2
    page.evaluate("answer=true")
    page.tap("[data-delete]")
    expect(title).to_have_text("Lançamentos (0)")
    assert len(records(page)) == 1
    page.tap('[data-shift="1"]')
    expect(title).to_have_text("Lançamentos (1)")
    count_button.tap()
    page.select_option("[name=platform]", "Particular")
    assert page.input_value("[name=count]") == "1"
    page.fill("[name=count]", "28")
    submit.tap()
    expect(title).to_have_text("Lançamentos (28)")
    assert len(records(page)) == 28 and sum(x["amount"] is None for x in records(page)) == 27
    assert page.evaluate("confirmations.length") == 2
    sizes(page)
    page.tap('[data-step="1"]')
    expect(page.locator(".hist-entries button")).to_have_count(3)
    page.tap('[data-step="-1"]')
    count_button.tap()
    page.select_option("[name=platform]", "Particular")
    page.fill("[name=count]", "0")
    page.evaluate("answer=false")
    submit.tap()
    assert len(records(page)) == 28
    assert "12,50" in page.evaluate("confirmations.at(-1)")
    page.evaluate("answer=true")
    submit.tap()
    expect(title).to_have_text("Lançamentos (0)")
    assert records(page) == []
    page.tap("[data-action=ride]")
    page.evaluate("goBack()")
    expect(title).to_have_text("Lançamentos (0)")
    print("OK  Edições, correção de quantidade, paginação, confirmações e exclusões")


def history(page):
    page.evaluate("""async () => {
      await db.putEntry({type:'ride', platform:'Uber', date:'2024-12-29', amount:400})
      await db.putEntry({type:'ride', platform:'99', date:'2024-12-30'})
      await db.putEntry({type:'expense', date:'2024-12-31', amount:1050,description:'Combustível'})
      await db.putEntry({type:'ride', platform:'inDrive',date:'2025-01-01', amount:2705})
      await db.putEntry({type:'ride', platform:'Particular',date:'2025-01-01', amount:10000})
      await db.putEntry({type:'expense', date:'2025-01-05', amount:555,description:'CAFÉ'})
      await db.putEntry({type:'ride', platform:'99',date:'2025-01-06', amount:999999999})
      await db.putEntry({type:'ride', platform:'Uber',date:'2025-12-01', amount:0})
      await showHistory()
    }""")
    title = page.locator('[data-list] h3')
    dates = page.locator("[data-results] h3").first
    page.fill("[name=anchor]", "2025-01-01")
    expect(title).to_have_text("Lançamentos (2)")
    expect(dates).to_have_text("01/01/2025")
    page.select_option("[name=period]", "week")
    expect(title).to_have_text("Lançamentos (5)")
    expect(dates).to_have_text("30/12/2024 a 05/01/2025")
    sizes(page)
    page.tap("summary")
    page.fill("[name=query]", "combustivel")
    expect(title).to_have_text("Lançamentos (1)")
    expect(page.locator(".hist-entries button")).to_contain_text("Combustível")
    page.fill("[name=query]", "cafe")
    expect(page.locator(".hist-entries button")).to_contain_text("CAFÉ")
    page.select_option("[name=platform]", "Particular")
    expect(page.locator(".hist-entries button")).to_contain_text("Particular")
    page.select_option("[name=kind]", "expense")
    expect(title).to_have_text("Lançamentos (2)")
    page.tap("[data-action=clear]")
    expect(title).to_have_text("Lançamentos (5)")
    page.select_option("[name=period]", "month")
    expect(title).to_have_text("Lançamentos (4)")
    expect(dates).to_have_text("01/01/2025 a 31/01/2025")
    sizes(page)
    page.tap('[data-shift="-1"]')
    expect(title).to_have_text("Lançamentos (3)")
    expect(dates).to_have_text("01/12/2024 a 31/12/2024")
    page.select_option("[name=period]", "year")
    page.fill("[name=anchor]", "2025")
    page.locator("[name=anchor]").blur()
    expect(title).to_have_text("Lançamentos (5)")
    expect(dates).to_have_text("01/01/2025 a 31/12/2025")
    page.select_option("[name=period]", "custom")
    page.fill("[name=anchor]", "2024-12-31")
    page.fill("[name=until]", "2025-01-01")
    expect(title).to_have_text("Lançamentos (3)")
    sizes(page)
    page.get_by_text("Combustível", exact=True).tap()
    page.fill("[name=description]", "Etanol")
    page.tap("button[type=submit]")
    expect(title).to_have_text("Lançamentos (3)")
    expect(page.locator(".hist-entries")).to_contain_text("Etanol")
    assert len(records(page)) == 8
    page.get_by_text("Particular", exact=True).last.tap()
    page.tap("[data-delete]")
    expect(title).to_have_text("Lançamentos (2)")
    assert len(records(page)) == 7
    page.fill("[name=until]", "2024-12-30")
    expect(page.locator("[data-results]")).to_contain_text("ordem cronológica")
    print("OK  Consultas diárias, semanais, mensais, anuais, personalizadas, filtros e edição pelo histórico")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        page = page_setup(browser)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        editing(page)
        history(page)
        assert not errors, errors
        browser.close()
