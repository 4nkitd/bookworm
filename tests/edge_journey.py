import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from uuid import uuid4

edge = Path(os.environ['ProgramFiles(x86)']) / 'Microsoft/Edge/Application/msedge.exe'
session = 'bookworm-' + uuid4().hex[:10]
origin = 'https://bookworm.4nkitd.workers.dev/' if '--live' in sys.argv else 'http://127.0.0.1:8787/'


def cli(*args):
    with tempfile.TemporaryFile() as output:
        subprocess.run(['agent-browser', '--session', session, *args], stdout=output, check=True, timeout=35)
        output.seek(0)
        return output.read().decode('utf-8').strip()


def click(selector, target):
    cli('click', selector)
    cli('wait', target)


def journey():
    click('nav a:nth-child(3)', '.history-card')
    return cli('get', 'text', 'main')


try:
    cli('--executable-path', str(edge), 'open', origin + '#journey')
    cli('set', 'viewport', '390', '844')
    cli('wait', '.auth-page #auth')
    assert json.loads(cli('eval', '''!document.querySelector('.empty-history, nav, .intro') &&
        !performance.getEntriesByType('resource').some(r=>['/books.json','/api/books','/api/state'].includes(new URL(r.name).pathname))'''))
    if '--live' in sys.argv:
        print('PASS: signed-out Journey requires login')
        sys.exit(0)
    cli('click', '[data-act=register]')
    cli('fill', '#auth [name=email]', uuid4().hex+'@example.test')
    cli('fill', '#auth [name=password]', uuid4().hex)
    cli('click', '#auth button.primary')
    cli('wait', '.empty-history')
    print('Browser:', cli('eval', 'navigator.userAgent'))
    click('.empty-history a', '.library-grid')
    shelf = cli('snapshot', '-i', '--urls')
    assert shelf.count('url=' + origin + '#book/gita]') == 1, shelf
    assert shelf.count('Preview · 5 lessons') == 2, shelf
    click('.library-grid a:first-child', '.summary a')
    cli('wait', '.chapters li')
    assert 'Chapters' in cli('get', 'text', 'main')
    click('.summary a.primary', '.ab-play')
    cli('wait', '--text', '0:01')
    cli('click', '.ab-play')
    assert 'Resume audio' in journey()
    click('nav a:nth-child(2)', '.library-grid')
    click('.library-grid a:nth-child(2)', '.node.next')
    click('.node.next', '.passage')
    click('.bottom button', 'dialog .choice')
    click('dialog .choice:nth-of-type(2)', '.reward')
    cli('click', 'dialog [data-act=close]')
    click('.back', '.book-detail')
    cli('back')
    cli('wait', '.library-grid')
    content = journey()
    assert '20%' in content and content.index('Bhagavad Gita') < content.index('Rigveda'), content
    click('li:first-child .history-actions a:first-child', '.ab-play')
    cli('wait', '--text', '0:04')
    cli('click', '.ab-play')
    journey()
    cli('reload')
    cli('wait', '.history-card')
    history = cli('get', 'text', 'main')
    assert history.index('Last opened') < history.index('Bhagavad Gita') < history.index('Rigveda'), history
    assert json.loads(cli('eval', 'document.body.scrollWidth<=innerWidth'))
    cli('set', 'viewport', '1366', '800')
    assert json.loads(cli('eval', 'document.body.scrollWidth<=innerWidth'))
    assert '20%' in history
    print(history)
    print('PASS: unified shelf, playback, preview, back navigation, first-start order, resume and reload')
finally:
    cli('close')
