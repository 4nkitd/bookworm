from urllib.parse import urlsplit
from time import time
from playwright.sync_api import sync_playwright, expect
import sys

origin='http://127.0.0.1:8787/'


def review_reader(page,account):
    with page.expect_response('**/api/state'):
        page.goto(origin+'#read/gita/1')
    expect(page.locator('.reader')).to_be_visible()
    for route,heading in [('read/missing/2','Book unavailable'),('read/gita/88','Lesson unavailable')]:
        page.goto(origin+'#'+route)
        expect(page.locator('h1')).to_have_text(heading)
        assert account['state']['last']=={'book':'gita','index':1}
    page.goto(origin+'#welcome')
    expect(page.locator('.intro')).to_be_visible()
    page.locator('[data-act=begin]').click()
    for lang in ['hi','hr','en']:
        page.locator(f'[data-act="lang:{lang}"]').click()
        expect(page.locator('.tabs .selected')).to_be_focused()
        page.locator('[data-act=continue]').click()
        expect(page.locator('dialog p')).to_have_attribute('lang','bgc' if lang=='hr' else lang)
        page.keyboard.press('Escape')
    page.goto(origin+'#read/gita/4')
    expect(page.locator('.bottom')).to_contain_text('5 of 5')
    page.click('[data-act=continue]')
    page.click('[data-act="answer:1"]')
    expect(page.locator('dialog a[href="#read/gita/0"]')).to_be_visible()
    page.keyboard.press('Escape')
    page.goto(origin+'#profile')
    expect(page.locator('#language')).to_be_visible()
    page.evaluate("window.dispatchEvent(new Event('beforeinstallprompt'))")
    expect(page.locator('[data-act=install]')).to_be_visible()
    page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
    expect(page.locator('[data-act=install]')).to_have_count(0)
    print('PASS invalid links, focused language selection, quiz locales and install lifecycle')


def review(browser):
    context=browser.new_context(service_workers='block',viewport={'width':390,'height':844})
    page=context.new_page()
    page.set_default_timeout(6000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    account={'email':'reader@example.test','hasKey':False,'expiresAt':int(time())+3600,'state':{}}
    summary={'id':'test','title':'Long novel','lessons':[{'title':'Chapter '+str(i+1),'reference':str(i+1)} for i in range(3000)]}
    fail_shelf=False
    fail_save=False

    def handle(r):
        nonlocal fail_shelf,fail_save
        api=urlsplit(r.request.url).path
        if api=='/api/me':return r.fulfill(json=account)
        if api=='/api/books':
            if fail_shelf:
                fail_shelf=False
                return r.fulfill(status=503,json={'error':'offline'})
            return r.fulfill(json={'books':[summary]})
        if api=='/api/state':
            if fail_save:
                fail_save=False
                return r.fulfill(status=503,json={'error':'offline'})
            data=r.request.post_data_json
            version=account['state'].get('_revision',0)
            if data.get('revision')!=version:return r.fulfill(status=409,json={'error':'changed'})
            account['state']={**data['state'],'_revision':version+1}
            return r.fulfill(json={'revision':version+1})
        return r.fulfill(json={})

    context.route('**/api/*',handle)
    context.route('**/books.json',lambda route:route.fulfill(path='dist/books.json'))
    review_reader(page,account)
    page.goto('about:blank')
    account['state']={'welcomed':True,'done':['test:'+str(i) for i in range(2999)]}
    fail_shelf=True
    page.goto(origin+'#shelf')
    page.locator('[data-act=reload-books]').click()
    page.locator('[data-act="filter:My uploads"]').click()
    expect(page.locator('.tabs .selected')).to_be_focused()
    expect(page.locator('.grid a')).to_contain_text('99%')
    ms=page.evaluate('''async()=>{let start=performance.now();location.hash='journey/test';await new Promise(r=>window.addEventListener('hashchange',r,{once:true}));document.body.offsetWidth;return Math.round(performance.now()-start)}''')
    expect(page.locator('.node')).to_have_count(30)
    expect(page.locator('.node.next')).to_contain_text('Chapter 3000')
    print('PASS shelf retry, keyboard focus and 3,000 lessons:',page.locator('*').count(),'elements;',ms,'ms')
    page.locator('.pages a').first.click()
    expect(page.locator('.node').first).to_contain_text('Chapter 2941')
    page.goto(origin+'#profile')
    other=context.new_page()
    other.goto(origin+'#profile')
    expect(other.locator('#theme')).to_be_visible()
    with page.expect_response('**/api/state'):
        page.select_option('#voice-en','aditi_en_stories')
    with other.expect_response(lambda r:r.url.endswith('/api/state') and r.status==200):
        other.select_option('#theme','night')
    assert account['state']['voices']['en']=='aditi_en_stories' and account['state']['theme']=='night'
    fail_save=True
    other.select_option('#language','en')
    other.locator('[data-act=retry-sync]').click()
    expect(other.locator('#sync-warning')).to_be_hidden()
    assert account['state']['lang']=='en'
    assert not errors,errors
    print('PASS cross-tab voice and theme preservation, failed save and retry')
    context.close()


if __name__=='__main__':
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge' if sys.platform=='win32' else None)
        try:review(b)
        finally:b.close()
