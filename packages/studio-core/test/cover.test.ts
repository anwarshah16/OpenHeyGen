import { FRAME_SIZE, type Aspect, type Scene } from '@openheygen/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioStore } from '../src/api.ts';
import { AI_LABEL } from '../src/compose.ts';
import { coverMoment, prepareCover } from '../src/cover.ts';
import { sceneInputHash } from '../src/hash.ts';
import { createProject, createScene } from '../src/project.ts';

const signal = () => new AbortController().signal;
const scene = () => ({ ...createScene(), script: 'Hello.', avatarId: 'avatar' });
const segments = [
  { durationSec: 2, videoAssetId: 'first', audioAssetId: 'voice' },
  { durationSec: 3, videoAssetId: 'second', audioAssetId: 'voice' },
];

async function generated(): Promise<Scene> {
  const s = scene();
  return { ...s, take: { inputHash: await sceneInputHash(s, '720p', 'face'), durationSec: 5,
    createdAt: 1, talkingPhotoProviderId: 'face', words: [], segments } };
}

describe('cover time', () => {
  it('uses the next clip at a cut and clamps the ends to the scene', async () => {
    const s = await generated();
    expect(coverMoment(s, -1)).toEqual({ time: 0, clipTime: 0, videoId: 'first' });
    expect(coverMoment(s, 1.99)).toEqual({ time: 1.99, clipTime: 1.99, videoId: 'first' });
    expect(coverMoment(s, 2)).toEqual({ time: 2, clipTime: 0, videoId: 'second' });
    expect(coverMoment(s, 3.5)).toEqual({ time: 3.5, clipTime: 1.5, videoId: 'second' });
    expect(coverMoment(s, 10)).toEqual({ time: 5, clipTime: 3, videoId: 'second' });
    expect(() => coverMoment(s, NaN)).toThrow(/time/);
  });
});

describe('cover rendering', () => {
  const log: string[] = [];
  const reads: string[] = [];
  const revoke = vi.fn();
  let video: EventTarget & { readyState: number; currentTime: number; videoWidth: number; videoHeight: number };
  const person = { id: 'avatar', photoAssetId: 'photo', consent: { basis: 'self', attestedAt: 1 } };
  const store = {
    avatars: { list: async () => [person], get: async () => person },
    assets: { get: async (id: string) => {
      reads.push(id);
      if (id === 'missing') return undefined;
      if (id === 'voice') return { id, kind: 'audio', blob: new Blob() };
      return { kind: id === 'photo' ? 'image' : 'video', blob: new Blob([id]) };
    } },
  } as unknown as StudioStore;

  beforeEach(() => {
    log.length = reads.length = 0;
    revoke.mockClear();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:local', revokeObjectURL: revoke });
    vi.stubGlobal('Image', class { width = 100; height = 100; async decode() {} });
    video = Object.assign(new EventTarget(), { readyState: 2, currentTime: 0, videoWidth: 1280, videoHeight: 720,
      duration: 3, seeking: false, pause() {}, load() {}, removeAttribute() {} });
    vi.stubGlobal('document', { createElement: (tag: string) => {
      if (tag === 'video') return video;
      const canvas = { width: 0, height: 0, getContext: () => new Proxy({
        canvas, measureText: (text: string) => ({ width: text.length * 10 }),
        fillText: (text: string) => log.push(text),
        drawImage: (src: unknown) => log.push(src === video ? 'video' : 'photo'),
      }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }),
      toBlob: (done: (blob: Blob) => void, type: string) => done(new Blob([canvas.width + 'x' + canvas.height], { type })) };
      return canvas;
    } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['16:9', '9:16', '1:1'] as const)('renders a full-size %s PNG without changing project captions', async (aspect: Aspect) => {
    const project = { ...createProject(aspect), scenes: [scene()] };
    const paint = await prepareCover(store, project, 0, signal());
    const png = await paint(0, false, signal());
    expect(png.type).toBe('image/png');
    expect(await png.text()).toBe(FRAME_SIZE[aspect].width + 'x' + FRAME_SIZE[aspect].height);
    expect(log).toEqual(['photo', AI_LABEL]);
    expect(project.captions.enabled).toBe(true);
    log.length = 0;
    await paint(0, true, signal());
    expect(log).toEqual(['photo', 'Hello.', AI_LABEL]);
    expect(reads).toEqual(['photo']);
  });

  it('only loads the selected scene, seeks the right video and paints timed layers in scene time', async () => {
    const s = await generated();
    s.elements.push({ id: 'title', name: 'Title', type: 'text', text: 'Late title', color: '#fff', size: 40,
      weight: 600, align: 'left', x: 0, y: 0, w: 0.8, h: 0.2, from: 0.6, to: 1 });
    const other = { ...createScene(), background: { kind: 'image' as const, assetId: 'missing' } };
    const project = { ...createProject(), scenes: [other, s], aiLabel: false };
    const paint = await prepareCover(store, project, 1, signal());
    await paint(3.5, false, signal());
    expect(reads).toEqual(['photo', 'second']);
    expect(video.currentTime).toBe(1.5);
    expect(log).toEqual(['video', 'Late title']);
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it('paints a video layer at its own moment and refuses to leave out a missing clip', async () => {
    const s = scene();
    const clip = { id: 'broll', name: 'B-roll', type: 'image' as const, assetId: 'photo', clipAssetId: 'clip', x: 0, y: 0, w: 1, h: 1,
      from: 0, to: 1, video: { durationSec: 9, inSec: 1, outSec: 9, fit: 'fill' as const, loop: false, volume: 0 } };
    s.elements.push(clip);
    const project = { ...createProject(), scenes: [s], aiLabel: false };
    await (await prepareCover(store, project, 0, signal()))(0.5, false, signal());
    expect(video.currentTime).toBe(1.5);
    expect(log).toEqual(['photo', 'video']);
    expect(revoke).toHaveBeenCalledTimes(2);
    s.elements = [{ ...clip, clipAssetId: 'missing' }];
    const paint = await prepareCover(store, project, 0, signal());
    await expect(paint(0.5, false, signal())).rejects.toThrow(/B-roll is missing/);
  });

  it('does not silently replace missing media or a stale take with a still image', async () => {
    const s = await generated();
    const project = { ...createProject(), scenes: [s] };
    await expect(prepareCover(store, { ...project, scenes: [{ ...s, script: 'Changed.' }] }, 0, signal())).rejects.toThrow(/changed/);
    await expect(prepareCover(store, { ...project, scenes: [{ ...s, background: { kind: 'image', assetId: 'missing' } }] }, 0, signal())).rejects.toThrow(/picture/);
    s.take = { ...s.take!, segments: [{ ...segments[0]!, videoAssetId: 'missing' }] };
    const paint = await prepareCover(store, project, 0, signal());
    await expect(paint(1, true, signal())).rejects.toThrow(/video is missing/);
    expect(log).toEqual([]);
  });

  it('checks permission before loading a portrait or a recording from an imported project', async () => {
    const project = createProject();
    const unconfirmed = { ...scene(), audioAssetId: 'voice' };
    await expect(prepareCover(store, { ...project, scenes: [unconfirmed] }, 0, signal())).rejects.toThrow(/Confirm whose voice/);
    const unconfirmedPhoto = { ...scene(), avatarId: 'unknown' };
    await expect(prepareCover(store, { ...project, scenes: [unconfirmedPhoto] }, 0, signal())).rejects.toThrow(/deleted/);
    expect(reads).toEqual(['voice']);
  });

  it('releases a pending video when a newer selection cancels the old seek', async () => {
    const paint = await prepareCover(store, { ...createProject(), scenes: [await generated()] }, 0, signal());
    video.readyState = 0;
    const controller = new AbortController();
    const pending = paint(1, true, controller.signal);
    await vi.waitFor(() => expect(reads).toContain('first'));
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(log).toEqual([]);
  });
});
