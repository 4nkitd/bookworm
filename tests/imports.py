import io
import json
import sys
from email.parser import BytesParser
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright


def epub():
    stream = io.BytesIO()
    with ZipFile(stream, 'w') as z:
        z.writestr('mimetype', 'application/epub+zip')
        z.writestr('META-INF/container.xml', '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>')
        z.writestr('OPS/book.opf', '''<package xmlns="http://www.idpf.org/2007/opf">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Poems</dc:title><dc:creator>Mira Sen</dc:creator></metadata>
            <manifest><item id="two" href="two.xhtml"/><item id="one" href="part%201.xhtml"/></manifest>
            <spine><itemref idref="one"/><itemref idref="two"/></spine></package>''')
        z.writestr('OPS/part 1.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Dawn</h1><pre>One\n  Two</pre></body></html>')
        z.writestr('OPS/two.xhtml', '<html><body><h2>Night</h2><p>The <em>moon</em> rises.</p></body></html>')
    return stream.getvalue()


def run(browser, build):
    origin = 'http://127.0.0.1:8787/'
    page = browser.new_page(service_workers='block', viewport={'width': 390, 'height': 844})
    page.set_default_timeout(8000)
    errors = []
    stored = {}
    user = {'email': 'reader@example.test', 'state': {'lang': 'en'}}
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: d.accept())

    def route(r):
        path = urlsplit(r.request.url).path
        if not r.request.url.startswith(origin):
            r.abort()
        elif path == '/api/me':
            r.fulfill(json=user)
        elif path == '/api/state':
            user.update(r.request.post_data_json)
            r.fulfill(json={})
        elif path == '/api/books' and r.request.method == 'POST':
            header = 'Content-Type: ' + r.request.headers['content-type'] + '\r\n\r\n'
            parts = BytesParser().parsebytes(header.encode() + r.request.post_data_buffer).get_payload()
            book = json.loads(next(p.get_payload(decode=True) for p in parts if p.get_param('name', header='content-disposition') == 'book'))
            book['id'] = str(uuid4())
            stored[book['id']] = book
            r.fulfill(json={'book': book})
        elif path == '/api/books':
            r.fulfill(json={'books': [dict(b, lessons=[{'title': l['title'], 'reference': l['reference']} for l in b['lessons']]) for b in stored.values()]})
        elif path.startswith('/api/books/'):
            key = path.split('/')[-1]
            r.fulfill(json=stored.pop(key) if r.request.method == 'DELETE' else stored[key])
        else:
            asset = build / (path.lstrip('/') or 'index.html')
            r.fulfill(path=asset, **({'content_type': 'text/javascript'} if asset.suffix == '.mjs' else {}))

    page.route('**/*', route)
    page.set_content('<p>First page</p><p style="break-before:page">Second page</p>')
    pdf = page.pdf()
    loc = page.locator

    def click(name):
        loc(f'[data-act="{name}"]:visible').first.click()

    page.goto(origin + '#shelf')
    books = []
    for name, lang, data, titles, passages in [
        ('Notes.TXT', 'hi', ('क' * 1999 + 'कि' + 'अंत').encode(), ['Lesson 1', 'Lesson 2'], ['क' * 1999, 'किअंत']),
        ('Guide.md', 'en', b'# Intro ##\r\nFirst\r\n```sh\r\n# comment\r\n```\r\n## End\r\nLast', ['Intro', 'End'], ['Intro\nFirst\n```sh\n# comment\n```', 'End\nLast']),
        ('Verse.epub', 'en', epub(), ['Dawn', 'Night'], ['Dawn\n\nOne\n  Two', 'Night\n\nThe moon rises.']),
        ('Paper.pdf', 'en', pdf, ['Page 1', 'Page 2'], ['First page', 'Second page']),
    ]:
        loc('nav a[href="#shelf"]').click()
        click('import')
        loc('#upload input').set_input_files({'name': name, 'mimeType': 'application/octet-stream', 'buffer': data})
        loc('#upload select').select_option(lang)
        with page.expect_response(origin + 'api/books') as resp:
            loc('#upload button').click()
        book = resp.value.json()['book']
        books.append(book)
        expect(loc('.summary h2')).to_have_text(book['title'])
        page.reload()
        expect(loc('.node')).to_have_count(len(book['lessons']))
        actual = [l['title'] for l in book['lessons']]
        loc('.node').first.click()
        click('lang:' + lang)
        expect(loc('.passage')).to_be_visible()
        text = [l[lang] for l in stored[book['id']]['lessons']]
        print(name, actual, [len(t) for t in text])
        if actual != titles or text != passages:
            errors.append(f'{name}: {actual} {[t[:45] for t in text]}')
        loc('.back').click()
    click('switch')
    expect(loc('dialog a').filter(has_text='Current')).to_have_count(1)
    loc(f'dialog a[href="#journey/{books[2]["id"]}"]').click()
    expect(loc('.summary h2')).to_have_text('Poems')
    loc('nav a[href="#shelf"]').click()
    click('search')
    loc('#search').fill('  mIRA  ')
    if loc('.grid a:visible').count() != 1:
        errors.append('Author search failed')
    click('filter:Curated')
    if not loc('#empty').is_visible() or not loc('#search').is_visible():
        errors.append('Search lost on filter change')
    click('filter:My uploads')
    if loc('.grid a:visible').count() != 1:
        errors.append('Upload filter lost search')
    click('search')
    if loc('#search').is_visible() or loc('.grid a:visible').count() != 4:
        errors.append('Search did not reset')
    for book in books:
        loc(f'.grid a[href="#journey/{book["id"]}"]').click()
        click('remove')
    expect(loc('#empty')).to_be_visible()
    click('import')
    loc('#upload input').set_input_files({'name': 'Chapters.md', 'mimeType': 'text/markdown', 'buffer': b'# Chapter\nText\n' * 3001})
    loc('#upload button').click()
    expect(loc('dialog [role=alert]')).to_contain_text('3,000 lessons')
    loc('#upload input').set_input_files({'name': 'Chapters.md', 'mimeType': 'text/markdown', 'buffer': b'# Chapter\nText\n' * 15})
    expect(loc('dialog [role=alert]')).to_have_count(0)
    loc('#upload button').click()
    expect(loc('.node')).to_have_count(15)
    loc('.node').first.click()
    click('continue')
    expect(loc('.reward')).to_be_visible()
    click('close')
    loc('.back').click()
    loc('.summary a').click()
    expect(loc('.bottom')).to_contain_text('2 of 15 lessons')
    loc('.back').click()
    click('remove')
    expect(loc('.grid a')).to_have_count(3)
    page.unroute_all(behavior='wait')
    browser.close()
    assert not errors, errors
    print('Shelf, switch, reload, reading and deletion passed')


if __name__ == '__main__':
    with sync_playwright() as p:
        run(p.chromium.launch(channel='msedge' if sys.platform=='win32' else None), Path(sys.argv[1] if len(sys.argv)>1 else 'dist'))
