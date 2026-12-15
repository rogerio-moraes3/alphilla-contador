"""Testes do PWA em Chromium isolado. Execute com python tests/smoke.py."""

import json
import re
import statistics
import threading
import time
from contextlib import contextmanager
from datetime import datetime
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


PUBLIC = Path(__file__).resolve().parents[1] / "public"
PREFIX = "/alphilla-contador/"
PLATFORMS = ("99", "inDrive", "Uber", "Particular")
TODAY = datetime.fromisoformat("2026-12-14T12:00:00-03:00")
SCREEN = {"width": 360, "height": 800}
MOBILE = dict(
    viewport=SCREEN, screen=SCREEN, device_scale_factor=2,
    timezone_id="America/Sao_Paulo", locale="pt-BR", is_mobile=True, has_touch=True,
    user_agent="Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36 "
               "(KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
)


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 15
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
                      ".webmanifest": "application/manifest+json"}

    def log_message(self, *args):
        pass

    def do_GET(self):
        if not self.path.startswith(PREFIX):
            return self.send_error(404)
        self.path = "/" + self.path[len(PREFIX):]
        # Emula uma publicação nova sem alterar o código do projeto.
        if urlsplit(self.path).path == "/sw.js" and self.server.upgrade:
            script = (PUBLIC / "sw.js").read_bytes() + b"""
            self.addEventListener('message', event => {
              if (event.data === 'test-version') event.ports[0].postMessage(2)
            })
            """
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(script)))
            self.end_headers()
            self.wfile.write(script)
        else:
            super().do_GET()


@contextmanager
def server():
    handler = partial(Handler, directory=str(PUBLIC))
    # O pré-cache simultâneo pode ultrapassar a fila padrão no Windows.
    class TestServer(ThreadingHTTPServer):
        request_queue_size = 128
    with TestServer(("127.0.0.1", 0), handler) as host:
        host.upgrade = False
        threading.Thread(target=host.serve_forever, daemon=True).start()
        try:
            yield host, f"http://127.0.0.1:{host.server_port}{PREFIX}"
        finally:
            host.shutdown()


def ready(page):
    expect(page.locator('#home:not([inert]) [data-plus="99"]')).to_be_visible()


    if page.locator('#pick').count() and (page.locator('#guide[open]').count() or not page.evaluate("localStorage.getItem('install-guide')")):
        page.locator('#later').click(timeout=6000)

def launch(ctx, url):
    page = ctx.new_page()
    page.clock.set_fixed_time(TODAY)
    page.goto(url)
    ready(page)
    return page


def tap(page, selector):
    page.locator(selector).tap()


def count(page, platform, n):
    expect(page.locator(f'[data-count="{platform}"]')).to_have_text(str(n))


def totals(page, income, expense, balance):
    for selector, value in zip(("#total-income", "#total-expense", "#balance"),
                               (income, expense, balance)):
        expect(page.locator(selector)).to_contain_text(value.removeprefix("-"))
    actual = re.sub(r"\s+", "", page.locator("#balance").inner_text())
    assert ("-" in actual or "−" in actual) == (balance.startswith("-")), actual


def backup(page):
    return page.evaluate("async () => (await import('./db.js')).backup()")


def layout(page, label):
    result = page.evaluate("""() => {
      const invalid = []
      for (const e of document.querySelectorAll('button, input, select, [role=button]')) {
        const {x,y,width,height,right,bottom} = e.getBoundingClientRect()
        if (!width || !height || getComputedStyle(e).visibility === 'hidden') continue
        // Mede a área de toque fora do efeito visual temporário :active.
        if (e.offsetWidth < 48 || e.offsetHeight < 48 || x < -1 || y < -1 ||
            right > innerWidth + 1 || bottom > innerHeight + 1)
          invalid.push({control:e.outerHTML.slice(0,80),x,y,width,height})
      }
      const {scrollWidth:w,scrollHeight:h} = document.documentElement
      return {w,h,invalid,x:innerWidth,y:innerHeight}
    }""")
    assert (not result["invalid"] and result["w"] <= result["x"] + 1
            and result["h"] <= result["y"] + 1), (label, result)
    assert result["x"] == page.viewport_size["width"], (label, result)


def phone_sizes(page):
    for width, height in [(360, 800), (360, 720), (360, 640), (320, 568), (412, 915)]:
        page.set_viewport_size({"width": width, "height": height})
        layout(page, "Receitas")
        tap(page, "#expense-tab")
        expect(page.locator('[data-plus="99"]')).not_to_be_visible()
        layout(page, "Despesas")
        tap(page, "#income-tab")
        expect(page.locator("#expense-amount")).not_to_be_visible()
    page.set_viewport_size(SCREEN)
    print("OK   Receitas e Despesas, 5 alturas, controles >= 48 px e sem rolagem")


def until(page, predicate, arg=None, timeout=5000):
    # O wait_for_function do Playwright usa eval, proibido pelo CSP do aplicativo.
    deadline = time.monotonic() + timeout / 1000
    while not page.evaluate(predicate, arg):
        assert time.monotonic() < deadline, predicate
        time.sleep(0.03)


def keyboard(page, controls):
    # Simulação de área útil reduzida. Não representa um teclado físico ou o Gboard.
    page.set_viewport_size({"width": 360, "height": 380})
    until(page, """selectors => selectors.every(s => {
      const box = document.querySelector(s).getBoundingClientRect()
      return box.y >= -1 && box.bottom <= visualViewport.height + 1 && box.height >= 47.99
    })""", arg=controls, timeout=2500)
    page.set_viewport_size(SCREEN)


def installability(page):
    until(page, "() => navigator.serviceWorker.controller !== null", timeout=10000)
    info = page.evaluate("""async () => {
      const href = document.querySelector('link[rel=manifest]').href
      const m = await (await fetch(href)).json()
      const icons = await Promise.all(m.icons.map(async icon => {
        const img = new Image()
        img.src = new URL(icon.src, href)
        await img.decode()
        return [img.naturalWidth, img.naturalHeight, icon.purpose || 'any']
      }))
      return {m,icons}
    }""")
    manifest = info["m"]
    assert manifest["display"] == "standalone" and manifest["name"] == "Alphilla Contador"
    assert {192, 512} <= {x for x, y, _ in info["icons"] if x == y}
    assert any("maskable" in purpose for _, _, purpose in info["icons"])
    cdp = page.context.new_cdp_session(page)
    errors = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
    cdp.detach()
    assert not errors, errors
    print("OK   Manifesto, ícones, controle do SW e critérios de instalação do Chromium")


def remove_latest(page,selector):
    tap(page,selector)
    tap(page,'#pick .primary')
    tap(page,'[data-row="0"]')
    tap(page,'[data-delete]')
    tap(page,'#confirm-yes')
    expect(page.locator('#restore-row')).to_be_visible()
    tap(page,'#back')
    ready(page)

def rides(page):
    totals(page, "0,00", "0,00", "0,00")
    for platform in PLATFORMS:
        plus, minus = f'[data-plus="{platform}"]', f'[data-minus="{platform}"]'
        count(page, platform, 0)
        tap(page, plus)
        count(page, platform, 1)
        remove_latest(page,minus)
        count(page, platform, 0)
        if page.locator(minus).is_enabled():
            tap(page, minus)
            tap(page,'#pick [value=cancel]')
        count(page, platform, 0)
        tap(page, plus)
        count(page, platform, 1)
    expect(page.locator("#goal")).to_contain_text(re.compile(r"4\s*/\s*40"))
    tap(page, '[data-values="true"]')
    layout(page, "Valores")
    for platform in PLATFORMS:
        tap(page, f'[data-plus="{platform}"]')
        amount = page.locator("#ride-amount")
        expect(amount).to_be_focused()
        assert amount.get_attribute("inputmode") in ("decimal", "numeric")
        expect(page.locator('[data-plus="99"]')).not_to_be_visible()
        keyboard(page, ["#ride-amount", "#save-ride"])
        amount.fill("12,50")
        tap(page, "#save-ride")
        count(page, platform, 2)
    totals(page, "50,00", "0,00", "50,00")
    tap(page, '[data-plus="Particular"]')
    tap(page, "#cancel-ride")
    count(page, "Particular", 2)
    tap(page, '[data-plus="Particular"]')
    tap(page, "#no-value")
    count(page, "Particular", 3)
    totals(page, "50,00", "0,00", "50,00")
    tap(page, '[data-values="false"]')
    remove_latest(page, '[data-minus="Particular"]')
    count(page, "Particular", 2)
    totals(page, "50,00", "0,00", "50,00")
    remove_latest(page, '[data-minus="Particular"]')
    count(page, "Particular", 1)
    totals(page, "37,50", "0,00", "37,50")
    data = backup(page)["entries"]
    assert len(data) == 7 and sum(row["amount"] is None for row in data) == 4
    print("OK   Quatro plataformas, dois modos, cancelamento e remoção da última corrida")


def expenses(page):
    tap(page, "#expense-tab")
    for amount, text in [("40,99", "Café e pão"), ("1.51", "")]:
        page.fill("#expense-amount", amount)
        page.fill("#description", text)
        keyboard(page, ["#expense-amount", "#description", "#save-expense"])
        tap(page, "#save-expense")
        expect(page.locator("#expense-amount")).to_have_value("")
        expect(page.locator("#description")).to_have_value("")
    totals(page, "37,50", "42,50", "-5,00")
    rows = [r for r in backup(page)["entries"] if r["type"] == "expense"]
    assert len(rows) == 2 and {r["description"] for r in rows} == {"Café e pão", ""}
    tap(page, "#income-tab")
    print("OK   Despesas com e sem descrição, centavos, saldo negativo e campos limpos")


def change_goal(page, kind, selector, value):
    tap(page, "#settings")
    tap(page, '[data-section="goals"]')
    page.select_option("#goal-type", kind)
    page.fill(selector, value)
    tap(page, "#save-goal")
    expect(page.locator('[data-section="goals"]')).to_be_visible()
    tap(page, "#back")
    ready(page)


def goals(page):
    goal = page.locator("#goal")
    change_goal(page, "rides", "#goal-rides", "7")
    expect(goal).to_contain_text(re.compile("meta diária atingida", re.I))
    tap(page, '[data-plus="99"]')
    expect(goal).to_contain_text("114,3%")
    change_goal(page, "revenue", "#goal-revenue", "50,00")
    expect(goal).to_contain_text(re.compile(r"75(?:,0)?%"))
    tap(page, '[data-plus="Particular"]')
    page.fill("#ride-amount", "18,50")
    tap(page, "#save-ride")
    expect(goal).to_contain_text(re.compile(r"112(?:,0)?%"))
    expect(goal).to_contain_text(re.compile("meta diária atingida", re.I))
    totals(page, "56,00", "42,50", "13,50")
    tap(page, '[data-values="false"]')
    tap(page, '[data-plus="Uber"]')
    expect(goal).to_contain_text(re.compile(r"112(?:,0)?%"))
    count(page, "Uber", 3)
    totals(page, "56,00", "42,50", "13,50")
    print("OK   Troca de metas, 100% e excedentes, meta financeira bruta")


def download(page, selector):
    with page.expect_download() as event:
        tap(page, selector)
    return event.value.path().read_bytes()


def platforms(page):
    for hidden in (True, False):
        tap(page, "#settings")
        tap(page, '[data-section="platforms"]')
        tap(page, '.check input[value="99"]')
        tap(page, "#save-platforms")
        expect(page.locator('[data-section="platforms"]')).to_be_visible()
        tap(page, "#back")
        expect(page.locator("#home")).to_be_visible()
        expect(page.locator('[data-plus="99"]')).to_be_visible(visible=not hidden)
        totals(page, "56,00", "42,50", "13,50")
        expect(page.locator("#rides-today")).to_have_text("10 corridas")
        assert backup(page)["prefs"]["hidden"] == (["99"] if hidden else [])
    count(page, "99", 3)
    print("OK   Ocultar e reativar 99 preserva lançamentos e totais")


def history(page):
    tap(page, "#settings")
    tap(page, '[data-section="history"]')
    heading = page.locator("[data-results] h3").first
    items = page.locator(".hist-entries button")
    expect(heading).to_have_text("14/12/2026")
    expect(items).to_have_count(12)
    for period, title in [
        ("week", "14/12/2026 a 20/12/2026"),
        ("month", "01/12/2026 a 31/12/2026"),
        ("year", "01/01/2026 a 31/12/2026")
    ]:
        page.select_option('.hist [name="period"]', period)
        expect(heading).to_have_text(title)
        expect(items).to_have_count(12)
    page.select_option('.hist [name="period"]', "custom")
    page.fill('.hist [name="anchor"]', "2026-12-01")
    expect(heading).to_have_text("01/12/2026 a 14/12/2026")
    tap(page, ".hist-filters summary")
    page.select_option('.hist [name="platform"]', "Particular")
    expect(items).to_have_count(2)
    page.fill('.hist [name="query"]', "CAFE e pao")
    expect(items).to_have_count(1)
    expect(items.first).to_contain_text("Café e pão")
    tap(page, "#back")
    tap(page, '[data-section="editor"]')
    page.fill('.hist [name="anchor"]', "2025-11-11")
    expect(page.locator("[data-list]")).to_contain_text("Nenhum lançamento")
    tap(page, '[data-action="ride"]')
    tap(page, 'form.hist [type="submit"]')
    expect(items).to_have_count(1)
    items.first.tap()
    page.select_option('form.hist [name="platform"]', "Particular")
    page.fill('form.hist [name="amount"]', "12,34")
    page.fill('form.hist [name="time"]', "09:10:11")
    page.fill('form.hist [name="date"]', "2025-11-12")
    tap(page, 'form.hist [type="submit"]')
    expect(items.first).to_contain_text("12,34")
    rows = [r for r in backup(page)["entries"] if r["date"].startswith("2025")]
    assert len(rows) == 1 and rows[0]["platform"] == "Particular"
    assert rows[0]["date"] == "2025-11-12" and rows[0]["time"] == "09:10:11"
    items.first.tap()
    tap(page, "[data-delete]")
    tap(page, "#confirm-yes")
    expect(page.locator("[data-list]")).to_contain_text("Nenhum lançamento")
    tap(page, "#back")
    tap(page, "#back")
    ready(page)
    print("OK   Períodos, filtros combinados, pesquisa sem acentos, inclusão, edição e exclusão")


def exports(page):
    section = '[data-section="backup"]'
    tap(page, "#settings")
    tap(page, section)
    saved = download(page, "#export-json")
    original = json.loads(saved)
    assert len(original["entries"]) == 12
    assert original["prefs"]["goalType"] == "revenue" and original["goals"]
    data = download(page, "#export-csv").decode("utf-8-sig")
    assert len(data.splitlines()) == 13 and "14/12/2026;" in data
    assert "40,99;" in data and "Café e pão" in data
    tap(page, "#back")
    tap(page, "#back")
    tap(page, '[data-plus="99"]')
    count(page, "99", 4)
    tap(page, "#settings")
    for _ in range(2):
        tap(page, section)
        page.set_input_files("#restore-file", {
            "name": "dados.json", "mimeType": "application/json", "buffer": saved
        })
        tap(page, "#confirm-yes")
        expect(page.locator(section)).to_be_visible()
        restored = backup(page)
        for key in ("entries", "goals", "prefs"):
            assert restored[key] == original[key], key
    tap(page, "#back")
    count(page, "99", 3)
    print("OK   CSV, backup JSON e restauração repetida sem duplicação")


def persist(page, url, host):
    ctx = page.context
    tap(page, "#expense-tab")
    page.reload()
    ready(page)
    totals(page, "56,00", "42,50", "13,50")
    page.close()
    ctx.set_offline(True)
    started = time.perf_counter()
    page = launch(ctx, url)
    count(page, "99", 3)
    elapsed = (time.perf_counter() - started) * 1000
    print(f"OK   Reabertura offline, da criação da aba ao contador visível em {elapsed:.0f} ms")
    tap(page, '[data-plus="Particular"]')
    count(page, "Particular", 3)
    tap(page, "#settings")
    tap(page, '[data-section="history"]')
    expect(page.locator('.hist [name="period"]')).to_be_visible()
    page.reload()
    count(page, "Particular", 3)
    totals(page, "56,00", "42,50", "13,50")
    ctx.set_offline(False)
    host.upgrade = True
    page.evaluate("""async () => {
      const reg = await navigator.serviceWorker.ready
      await reg.update()
    }""")
    until(page, """async () => {
      const reg = await navigator.serviceWorker.ready
      return !!reg.waiting || !reg.installing
    }""")
    page.close()
    page = launch(ctx, url)
    version = page.evaluate("""async () => {
      const ch = new MessageChannel()
      const {active} = await navigator.serviceWorker.ready
      return new Promise(resolve => {
        ch.port1.onmessage = event => resolve(event.data)
        active.postMessage('test-version', [ch.port2])
        setTimeout(() => resolve(-1), 3000)
      })
    }""")
    assert version == 2, "O SW novo ainda não está ativo"
    count(page, "Particular", 3)
    totals(page, "56,00", "42,50", "13,50")
    assert len(backup(page)["entries"]) == 13
    print("OK   Registro e histórico offline, atualização do SW com dados preservados")
    return page


def performance(page):
    timings = page.evaluate("""async () => {
      const samples = []
      for (let i = 0; i < 15; i++) {
        const count = () => Number(document.querySelector('[data-count="99"]').textContent)
        const n = count(), start = performance.now()
        document.querySelector('[data-plus="99"]').click()
        await new Promise((resolve, reject) => {
          const check = () => {
            if (count() === n + 1) resolve()
            else if (performance.now() - start > 2500) reject(Error('Contador desatualizado'))
            else requestAnimationFrame(check)
          }
          check()
        })
        samples.push(performance.now() - start)
      }
      return samples
    }""")
    count(page, "99", 18)
    page.reload()
    count(page, "99", 18)
    print(f"OK   15 adições, clique até atualizar o DOM, mediana {statistics.median(timings):.1f} ms "
          f"e máximo {max(timings):.1f} ms")


def rollover(ctx, url):
    # Playwright aplica o relógio a todas as páginas de um contexto.
    page = ctx.new_page()
    page.clock.install(time=datetime.fromisoformat("2026-12-31T23:58:00-03:00"))
    page.goto(url)
    ready(page)
    tap(page, '[data-plus="99"]')
    count(page, "99", 1)
    tap(page, "#expense-tab")
    page.fill("#expense-amount", "7,00")
    tap(page, "#save-expense")
    totals(page, "0,00", "7,00", "-7,00")
    tap(page, "#income-tab")
    page.clock.fast_forward("03:00")
    count(page, "99", 0)
    totals(page, "0,00", "0,00", "0,00")
    expect(page.locator("body")).to_contain_text("01/01/2027")
    tap(page, '[data-plus="Uber"]')
    count(page, "Uber", 1)
    # Simula suspensão e retorno com o relógio local em outro mês.
    other = ctx.new_page()
    other.bring_to_front()
    page.clock.set_fixed_time(datetime.fromisoformat("2027-02-01T08:30:00-03:00"))
    page.bring_to_front()
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    count(page, "Uber", 0)
    tap(page, '[data-plus="Particular"]')
    count(page, "Particular", 1)
    # Salto de dia sem disparar o evento de foco, imediatamente antes de um clique.
    page.clock.set_fixed_time(datetime.fromisoformat("2027-02-02T00:00:01-03:00"))
    page.evaluate("""() => document.querySelector('[data-plus="99"]').click()""")
    count(page, "99", 1)
    count(page, "Particular", 0)
    rows = backup(page)["entries"]
    actual = sorted(r["date"] for r in rows)
    assert actual == ["2026-12-31", "2026-12-31", "2027-01-01", "2027-02-01", "2027-02-02"], actual
    assert all(re.fullmatch(r"\d{2}:\d{2}:\d{2}", r["time"]) for r in rows)
    print("OK   Meia-noite, ano, mês, retorno ao foco e troca de dia antes do clique")


def main():
    with server() as (host, url), sync_playwright() as pw:
        browser = pw.chromium.launch()
        print("Chromium", browser.version, "emulação móvel em pt-BR")
        errors = []
        try:
            with browser.new_context(**MOBILE) as ctx:
                ctx.set_default_timeout(5000)
                ctx.on("weberror", lambda event: errors.append(str(event.error)))
                page = launch(ctx, url)
                installability(page)
                phone_sizes(page)
                rides(page)
                expenses(page)
                goals(page)
                platforms(page)
                history(page)
                exports(page)
                page = persist(page, url, host)
                performance(page)
            host.upgrade = False
            with browser.new_context(**MOBILE) as ctx:
                ctx.set_default_timeout(5000)
                ctx.on("weberror", lambda event: errors.append(str(event.error)))
                rollover(ctx, url)
        finally:
            browser.close()
            if errors:
                print("Erros de JavaScript:", errors)
        assert not errors


if __name__ == "__main__":
    main()
