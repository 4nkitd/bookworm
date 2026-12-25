import { expect, mock, test } from 'bun:test';
import { learning } from '../learning.js';

const quiz = { question: 'Two plus two?', expected: '4', answer: 'four' };

function audio(lang = 'en', size = 3, type = 'audio/ogg') {
  const form = new FormData();
  form.set('lang', lang);
  form.set('file', new File([new Uint8Array(size)], type === 'audio/ogg' ? 'private.ogg' : 'private.txt', { type }));
  form.set('model', 'override');
  return form;
}

async function call(route, data, result, status = 200) {
  const env = {};
  const account = { id: 'reader' };
  const sarvam = mock(async () => result);
  const request = new Request(`https://bookworm.test/api/${route}`, {
    method: 'POST',
    body: data instanceof FormData ? data : JSON.stringify(data),
    headers: data instanceof FormData ? {} : { 'Content-Type': 'application/json' }
  });
  const response = await learning(request, env, account, sarvam);
  expect(response.status).toBe(status);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(sarvam).toHaveBeenCalledTimes(status < 400 || status === 502 ? 1 : 0);
  if (sarvam.mock.calls.length) {
    const [sentEnv, sentAccount, path, payload] = sarvam.mock.calls[0];
    expect(sentEnv).toBe(env);
    expect(sentAccount).toBe(account);
    return { path, payload, body: await response.json() };
  }
}

test('explain keeps the passage separate from the Hindi instructions', async () => {
  const input = { text: 'The sun rises.', lang: 'hi' };
  const { path, payload, body } = await call('explain', input, {
    choices: [{ finish_reason: 'stop', message: { content: ' सूर्योदय ' } }]
  });
  expect(path).toBe('v2/chat/completions');
  expect(payload.model).toBe('sarvam-105b');
  expect(payload.messages[0].content).toContain('Hindi');
  expect(payload.messages[1]).toEqual({ role: 'user', content: input.text });
  expect(body).toEqual({ text: 'सूर्योदय' });
});

test('direct translation sends explicit Sanskrit and English codes', async () => {
  const { path, payload, body } = await call('direct-translate', { text: 'जलम्', from: 'sa', lang: 'en' }, { translated_text: 'Water' });
  expect(path).toBe('translate');
  expect(payload).toEqual({ model: 'sarvam-translate:v1', input: 'जलम्', source_language_code: 'sa-IN', target_language_code: 'en-IN' });
  expect(body).toEqual({ text: 'Water' });
});

test('Prism grades both choices and returns decision confidence', async () => {
  for (const choice of ['correct', 'incorrect']) {
    const { path, payload, body } = await call('assess', quiz, { answers: { grade: { type: 'choice', choice, confidence: 0.78 } } });
    expect(path).toBe('v2/systemone');
    expect(payload.model).toBe('sarvam-prism');
    expect(payload.state).toEqual(quiz);
    expect(payload.questions.grade.type).toBe('choice');
    expect(Object.keys(payload.questions.grade.criteria)).toEqual(['correct', 'incorrect']);
    expect(body).toEqual({ correct: choice === 'correct', confidence: 0.78 });
  }
});

test('Saaras receives bounded audio and fixed transcription fields', async () => {
  const { path, payload, body } = await call('transcribe', audio('hi', 4194304), { transcript: 'नमस्ते' });
  expect(path).toBe('speech-to-text');
  expect(payload.get('file').size).toBe(4194304);
  expect(payload.get('file').type).toBe('audio/ogg');
  expect(payload.get('model')).toBe('saaras:v4');
  expect(payload.get('language_code')).toBe('hi-IN');
  expect(payload.get('mode')).toBe('transcribe');
  expect(body).toEqual({ text: 'नमस्ते' });
});

test('Dictate returns finished personal notes', async () => {
  const { path, payload, body } = await call('dictate', audio(), { transcript: 'um read', text: 'Read.' });
  expect(path).toBe('v2/dictate');
  expect(payload.get('model')).toBe('dictate-v1-2026-11-05');
  expect(payload.get('language_code')).toBe('en-IN');
  expect(JSON.parse(payload.get('style')).rules).toContain('personal notes');
  expect(body).toEqual({ text: 'Read.' });
});

test('invalid inputs and oversized bodies never reach Sarvam', async () => {
  await call('assess', { ...quiz, answer: ' ' }, null, 400);
  await call('explain', { lang: 'constructor', text: 'hello' }, null, 400);
  await call('explain', { lang: 'en', text: 'a'.repeat(65536) }, null, 413);
  await call('direct-translate', { from: 'hr', lang: 'hi', text: 'a' }, null, 400);
  await call('direct-translate', { from: 'en', lang: 'hi', text: 'a'.repeat(2001) }, null, 413);
  await call('dictate', {}, null, 415);
  await call('dictate', audio('sa'), null, 400);
  await call('transcribe', audio('hi', 0), null, 400);
  await call('transcribe', audio('en', 3, 'text/plain'), null, 415);
  await call('dictate', audio('en', 4194305), null, 413);
  await call('transcribe', audio('hi', 4259840), null, 413);
});

test('invalid and incomplete upstream results fail closed', async () => {
  await call('assess', quiz, { answers: { grade: { choice: 'incorrect', confidence: 1.5 } } }, 502);
  await call('explain', { text: 'hi', lang: 'en' }, { choices: [{ message: { content: 'part' }, finish_reason: 'length' }] }, 502);
  await call('transcribe', audio(), { transcript: ' ' }, 502);
});
