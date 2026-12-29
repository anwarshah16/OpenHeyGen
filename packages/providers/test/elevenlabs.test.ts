import { expect, it } from 'vitest';
import { elevenlabs, toWords } from '../src/adapters/elevenlabs.ts';
import { context, failure, json, server, useFastClock } from './helpers.ts';

useFastClock();
const API = 'https://api.elevenlabs.io'; const KEY = 'SECRET-el';
const timing = (s: string) => ({ characters: [...s], character_start_times_seconds: [...s].map((_, i) => i / 10), character_end_times_seconds: [...s].map((_, i) => (i + 1) / 10) });
const spoken = json({ audio_base64: btoa('ID3-audio'), alignment: timing('Hi, you'), normalized_alignment: null });
const say = (reply: Response | Error, req = {}, creds = {}) => {
  const s = server({ [`POST ${API}/v1/text-to-speech/`]: reply }); const c = context(s.fetch, { apiKey: KEY, ...creds });
  return { ...s, ...c, run: elevenlabs.voice!.speak({ text: 'Hi, you', voiceId: 'v/1', speed: 1, ...req }, c.ctx) };
};

it('returns audio and word times', async () => {
  const t = say(spoken); const r = await t.run;
  expect(await r.audio.text()).toBe('ID3-audio'); expect(r.audio.type).toBe('audio/mpeg');
  expect(r.words).toEqual([{ text: 'Hi,', start: 0, end: 0.3 }, { text: 'you', start: 0.4, end: 0.7 }]);
  expect(t.calls[0]!.url).toBe(`${API}/v1/text-to-speech/v%2F1/with-timestamps?output_format=mp3_44100_128`);
  expect(t.calls[0]!.headers.get('xi-api-key')).toBe(KEY);
  expect(t.calls[0]!.body).toEqual({ text: 'Hi, you', model_id: 'eleven_multilingual_v2' });
});
it('sends speed and language only where the model takes them', async () => {
  const t = say(spoken, { speed: 1.1, language: 'fr-FR' }, { model: 'eleven_flash_v2_5' }); await t.run;
  expect(t.calls[0]!.body).toMatchObject({ voice_settings: { speed: 1.1 }, language_code: 'fr' });
  for (const [req, creds] of [[{ speed: 2 }, {}], [{ speed: 1.1 }, { model: 'eleven_v4' }], [{ text: 'x'.repeat(5001) }, {}], [{ text: ' ' }, {}]]) {
    const bad = say(spoken, req, creds); expect((await failure(bad.run)).code).toBe('invalid-input'); expect(bad.calls).toEqual([]);
  }
});
it('scopes speaker controls to multilingual v2 and checks them before submission', async () => {
  const tuning = { stability:.6, similarityBoost:.9, style:.25, useSpeakerBoost:false };
  const tuned = say(spoken, { tuning, speed:.95 });
  await tuned.run;
  expect(tuned.calls[0]!.body).toMatchObject({
    voice_settings: { stability:.6, similarity_boost:.9, style:.25, use_speaker_boost:false, speed:.95 },
  });
  const alternate = { model: 'eleven_v3' };
  expect(elevenlabs.voice!.tuning?.(alternate)).toBeUndefined();
  for (const [req, creds] of [[{ tuning }, alternate], [{ tuning:{...tuning, style:1.2} }, {}]]) {
    const invalid = say(spoken, req, creds);
    expect((await failure(invalid.run)).code).toBe('invalid-input');
    expect(invalid.calls).toEqual([]);
  }
});
it('handles missing or uneven timing', () => {
  expect(toWords(null)).toBeUndefined();
  expect(toWords({ ...timing('abc'), character_end_times_seconds: [1] })).toBeUndefined();
  expect(toWords(timing('  a\n b '))?.map((w) => w.text)).toEqual(['a', 'b']);
});
it('splits text written without spaces into words, keeping their times', () => {
  const words = toWords(timing('今天天气很好。我们走吧'))!;
  expect(words.length).toBeGreaterThan(3);
  expect(words.map((w) => w.text).join('')).toBe('今天天气很好。我们走吧');
  expect(words.every((w) => !w.text.startsWith('。'))).toBe(true);
  let at = 0;
  for (const w of words) {
    expect(w.start).toBe(at / 10); at += w.text.length; expect(w.end).toBe(at / 10);
  }
});
it('keeps times in place after characters that take two UTF-16 units', () => {
  expect(toWords(timing('𠮷野 ok, then'))?.at(-1)).toEqual({ text: 'then', start: 0.7, end: 1.1 });
  expect(toWords(timing('𠮷。ok'))?.at(-1)).toEqual({ text: 'ok', start: 0.2, end: 0.4 });
});
it.each([
  [401, 'invalid_api_key', 'auth'], [401, 'missing_permissions', 'auth'], [402, 'insufficient_credits', 'balance'], [401, 'quota_exceeded', 'balance'],
  [404, 'voice_not_found', 'invalid-input'], [422, 'x', 'rejected'], [429, 'rate_limit_exceeded', 'rate-limit'],
] as const)('maps %i %s to %s', async (status, code, want) => {
  const e = await failure(say(json({ detail: { code, status: code, message: `Oops ${KEY}` } }, status, { 'Retry-After': '3' })).run);
  expect(e.code).toBe(want); expect(e.message).not.toContain(KEY);
});
it('stops when cancelled', async () => {
  const t = say(new DOMException('Aborted', 'AbortError')); t.stop.abort();
  expect((await failure(t.run)).code).toBe('cancelled');
});
it('rejects a reply with no audio', async () => { expect((await failure(say(json({ alignment: null })).run)).code).toBe('unknown'); });
it('lists every page of voices', async () => {
  const s = server({ [`GET ${API}/v2/voices`]: (c) => c.url.includes('next_page_token=p%2B2')
    ? json({ voices: [{ voice_id: 'b', name: 'Bo', verified_languages: [{ language: 'de' }] }], has_more: false, next_page_token: null })
    : json({ voices: [{ voice_id: 'a', name: 'Al', labels: { language: 'en', gender: 'male', accent: 'irish', age: 'middle_aged', descriptive: 'calm', use_case: 'narrative_story' }, preview_url: 'https://x.test/a.mp3' }], has_more: true, next_page_token: 'p+2' }) });
  const voices = await elevenlabs.voice!.listVoices(context(s.fetch, { apiKey: KEY }).ctx);
  expect([voices[1]!.age, voices[1]!.style, voices[1]!.use]).toEqual([undefined, undefined, undefined]);
  expect(voices).toMatchObject([{ id: 'a', name: 'Al', language: 'en', gender: 'male', description: 'irish', previewUrl: 'https://x.test/a.mp3', age: 'middle_aged', style: 'calm', use: 'narrative_story' }, { id: 'b', language: 'de' }]);
});
it('distinguishes owned voices from saved shared voices and named accents', async () => {
  const s = server({ [`GET ${API}/v2/voices`]: json({ voices: [
    { voice_id: 'a', category: 'professional', is_owner: false, is_bookmarked: true, labels: { accent: 'Welsh' } },
    { voice_id: 'b', is_owner: true, category: 'generated' },
    { voice_id: 'c', category: 'cloned' },
  ] }) });
  expect(await elevenlabs.voice!.listVoices(context(s.fetch, { apiKey: KEY }).ctx)).toMatchObject([
    { id: 'a', owned: false, saved: true, accent: 'Welsh' },
    { id: 'b', owned: true, saved: false },
    { id: 'c', owned: false, saved: false },
  ]);
});

it('estimates at the price of the chosen model', () => {
  const cost = (model?: string) => elevenlabs.voice!.estimate({ text: 'x'.repeat(1000), voiceId: 'v', speed: 1 }, model === undefined ? undefined : { apiKey: KEY, model });
  expect(cost()).toMatchObject({ usd: 0.08, note: expect.stringContaining('eleven_multilingual_v2') });
  expect(cost('').usd).toBe(0.08); expect(cost('eleven_multilingual_v2').usd).toBe(0.08); expect(cost('eleven_v3').usd).toBe(0.08); expect(cost('eleven_v4').usd).toBe(0.08);
  for (const cheap of ['eleven_flash_v2_5', 'eleven_flash_v2', 'eleven_turbo_v2_5', 'eleven_turbo_v2', 'eleven_v4_turbo', 'eleven_v3_conversational', ' eleven_flash_v2_5 ']) {
    expect(cost(cheap)).toMatchObject({ usd: 0.04, note: expect.stringContaining('$0.04') });
  }
});
