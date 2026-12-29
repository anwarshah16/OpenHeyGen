import { expect, test } from 'vitest';
import { splitAudio, type DecodedAudio } from '../src/audio.ts';

function audio(seconds: number, quietAt: number[] = []): DecodedAudio {
  const sampleRate = 1000;
  const samples = new Float32Array(Math.round(seconds * sampleRate)).fill(0.5);
  for (const at of quietAt) samples.fill(0, Math.max(0, Math.round(at * sampleRate) - 100), Math.round(at * sampleRate) + 100);
  return { samples, sampleRate, durationSec: samples.length / sampleRate };
}

test('uses the fewest possible provider clips even if an earlier pause is quieter', () => {
  const input = audio(20, [6, 12, 16]);
  const parts = splitAudio(input, 10, 2);
  expect(parts.map((part) => part.durationSec)).toEqual([10, 10]);
  expect(parts.flatMap((part) => Array.from(part.samples))).toEqual(Array.from(input.samples));
});

test('honors a provider minimum above half its maximum when a valid split exists', () => {
  const input = audio(18, [6, 14]);
  const parts = splitAudio(input, 10, 8);
  expect(parts).toHaveLength(2);
  for (const part of parts) {
    expect(part.durationSec).toBeGreaterThanOrEqual(8);
    expect(part.durationSec).toBeLessThanOrEqual(10);
  }
  expect(parts.flatMap((part) => Array.from(part.samples))).toEqual(Array.from(input.samples));
});

test('does not introduce avoidable padding when the minimum cannot be met', () => {
  const input = audio(26, [10, 19]);
  const parts = splitAudio(input, 10, 9);
  expect(parts).toHaveLength(3);
  expect(parts.reduce((padding, part) => padding + Math.max(0, 9000 - part.samples.length), 0)).toBe(1000);
  expect(parts.flatMap((part) => Array.from(part.samples))).toEqual(Array.from(input.samples));
});

test('still chooses quiet points within the feasible range', () => {
  const parts = splitAudio(audio(25, [8, 16]), 10, 2);
  expect(parts.map((part) => Math.round(part.durationSec))).toEqual([8, 8, 9]);
});

test('satisfies duration and padding bounds for small sample-count combinations', () => {
  for (let max = 1; max <= 12; max++) for (let min = 0; min <= max; min++) {
    for (let count = 1; count <= 48; count++) {
      const samples = Float32Array.from({ length: count }, (_, i) => i % 3 === 0 ? 0 : 0.5);
      const parts = splitAudio({ samples, sampleRate: 1, durationSec: count }, max, min);
      const minimumParts = Math.ceil(count / max);
      expect(parts).toHaveLength(minimumParts);
      expect(parts.every((part) => part.samples.length > 0 && part.samples.length <= max)).toBe(true);
      expect(parts.reduce((padding, part) => padding + Math.max(0, min - part.samples.length), 0)).toBe(Math.max(0, minimumParts * min - count));
      expect(parts.flatMap((part) => Array.from(part.samples))).toEqual(Array.from(samples));
    }
  }
});
