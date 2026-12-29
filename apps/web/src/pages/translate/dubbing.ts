import type { VoiceChoice, VoiceRequest } from '@openheygen/contracts';
import { joinWords, tokenize } from '@openheygen/studio-core';
import type { Cue } from '../../modules/clipping/segments.ts';

export interface DubOptions {
  voice?: VoiceChoice;
  /** Keep the exact source excerpt across splits, merges and reordering. Never store consent. */
  samples?: Record<string, VoiceSample>;
  captions?: boolean;
  ambience?: File;
  music?: File;
  ambienceGain?: number;
  musicGain?: number;
}

export interface DubCue extends Cue {
  speaker?: string;
  face?: { x:number; y:number };
  overlap?: string[];
  locked?: boolean;
  voice?: VoiceChoice;
  recording?: File;
  generated?: boolean;
}

export type VoiceSample = Pick<DubCue, 'start' | 'end' | 'text' | 'speaker'>;

export function voiceSample({ start, end, text, speaker }: DubCue): VoiceSample {
  return { start, end, text, speaker: speaker?.trim() || '' };
}

export function matchesSample(cue: DubCue, sample: VoiceSample) {
  return cue.start === sample.start && cue.end === sample.end && cue.text === sample.text &&
    (cue.speaker?.trim() || '') === sample.speaker;
}

/** A synthesized take belongs to the exact line and speaker it was recorded for. */
export function changeCue(cue: DubCue, part: Partial<DubCue>): DubCue {
  const next = { ...cue, ...part };
  if (cue.generated && (!next.recording || !matchesSample(next, voiceSample(cue)))) {
    delete next.recording;
    delete next.generated;
  }
  return next;
}

export const canDivide = (text: string) => tokenize(text).length > 1;

/** Structure changes leave other rows and their recordings alone. */
export function divide(rows: DubCue[], index: number): DubCue[] {
  const cue = rows[index];
  if (!cue || cue.locked || cue.recording || cue.end - cue.start < 0.2 || rows.length >= 1000) return rows;
  const words = tokenize(cue.text);
  if (words.length < 2) return rows;
  const { offset } = words[Math.ceil(words.length / 2)]!;
  const clean = (text: string) => text.trim().replace(/\s+/gu, ' ');
  const middle = Math.round((cue.start + cue.end) * 500) / 1000;
  return [
    ...rows.slice(0, index),
    { ...cue, end: middle, text: clean(cue.text.slice(0, offset)) },
    { ...cue, start: middle, text: clean(cue.text.slice(offset)) },
    ...rows.slice(index + 1),
  ];
}

export function combine(rows: DubCue[], index: number): DubCue[] {
  const cue = rows[index], next = rows[index + 1];
  if (!cue || !next || cue.locked || next.locked || cue.speaker !== next.speaker || cue.recording || next.recording || cue.end > next.start) return rows;
  return [
    ...rows.slice(0, index),
    { ...cue, end: next.end, text: joinWords([cue.text, next.text]).trim() },
    ...rows.slice(index + 2),
  ];
}

export function assignVoice(rows: DubCue[], name: string, voice: VoiceChoice) {
  return rows.map(row => row.speaker?.trim() === name && !row.recording ? { ...row, voice } : row);
}

export function addDialogue(rows: DubCue[], index: number) {
  const cue = rows[index];
  if (!cue || rows.length >= 1000) return rows;
  const speaker = cue.overlap?.find(name => name !== cue.speaker);
  return [...rows.slice(0, index + 1), { start:cue.start, end:cue.end, text:'', speaker }, ...rows.slice(index + 1)];
}

export function dubPlan(rows: DubCue[], fallback: VoiceChoice | null, sourceId: string | undefined, say: (s: string) => string) {
  return rows.map((cue, index): { clip: File } | { request: VoiceRequest } => {
    if (cue.recording) return { clip: cue.recording };
    const voice = cue.voice ?? fallback;
    if (!voice || sourceId !== voice.providerId) throw Error('Select a voice from your active source for cue ' + (index + 1) + '.');
    return { request: { voiceId: voice.voiceId, speed: voice.speed, text: cue.locked ? cue.text : say(cue.text) } };
  });
}

export async function mixDub(seconds: number, cues: Cue[], clips: Blob[], signal: AbortSignal) {
  const context = new OfflineAudioContext(1, Math.ceil(seconds * 48000), 48000);
  for (const [i, cue] of cues.entries()) {
    signal.throwIfAborted();
    const audio = await context.decodeAudioData(await clips[i]!.arrayBuffer())
      .catch(() => { throw Error('Cannot read the audio for cue ' + (i + 1) + '. Try a WAV recording.'); });
    const node = context.createBufferSource();
    node.buffer = audio;
    node.playbackRate.value = Math.max(1, audio.duration / (cue.end - cue.start));
    node.connect(context.destination);
    node.start(cue.start);
    node.stop(cue.end);
  }
  return context.startRendering();
}
