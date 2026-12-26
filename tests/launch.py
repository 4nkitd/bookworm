from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Thread
from time import time

from playwright.sync_api import expect, sync_playwright


class Release(SimpleHTTPRequestHandler):
    version = 1
    signed_in = False
    protected_requests = []

    def log_message(self, *args):
        pass

    def reply(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def do_POST(self):
        if self.path == '/api/google/start':
            return self.reply({'available': False})
        self.send_error(404)

    def do_PUT(self):
        if self.path == '/api/state' and self.signed_in:
            data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            return self.reply({'revision': data['revision'] + 1})
        self.send_error(404)

    def do_GET(self):
        if not self.signed_in and (self.path == '/books.json' or self.path.startswith(('/gita/', '/intro/', '/api/books'))):
            self.protected_requests.append(self.path)
            return self.send_error(401)
        if self.path == '/sw.js':
            worker = Path('dist/sw.js').read_text(encoding='utf-8')
            body = worker.replace('bookworm-shell-', f'bookworm-shell-release{self.version}-', 1).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)
        elif self.path == '/api/me':
            if not self.signed_in:
                return self.reply({'error': 'Sign in required'}, 401)
            self.reply({'email': 'reader@example.test', 'state': None, 'hasKey': False, 'expiresAt': int(time()) + 3600})
        elif self.path == '/api/books':
            self.reply({'books': []})
        else:
            if self.path == '/privacy':
                self.path = '/privacy.html'
            super().do_GET()


def check(browser, origin):
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(origin)
    page.wait_for_selector('.auth-page #auth')
    page.evaluate('document.fonts.ready')
    for width, height in [(320, 660), (375, 740), (390, 844), (768, 1024), (1024, 768), (1366, 768)]:
        page.set_viewport_size({'width': width, 'height': height})
        assert page.evaluate('document.body.scrollWidth <= innerWidth'), width
        expect(page.locator('#auth button.primary')).to_be_visible()
    print('PASS: sign-in form at six viewport sizes')
    page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
    assert not Release.protected_requests, Release.protected_requests
    Release.signed_in = True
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
    print('PASS: share payload points to the book page')
    page.context.set_offline(True)
    for path in ['/intro/welcome-hi.mp3', '/books.json']:
        assert not page.evaluate('path=>fetch(path).then(r=>r.ok,()=>false)', path), path
    page.reload()
    expect(page.locator('.auth-page')).to_be_visible()
    expect(page.locator('.book-detail, .intro, nav')).to_have_count(0)
    page.goto(origin+'privacy')
    expect(page.locator('h1')).to_contain_text('Privacy')
    assert not errors, errors
    print('PASS: worker update deferred while reading, offline content blocked, privacy available')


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
