import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { Miniflare, Response } from 'miniflare';
import { voices } from './voices.js';

const bundle = await build({ entryPoints: ['worker.js'], bundle: true, format: 'esm', write: false });
const worker = { modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2025-09-01', d1Databases: ['DB'] };

test('public assets and signed-in library', async t => {
  const { assets } = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
  assert.equal(assets.run_worker_first, true);
  const mf = new Miniflare({
    ...worker,
    assets: { directory: 'public', binding: assets.binding, routerConfig: {
      has_user_worker: true, invoke_user_worker_ahead_of_assets: assets.run_worker_first
    } }
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  await db.exec(readFileSync('schema.sql', 'utf8').replace(/\s+/g, ' ').replaceAll(';', ';\n'));
  for (const path of ['manifest.webmanifest', 'worm.svg', 'share.png', 'privacy', 'robots.txt', 'sitemap.xml', 'push.js']) {
    const response = await mf.dispatchFetch(`https://local/${path}`);
    assert.equal(response.status, 200, path);
    assert.ok((await response.arrayBuffer()).byteLength);
  }
  async function library(cookie) {
    for (const path of ['books.json', 'sources.txt', 'intro/welcome-en.mp3', 'gita/01-01.mp3']) {
      const response = await mf.dispatchFetch(`https://local/${path}`, { headers: cookie ? { cookie } : {} });
      assert.equal(response.status, cookie ? 200 : 401, path);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      if (cookie) assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync(`public/${path}`));
      else assert.deepEqual(await response.json(), { error: 'Sign in required' });
    }
  }
  await library(null);
  const registration = await mf.dispatchFetch('https://local/api/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'reader@example.com', password: 'password' })
  });
  assert.equal(registration.status, 200);
  await library(registration.headers.get('set-cookie').split(';')[0]);
});

test('private Worker APIs', async t => {
  const calls = [];
  const mf = new Miniflare({
    ...worker, r2Buckets: ['PRIVATE'], bindings: { SARVAM_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64') },
    async outboundService(request) {
      if (request.headers.get('Content-Type')?.startsWith('multipart/form-data')) {
        const form = await request.formData();
        assert.equal(form.get('file').size, 3);
        assert.equal(request.headers.get('api-subscription-key'), 'key-a');
        return Response.json({ transcript: 'Spoken response', text: 'Reflection' });
      }
      const data = await request.json();
      calls.push({ url: request.url, key: request.headers.get('api-subscription-key'), data });
      if (data.text === 'denied') return new Response('secret error details', { status: 403 });
      if (data.speaker) return Response.json({ audios: [btoa('ID3a'), btoa('udio')] });
      return Response.json({ choices: [{ message: { content: 'namaste' }, finish_reason: 'stop' }] });
    }
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const bucket = await mf.getR2Bucket('PRIVATE');
  for (const file of ['schema.sql', 'reminders.sql','leaderboard.sql']) {
    await db.exec(readFileSync(file, 'utf8').replace(/\s+/g, ' ').replaceAll(';', ';\n'));
  }
  async function api(cookie, method, path, data, status = 200) {
    const headers = cookie ? { cookie } : {};
    let body;
    if (data instanceof FormData) {
      const request = new Request('https://local/', { method, body: data });
      headers['content-type'] = request.headers.get('content-type');
      body = await request.arrayBuffer();
    } else if (data) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(data);
    }
    const response = await mf.dispatchFetch(`https://local/api/${path}`, { method, headers, body });
    if (response.status !== status) assert.fail(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response;
  }
  async function signIn(email, route = 'register') {
    const response = await api(null, 'POST', route, { email, password: 'password' });
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const profile = await response.json();
    const { expiresAt } = profile;
    assert.ok(Number.isInteger(expiresAt) && expiresAt > Date.now()/1000 && expiresAt <= Date.now()/1000 + 30*86400);
    assert.deepEqual(profile, { email, state: null, hasKey: false, expiresAt });
    assert.deepEqual(await (await api(cookie, 'GET', 'me')).json(), profile);
    return cookie;
  }
  for (const path of ['me', 'leaderboard']) {
    const response = await api(null, 'GET', path, null, 401);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  for (const path of ['speech', 'translate', 'books', 'reminders','assess','explain','transcribe','dictate','direct-translate']) await api(null, 'POST', path, {}, 401);
  const first = await signIn('a@example.com');
  await api(first, 'POST', 'logout');
  const a = await signIn('a@example.com', 'login');
  const b = await signIn('b@example.com');
  assert.equal((await (await api(a,'PUT','state',{state:{lang:'hi'},revision:0})).json()).revision,1);
  await api(a,'PUT','state',{state:{lang:'en'},revision:0},409);
  assert.deepEqual((await (await api(a,'GET','me')).json()).state,{lang:'hi',_revision:1});
  await api(a,'PUT','state',{state:{lang:'en'},revision:1,email:'b@example.com'},409);
  await api(a,'PUT','state',{state:{lang:'en'},revision:1,email:'a@example.com'});
  await api(b,'PUT','state',{state:{theme:'night'}});
  await api(b,'PUT','state',{state:{theme:'day'}});
  assert.deepEqual((await (await api(b,'GET','me')).json()).state,{theme:'day',_revision:2});
  assert.equal((await (await api(a, 'GET', 'reminders')).json()).enabled, false);
  const speech = { text: 'नमस्ते', lang: 'hi', voice: 'simran_hi_narration' };
  await api(a, 'POST', 'speech', speech, 400);
  await api(a, 'PUT', 'key', { key: 'key-a' });
  await api(b, 'PUT', 'key', { key: 'key-b' });
  assert.ok(!(await db.prepare('SELECT sarvam_key FROM accounts WHERE id=1').first()).sarvam_key.includes('key-a'));
  await api(a, 'POST', 'speech', { ...speech, lang: 'en' }, 400);
  await api(a, 'POST', 'translate', { text: 'test', lang: 'fr' }, 400);
  assert.equal(calls.length, 0);
  for (const cookie of [a, a, b]) {
    const response = await api(cookie, 'POST', 'speech', speech);
    assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    assert.equal(await response.text(), 'ID3audio');
  }
  assert.deepEqual(calls.map(call => call.key), ['key-a', 'key-b']);
  assert.equal(calls[0].url, 'https://api.sarvam.ai/text-to-speech');
  assert.deepEqual(calls[0].data, { speaker: speech.voice, text: speech.text, language_code: 'hi-IN', model: 'bulbul:v4-flash', output_audio_codec: 'mp3' });
  await api(a, 'POST', 'speech', { ...speech, voice: voices.hi[1].id });
  await api(a, 'POST', 'speech', { ...speech, text: 'hello' });
  assert.equal(calls.length, 4);
  const denied = await api(a, 'POST', 'speech', { ...speech, text: 'denied' }, 403);
  assert.doesNotMatch(await denied.text(), /secret/);
  const translation = await api(a, 'POST', 'translate', { text: speech.text, lang: 'hr' });
  assert.deepEqual(await translation.json(), { text: 'namaste' });
  assert.equal(calls.at(-1).url, 'https://api.sarvam.ai/v2/chat/completions');
  assert.equal(calls.at(-1).data.model, 'deepseekv4.1-flash-1214');
  assert.match(calls.at(-1).data.messages[0].content, /Haryanvi in Devanagari/);
  const previous = calls.length;
  await api(a, 'POST', 'translate', { text: speech.text, lang: 'hr' });
  assert.equal(calls.length, previous);
  const recording=new FormData();
  recording.set('file',new Blob(['abc'],{type:'audio/webm'}),'note.webm');
  recording.set('lang','hi');
  assert.deepEqual(await (await api(a,'POST','dictate',recording)).json(),{text:'Reflection'});
  assert.deepEqual(await (await api(a,'POST','transcribe',recording)).json(),{text:'Spoken response'});
  await api(a, 'PUT', 'key', { key: '' });
  await api(a, 'POST', 'speech', speech, 400);

  const lesson = { title: 'One', reference: '1', en: 'hello' };
  const book = { title: 'Book', subtitle: '', lessons: [lesson] };
  function upload(lessons, file = 'original') {
    const form = new FormData();
    form.set('file', new Blob([file]), 'book.txt');
    form.set('book', JSON.stringify({ ...book, lessons }));
    return form;
  }
  await api(a, 'POST', 'books', upload([{ ...lesson, hi: 'नमस्ते' }]), 400);
  await api(a, 'POST', 'books', upload([{ ...lesson, en: 'x'.repeat(2501) }]), 413);
  const full = Array(200).fill({ ...lesson, en: 'क'.repeat(2500) });
  await api(a, 'POST', 'books', upload([...full, lesson]), 413);
  await api(a, 'POST', 'books', upload([lesson], new Uint8Array(10 * 1024 * 1024 + 1)), 413);
  const { book: saved } = await (await api(a, 'POST', 'books', upload(book.lessons))).json();
  assert.ok(saved.id);
  assert.deepEqual(saved, { ...book, id: saved.id });
  assert.equal(await (await bucket.get(`books/1/${saved.id}/original`)).text(), 'original');
  assert.deepEqual(await (await api(a, 'GET', 'books')).json(), { books: [{...saved,lessons:[{title:'One',reference:'1'}]}] });
  assert.deepEqual(await (await api(a, 'GET', `books/${saved.id}`)).json(),saved);
  await api(b,'GET',`books/${saved.id}`,null,404);
  assert.deepEqual(await (await api(b, 'GET', 'books')).json(), { books: [] });
  await api(b, 'DELETE', `books/${saved.id}`, null, 404);
  const max = await api(a, 'POST', 'books', upload(full, new Uint8Array(10 * 1024 * 1024)));
  const { book: large } = await max.json();
  const { books } = await (await api(a, 'GET', 'books')).json();
  assert.deepEqual(books.map(book => book.id), [saved.id, large.id]);
  assert.equal(books[1].lessons.length, full.length);
  assert.equal(books[1].lessons[0].en,undefined);
  assert.deepEqual((await (await api(a,'GET',`books/${large.id}`)).json()).lessons,full);
  await api(a, 'DELETE', `books/${large.id}`);
  await api(a, 'DELETE', `books/${saved.id}`);
  assert.equal((await bucket.list({ prefix: 'books/' })).objects.length, 0);
  assert.deepEqual(await (await api(a, 'GET', 'books')).json(), { books: [] });
  assert.equal(calls.length, 6);
  const board=async (cookie,by='minutes')=>(await api(cookie,'GET','leaderboard?by='+by)).json();
  assert.deepEqual(await board(a),{rows:[],mine:null});
  await api(a,'PUT','leaderboard',{name:'पाठक एक'});
  await api(b,'PUT','leaderboard',{name:'Reader B'});
  await api(a,'PUT','state',{state:{readingSeconds:120,done:['gita:0']}});
  await api(a,'PUT','state',{state:{readingSeconds:120,done:['gita:0']},revision:3});
  await api(b,'PUT','state',{state:{readingSeconds:60,chapters:Array.from({length:18},(_,i)=>i+1)},revision:2});
  assert.equal((await board(a)).mine.rank,1);
  assert.equal((await board(b,'books')).mine.rank,1);
  assert.deepEqual((await board(b)).rows[0],{name:'पाठक एक',minutes:2,books:0,me:false,rank:1});
  await api(a,'PUT','leaderboard',{name:'reader b'},409);
  await api(a,'PUT','leaderboard',{name:'Page turner'});
  assert.equal((await board(a)).mine.name,'Page turner');
  await api(a,'DELETE','leaderboard');
  await api(b,'DELETE','leaderboard');
  assert.deepEqual(await board(a),{rows:[],mine:null});
});
