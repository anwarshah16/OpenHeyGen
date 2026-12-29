import type { Estimate } from '@openheygen/contracts';

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3_600], ['minute', 60]];
export function relativeTime(timestamp: number, now = Date.now()): string {
  const seconds = Math.round((timestamp - now) / 1000);
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  // Whole units that have passed, so that 59 minutes and 40 seconds is not "60 minutes ago".
  for (const [unit, size] of UNITS) if (Math.abs(seconds) >= size) return format.format(Math.trunc(seconds / size), unit);
  return 'just now';
}
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export function money({ usd, note }: Estimate): string {
  if (usd === null) return note;
  if (usd === 0) return note || 'Free';
  const amount = `about $${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(usd)}`;
  return note ? `${amount}. ${note}` : amount;
}
export function plural(count: number, one: string, many = `${one}s`): string { return `${count} ${count === 1 ? one : many}`; }
export function fileName(title: string, extension: string): string {
  // Marks carry the vowels of Hindi, Bengali or Thai, and the two joiners shape Persian and Sinhala words.
  const kept = title.replace(/[^\p{L}\p{M}\p{N}\u200c\u200d _-]+/gu, '').trim().replace(/\s+/g, '-');
  // By code point, so a rare character at the limit is not cut in half.
  const safe = Array.from(kept).slice(0, 80).join('');
  return `${safe || 'video'}.${extension}`;
}
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  // Some browsers start reading the link after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
