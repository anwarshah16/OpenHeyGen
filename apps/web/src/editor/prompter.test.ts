import { estimateSpeechSeconds } from '@openheygen/studio-core';
import { expect, test } from 'vitest';
import { advance, readingSeconds, readPrompter } from './prompter.ts';

test('missing or damaged settings fall back to values that can be read', () => {
  const usual = { speed: 1, size: 26, countdown: true };
  for (const raw of [null, 'fast', [], { speed: '2', size: NaN }]) expect(readPrompter(raw)).toEqual(usual);
  expect(readPrompter({ speed: 90, size: 2, countdown: false })).toEqual({ speed: 2, size: 18, countdown: false });
});

test('the whole script passes in the time it takes to say', () => {
  const script = 'We picked every apple before the first frost. '.repeat(12); const seconds = readingSeconds(script, 1);
  expect(seconds).toBeCloseTo(estimateSpeechSeconds(script));
  expect(readingSeconds(script, 2)).toBeCloseTo(seconds / 2);
  let at = 0; let passed = 0;
  while (at < 900 && passed < 1000) { at = advance(at, 900, 1 / 60, seconds); passed += 1 / 60; }
  expect(passed).toBeCloseTo(seconds, 1);
});

test('a stalled page, a clock step back and the end of the text cannot make it jump', () => {
  expect(advance(100, 1000, 30, 10)).toBe(125);
  expect(advance(100, 1000, -5, 10)).toBe(100);
  expect(advance(999, 1000, 0.25, 10)).toBe(1000);
  expect(advance(0, 0, 0.1, 2)).toBe(0);
});
