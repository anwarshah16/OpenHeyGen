import { expect, it } from 'vitest';
import { openaiCompatible as ai } from '../src/adapters/openai-compatible.ts';
import { bytes, context, failure, json, server, useFastClock } from './helpers.ts';

useFastClock();
const API = 'https://api.openai.com/v1'; const KEY = 'SECRET-oa'; const OTHER = { apiKey: KEY, baseUrl: 'https://voices.example/v1' };
const answer = (content: unknown, extra = {}, finish_reason = 'stop') => json({ choices: [{ finish_reason, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content), refusal: null, ...extra } }] });
const setup = (reply: Response | Error, creds: Record<string, string> = { apiKey: KEY }) => { const s = server({ 'POST ': reply, 'GET ': reply }); return { ...s, ...context(s.fetch, creds) }; };

it('writes scenes from strict JSON', async () => {
  const t = setup(answer({ scenes: [' One. ', 'Two.'] }));
  expect(await ai.script!.write({ instruction: 'About tea', language: 'French', targetSeconds: 20 }, t.ctx)).toEqual({ scenes: ['One.', 'Two.'] });
  const c = t.calls[0]!;
  expect(c.url).toBe(`${API}/chat/completions`); expect(c.headers.get('authorization')).toBe(`Bearer ${KEY}`);
  expect(c.body).toMatchObject({ model: 'gpt-6-luna', response_format: { type: 'json_schema', json_schema: { strict: true, schema: { additionalProperties: false, required: ['scenes'] } } } });
  expect(JSON.stringify(c.body)).toMatch(/French.*50 words/);
});
it.each([['prose', 'Sure! Here you go'], ['wrong key', { scene: ['a'] }], ['empty list', { scenes: [] }], ['blank scene', { scenes: ['a', ' '] }], ['wrong type', { scenes: ['a', 3] }]])('refuses %s', async (_n, content) => {
  expect((await failure(ai.script!.write({ instruction: 'x' }, setup(answer(content)).ctx))).code).toBe('unknown');
});
it('translates in order and keeps blank scenes', async () => {
  const t = setup(answer({ texts: ['Salut', 'Au revoir'] }));
  expect(await ai.translate!.translate({ texts: ['Hi', '', 'Bye'], targetLanguage: 'French' }, t.ctx)).toEqual({ texts: ['Salut', '', 'Au revoir'] });
  expect(JSON.parse((t.calls[0]!.body as { messages: { content: string }[] }).messages[1]!.content)).toEqual(['Hi', 'Bye']);
  expect((await failure(ai.translate!.translate({ texts: ['a', 'b', 'c'], targetLanguage: 'French' }, t.ctx))).code).toBe('unknown');
  const none = setup(answer({}));
  expect(await ai.translate!.translate({ texts: ['', ' '], targetLanguage: 'French' }, none.ctx)).toEqual({ texts: ['', ' '] }); expect(none.calls).toEqual([]);
});
it('reports a refusal and a cut-off answer', async () => {
  expect((await failure(ai.script!.write({ instruction: 'x' }, setup(answer(null, { refusal: 'No' })).ctx))).code).toBe('rejected');
  expect((await failure(ai.script!.write({ instruction: 'x' }, setup(answer('{"scenes":["a', {}, 'length')).ctx))).message).toMatch(/cut off/);
});
it('speaks, using another server without a key', async () => {
  const t = setup(bytes('application/octet-stream'), { apiKey: '', baseUrl: 'http://localhost:8880/v1/', speechModel: 'kokoro', voices: 'bella, adam,, bella' });
  const { audio, words } = await ai.voice!.speak({ text: 'Hi', voiceId: 'bella', speed: 1.5 }, t.ctx);
  expect(audio.type).toBe('audio/mpeg'); expect(words).toBeUndefined();
  expect(t.calls[0]!.url).toBe('http://localhost:8880/v1/audio/speech'); expect(t.calls[0]!.headers.has('authorization')).toBe(false);
  expect(t.calls[0]!.body).toEqual({ model: 'kokoro', voice: 'bella', input: 'Hi', response_format: 'mp3', speed: 1.5 });
  expect((await ai.voice!.listVoices(t.ctx)).map((v) => v.id)).toEqual(['bella', 'adam']);
});
it('does not accept JSON as audio', async () => { expect((await failure(ai.voice!.speak({ text: 'Hi', voiceId: 'v', speed: 1 }, setup(json({ ok: 1 }), OTHER).ctx))).code).toBe('unknown'); });
it.each([
  [401, 'invalid_api_key', 'auth'], [429, 'rate_limit_exceeded', 'rate-limit'], [429, 'insufficient_quota', 'balance'], [404, 'model_not_found', 'invalid-input'], [422, 'x', 'rejected'], [503, 'x', 'unknown'],
] as const)('maps %i %s to %s', async (status, code, want) => {
  const e = await failure(ai.voice!.speak({ text: 'Hi', voiceId: 'v', speed: 1 }, setup(json({ error: { message: `Incorrect API key ${KEY}`, code } }, status, { 'Retry-After': '20' }), OTHER).ctx));
  expect(e.code).toBe(want); expect(e.message).not.toContain(KEY); if (want === 'rate-limit') expect(e.retryAfterSec).toBe(20);
});
it('rejects a bad address and stops when cancelled', async () => {
  for (const baseUrl of ['ftp://x.test', 'nope', 'https://me:pw@x.test/v1']) {
    const t = setup(json({}), { baseUrl }); const e = await failure(ai.script!.write({ instruction: 'x' }, t.ctx));
    expect(e.code).toBe('invalid-input'); expect(e.message).not.toContain('pw@'); expect(t.calls).toEqual([]);
  }
  const t = setup(answer({ scenes: ['a'] })); t.stop.abort();
  expect((await failure(ai.script!.write({ instruction: 'x' }, t.ctx))).code).toBe('cancelled');
});
it('check points out models the server does not have', async () => {
  expect(await ai.check(setup(json({ data: [{ id: 'gpt-6-luna' }] }), OTHER).ctx)).toMatchObject({ ok: true, message: expect.stringContaining('gpt-4o-mini-tts') as string });
});
it.each(['', API, `${API}/`, 'https://API.openai.com/v1', 'https://eu.api.openai.com/v1'])('offers no voices from OpenAI itself: "%s"', async (baseUrl) => {
  const t = setup(bytes('audio/mpeg'), { apiKey: KEY, baseUrl });
  for (const run of [() => ai.voice!.listVoices(t.ctx), () => ai.voice!.speak({ text: 'Hi', voiceId: 'marin', speed: 1 }, t.ctx)]) {
    const e = await failure(run()); expect(e.code).toBe('unsupported'); expect(e.message).toMatch(/January 6, 2027.*another server/);
  }
  expect(t.calls).toEqual([]);
});
it.each(['http://localhost:8880/v1', 'https://api.openai.com.example/v1', 'https://notapi.openai.com/v1'])('keeps voices from %s', async (baseUrl) => {
  expect((await ai.voice!.listVoices(setup(json({}), { baseUrl }).ctx)).length).toBeGreaterThan(0);
});
it('check on OpenAI asks only for the writing model and says voices need another source', async () => {
  const ok = await ai.check(setup(json({ data: [{ id: 'gpt-6-luna' }] })).ctx);
  expect(ok).toMatchObject({ ok: true, message: expect.stringMatching(/^Connected\. .*For voices, use another server/) as string }); expect(ok.message).not.toContain('gpt-4o-mini-tts');
  expect((await ai.check(setup(json({ data: [{ id: 'other' }] })).ctx)).message).toMatch(/does not list gpt-6-luna\./);
});
