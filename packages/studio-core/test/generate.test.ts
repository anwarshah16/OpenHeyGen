import 'fake-indexeddb/auto';
import { ProviderError } from '@openheygen/contracts';
import { beforeEach, expect, test } from 'vitest';
import type { StudioCore, StudioStore } from '../src/api.ts';
import * as core from '../src/index.ts';
import { isCancelled, SceneProblemError } from '../src/errors.ts';
import { estimateScene, generateScene, isGeneratedAsset, type GenerateExtras } from '../src/generate.ts';
import { isTakeCurrent, sceneInputHash } from '../src/hash.ts';
import { createProject } from '../src/project.ts';
import { renderProblems, renderProject } from '../src/render.ts';
import { openStore } from '../src/store.ts';
import type { GenerateOptions } from '../src/api.ts';
import { fakeDecode, fakeFace, fakeVoice, seed } from './helpers.ts';

let store: StudioStore; let n = 0;
beforeEach(async () => { store = await openStore(`gen-${n++}`); });
const run = (o: Partial<GenerateOptions & GenerateExtras> & Pick<GenerateOptions, 'scene' | 'voice' | 'talkingPhoto'>) =>
  generateScene({ store, resolution: '480p', signal: new AbortController().signal, decodeAudio: fakeDecode, ...o });
const LONG = 'This is the first sentence of the script. Here comes the second one, a little longer. And this is the third and last sentence.';

test('makes voice, then video, and returns a current take', async () => {
  const scene = await seed(store); const voice = fakeVoice(); const face = fakeFace(); const seen: number[] = [];
  const take = await run({ scene, voice: voice.bound, talkingPhoto: face.bound, onProgress: (p) => seen.push(p.fraction!) });
  expect(take.segments).toHaveLength(1); expect(take.durationSec).toBe(6); expect(take.words.map((w) => w.text).join(' ')).toBe(scene.script);
  expect(await (await store.assets.get(take.segments[0]!.videoAssetId!))?.blob.text()).toBe('video 1');
  expect(take.inputHash).toBe(await sceneInputHash(scene, '480p', 'face-a')); expect((await store.assets.list()).filter(isGeneratedAsset)).toHaveLength(2);
  expect(seen).toEqual([...seen].sort((a, b) => a - b)); expect(seen.at(-1)).toBe(1);
  expect(await isTakeCurrent({ ...scene, take })).toBe(true); expect(await isTakeCurrent({ ...scene, take, script: 'Changed' })).toBe(false);
});

test('cuts long scripts into parts and lines words up across them', async () => {
  const scene = await seed(store, { script: LONG }); const voice = fakeVoice({ maxChars: 60, seconds: () => 4 }); const face = fakeFace();
  const take = await run({ scene, voice: voice.bound, talkingPhoto: face.bound });
  expect(voice.calls.length).toBeGreaterThan(1); expect(voice.calls.every((c) => c.text.length <= 60)).toBe(true); expect(voice.calls.map((c) => c.text).join(' ')).toBe(LONG);
  expect(take.durationSec).toBe(voice.calls.length * 4); expect(take.words.at(-1)!.end).toBeCloseTo(take.durationSec);
});

test('asks sources for their limits before splitting, once each', async () => {
  const scene = await seed(store, { script: LONG }); const voice = fakeVoice({ seconds: () => 4 }); const face = fakeFace({ max: 100 }); const asked: string[] = [];
  voice.bound.adapter.prepare = async (ctx) => { asked.push(`voice ${ctx.credentials.key}`); voice.bound.adapter.voice!.maxChars = 60; };
  face.bound.adapter.prepare = async () => { asked.push('face'); face.bound.adapter.talkingPhoto!.maxSeconds = 3; };
  await run({ scene, voice: voice.bound, talkingPhoto: face.bound });
  expect(asked).toEqual(['voice secret-value', 'face']); expect(voice.calls.length).toBeGreaterThan(1);
  expect(voice.calls.every((c) => c.text.length <= 60)).toBe(true); expect(face.calls.every((c) => c.durationSec <= 3)).toBe(true);
  voice.bound.adapter.prepare = async () => { throw new ProviderError('voice-a', 'network', 'Start it first.'); };
  await expect(run({ scene, voice: voice.bound, talkingPhoto: face.bound })).rejects.toThrow('Start it first.');
});

test('voice that comes back too long is cut again without paying for more voice', async () => {
  const scene = await seed(store); const voice = fakeVoice({ seconds: () => 25 }); const face = fakeFace({ min: 2, max: 10 });
  const take = await run({ scene, voice: voice.bound, talkingPhoto: face.bound });
  expect(voice.calls).toHaveLength(1); expect(face.calls).toHaveLength(3);
  expect(face.calls.every((c) => c.durationSec <= 10 && c.durationSec >= 2)).toBe(true); expect(take.durationSec).toBeCloseTo(25);
});

test('short audio is padded for the provider only', async () => {
  const scene = await seed(store); const face = fakeFace({ min: 3 });
  const take = await run({ scene, voice: fakeVoice({ seconds: () => 1.5 }).bound, talkingPhoto: face.bound });
  expect(face.calls[0]!.durationSec).toBe(3); expect((await fakeDecode(face.calls[0]!.audio)).durationSec).toBe(3);
  expect(take.durationSec).toBe(1.5); expect(take.segments[0]!.audioAssetId).toMatch(/^voice-/);
});

test('a long recording is split, and needs no voice provider', async () => {
  const rec = await store.addAsset({ kind: 'audio', name: 'r', blob: new Blob(['sec=23']) });
  const scene = await seed(store, { audioAssetId: rec.id, voice: null, script: 'Caption words here' }); const face = fakeFace();
  await expect(run({ scene, voice: null, talkingPhoto: face.bound })).rejects.toThrow(/whose voice/); expect(face.calls).toHaveLength(0);
  await store.assets.put({ ...rec, consent: { basis: 'self', attestedAt: 1 } });
  const take = await run({ scene, voice: null, talkingPhoto: face.bound });
  expect(take.segments).toHaveLength(3); expect(take.durationSec).toBeCloseTo(23); expect(take.words).toHaveLength(3);
});

test('a still photo source calls no animation', async () => {
  const scene = await seed(store); const face = fakeFace({ location: 'browser' });
  const take = await run({ scene, voice: fakeVoice({ seconds: () => 40 }).bound, talkingPhoto: face.bound, resolution: '720p' });
  expect(face.calls).toHaveLength(0); expect(take.segments).toEqual([{ audioAssetId: expect.any(String), videoAssetId: null, durationSec: 40 }]);
  expect(await isTakeCurrent({ ...scene, take })).toBe(true);
});

test('a retry reuses finished parts', async () => {
  const scene = await seed(store, { script: LONG }); const voice = fakeVoice({ maxChars: 60, seconds: () => 4 });
  const face = fakeFace({ animate: (call) => { if (call === 2) throw new ProviderError('face-a', 'network', 'Connection lost.'); } });
  await expect(run({ scene, voice: voice.bound, talkingPhoto: face.bound })).rejects.toThrow('Connection lost.');
  const parts = voice.calls.length;
  const take = await run({ scene, voice: voice.bound, talkingPhoto: face.bound });
  expect(voice.calls).toHaveLength(parts); expect(face.calls).toHaveLength(parts + 1); expect(take.segments).toHaveLength(parts);
  await run({ scene: { ...scene, take }, voice: voice.bound, talkingPhoto: face.bound });
  expect(face.calls).toHaveLength(parts + 1);
});

test('fresh pays for a new version, and its retry does not pay twice', async () => {
  const scene = await seed(store); const voice = fakeVoice(); let broken = false;
  const face = fakeFace({ animate: () => { if (broken) { broken = false; throw new Error('down'); } } });
  const take = await run({ scene, voice: voice.bound, talkingPhoto: face.bound });
  broken = true; const redo = { scene: { ...scene, take }, voice: voice.bound, talkingPhoto: face.bound, fresh: true };
  await expect(run(redo)).rejects.toThrow('down');
  const next = await run(redo);
  expect(voice.calls).toHaveLength(2); expect(face.calls).toHaveLength(3); expect(next.segments).not.toEqual(take.segments); expect(next.inputHash).toBe(take.inputHash);
});

test('changing a source setting is a new result, changing the key is not', async () => {
  const scene = await seed(store); const voice = fakeVoice(); const face = fakeFace();
  const using = (credentials: { key: string; model: string }) => run({ scene, voice: { ...voice.bound, credentials }, talkingPhoto: face.bound });
  await using({ key: 'a', model: 'm1' }); await using({ key: 'b', model: 'm1' }); expect(voice.calls).toHaveLength(1);
  await using({ key: 'b', model: 'm2' }); expect(voice.calls).toHaveLength(2);
});

test('refuses before any paid call', async () => {
  const scene = await seed(store); const voice = fakeVoice(); const face = fakeFace(); const both = { voice: voice.bound, talkingPhoto: face.bound };
  const avatar = (await store.avatars.get('av'))!;
  await expect(run({ scene, ...both, resolution: '720p' })).rejects.toThrow(/480p/);
  await expect(run({ scene: { ...scene, script: ' ' }, ...both })).rejects.toThrow(SceneProblemError);
  await expect(run({ scene, voice: null, talkingPhoto: face.bound })).rejects.toMatchObject({ problems: [{ code: 'no-voice-provider' }] });
  await expect(run({ scene: { ...scene, voice: { ...scene.voice!, providerId: 'other' } }, ...both })).rejects.toMatchObject({ problems: [{ code: 'no-voice-provider' }] });
  await store.avatars.put({ ...avatar, consent: { basis: 'self', attestedAt: 0 } });
  await expect(run({ scene, ...both })).rejects.toMatchObject({ problems: [{ code: 'no-consent' }] });
  await store.avatars.put({ ...avatar, photoAssetId: 'gone' });
  await expect(run({ scene, ...both })).rejects.toThrow(/photo of Test photo is missing/);
  expect(voice.calls.length + face.calls.length).toBe(0);
});

test('cancel stops at once, starts nothing new, and keeps what was paid for', async () => {
  const scene = await seed(store, { script: LONG }); const voice = fakeVoice({ maxChars: 60, seconds: () => 4 }); const stop = new AbortController();
  let release!: () => void; const slow = new Promise<void>((r) => { release = r; });
  // This provider ignores the signal, which is the worst case.
  const face = fakeFace({ animate: async (call) => { if (call === 1) { stop.abort(); await slow; } } });
  const error = await run({ scene, voice: voice.bound, talkingPhoto: face.bound, signal: stop.signal }).catch((e: unknown) => e);
  expect(isCancelled(error)).toBe(true); expect(error).toMatchObject({ name: 'AbortError', code: 'cancelled' }); expect(face.calls).toHaveLength(1);
  release(); await new Promise((r) => { setTimeout(r, 30); });
  await run({ scene, voice: voice.bound, talkingPhoto: face.bound }); expect(face.calls).toHaveLength(voice.calls.length);
  await expect(run({ scene, voice: voice.bound, talkingPhoto: face.bound, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'cancelled' });
});

test('estimates add up parts and say when the cost is unknown', async () => {
  const scene = await seed(store); const voice = fakeVoice().bound; const face = fakeFace({ min: 5 }).bound;
  expect(estimateScene(scene, voice, face, '480p').usd).toBeCloseTo(scene.script.length / 1000 + 0.5);
  expect(estimateScene(scene, null, face, '480p').usd).toBeNull(); expect(estimateScene({ ...scene, audioAssetId: 'r' }, null, face, '480p')).toMatchObject({ usd: null, note: expect.stringContaining('$1.00') });
});

test('estimates tell the voice source its saved settings', async () => {
  const scene = await seed(store); const { adapter } = fakeVoice().bound; const face = fakeFace({ min: 5 }).bound; const seen: unknown[] = [];
  const voice = { credentials: { model: 'cheap' }, adapter: { ...adapter, voice: { ...adapter.voice!, estimate: (_: unknown, credentials?: Readonly<Record<string, string>>) => { seen.push(credentials); return { usd: 0, note: '' }; } } } };
  estimateScene(scene, voice, face, '480p'); expect(seen.length).toBeGreaterThan(0); expect(seen.every((c) => (c as { model?: string } | undefined)?.model === 'cheap')).toBe(true);
});

test('export refuses missing takes, stale takes and missing consent', async () => {
  const scene = await seed(store); const take = await run({ scene, voice: fakeVoice().bound, talkingPhoto: fakeFace().bound });
  const project = (...scenes: Array<typeof scene>) => ({ ...createProject(), scenes });
  expect(await renderProblems(project({ ...scene, take }), store)).toEqual([]);
  expect(await renderProblems(project(scene, { ...scene, take, script: 'New' }), store)).toEqual([expect.stringMatching(/Scene 1 is not generated/), expect.stringMatching(/Scene 2 changed/)]);
  await expect(renderProject({ store, project: project(scene), signal: new AbortController().signal })).rejects.toThrow(/Scene 1 is not generated/);
  await store.avatars.remove('av'); expect((await renderProblems(project({ ...scene, take }), store))[0]).toMatch(/avatar was deleted/);
});

test('the package exports everything its interface promises', () => { const surface: StudioCore = core; expect(surface.generateScene).toBe(generateScene); });
