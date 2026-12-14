"""Renderiza a marca vetorial nos tamanhos do manifesto."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / 'public'
with sync_playwright() as pw:
    chromium = pw.chromium.launch()
    page = chromium.new_page()
    for name, size, pct in [('icon-192', 192, 78), ('icon-512', 512, 78), ('maskable', 512, 64)]:
        page.set_viewport_size({'width':size,'height':size})
        page.set_content(f"""<style>body {{margin:0;background:#121212;display:grid;place-items:center;height:100vh}}
        svg {{width:{pct}%}}</style>{(root/'car.svg').read_text()}""")
        page.screenshot(path=str(root/(name+'.png')))
    chromium.close()
