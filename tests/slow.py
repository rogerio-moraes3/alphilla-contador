from smoke import *
import subprocess
from compare import base_files

def slow(browser,files):
    def serve(self):
        name=urlsplit(self.path).path.removeprefix(PREFIX) or 'index.html'
        if name not in files:return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type',self.guess_type(name))
        self.send_header('Content-Length',str(len(files[name])))
        self.end_headers()
        self.wfile.write(files[name])
    Handler.do_GET=serve
    with server() as (_,url),browser.new_context(**MOBILE) as ctx:
        page=ctx.new_page()
        dev=ctx.new_cdp_session(page)
        dev.send('Network.enable')
        dev.send('Network.emulateNetworkConditions',dict(offline=False,latency=300,downloadThroughput=50000,uploadThroughput=25000))
        page.goto(url,wait_until='commit')
        expect(page.locator('#home:not([inert]) [data-plus="99"]')).to_be_visible(timeout=30000)
        duration=page.evaluate('performance.now()')
        until(page,'() => !!navigator.serviceWorker.controller',timeout=30000)
        ctx.set_offline(True)
        tap(page,'[data-plus="99"]')
        count(page,'99',1)
        return round(duration)
with sync_playwright() as pw:
    b=pw.chromium.launch()
    result=[slow(b,f) for f in [base_files(),{p.name:p.read_bytes() for p in PUBLIC.iterdir()}]]
    b.close()
    print('400 kbit/s, 300 ms de latência, primeira carga até controle visível, antes e depois (ms)',result)
