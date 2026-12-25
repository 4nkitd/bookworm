import sys
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from browser import silent_wav


def reader(page, build):
    errors, speech, assessments, explanations = [], [], [], []
    pending = []
    wav = silent_wav()
    origin = 'http://127.0.0.1:8787/'

    def intercept(route):
        request = route.request
        path = urlsplit(request.url).path
        if not request.url.startswith(origin):
            errors.append(request.url)
            return route.abort()
        if not path.startswith('/api/'):
            return route.fulfill(path=build / (path[1:] or 'index.html'))
        if path == '/api/me':
            return route.fulfill(json={'email': 'reader@example.test', 'hasKey': True, 'state': {'lang': 'en','voices':{'hi':'anand_hi_documentary','en':'aditi_en_stories'}}})
        if path == '/api/books':
            return route.fulfill(json={'books': []})
        if path == '/api/speech':
            speech.append(request.post_data_json)
            if len(speech) == 1:
                pending.append(route)
                return
            if len(speech) == 2:
                return route.fulfill(status=503, json={'error': 'Narration unavailable'})
            return route.fulfill(body=wav, content_type='audio/wav')
        if path == '/api/explain':
            explanations.append(request.post_data_json)
            if len(explanations) == 1:
                return route.fulfill(status=503, json={'error': 'Try later'})
            return route.fulfill(json={'text': 'Practice explanation'})
        if path in ('/api/dictate', '/api/transcribe'):
            return route.fulfill(json={'text': 'Recorded thought'})
        if path == '/api/assess':
            assessments.append(request.post_data_json)
            return route.fulfill(json={'correct': len(assessments) == 2})
        route.fulfill(json={})

    page.route('**/*', intercept)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script('window.Audio = class extends Audio { constructor(src) { super(src); window.track = this } }')
    page.set_default_timeout(5000)
    loc = page.locator

    def action(name):
        return loc(f'[data-act="{name}"]')

    def check(condition, message):
        if not condition:
            errors.append(message)

    def dictate(root):
        root.get_by_text('Record', exact=True).click()
        root.get_by_text('Stop', exact=True).click()
        root.get_by_text('Transcribe', exact=True).click()
        expect(root.locator('.learn-voice small')).not_to_have_text('Transcribing…')

    with page.expect_response(origin + 'books.json') as catalog:
        page.goto(origin + '#read/gita/0')
    lesson = next(b for b in catalog.value.json() if b['id'] == 'gita')['lessons'][0]
    expect(loc('.passage')).to_have_text(lesson['en'])
    action('compare').click()
    expect(loc('dialog [lang=bgc]')).to_have_text(lesson['hr'])
    action('close').click()
    action('lang:hr').click()
    expect(action('listen')).to_have_count(0)
    action('lang:en').click()
    page.get_by_text('Explain this passage').click()
    explain = page.get_by_text('Get explanation')
    explain.click()
    expect(loc('.learn-result')).to_have_text('Try later')
    explain.click()
    expect(loc('.learn-result')).to_have_text('Practice explanation')
    note = loc('.learn-note')
    note.locator('summary').click()
    note.locator('textarea').fill('x' * 3999)
    dictate(note)
    expect(note.locator('textarea')).to_have_value('x' * 3999)
    expect(note.locator('.learn-voice small')).to_contain_text('Copy what fits: Recorded thought')
    note.locator('textarea').fill('My note')
    dictate(note)
    expect(note.locator('textarea')).to_have_value('My note Recorded thought')
    action('speed').click()
    action('mute').click()
    with page.expect_request(origin + 'api/speech'):
        action('listen').click()
    expect(action('listen')).to_have_attribute('aria-label', 'Cancel loading narration')
    action('listen').click()
    expect(action('listen')).to_have_attribute('aria-label', 'Play narration')
    pending.pop().fulfill(body=wav, content_type='audio/wav')
    action('listen').click()
    expect(loc('#toast')).to_have_text('Narration unavailable')
    expect(loc('#seek')).to_be_disabled()
    action('listen').click()
    expect(loc('#seek')).to_be_enabled()
    check(page.evaluate('track.muted'), 'Mute before playback ignored')
    action('mute').click()
    assert not page.evaluate('track.muted')
    assert page.evaluate('track.playbackRate') == 1.25
    action('listen').click()
    expect(action('listen')).to_have_attribute('aria-label', 'Play narration')
    loc('#seek').press('End')
    expect(loc('#elapsed')).to_have_text('0:10')
    action('rewind').click()
    expect(loc('#elapsed')).to_have_text('0:00')
    action('forward').click()
    expect(loc('#elapsed')).to_have_text('0:10')
    action('listen').click()
    expect(action('listen')).to_have_attribute('aria-label', 'Pause')
    assert len(speech) == 3
    action('continue').click()
    action('close').click()
    check(loc('#seek').is_disabled() and loc('#elapsed').inner_text() == '0:00', 'Stale position after quiz')
    action('continue').click()
    action(f"answer:{(lesson['answer'] + 1) % len(lesson['choices'])}").click()
    expect(loc('dialog [role=alert]')).to_be_visible()
    quiz = loc('dialog .learning')
    quiz.locator('summary').click()
    quiz.locator('textarea').fill('x' * 2499)
    dictate(quiz)
    expect(quiz.locator('textarea')).to_have_value('x' * 2499)
    expect(quiz.locator('.learn-voice small')).to_contain_text('2500-character limit')
    quiz.locator('textarea').fill('')
    dictate(quiz)
    expect(quiz.locator('textarea')).to_have_value('Recorded thought')
    quiz.locator('.primary').click()
    expect(quiz.locator('.learn-feedback')).to_contain_text('Try rephrasing')
    check(not loc('dialog [role=alert]').is_visible(), 'Obsolete multiple choice error alongside AI feedback')
    quiz.locator('textarea').fill('A revised answer')
    quiz.locator('.primary').click()
    expect(loc('.reward')).to_contain_text('10 XP earned')
    assert assessments[-1]['expected'] == lesson['choices'][lesson['answer']]
    page.evaluate("location.hash='profile'")
    preview = action('preview:hi')
    preview.click()
    expect(preview).to_have_text('Stop preview')
    check(preview.get_attribute('aria-label') == 'Stop preview', 'Preview announces Pause instead of Stop')
    loc('#voice-hi').select_option(index=1)
    expect(preview).to_have_text('Preview voice')
    preview.click()
    expect(preview).to_have_text('Stop preview')
    assert speech[-1]['voice'] == loc('#voice-hi').input_value()
    action('preview:en').click()
    expect(preview).to_have_text('Preview voice')
    expect(action('preview:en')).to_have_text('Stop preview')
    action('preview:en').click()
    assert page.evaluate('track.paused')
    preview.click()
    expect(preview).to_have_text('Stop preview')
    page.wait_for_function('Number.isFinite(track.duration)')
    page.evaluate('track.currentTime = track.duration')
    expect(preview).to_have_text('Preview voice')
    assert not errors, errors


if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge' if sys.platform == 'win32' else None,
                                    args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
        try:
            build = Path(sys.argv[1] if len(sys.argv) > 1 else 'dist').resolve()
            for width in (390, 1280):
                page = browser.new_page(service_workers='block', viewport={'width': width, 'height': 844})
                reader(page, build)
                page.close()
        finally:
            browser.close()
    print('Reader browser regressions passed')
