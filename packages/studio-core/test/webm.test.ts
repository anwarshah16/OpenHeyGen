import { expect, test } from 'vitest';
import { addWebmDuration } from '../src/webm.ts';

function makeWebm(infoPayload: number[]): Blob {
  const bytes = new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3, 0x80, // EBML header (size 0)
    0x18, 0x53, 0x80, 0x67, 0xff, // Segment (unknown size)
    0x15, 0x49, 0xa9, 0x66, 0x80 | infoPayload.length, ...infoPayload,
  ]);
  return new Blob([bytes], { type: 'video/webm' });
}

test('patches duration for valid Info block', async () => {
  const src = makeWebm([0x2a, 0xd7, 0xb1, 0x81, 0x01]); // TimestampScale = 1
  const out = await addWebmDuration(src, 2);
  expect(out.size).toBeGreaterThan(src.size);
});

test('returns original blob when TimestampScale is zero', async () => {
  const src = makeWebm([0x2a, 0xd7, 0xb1, 0x81, 0x00]); // TimestampScale = 0
  const out = await addWebmDuration(src, 2);
  expect(out).toBe(src);
});

test('returns original blob when an Info sub-element has unknown size', async () => {
  const src = makeWebm([0x2a, 0xd7, 0xb1, 0xff, 0x01]); // TimestampScale with unknown size
  const out = await addWebmDuration(src, 2);
  expect(out).toBe(src);
});
