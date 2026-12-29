import type { Voice } from '@openheygen/contracts';

const nameOf = (type: 'language' | 'region', code: string) => { try { return new Intl.DisplayNames('en', { type }).of(code) ?? code; } catch { return code; } };
/** Sources write languages in different ways: "English (US)", "en-US", "en". Only what they say is used, nothing is guessed. */
export function speech(voice: Voice): { language?: string; accent?: string } {
  const raw = voice.language?.trim();
  const accent = voice.accent?.trim();
  if (!raw) return accent ? { accent } : {};
  const code = /^([a-z]{2,3})(?:[-_]([a-z]{2}))?$/i.exec(raw);
  if (code) return { language: nameOf('language', code[1]!.toLowerCase()), ...(accent ? { accent } : code[2] ? { accent: nameOf('region', code[2].toUpperCase()) } : {}) };
  const named = /^(.+?)\s*\((.+)\)$/.exec(raw);
  return named ? { language: named[1]!, accent: accent || named[2]! } : { language: raw, ...(accent && { accent }) };
}
export const TAGS = [['age', 'Age'], ['style', 'Style'], ['use', 'Use']] as const;
export type Tag = (typeof TAGS)[number][0];
/** The source's own word, written to be read: "middle_aged" becomes "Middle aged". */
export function tag(voice: Voice, kind: Tag): string | undefined {
  const text = voice[kind]?.replace(/[\s_-]+/g, ' ').trim().toLowerCase();
  return text ? text[0]!.toUpperCase() + text.slice(1) : undefined;
}
export const unique = (values: Array<string | undefined>) => [...new Set(values.filter((v): v is string => Boolean(v)))].sort();

const LIKED = 'ov.voices';
export function loadLiked(): string[] {
  try { const v = JSON.parse(localStorage.getItem(LIKED) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
}
export function saveLiked(keys: string[]): void { localStorage.setItem(LIKED, JSON.stringify(keys)); window.dispatchEvent(new Event('voice-favorites')); }
