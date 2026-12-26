import argparse
import io
import sys
import wave
from urllib.parse import urlsplit
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright


def open_signed_out(page, url):
    protected = []

    def observe(request):
        path = urlsplit(request.url).path
        if path == '/books.json' or path.startswith(('/intro/', '/gita/')) or (
            path.startswith('/api/') and path not in ('/api/me', '/api/google/start')
        ):
            protected.append(path)

    page.context.on('request', observe)
    page.goto(url)
    expect(page.locator('.auth-page #auth')).to_be_visible()
    expect(page.locator('dialog #auth, .intro, .reader, nav, [data-act=begin], [data-act=skip]')).to_have_count(0)
    for mode in ('register', 'login'):
        page.locator(f'.auth-page [data-act={mode}]').click()
        expect(page.locator('#auth [name=password]')).to_have_attribute(
            'autocomplete', 'new-password' if mode == 'register' else 'current-password')
    page.context.remove_listener('request', observe)
    assert not protected, protected


def authenticate(page, mode='register', email=None, password=None):
    assert urlsplit(page.url).hostname == '127.0.0.1'
    page.locator(f'.auth-page [data-act={mode}]').click()
    page.fill('#auth [name=email]', email or uuid4().hex + '@example.test')
    page.fill('#auth [name=password]', password or uuid4().hex)
    page.click('#auth button.primary')
    expect(page.locator('.auth-page')).to_have_count(0)


def silent_wav():
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as audio:
        audio.setparams((1, 2, 8000, 0, 'NONE', ''))
        audio.writeframes(bytes(160000))
    return buffer.getvalue()


def smoke(context, origin):
    errors = []
    speech = []
    wav = silent_wav()

    def intercept(route):
        request = route.request
        path = urlsplit(request.url).path
        if path == '/api/google/start':
            route.fulfill(json={'available': False})
        elif not request.url.startswith(origin) or path in ('/api/translate','/api/transcribe','/api/dictate'):
            errors.append(f'Blocked request: {request.url}')
            route.abort()
        elif path == '/api/explain':
            route.fulfill(json={'text':'An explanation for practice.'})
        elif path == '/api/assess':
            route.fulfill(json={'correct':True,'confidence':0.98})
        elif path == '/api/direct-translate':
            assert request.post_data_json['from']=='en'
            route.fulfill(json={'text':'नमस्ते'})
        elif path == '/api/speech':
            speech.append(request.post_data_json)
            route.fulfill(body=wav, content_type='audio/wav')
        else:
            route.continue_()

    context.route('**/*', intercept)
    page = context.new_page()
    page.set_default_timeout(10000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('dialog', lambda dialog: dialog.accept())
    loc = page.locator
    email = f'{uuid4().hex[:12]}@example.test'
    password = uuid4().hex

    def action(name):
        return loc(f'[data-act="{name}"]:visible').first

    def navigate(tab):
        loc(f'nav a[href="#{tab}"]').click()
        expect(loc(f'nav .selected[href="#{tab}"]')).to_be_visible()

    def profile():
        expect(loc('.hero')).to_be_visible()
        loc('.avatar').click()
        expect(loc('#keyform')).to_be_visible()
        expect(page.get_by_text(email, exact=True)).to_be_visible()

    def check_width():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), page.url

    open_signed_out(page, origin)
    with page.expect_response(origin + 'books.json') as catalog:
        authenticate(page, 'register', email, password)
    expect(page).to_have_url(origin + '#welcome')
    expect(loc('.intro')).to_be_visible()
    lessons = next(b for b in catalog.value.json() if b['id'] == 'gita')['lessons']
    first = lessons[0]
    action('begin').click()
    expect(loc('.passage')).to_have_text(first['hi'])
    action('lang:en').click()
    expect(loc('.passage')).to_have_text(first['en'])
    action('light').click()
    action('mark').click()
    loc('.learn-note summary').click()
    with page.expect_response(lambda r: r.url.endswith('/api/state') and r.ok and
                              r.request.post_data_json['state']['notes'].get('gita:0') == 'Reflect on action'):
        loc('.learn-note textarea').fill('Reflect on action')
    action('compare').click()
    expect(loc('dialog [lang=hi]')).to_have_text(first['hi'])
    action('close').click()
    page.reload()
    expect(loc('.learn-note textarea')).to_have_value('Reflect on action')
    expect(loc('html.night [aria-label="Remove bookmark"]')).to_be_visible()
    action('continue').click()
    correct = first['answer']
    wrong = action(f"answer:{(correct + 1) % len(first['choices'])}")
    wrong.click()
    expect(wrong).to_be_disabled()
    expect(loc('dialog [role=alert]')).to_have_text('Try another answer.')
    action(f'answer:{correct}').click()
    expect(loc('.reward')).to_contain_text('10 XP earned so far')

    loc('dialog a[href="#home"]').click()
    profile()
    expect(loc('#voice-hi')).to_have_value('simran_hi_narration')
    expect(loc('#voice-en')).to_have_value('shubh_en_audiobook')
    loc('#voice-hi').select_option('roopa_hi_narration')
    loc('#voice-en').select_option('aditi_en_stories')
    loc('#keyform input').fill('smoke-test-placeholder')
    loc('#keyform button').click()
    expect(action('disconnect')).to_be_visible()
    second = context.new_page()
    second.goto(origin+'#book/gita')
    expect(second.locator('.chapters li')).to_have_count(18)
    action('logout').click()
    expect(second.locator('.auth-page #auth')).to_be_visible()
    expect(second.locator('.chapters')).to_have_count(0)
    second.close()
    expect(loc('.auth-page #auth')).to_be_visible()
    expect(page).to_have_url(origin)
    authenticate(page, 'login', email, password)
    profile()
    expect(loc('#language')).to_have_value('en')
    expect(loc('#theme')).to_have_value('night')
    expect(action('marks')).to_contain_text('1')
    expect(loc('#voice-hi')).to_have_value('roopa_hi_narration')
    expect(loc('#voice-en')).to_have_value('aditi_en_stories')
    action('preview:hi').click()
    expect(action('preview:hi')).to_have_text('Stop preview')
    action('preview:hi').click()
    assert speech[-1]['lang'] == 'hi' and speech[-1]['voice'] == 'roopa_hi_narration'

    navigate('home')
    expect(loc('.week')).to_contain_text('Daily goal complete')
    expect(loc('.hero a')).to_have_attribute('href', '#read/gita/1')
    loc('.hero a').click()
    page.get_by_text('Explain this passage', exact=True).click()
    page.get_by_text('Get explanation', exact=True).click()
    expect(loc('.learn-result')).to_have_text('An explanation for practice.')
    action('listen').click()
    expect(action('listen')).to_have_attribute('aria-label', 'Pause')
    expect(loc('#seek')).to_be_enabled()
    action('listen').click()
    expect(action('listen')).to_have_attribute('aria-label', 'Play narration')
    assert speech[-1] == {'lang': 'en', 'voice': 'aditi_en_stories', 'text': lessons[1]['en']}
    loc('.back').click()
    expect(loc('.practice summary')).to_contain_text(f'1/{len(lessons)}')
    expect(loc('.chapters li')).to_have_count(18)

    navigate('shelf')
    action('import').click()
    loc('#upload input').set_input_files({
        'name': 'smoke.md', 'mimeType': 'text/markdown',
        'buffer': b'# One\nWelcome\n# Two\nGoodbye',
    })
    loc('#upload button').click()
    expect(action('remove')).to_be_visible()
    expect(loc('[data-act=share-book]')).to_have_count(0)
    page.reload()
    expect(loc('.node')).to_have_count(2)
    page.set_viewport_size({'width': 390, 'height': 844})
    loc('.node').first.click()
    expect(loc('.passage')).to_contain_text('Welcome')
    action('lang:hi').click()
    expect(loc('.passage')).to_contain_text('Welcome')
    action('translate').click()
    expect(loc('.passage')).to_have_text('नमस्ते')
    check_width()
    action('continue').click()
    expect(loc('.reward')).to_contain_text('20 XP earned so far')
    loc('dialog a[href="#home"]').click()
    navigate('journey')
    expect(loc('.history-card h2')).to_have_text(['Bhagavad Gita','smoke'])
    expect(loc('.history-card').last).to_contain_text('1 of 2 lessons complete')
    loc('.history-card').last.get_by_text('Book details').click()
    action('remove').click()
    expect(loc('.library-grid')).to_be_visible()
    navigate('home')
    loc('.hero a').click()
    action('continue').click()
    page.get_by_text('Answer in your own words').click()
    loc('dialog textarea').fill('Practice answer')
    page.get_by_text('Check answer', exact=True).click()
    expect(loc('.reward')).to_be_visible()
    action('close').click()
    loc('.back').click()
    navigate('shelf')
    action('filter:My uploads').click()
    expect(loc('#empty')).to_be_visible()
    for tab in ('home', 'shelf', 'journey', 'profile'):
        navigate(tab)
        check_width()
    action('disconnect').click()
    expect(loc('#keyform a')).to_be_visible()
    action('logout').click()
    expect(loc('.auth-page #auth')).to_be_visible()
    expect(page).to_have_url(origin)
    page.goto(origin + '#welcome')
    expect(loc('.auth-page #auth')).to_be_visible()
    expect(loc('.intro, nav')).to_have_count(0)
    assert not errors, errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8787)
    parser.add_argument('--browser', choices=['msedge', 'chromium'],
                        default='msedge' if sys.platform == 'win32' else 'chromium')
    args = parser.parse_args()
    expect.set_options(timeout=10000)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='msedge' if args.browser == 'msedge' else None)
        try:
            context = browser.new_context(service_workers='block', viewport={'width': 1280, 'height': 900})
            smoke(context, f'http://127.0.0.1:{args.port}/')
        finally:
            browser.close()
    print('Bookworm browser smoke test passed')
