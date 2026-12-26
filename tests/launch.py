from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
from threading import Thread

from playwright.sync_api import expect, sync_playwright


class Release(SimpleHTTPRequestHandler):
    version = 1

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == '/sw.js':
            worker = Path('dist/sw.js').read_text(encoding='utf-8')
            body = worker.replace('bookworm-', f'bookworm-release{self.version}-', 1).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)
        elif self.path == '/api/me':
            self.send_error(401)
        else:
            if self.path == '/privacy':
                self.path = '/privacy.html'
            super().do_GET()


def check(browser, origin):
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(origin)
    page.wait_for_selector('.intro')
    page.evaluate('document.fonts.ready')
    for width, height in [(320, 660), (375, 740), (390, 844), (768, 1024), (1024, 768), (1366, 768)]:
        page.set_viewport_size({'width': width, 'height': height})
        assert page.evaluate('document.body.scrollWidth <= innerWidth'), width
        bottom = page.locator('.listen-gita').evaluate('el=>el.getBoundingClientRect().bottom')
        assert bottom <= height, (width, bottom)
    print('PASS: both free actions visible at six viewport sizes')
    page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    page.reload()
    page.wait_for_selector('.intro')
    assert page.evaluate('!!navigator.serviceWorker.controller')
    page.click('[data-act=intro]')
    expect(page.locator('[data-act=intro]')).to_have_text('Stop preview')
    page.click('[data-act=begin]')
    expect(page.locator('.reader')).to_be_visible()
    Release.version += 1
    page.evaluate('navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)')
    banner = page.locator('.app-update')
    expect(banner).to_be_attached(timeout=15000)
    expect(banner).to_be_hidden()
    page.click('.back')
    expect(banner).to_be_visible()
    with page.expect_navigation(wait_until='domcontentloaded'):
        banner.locator('button.primary').click()
    page.wait_for_selector('.book-detail')
    expect(banner).to_have_count(0)
    page.set_viewport_size({'width':320,'height':660})
    assert page.evaluate('document.body.scrollWidth<=innerWidth')
    page.evaluate('Object.defineProperty(navigator,"share",{value: async data=>{window.shared=data}})')
    page.get_by_role('button',name='Share book').click()
    assert page.evaluate('window.shared.url')==origin+'#book/gita'
    print('PASS: share payload points to the public book page')
    page.context.set_offline(True)
    assert page.evaluate('fetch("/intro/welcome-hi.mp3").then(r=>r.ok)')
    page.goto(origin+'privacy')
    expect(page.locator('h1')).to_contain_text('Privacy')
    assert not errors, errors
    print('PASS: real worker update deferred while reading, accepted on book page, offline audio and privacy retained')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Release, directory='dist')) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(channel='msedge' if sys.platform == 'win32' else None)
                try:
                    check(browser, 'http://127.0.0.1:%s/' % server.server_port)
                finally:
                    browser.close()
        finally:
            server.shutdown()
