import type { Voice } from '@openheygen/contracts';
import Fuse from 'fuse.js';
import { speech, tag, TAGS } from './tags.ts';

const filler = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'the', 'to', 'with', 'voice']);

/** Compare whole words, including accents and combining marks. A repeated word counts once. */
function words(value: string): string[] {
  return value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

export function preferences(description: string): string[] {
  return [...new Set(words(description).filter((word) => !filler.has(word)))];
}

/** A voice name or a portrait tells us nothing about how the voice sounds. */
function details(voice: Voice): Set<string> {
  const { language, accent } = speech(voice);
  const values = [voice.description, voice.gender, voice.language, language, accent, ...TAGS.map(([kind]) => tag(voice, kind))];
  return new Set(words(values.filter(Boolean).join(' ')));
}

/** Every voice, best match first, with the words that match exactly. Near spellings and names only decide between equals. */
export function rankVoices(voices: Voice[], description: string) {
  const wanted = preferences(description);
  if (!wanted.length) return voices.map((voice) => ({ voice, terms: [] as string[] }));
  const index = new Fuse(voices, { keys: ['name', 'description', 'gender', 'age', 'style', 'use', 'language', 'accent'], threshold: .4, ignoreLocation: true, includeScore: true });
  const near = new Map<string, number>();
  for (const word of wanted) for (const { item, score } of index.search(word)) near.set(item.id, (near.get(item.id) ?? 0) + 1 - (score ?? 0));
  const ranked = voices.map((voice) => {
    const available = details(voice);
    return { voice, terms: wanted.filter((word) => available.has(word)) };
  });
  // Stable sorting keeps the source's order for equally good matches.
  return ranked.sort((a, b) => b.terms.length - a.terms.length || (near.get(b.voice.id) ?? 0) - (near.get(a.voice.id) ?? 0));
}
