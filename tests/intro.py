import sys
from playwright.sync_api import sync_playwright, expect
from browser import authenticate, open_signed_out


def check(browser,origin):
    context=browser.new_context(viewport={'width':390,'height':844})
    page=context.new_page()
    page.set_default_timeout(12000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:errors.append('Unexpected billing request') if r.url.endswith('/api/speech') else None)
    def action(name):return page.locator(f'[data-act="{name}"]').first
    open_signed_out(page,origin+'#welcome')
    if '--live' in sys.argv:
        assert not errors,errors
        print('PASS: welcome requires sign-in')
        return
    authenticate(page)
    expect(page.locator('.intro')).to_be_visible()
    action('first-language').click()
    expect(page.locator('.language-options input')).to_have_count(24)
    codes=page.locator('.language-options input').evaluate_all('items=>items.map(el=>el.value)')
    audio=page.locator('.choice').filter(has_text='Audio + text').locator('input').evaluate_all('items=>items.map(el=>el.value)')
    assert len(audio)==11
    assert page.evaluate('''()=>new Promise(resolve=>{
      if(navigator.serviceWorker.controller)return resolve(true);
      navigator.serviceWorker.addEventListener('controllerchange',()=>resolve(true),{once:true});
      setTimeout(()=>resolve(false),12000);
    })''')
    page.get_by_placeholder('Search languages').fill('Tamil')
    page.locator('input[value=ta]').click()
    action('intro').click()
    expect(action('intro')).to_have_text('Stop preview')
    action('begin').click()
    expect(page.locator('.passage')).to_have_attribute('lang','ta')
    action('listen').click()
    expect(action('listen')).to_have_attribute('aria-label','Pause')
    expect(page.locator('#seek')).not_to_have_value('0')
    action('listen').click()
    action('languages').click()
    page.locator('dialog input[value=ur]').click()
    expect(page.locator('.passage')).to_have_attribute('lang','ur')
    expect(action('listen')).to_have_count(0)
    assert page.evaluate('document.body.scrollWidth<=innerWidth')
    print('PASS welcome, authenticated playback, language switching, text-only reader')
    results=page.evaluate('''async ({audio,codes})=>{
      const books=await (await fetch('/books.json')).json();
      const names=['welcome'];
      for(const b of books)b.lessons.forEach((l,i)=>{
        if(codes.some(code=>!l[code]?.trim()))throw Error('Missing passage');
        names.push(b.id+'-'+i);
      });
      const queue=audio.flatMap(code=>names.map(name=>`/intro/${name}-${code}.mp3`));
      const ctx=new AudioContext();let count=0,seconds=0;
      await Promise.all(Array.from({length:5}, async()=>{
        while(queue.length){
          const path=queue.pop();const response=await fetch(path);
          if(!response.ok)throw Error(path);
          const clip=await ctx.decodeAudioData(await response.arrayBuffer());
          if(clip.duration<1||!clip.getChannelData(0).some(v=>Math.abs(v)>.015))throw Error(path+' is empty');
          count++;seconds+=clip.duration;
        }
      }));await ctx.close();return {count,seconds:Math.round(seconds),languages:codes.length};
    }''',{'audio':audio,'codes':codes})
    print('Decoded, non-silent audio:',results)
    assert results['count']==176
    context.set_offline(True)
    page.reload()
    expect(page.locator('.auth-page')).to_be_visible()
    expect(page.locator('.reader, .intro, [data-act=listen]')).to_have_count(0)
    assert not errors,errors
    print('PASS: offline reload blocks reading and playback')
    context.close()


if __name__=='__main__':
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge' if sys.platform=='win32' else None)
        try:check(b,'https://bookworm.4nkitd.workers.dev/' if '--live' in sys.argv else 'http://127.0.0.1:8787/')
        finally:b.close()
