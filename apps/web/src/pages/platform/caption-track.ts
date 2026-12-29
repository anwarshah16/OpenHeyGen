import { FRAME_SIZE, type Aspect } from '@openheygen/contracts';
import type { CaptionWord } from '@openheygen/providers';
import { tokenize } from '@openheygen/studio-core';
import { captionColors, paintCaptions, type Cue } from '../../modules/clipping/segments.ts';
import { dimensions } from '../../modules/common/convert.ts';
import type { Media } from '../../modules/common/files.tsx';
import { toCues, type SpeechPart } from '../common/transcribe.ts';
import { localValue } from '../common/local.ts';
import { readTimed } from '../translate/timed.ts';

export interface CaptionLine extends Cue {
  words?: Cue[];
  review?: string[];
}
export const fonts = ['system-ui', 'serif', 'monospace', 'cursive'];
export const defaultLook = {
  style: 1, height: 84, scale: 1, font: fonts[0]!, color: captionColors[0]!, wordMode: false,
};
type Look = typeof defaultLook;
export const savedLook = localValue<Look | null>('ov.caption-style', (raw) => {
  const item = raw as Look;
  if (!item || !Number.isInteger(item.style) || !captionColors[item.style - 1] ||
    !Number.isFinite(item.height) || item.height < 12 || item.height > 92 ||
    !Number.isFinite(item.scale) || item.scale < .6 || item.scale > 2 ||
    !fonts.includes(item.font) || !/^#[0-9a-f]{6}$/i.test(item.color) || typeof item.wordMode !== 'boolean') return null;
  return item;
});

export function newCaptions(media: Media | null, rows: CaptionLine[] = []) {
  return {
    media, rows, look: defaultLook, aspect: 'original' as 'original' | Aspect,
    now: 0, muted: false, native: false, volume: 1, rate: 1, scroll: 0, customize: false, language: '', advanced:false,
  };
}
export type CaptionSession = ReturnType<typeof newCaptions>;

export function captionSize(media: Media, aspect: CaptionSession['aspect']) {
  if (aspect !== 'original') return FRAME_SIZE[aspect];
  return dimensions(media, 'original');
}

export function importCaptions(text: string, name: string, seconds: number) {
  const rows = readTimed(text, name, seconds);
  // The general-purpose parser skips damaged blocks. Don't quietly drop a line from an edit.
  if (rows.length < (text.match(/-->/g)?.length ?? 0))
    throw Error('One or more subtitle lines have unreadable times. Check the file and import it again.');
  return rows.map((c) => ({ ...c, end: Math.min(c.end, seconds) }));
}

export function captionIssue(rows: Cue[], duration: number) {
  const i = rows.findIndex(
    (r, i) =>
      !r.text.trim() ||
      !Number.isFinite(r.start) ||
      !Number.isFinite(r.end) ||
      r.start < (rows[i - 1]?.end ?? 0) ||
      Math.round(r.end * 1000) <= Math.round(r.start * 1000) ||
      r.end > duration + 0.001,
  );
  return i === -1 ? '' : 'Check caption ' + (i + 1) + '. Use nonempty text and non-overlapping times within the clip.';
}

type Spoken = SpeechPart & Pick<CaptionWord, 'speaker' | 'review'>;
/** Split on speaker changes before using the same timing rules as local transcription. */
export function spokenLines(words: Spoken[], seconds: number): CaptionLine[] {
  const speakers = new Map<string, string>();
  const lines: CaptionLine[] = [];
  for (let i = 0; i < words.length;) {
    const speaker = words[i]!.speaker;
    let j = i + 1;
    while (j < words.length && words[j]!.speaker === speaker) j++;
    const chunk = words.slice(i, j);
    if (speaker && !speakers.has(speaker)) speakers.set(speaker, 'Speaker ' + (speakers.size + 1) + ' · ');
    const prefix = speaker ? speakers.get(speaker)! : '';
    let cursor = 0;
    for (const cue of toCues(chunk, seconds)) {
      const start = Math.max(cue.start, lines.at(-1)?.end ?? 0);
      if (start >= cue.end) throw Error('Two voices overlap completely. Try the local transcription or import timed subtitles.');
      const review: string[] = [], timed: Cue[] = [];
      const expected = cue.text.replace(/\s/g, '');
      let covered = '';
      while (cursor < chunk.length) {
        const word = chunk[cursor]!;
        const [from, until] = word.timestamp;
        if (covered === expected || (from !== null && from >= cue.end)) break;
        cursor++;
        if (!word.text.trim()) continue;
        if (word.review) review.push(word.text.trim());
        if (from !== null && until !== null && until > from && from > (timed.at(-1)?.start ?? -1)) {
          timed.push({ start: from, end: until, text: prefix + word.text.trim() });
          covered += word.text.replace(/\s/g, '');
        }
      }
      // Incomplete timings must never hide words when animation is enabled.
      lines.push({ ...cue, start, text: prefix + cue.text, words: covered === expected ? timed : undefined, review });
    }
    i = j;
  }
  if (!lines.length) throw Error('No speech detected. Try another video or import a transcript.');
  return lines;
}

/** Imported text has no word boundaries in time. Show equal beats inside each edited line. */
export function wordBeats(line: CaptionLine): Cue[] {
  if (line.words?.length) {
    const words = line.words;
    const beats = words.map((word, i) => ({
      text: word.text, start: i ? Math.max(line.start, word.start) : line.start,
      end: Math.min(line.end, words[i + 1]?.start ?? line.end),
    }));
    // Colliding speech timestamps must not make the first or last word disappear.
    if (beats.every(word => Math.round(word.end * 1000) > Math.round(word.start * 1000))) return beats;
  }
  const speaker = line.text.match(/^Speaker \d+ · /)?.[0] ?? '';
  const words = tokenize(line.text.slice(speaker.length));
  const at = (i: number) => line.start + (line.end - line.start) * i / words.length;
  return words.map(({ text }, i) => ({ text: speaker + text, start: at(i), end: at(i + 1) }));
}

/** A still frame can span many words. Include the end too, so text disappears in silent gaps. */
export function captionFrames(rows: CaptionLine[], wordMode: boolean) {
  const times: number[] = [];
  for (const [index,line] of rows.entries()) {
    const beats = wordMode ? wordBeats(line) : [line];
    for (const beat of beats) {
      if (Math.round(beat.end * 1000) <= Math.round(beat.start * 1000))
        throw Error('Give caption ' + (index + 1) + ' more time or turn off one word at a time.');
      times.push(beat.start,beat.end);
    }
  }
  return times;
}

export function linePaint(rows: CaptionLine[], look: Look) {
  const paint = (cues: Cue[]) => paintCaptions(cues, look.style, 0, look.height / 100, look);
  if (!look.wordMode) return paint(rows);
  let active: CaptionLine | undefined;
  let draw: ReturnType<typeof paint>;
  return (ctx: CanvasRenderingContext2D, time: number) => {
    const next = rows.find(row => time >= row.start && time < row.end);
    if (!next) return;
    if (active !== next) {
      active = next;
      draw = paint(wordBeats(next));
    }
    draw(ctx, time);
  };
}
