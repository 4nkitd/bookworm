import sys
from playwright.sync_api import sync_playwright, expect
from browser import authenticate, open_signed_out


def check(browser, origin):
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.set_default_timeout(15000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda req: errors.append('Unexpected POST: '+req.url) if req.method == 'POST'
            and req.url.startswith(origin) and not req.url.endswith(('/api/register','/api/google/start')) else None)
    if '--live' in sys.argv:
        open_signed_out(page,origin+'#gita')
        assert not errors,errors
        print('PASS: audiobook requires sign-in')
        return
    open_signed_out(page,origin+'#shelf')
    authenticate(page)
    page.locator('.grid a[href="#book/gita"]').click()
    page.locator('.summary a[href="#gita"]').click()
    loc = page.locator
    expect(loc('.ab-list button')).to_have_count(18)
    assert page.evaluate('document.body.scrollWidth<=innerWidth')
    expect(loc('.ab-verses')).to_have_text('Verses 1–5')
    expect(loc('.ab-play')).to_have_attribute('aria-label','Pause')
    expect(loc('.ab-time')).to_have_text('0:01', timeout=15000)
    loc('.ab-panel select').select_option('1.5')
    data = page.evaluate("async()=>await (await fetch('/gita/index.json')).json()")
    chapters = data['chapters']
    assert len(chapters)==18 and sum(c['verses'] for c in chapters)==700
    paths=[]
    for number, chapter in enumerate(chapters,1):
        assert chapter['number']==number
        verses=[]
        for track in chapter['tracks']:
            verses.extend(range(track['start'],track['end']+1))
            assert track['duration']>0 and track['text'].strip()
            paths.append(track['src'])
        assert verses==list(range(1,chapter['verses']+1))
    assert len(set(paths))==len(paths)
    def seek(seconds):
        loc('.ab-panel input').evaluate("(el,s)=>{el.value=s;el.dispatchEvent(new Event('change'))}", seconds)
    seek(chapters[0]['tracks'][0]['duration']-.65)
    expect(loc('.ab-verses')).to_have_text('Verses 6–10',timeout=15000)
    seek(sum(t['duration'] for t in chapters[0]['tracks'])-.8)
    expect(loc('.ab-number')).to_have_text('Chapter 2 of 18',timeout=15000)
    expect(loc('.ab-time')).to_have_text('0:01',timeout=15000)
    loc('.ab-play').click()
    with page.expect_response(lambda r:r.url.endswith('/api/state') and r.ok and
                              r.request.post_data_json['state'].get('gita',{}).get('seconds')==90):
        seek(90)
    page.reload()
    expect(loc('.ab-number')).to_have_text('Chapter 2 of 18')
    expect(loc('.ab-time')).to_have_text('1:30')
    page.set_viewport_size({'width':1280,'height':860})
    loc('.ab-list button').last.click()
    expect(loc('.ab-time')).to_have_text('0:01',timeout=15000)
    seek(sum(t['duration'] for t in chapters[-1]['tracks'])-.8)
    expect(loc('.ab-status')).to_have_text('End of audiobook',timeout=15000)
    expect(loc('.ab-listened')).not_to_have_text('100% of audiobook listened')
    loc('.ab-play').click()
    expect(loc('.ab-number')).to_have_text('Chapter 1 of 18')
    loc('nav a[href="#home"]').click()
    expect(loc('.hero a')).to_have_attribute('href','#gita')
    print('PASS: signed-in playback, speed, segment and chapter transitions, seek, resume, completion, replay')
    count=page.evaluate('''async paths=>{
      const ctx=new AudioContext();let checked=0;
      await Promise.all(Array.from({length:4},async()=>{
        while(paths.length){
          const url=paths.pop(),r=await fetch(url);
          if(!r.ok)throw Error(url);
          const clip=await ctx.decodeAudioData(await r.arrayBuffer());
          if(!clip.getChannelData(0).some(x=>Math.abs(x)>.01))throw Error(url);
          checked++;
        }
      }));await ctx.close();return checked;
    }''',paths)
    assert count==len(paths) and not errors,errors
    print(f'PASS: {count} non-silent MP3s decoded, 18 chapters, 700 verse meanings in order; no paid requests')


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge' if sys.platform=='win32' else None)
        try:check(browser,'https://bookworm.4nkitd.workers.dev/' if '--live' in sys.argv else 'http://127.0.0.1:8787/')
        finally:browser.close()
