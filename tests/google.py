import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect


def check(page):
    origin='http://127.0.0.1:8787/'
    calls=[]
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    profile={'email':'reader@example.test','state':None,'hasKey':False}

    def fixture(route):
        request=route.request
        path=urlsplit(request.url).path
        if request.url=='https://accounts.google.com/gsi/client':
            return route.fulfill(content_type='application/javascript',body='''
                window.google={accounts:{id:{initialize(opts){this.options=opts},renderButton(target){
                  const button=document.createElement('button');button.textContent='Continue with Google';
                  button.onclick=()=>this.options.callback({credential:'simulated-identity'});target.append(button);
                }}}};''')
        if not request.url.startswith(origin):return route.abort()
        if not path.startswith('/api/'):return route.continue_()
        if path=='/api/google/start':return route.fulfill(json={'available':True,'clientId':'test','nonce':'test-nonce'})
        if path=='/api/google':
            calls.append(request.post_data_json['link'])
            return route.fulfill(json={'connected':True} if calls[-1] else profile)
        if path=='/api/me':return route.fulfill(status=401,json={'error':'Guest'})
        if path=='/api/books':return route.fulfill(json={'books':[]})
        if path=='/api/state':
            profile['state']=request.post_data_json['state']
            return route.fulfill(json={'revision':1})
        return route.fulfill(json={})

    page.route('**/*',fixture)
    page.goto(origin)
    page.click('[data-act=begin]')
    page.click('[data-act=mark]')
    page.click('.back')
    page.click('[data-act=login]')
    button=page.get_by_text('Continue with Google',exact=True)
    expect(button).to_be_visible()
    page.click('[data-act=register]')
    button.click()
    page.wait_for_selector('.pill')
    page.wait_for_selector('.avatar',state='attached')
    page.click('nav a[href="#profile"]')
    expect(page.locator('#keyform')).to_be_visible()
    assert profile['state']['marks']==['gita:0']
    button.click()
    expect(page.get_by_text('Google account connected')).to_be_visible()
    assert calls==[False,True] and not errors,(calls,errors)


if __name__=='__main__':
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge' if sys.platform=='win32' else None)
        try:check(b.new_page(service_workers='block',viewport={'width':390,'height':844}))
        finally:b.close()
    print('Google button, guest handoff and profile linking passed with simulated provider')
