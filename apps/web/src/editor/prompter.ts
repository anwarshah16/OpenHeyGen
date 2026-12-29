/** Settings and scroll maths for the teleprompter, kept apart from the page so both can be tested. */
import { estimateSpeechSeconds } from '@openheygen/studio-core';
import { localValue } from '../pages/common/local.ts';

export interface PrompterSettings { /** 1 follows the estimated speaking pace. */ speed: number; /** Text size in pixels. */ size: number; countdown: boolean }
export const SPEED = { min: 0.5, max: 2, step: 0.05 } as const;
export const SIZE = { min: 18, max: 48, step: 2 } as const;
export const COUNT_FROM = 3;

const within = (raw: unknown, { min, max }: { min: number; max: number }, fallback: number) =>
  typeof raw === 'number' && Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
export function readPrompter(raw: unknown): PrompterSettings {
  const saved = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return { speed: within(saved.speed, SPEED, 1), size: within(saved.size, SIZE, 26), countdown: saved.countdown !== false };
}
export const prompterStore = localValue('ov.prompter', readPrompter);

/** Seconds from the first line to the last. A very short script still scrolls slowly enough to follow. */
export const readingSeconds = (script: string, speed: number): number => Math.max(2, estimateSpeechSeconds(script, speed));
/** The next scroll position. A long gap between frames, such as a busy page, never jumps ahead by more than a quarter second. */
export function advance(at: number, end: number, elapsed: number, seconds: number): number {
  return Math.min(end, Math.max(0, at) + end * Math.min(0.25, Math.max(0, elapsed)) / seconds);
}
