import json
import subprocess
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
bundle = json.loads(subprocess.check_output(['bun', '-e', '''
    const build = await Bun.build({entrypoints:['src/share-journey.js'], target:'browser'});
    if (!build.success) throw build.logs;
    console.log(JSON.stringify(Object.fromEntries(await Promise.all(
        build.outputs.map(async file => [file.type.split(';')[0], await file.text()])
    ))));
'''], cwd=root))

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge')
    page = browser.new_page(viewport={'width': 320, 'height': 640})
    page.context.route('**/*', lambda route: route.abort())
    page.set_content('<dialog aria-labelledby="dialog-title"></dialog>')
    page.add_style_tag(path=root / 'src/style.css')
    page.add_style_tag(content=bundle['text/css'])
    page.evaluate('''async code => {
        const src = URL.createObjectURL(new Blob([code], {type:'text/javascript'}));
        window.openJourney = (await import(src)).shareJourney;
        window.calls = [];
        Object.defineProperties(navigator, {
            clipboard: {value: {writeText: async text => calls.push(text)}},
            share: {value: async data => calls.push(data.text), writable:true},
            canShare: {value: () => true}
        });
        openJourney({streak:3, lessons:4, books:1, minutes:20, email:'private@example.test'});
    }''', bundle['text/javascript'])
    field = page.get_by_label('Edit your post')
    draft = field.input_value()
    assert '3-day streak · 4 lessons · 1 book · 20 minutes' in draft
    assert 'private' not in draft and draft.endswith('https://bookworm.4nkitd.workers.dev/')
    assert page.evaluate('calls') == []
    edited = 'Read & listen? #books\nनमस्ते + 📚'
    field.fill(edited)
    for link, host in zip(page.get_by_role('link').all(), ['twitter.com', 'wa.me'], strict=True):
        url = urlsplit(link.get_attribute('href'))
        assert url.hostname == host and parse_qs(url.query) == {'text': [edited]}
    copy = page.get_by_text('Copy post', exact=True)
    copy.click()
    page.get_by_text('More options').click()
    assert page.evaluate('calls') == [edited, edited]
    page.evaluate('() => { navigator.clipboard.writeText = async () => { throw Error() } }')
    copy.click()
    expect(field).to_be_focused()
    assert field.evaluate('el => el.selectionStart === 0 && el.selectionEnd === el.value.length')
    field.fill('書' * 141)
    expect(page.get_by_role('link')).to_have_count(1)
    field.fill('  ')
    expect(copy).to_be_disabled()
    expect(page.get_by_role('link')).to_have_count(0)
    page.keyboard.press('Escape')
    page.evaluate('''() => {
        navigator.share = undefined;
        document.documentElement.className = 'night';
        openJourney({books:['Private title']});
    }''')
    assert 'Private title' not in field.input_value()
    expect(page.get_by_text('More options')).to_have_count(0)
    assert page.locator('dialog').evaluate('el => el.scrollWidth <= el.clientWidth')
    browser.close()
