import { expect, it } from 'vitest';
import { localRunner as local } from '../src/adapters/local-runner.ts';
import { advance, blob, bytes, context, failure, json, server, settle, useFastClock } from './helpers.ts';

useFastClock();
const API = 'http://127.0.0.1:7717/v1'; const TOKEN = 'SECRET-lr';
const caps = (over = {}) => json({ voice: { available: true, maxChars: 400 }, talkingPhoto: { available: true, minSeconds: 2, maxSeconds: 12 }, ...over });
const routes = () => ({
  [`GET ${API}/health`]: json({ ok: true, version: '0.1.0' }), [`GET ${API}/capabilities`]: caps(),
  [`GET ${API}/voices`]: json({ voices: [{ id: 'amy', name: 'Amy', language: 'en', age: 'young', style: 'calm', use: 7 }, { name: 'no id' }] }),
  [`POST ${API}/voice`]: bytes('audio/wav'),
  [`POST ${API}/talking-photo`]: json({ id: 'j1' }, 202),
  [`GET ${API}/jobs/j1`]: (_: unknown, n: number) => json({ status: ['queued', 'running'][n - 1] ?? 'done' }),
  [`GET ${API}/jobs/j1/result`]: bytes('video/mp4', 30),
  [`DELETE ${API}/jobs/j1`]: json({ ok: true }),
});
const setup = (over: Record<string, unknown> = {}) => { const s = server({ ...routes(), ...over } as Parameters<typeof server>[0]); return { ...s, ...context(s.fetch, { token: TOKEN }) }; };
const photo = { photo: blob('image/png'), audio: blob('audio/webm;codecs=opus'), durationSec: 5, resolution: '480p' as const, motionPrompt: 'smiles' };

it('reports what is ready', async () => {
  expect(await local.check(setup().ctx)).toEqual({ ok: true, message: 'Connected to version 0.1.0. Voice: ready. Talking photo: ready.' });
  expect((await local.check(setup({ [`GET ${API}/capabilities`]: caps({ talkingPhoto: { available: false } }) }).ctx)).message).toMatch(/Talking photo: not set up/);
  expect((await local.check(setup({ [`GET ${API}/capabilities`]: caps({ voice: { available: true, maxChars: 400, notice: 'Amy: not for commercial use.' } }) }).ctx)).message).toMatch(/not for commercial use/);
});
it('takes its limits from the runner', async () => {
  await local.prepare!(setup().ctx);
  expect([local.voice!.maxChars, local.talkingPhoto!.minSeconds, local.talkingPhoto!.maxSeconds]).toEqual([400, 2, 12]);
});
it('lists voices and speaks', async () => {
  const t = setup();
  expect(await local.voice!.listVoices(t.ctx)).toEqual([{ id: 'amy', name: 'Amy', language: 'en', age: 'young', style: 'calm' }]);
  expect((await local.voice!.speak({ text: 'Hi', voiceId: 'amy', speed: 1.2 }, t.ctx)).audio.type).toBe('audio/wav');
  expect(t.to(`POST ${API}/voice`)[0]!.body).toEqual({ text: 'Hi', voiceId: 'amy', speed: 1.2 });
  for (const c of t.calls) expect(c.headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
});
it('makes a talking photo', async () => {
  const t = setup(); expect((await settle(local.talkingPhoto!.animate(photo, t.ctx))).video.size).toBe(30);
  const call = t.to(`POST ${API}/talking-photo`)[0]!; const form = call.body as FormData;
  expect([form.get('resolution'), form.get('prompt'), (form.get('photo') as File).name, (form.get('audio') as File).name]).toEqual(['480p', 'smiles', 'photo.png', 'audio.webm']);
  expect(call.headers.has('content-type')).toBe(false); // the browser must add the multipart boundary
  expect(t.progress.map((p) => p.phase)).toEqual(['uploading', 'queued', 'queued', 'running', 'downloading']);
});
it('says when a feature is not installed or a part is too long', async () => {
  const none = setup({ [`GET ${API}/capabilities`]: caps({ voice: { available: false }, talkingPhoto: { available: false } }) });
  expect((await failure(local.talkingPhoto!.animate(photo, none.ctx))).code).toBe('unsupported');
  expect((await failure(local.voice!.listVoices(none.ctx))).code).toBe('unsupported');
  const long = setup(); expect((await failure(local.talkingPhoto!.animate({ ...photo, durationSec: 13 }, long.ctx))).code).toBe('invalid-input');
  expect(long.to('POST')).toEqual([]);
});
it.each([[401, 'auth'], [400, 'invalid-input'], [422, 'rejected'], [429, 'rate-limit'], [500, 'unknown']] as const)('maps %i to %s', async (status, code) => {
  const e = await failure(local.talkingPhoto!.animate(photo, setup({ [`POST ${API}/talking-photo`]: json({ error: { code: 'x', message: `why ${TOKEN}` } }, status, { 'Retry-After': '9' }) }).ctx));
  expect(e.code).toBe(code); expect(e.message).not.toContain(TOKEN); if (status === 400) expect(e.message).toContain('why');
});
it('explains a failed job', async () => {
  expect((await failure(local.talkingPhoto!.animate(photo, setup({ [`GET ${API}/jobs/j1`]: json({ status: 'failed', error: { code: 'x', message: 'Out of memory' } }) }).ctx))).message).toMatch(/Out of memory/);
});
it('cancels the job on the runner', async () => {
  const t = setup({ [`GET ${API}/jobs/j1`]: json({ status: 'running' }) }); const run = local.talkingPhoto!.animate(photo, t.ctx); run.catch(() => {});
  await advance(6000); t.stop.abort();
  expect((await failure(run)).code).toBe('cancelled'); await advance(500);
  expect(t.to(`DELETE ${API}/jobs/j1`)).toHaveLength(1);
});
it('keeps limits separate per runner address', async () => {
  const other = 'http://127.0.0.1:8828';
  const s1 = setup({ [`GET ${API}/capabilities`]: caps({ voice: { available: true, maxChars: 200 }, talkingPhoto: { available: true, minSeconds: 1, maxSeconds: 8 } }) });
  const s2 = server({ [`GET ${other}/v1/capabilities`]: caps({ voice: { available: true, maxChars: 900 }, talkingPhoto: { available: true, minSeconds: 2, maxSeconds: 20 } }) });
  const c2 = context(s2.fetch, { token: TOKEN, url: other }).ctx;
  await local.prepare!(s1.ctx);
  await local.prepare!(c2);
  expect([local.voice!.maxChars, local.talkingPhoto!.maxSeconds]).toEqual([900, 20]);
  expect((await failure(local.talkingPhoto!.animate({ ...photo, durationSec: 10 }, s1.ctx))).code).toBe('invalid-input');
});
it('clears a stale resume ticket when the finished result is gone', async () => {
  let cleared = false;
  const s = server({
    [`GET ${API}/capabilities`]: caps(),
    [`GET ${API}/jobs/j1`]: json({ status: 'done' }),
    [`GET ${API}/jobs/j1/result`]: json({ error: { code: 'not-found', message: 'gone' } }, 404),
  });
  const ctx = { ...context(s.fetch, { token: TOKEN }).ctx, job: { resume: 'j1', sending: async () => {}, accepted: async () => {}, over: async () => { cleared = true; } } };
  await failure(local.talkingPhoto!.animate(photo, ctx));
  expect(cleared).toBe(true);
});
