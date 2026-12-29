import { describe, expect, it } from 'vitest';
import { buildSrt, cueAt, cueText, recordingCues, sceneCues, sceneWords, scriptTrack, validCaptionTiming } from '../src/captions.ts';
import { createProject, createScene } from '../src/project.ts';
import { isTakeCurrent, sceneInputHash } from '../src/hash.ts';
import { buildTimeline, speechRanges } from '../src/timeline.ts';
import { captionAudio, moveCaption, snapCaption, waveform } from '../src/waveform.ts';

const timing = { durationSec: 10, ranges: [{ start: 1, end: 2 }, { start: 8, end: 9 }] };
const scene = () => ({ ...createScene(), audioAssetId: 'recording', script: 'Hello. Hello.', captionTiming: timing });

describe('recorded caption timing', () => {
  it('gives layers and WebVTT the same times', () => {
    const s = scene();
    expect(scriptTrack({ ...s, captionTiming: null }).source).toBe('estimated');
    const track = scriptTrack(s);
    expect(track).toMatchObject({ source: 'saved', duration: 10 });
    expect(track.words.map((w) => [w.start, w.end])).toEqual([[1, 2], [8, 9]]);
    // The same scene object with new times must not answer from memory.
    s.captionTiming = { durationSec: 10, ranges: [{ start: 2, end: 3 }, { start: 8, end: 9 }] };
    expect(scriptTrack(s).words[0]).toMatchObject({ start: 2, end: 3 });
    expect(buildSrt({ ...createProject('16:9'), scenes: [s] }, true)).toContain('00:00:02.000 --> 00:00:03.000');
  });

  it('uses the same boundaries on screen and in SRT and leaves the pause empty', () => {
    const s = scene();
    const cues = sceneCues(s, 30);
    expect(cues).toEqual(sceneCues(s, 74, 6));
    expect(cueAt(cues, 0.99)).toBeUndefined();
    expect(cueAt(cues, 1)).toBe(cues[0]);
    expect(cueAt(cues, 2)).toBeUndefined();
    expect(cueAt(cues, 7.999)).toBeUndefined();
    expect(cueAt(cues, 8)).toBe(cues[1]);
    expect(cueAt(cues, 9)).toBeUndefined();
    const project = { ...createProject(), scenes: [createScene(), s] };
    expect(buildTimeline(project).duration).toBe(12);
    expect(buildSrt(project)).toBe('1\n00:00:03,000 --> 00:00:04,000\nHello.\n\n2\n00:00:10,000 --> 00:00:11,000\nHello.\n');
  });

  it('preserves the take and updates word highlights when the caption text changes', async () => {
    const s = scene();
    const inputHash = await sceneInputHash(s, '720p', 'photo');
    const take = { inputHash, durationSec: 10, createdAt: 1, talkingPhotoProviderId: 'photo', segments: [], words: [] };
    const edited = { ...s, take, script: 'Hello there. Goodbye.' };
    expect(await isTakeCurrent(edited)).toBe(true);
    const words = sceneWords(edited);
    expect(words.map((word) => word.text)).toEqual(['Hello', 'there.', 'Goodbye.']);
    expect(words[0]!.start).toBe(1);
    expect(words[0]!.end).toBeCloseTo(words[1]!.start);
    expect(words[1]!.end).toBeCloseTo(2);
    expect(speechRanges({ ...createProject(), scenes: [edited] })).toEqual(timing.ranges);
    expect(sceneCues({ ...edited, script: 'One line.' }, 30)[0]!.start).toBe(0);
    expect(sceneCues({ ...edited, audioAssetId: null }, 30)[0]!.start).toBe(0);
  });

  it('keeps the script readable across languages and independent of the frame shape', () => {
    for (const script of ['你好。再见。', 'مرحبا. أهلا.', 'नमस्ते। फिर मिलेंगे।']) {
      const lines = recordingCues(script, 10);
      expect(lines).toHaveLength(2);
      expect(lines.map(cueText).join('').replaceAll(' ', '')).toBe(script.replaceAll(' ', ''));
      expect(sceneCues({ ...scene(), script }, 30)).toEqual(sceneCues({ ...scene(), script }, 56));
    }
  });

  it('clamps edits to the recording and adjacent captions, even on a short clip', () => {
    expect(moveCaption(timing, 0, 'start', -1).ranges[0]!.start).toBe(0);
    expect(moveCaption(timing, 0, 'end', 12).ranges[0]!.end).toBe(8);
    expect(moveCaption(timing, 1, 'start', 0).ranges[1]!.start).toBe(2);
    expect(moveCaption(timing, 1, 'end', 11).ranges[1]!.end).toBe(10);
    expect(moveCaption(timing, 0, 'end', NaN)).toBe(timing);
    expect(timing.ranges[0]!.end).toBe(2);
    const tiny = { durationSec: 0.0005, ranges: [{ start: 0, end: 0.0005 }] };
    expect(validCaptionTiming(moveCaption(tiny, 0, 'start', 1))).toBe(true);
    expect(validCaptionTiming({ ...timing, ranges: [{ start: 1, end: 3 }, { start: 2, end: 4 }] })).toBe(false);
  });
});

describe('waveform and listening', () => {
  const samples = new Float32Array(10_000);
  samples.fill(0.2, 1000, 2000);
  samples.fill(-0.3, 8000, 9000);
  const audio = { samples, sampleRate: 1000, durationSec: 10 };
  it('finds quiet spans and snaps to the speech side of the nearest pause', () => {
    const { bars, pauses } = waveform(audio);
    expect(bars).toHaveLength(240);
    expect(Math.max(...bars)).toBe(1);
    expect(pauses).toEqual([{ start: 0, end: 1 }, { start: 2, end: 8 }, { start: 9, end: 10 }]);
    const rough = { ...timing, ranges: [{ start: 0.7, end: 2.3 }, { start: 7.8, end: 9.1 }] };
    expect(snapCaption(rough, 0, 'end', pauses).ranges[0]!.end).toBe(2);
    expect(snapCaption(rough, 1, 'start', pauses).ranges[1]!.start).toBe(8);
    expect(snapCaption(rough, 0, 'end', [])).toBe(rough);
    expect(snapCaption(rough, 0, 'end', [{ start: 3, end: 5 }])).toBe(rough);
  });
  it('handles silent and very short audio without inventing speech', () => {
    const silence = waveform({ ...audio, samples: new Float32Array(5) });
    expect([...silence.bars]).toEqual([0, 0, 0, 0, 0]);
    expect(silence.pauses).toEqual([]);
  });
  it('plays just the selected samples without changing the recording', async () => {
    const clip = await captionAudio(audio, timing.ranges[1]!).arrayBuffer();
    expect(clip.byteLength).toBe(44 + 2000);
    expect(new DataView(clip).getInt16(44, true)).toBeLessThan(0);
    expect(samples[1000]).toBeCloseTo(0.2);
  });
});
