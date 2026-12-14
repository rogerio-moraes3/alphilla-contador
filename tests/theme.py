"""Regressão de temas no PWA. Execute com python tests/theme.py."""

import json

from playwright.sync_api import expect, sync_playwright

from smoke import MOBILE, backup, count, download, launch, layout, ready, server, tap, totals, until


def check_theme(page, theme, saved):
    expect(page.locator("html")).to_have_attribute("data-theme", theme)
    for choice in ("light", "dark"):
        button = page.locator(f'[data-theme-choice="{choice}"]')
        expect(button).to_be_visible()
        expect(button).to_have_attribute("aria-pressed", str(theme == choice).lower())
        assert button.evaluate("el => el.offsetWidth >= 48 && el.offsetHeight >= 48")
    until(page, "async theme => (await (await import('./db.js')).getPrefs()).theme === theme", theme)
    current = backup(page)
    assert current["prefs"] == {**saved["prefs"], "theme": theme}
    assert current["entries"] == saved["entries"]
    assert current["goals"] == saved["goals"]


def restore(page, data):
    tap(page, '[data-section="backup"]')
    page.set_input_files("#restore-file", {
        "name": "tema.json", "mimeType": "application/json", "buffer": data
    })
    tap(page, "#confirm-yes")
    expect(page.locator('[data-section="backup"]')).to_be_visible()


def verify(page):
    until(page, "() => navigator.serviceWorker.controller !== null", timeout=10000)
    root = page.locator("html")
    expect(root).to_have_attribute("data-theme", "dark")
    original_color = root.evaluate("el => getComputedStyle(el).backgroundColor")
    tap(page, '[data-values="true"]')
    tap(page, '[data-plus="Particular"]')
    page.fill("#ride-amount", "19,80")
    tap(page, "#save-ride")
    count(page, "Particular", 1)
    tap(page, "#expense-tab")
    page.fill("#expense-amount", "5,20")
    tap(page, "#save-expense")
    totals(page, "19,80", "5,20", "14,60")
    before = backup(page)
    assert before["prefs"]["values"] and len(before["entries"]) == 2
    tap(page, "#settings")
    check_theme(page, "dark", before)
    tap(page, '[data-theme-choice="light"]')
    check_theme(page, "light", before)
    light_color = root.evaluate("el => getComputedStyle(el).backgroundColor")
    assert light_color != original_color
    tap(page, "#back")
    expect(page.locator("#expense-amount")).to_be_visible()
    layout(page, "Despesas em tema claro")
    page.context.set_offline(True)
    page.reload()
    ready(page)
    expect(root).to_have_css("background-color", light_color)
    layout(page, "Receitas em tema claro")
    totals(page, "19,80", "5,20", "14,60")
    tap(page, "#settings")
    check_theme(page, "light", before)
    print("OK   Tema escuro inicial, escolha de fundo claro e recarga offline com dados preservados")

    tap(page, '[data-section="backup"]')
    saved = download(page, "#export-json")
    legacy = json.loads(saved)
    assert legacy["prefs"].pop("theme") == "light"
    tap(page, "#back")
    tap(page, '[data-theme-choice="dark"]')
    check_theme(page, "dark", before)
    expect(root).to_have_css("background-color", original_color)
    restore(page, saved)
    check_theme(page, "light", before)
    restore(page, json.dumps(legacy).encode())
    check_theme(page, "dark", before)
    page.reload()
    ready(page)
    expect(root).to_have_css("background-color", original_color)
    count(page, "Particular", 1)
    totals(page, "19,80", "5,20", "14,60")
    print("OK   Seleção do escuro, backup completo com tema e restauração de arquivo antigo sem tema")


def main():
    with server() as (_, url), sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            with browser.new_context(**MOBILE) as ctx:
                ctx.set_default_timeout(5000)
                errors = []
                ctx.on("weberror", lambda event: errors.append(str(event.error)))
                verify(launch(ctx, url))
                assert not errors, errors
        finally:
            browser.close()


if __name__ == "__main__":
    main()
