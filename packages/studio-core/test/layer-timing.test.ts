import type { ImageElement, LayerCue, Scene, SceneTake } from '@openheygen/contracts';
import { describe, expect, test } from 'vitest';
import { cueForTiming, layerForScript, layerTiming, rebaseCues, scriptTrack, setLayerCue, visibleLayers } from '../src/layer-timing.ts';
import { createScene } from '../src/project.ts';

const image: ImageElement = {
  id: 'photo-pin', name: 'Pin', type: 'image', assetId: 'image', x: 0.2, y: 0, w: 0.2, h: 0.5, from: 0, to: 1,
};
const scene = (script: string, cue: LayerCue = { start: 1, end: 1 }): Scene => {
  const s = { ...createScene(), script };
  return { ...s, elements: [setLayerCue(s, image, cue)] };
};
const edit = (s: Scene, script: string, caret?: number) => rebaseCues(s, { ...s, script }, caret);
const cue = (s: Scene) => s.elements[0]!.cue;
const take: SceneTake = {
  durationSec: 10, createdAt: 1, segments: [], inputHash: 'take', talkingPhotoProviderId: null, wordTiming: 'provider',
  words: [{ text: 'one', start: 0.5, end: 1 }, { text: 'two', start: 4.2, end: 6.8 }, { text: 'three', start: 7.2, end: 9 }],
};

describe('timing a layer against speech', () => {
  test('Manual and back to Script words keeps the chosen words', () => {
    // Estimated and many provider word times touch: one word ends at the instant the next begins.
    const scripts = ['Welcome to the show. Today we talk about rivers, lakes and the sea.', '今天天气很好我们去公园散步', 'One two three four five six seven eight nine ten eleven twelve'];
    const touching: SceneTake = { ...take, durationSec: 5.143, words: [{ text: '今天', start: 0, end: 1.942 }, { text: '天气', start: 1.942, end: 2.256 }, { text: '很好。', start: 2.256, end: 3.1 }] };
    const scenes: Scene[] = [...scripts.map((script) => ({ ...createScene(), script })), { ...createScene(), script: '今天天气很好。', take: touching }];
    for (const s of scenes) {
      const count = scriptTrack(s).words.length;
      // The first and the last word are left out: a layer that touches a scene edge is kept at that edge.
      for (let start = 1; start < count - 1; start++) for (let end = start; end < Math.min(count - 1, start + 3); end++) {
        const manual = setLayerCue(s, setLayerCue(s, image, { start, end }));
        expect(cueForTiming(s, manual), `${s.script} ${start} to ${end}`).toEqual({ start, end });
      }
    }
  });
  test('keeps scene edges but drops invalid word positions when applying a layer to another script', () => {
    const source = scene('one two three', { start: 2, end: null });
    const layer = source.elements[0]!;
    const copy = layerForScript(layer, source.script, 'New');
    expect(copy).toMatchObject({ from: layer.from, to: layer.to, cue: { start: 'missing', end: null } });
    expect(layerTiming(scene('New'), copy).needsReview).toBe(true);
    expect(layerForScript(layer, source.script, source.script).cue).toEqual({ start: 2, end: null });
    expect(layerForScript(image, 'one', 'two')).toEqual(image);
  });
  test('follows the actual voice when timestamps match despite punctuation and case', () => {
    const s = { ...scene('One two, three!'), take };
    expect(scriptTrack(s).source).toBe('provider');
    expect(scriptTrack(s).words[1]).toEqual({ text: 'two,', start: 4.2, end: 6.8 });
    expect(visibleLayers(s, 4.19)).toHaveLength(0);
    expect(visibleLayers(s, 4.2)).toHaveLength(1);
    expect(visibleLayers(s, 6.8)).toHaveLength(0);
    const manual = setLayerCue(s, s.elements[0]!);
    expect(manual.cue).toBeUndefined();
    expect(manual.from).toBeCloseTo(0.42); expect(manual.to).toBeCloseTo(0.68);
    expect(cueForTiming(s, manual)).toEqual({ start: 1, end: 1 });
  });
  test('uses estimated timings for recordings, missing timestamps and split or out-of-order words', () => {
    const s = { ...scene('one two three'), take };
    for (const bad of [
      { ...s, audioAssetId: 'narration' },
      { ...s, take: { ...take, words: [] } },
      { ...s, take: { ...take, words: [...take.words].reverse() } },
      { ...s, take: { ...take, words: take.words.slice(1) } },
      { ...s, take: { ...take, words: take.words.map((w) => ({ ...w, end: 11 })) } },
    ]) {
      const track = scriptTrack(bad);
      expect(track.source).toBe('estimated'); expect(track.words).toHaveLength(3);
      expect(track.words[0]!.start).toBe(0); expect(track.words[2]!.end).toBe(10);
    }
    expect(scriptTrack({ ...s, take: { ...take, wordTiming: undefined } }).source).toBe('saved');
  });
  test('supports full-scene edges, hidden images and old manual documents', () => {
    const s = { ...scene('one two three', { start: null, end: null }), take };
    expect(cueForTiming(s, image)).toEqual({ start: null, end: null });
    expect(visibleLayers(s, 0)).toHaveLength(1); expect(visibleLayers(s, 10)).toHaveLength(1);
    expect(visibleLayers({ ...s, elements: [{ ...s.elements[0]!, hidden: true }] }, 5)).toHaveLength(0);
    const manual = { ...s, elements: [{ ...image, from: 0.4, to: 0.5 }] };
    expect(visibleLayers(manual, 4)).toHaveLength(1); expect(visibleLayers(manual, 5)).toHaveLength(0);
    expect(edit(manual, 'replaced entirely')).toMatchObject({ elements: manual.elements });
  });
  test('an anchor in an empty scene preserves its last manual timing for repair', () => {
    const s = scene('a b c');
    const empty = edit(s, '');
    expect(cue(empty)).toEqual({ start: 'missing', end: 'missing' });
    const { from, to } = s.elements[0]!;
    expect(layerTiming(empty, empty.elements[0]!)).toEqual({ from, to, needsReview: true });
    expect(cue(edit(empty, 'a b c'))?.start).toBe('missing');
    expect(cueForTiming(empty, image)).toEqual({ start: null, end: null });
  });
});

describe('editing the script', () => {
  test('inserting two sentences preserves the second occurrence, including a shared prefix', () => {
    const s = scene('Find the river. Cross the river at sunrise.', { start: 5, end: 7 });
    const extra = 'Find a compass. Start early. ';
    const edited = edit(s, extra + s.script);
    expect(cue(edited)).toEqual({ start: 10, end: 12 });
    expect(scriptTrack(edited).words[10]?.text).toBe('river');
    expect(edited.elements[0]!.from).toBeGreaterThan(s.elements[0]!.from);
    expect(cue(s)).toEqual({ start: 5, end: 7 });
  });
  test('distinguishes removal of the first and second of two identical words by the caret', () => {
    const s = scene('go go now', { start: 0, end: 1 });
    expect(cue(edit(s, 'go now', 0))).toEqual({ start: 'missing', end: 0 });
    expect(cue(edit(s, 'go now', 3))).toEqual({ start: 0, end: 'missing' });
    expect(cue(edit(s, 'go go go now', 3))).toEqual({ start: 1, end: 2 });
  });
  test('keeps an anchor as a prefix is typed one character at a time', () => {
    let s = scene('Blue sky');
    let caret = 5;
    for (const c of 'and clear ') s = edit(s, s.script.slice(0, caret) + c + s.script.slice(caret), ++caret);
    expect(cue(s)).toEqual({ start: 3, end: 3 });
  });
  test('does not follow punctuation or assume reordered words still bound the same interval', () => {
    expect(cue(edit(scene('Then begin.'), 'Then wait.'))).toEqual({ start: 'missing', end: 'missing' });
    const s = scene('Look here for light today', { start: 1, end: 3 });
    expect(cue(edit(s, 'Bring light back here soon'))).toEqual({ start: 'missing', end: 'missing' });
    expect(cue(edit(s, 'Bring us here by light again'))).toEqual({ start: 2, end: 4 });
  });
  test('tracks words in unspaced and right-to-left scripts when an emoji is inserted', () => {
    for (const line of ['你好世界。', 'مرحبًا بالعالم', 'こんにちは世界！']) {
      const target = scene(line, { start: 0, end: null });
      expect(cue(edit(target, '🙂 ' + line))).toEqual({ start: 1, end: null });
    }
  });
});
