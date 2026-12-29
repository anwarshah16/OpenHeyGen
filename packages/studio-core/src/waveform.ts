import type { CaptionTiming } from '@openheygen/contracts';
import { encodeWav, type DecodedAudio } from './audio.ts';

type Edge = 'start' | 'end';
type Range = CaptionTiming['ranges'][number];

/** A bounded display, plus finer measurements for snapping on long recordings. */
export function waveform({ samples, sampleRate }: DecodedAudio) {
  const bars = new Float32Array(Math.min(240, samples.length));
  const step = Math.max(1, Math.round(sampleRate * 0.02));
  const levels = new Float32Array(Math.ceil(samples.length / step));
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = Math.abs(samples[i]!);
    const bar = Math.floor(i * bars.length / samples.length);
    bars[bar] = Math.max(bars[bar]!, value);
    peak = Math.max(peak, value);
    levels[Math.floor(i / step)]! += value * value;
  }
  if (peak) for (let i = 0; i < bars.length; i++) bars[i]! /= peak;
  const pauses: Range[] = [];
  const threshold = Math.max(0.001, peak * 0.035);
  let start = -1;
  for (let i = 0; i <= levels.length; i++) {
    const quiet = i < levels.length && Math.sqrt(levels[i]! / step) < threshold;
    if (quiet && start < 0) start = i;
    if (!quiet && start >= 0) {
      if (i - start >= 5) pauses.push({ start: start * step / sampleRate, end: Math.min(samples.length, i * step) / sampleRate });
      start = -1;
    }
  }
  return { bars, pauses };
}

/** Never move a neighbouring caption. Leave room for at least a millisecond where possible. */
export function moveCaption(timing: CaptionTiming, index: number, edge: Edge, seconds: number): CaptionTiming {
  const { ranges, durationSec } = timing;
  const line = ranges[index];
  if (!line || !Number.isFinite(seconds)) return timing;
  const left = ranges[index - 1]?.end ?? 0;
  const right = ranges[index + 1]?.start ?? durationSec;
  const minimum = Math.min(0.001, line.end - line.start);
  const low = edge === 'start' ? left : line.start + minimum;
  const high = edge === 'start' ? line.end - minimum : right;
  const value = Math.max(low, Math.min(high, seconds));
  if (value === line[edge]) return timing;
  return { ...timing, ranges: ranges.map((r, i) => i === index ? { ...r, [edge]: value } : r) };
}

/** Start after a pause, end before it. Only snap if the exact edge fits the current gap. */
export function snapCaption(timing: CaptionTiming, index: number, edge: Edge, pauses: Range[]): CaptionTiming {
  const line = timing.ranges[index];
  if (!line) return timing;
  let closest = 0.6; let best = timing;
  for (const pause of pauses) {
    const target = edge === 'start' ? pause.end : pause.start;
    const distance = Math.abs(target - line[edge]);
    if (distance > closest) continue;
    const candidate = moveCaption(timing, index, edge, target);
    if (candidate.ranges[index]![edge] !== target) continue;
    closest = distance;
    best = candidate;
  }
  return best;
}

/** Listen to one line without touching the stored recording or the generated take. */
export function captionAudio(audio: DecodedAudio, range: Range): Blob {
  const { samples, sampleRate } = audio;
  const part = samples.subarray(Math.floor(range.start * sampleRate), Math.ceil(range.end * sampleRate));
  return encodeWav({ samples: part, sampleRate, durationSec: part.length / sampleRate });
}
