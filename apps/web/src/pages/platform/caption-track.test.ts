import { expect, test } from 'vitest';
import { captionIssue, defaultLook, importCaptions, linePaint, spokenLines, wordBeats } from './caption-track.ts';

test('keeps speaker changes, stable labels, review flags and real word boundaries', () => {
  const rows = spokenLines([
    { text: 'Good', timestamp: [0, .3], speaker: 'p' },
    { text: ' morning', timestamp: [.4, 1.8], speaker: 'p', review: true },
    { text: ' Hi', timestamp: [1.8, 2], speaker: 'q' },
    { text: ' again', timestamp: [2, 3], speaker: 'p' },
  ], 3);
  expect(rows.map(row => row.text)).toEqual(['Speaker 1 · Good morning', 'Speaker 2 · Hi', 'Speaker 1 · again']);
  expect(rows[0]?.review).toEqual(['morning']);
  expect(wordBeats(rows[0]!)).toEqual([
    { start: 0, end: .4, text: 'Speaker 1 · Good' },
    { start: .4, end: 1.8, text: 'Speaker 1 · morning' },
  ]);
  expect(captionIssue(rows, 3)).toBe('');
  expect(() => spokenLines([], 5)).toThrow(/No speech/);
});

test('incomplete timestamps and edited captions keep all the words in an animated export', () => {
  const [line] = spokenLines([
    { text: 'Slow', timestamp: [0, .3] },
    { text: ' down.', timestamp: [.3, null] },
  ], 2);
  expect(wordBeats(line!)).toEqual([{start:0, end:1, text:'Slow'}, {start:1, end:2, text:'down.'}]);
  expect(wordBeats({text:'Speaker 2 · Slow down.', start:1, end:4})).toEqual([
    {start:1, end:2.5, text:'Speaker 2 · Slow'}, {start:2.5, end:4, text:'Speaker 2 · down.'},
  ]);
});

test('shows one word at a time in captions written without spaces', () => {
  for (const text of ['今天天气很好，我们去公园。', '今日は公園へ行きます。', 'วันนี้อากาศดีมาก']) {
    const beats = wordBeats({ start: 0, end: 4, text });
    expect(beats.length, text).toBeGreaterThan(2);
    expect(beats.map(beat => beat.text).join('')).toBe(text);
    expect(beats.at(-1)!.end).toBe(4);
  }
});

test('preview and video can draw the chosen font, color, size and line at the right instant', () => {
  const painted: unknown[] = [];
  const ctx = {
    canvas: {width: 640, height: 360}, save() {}, restore() {}, strokeText() {},
    measureText: (text: string) => ({width: text.length * 8}),
    fillText: (text: string, x: number, y: number) => painted.push({text,x,y}),
  } as unknown as CanvasRenderingContext2D;
  const paint = linePaint([{start: 1, end: 3, text: 'Slow down'}],
    {...defaultLook, height: 50, scale: 1.5, font: 'serif', wordMode: true, color: '#00ff00'});
  for (const time of [0, 1, 2, 3, 1]) paint(ctx, time);
  expect(painted).toEqual(['Slow','down','Slow'].map(text => ({text, x:320, y:180})));
  expect(ctx.font).toBe('800 30px serif');
  expect(ctx.fillStyle).toBe('#00ff00');
});

test('bad imports, overlap and invisible sub-millisecond lines cannot pass as a valid track', () => {
  const valid = '1\n00:00:00,500 --> 00:00:01,000\nRain';
  const rows = importCaptions(valid, 'words.srt', 3);
  expect(rows).toEqual([{ start:.5, end:1, text:'Rain' }]);
  expect(() => importCaptions(valid + '\n\n2\n00:00:02,000 --> 00:00:01,500\nWind', 'words.srt', 3)).toThrow(/unreadable/);
  for (const start of [.6, 1.9999, NaN]) {
    expect(captionIssue([...rows, { start, end:2, text:'Wind' }], 3)).toContain('caption 2');
  }
});
