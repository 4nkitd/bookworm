import sys
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect


def check(browser):
    origin = 'http://127.0.0.1:8787/'
    context = browser.new_context(service_workers='block',viewport={'width': 360, 'height': 800})
    page = context.new_page()
    page.set_default_timeout(8000)
    name='पाठक '+uuid4().hex[:6]
    email=uuid4().hex+'@example.test'
    errors=[]
    page.on('pageerror',lambda error: errors.append(str(error)))
    page.goto(origin+'#book/gita')
    expect(page.locator('.chapters li')).to_have_count(18)
    page.locator('.chapters li:nth-child(2) a').first.click()
    expect(page.locator('.chapter-reader')).to_contain_text('Chapter 2 of 18')
    page.click('[data-act=read-chapter]')
    page.click('.chapter-reader .back')
    expect(page.locator('.chapters')).to_contain_text('1 of 18 read')
    page.click('nav a[href="#journey"]')
    page.click('[data-act=share-journey]')
    draft=page.input_value('#journey-post')
    assert '1 chapter' in draft and origin not in draft and 'Try Bookworm' in draft
    page.click('dialog [data-act=close]')
    page.get_by_text('Sign in to join',exact=True).click()
    page.click('dialog [data-act=register]')
    page.fill('#auth [name=email]',email)
    page.fill('#auth [name=password]',uuid4().hex)
    page.click('#auth button')
    page.get_by_text('Join leaderboard',exact=True).click()
    page.fill('.leaderboard input',name)
    page.click('.leaderboard form .primary')
    expect(page.locator('.lb-me')).to_contain_text(name)
    page.click('[value=books]')
    expect(page.locator('.lb-results table')).to_contain_text('Books')
    page.reload()
    expect(page.locator('.lb-me')).to_contain_text(name)
    assert page.evaluate('document.body.scrollWidth<=innerWidth')
    assert email not in page.locator('.leaderboard').inner_text()
    page.get_by_text('Leave',exact=True).click()
    expect(page.get_by_text('Join leaderboard',exact=True)).to_be_visible()
    expect(page.locator('.lb-me')).to_have_count(0)
    page.click('.history-actions .primary')
    expect(page.locator('.chapter-reader')).to_contain_text('Chapter 2 of 18')
    page.click('.chapter-reader .primary')
    expect(page.locator('.ab-number')).to_contain_text('Chapter 2 of 18')
    expect(page.locator('.ab-time')).to_have_text('0:01', timeout=12000)
    assert not errors,errors
    print('PASS: chapter reading, sharing, opt-in, Hindi name, public rank, reload, leave and chapter audio')


if __name__=='__main__':
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge' if sys.platform=='win32' else None)
        try:check(b)
        finally:b.close()
