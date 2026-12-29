import { browserVoice, officialProviderId } from '@openheygen/providers';
import type { Stage } from '@openheygen/contracts';

export interface Settings {
  /** Which provider runs each stage. Chosen by the user, never changed automatically. */
  sources: Partial<Record<Stage, string>>;
  resolution: '480p' | '720p';
  language?: 'en' | 'es';
  theme: 'system' | 'light' | 'dark';
}
const SETTINGS = 'ov.settings'; const KEYS = 'ov.keys.';
const defaults: Settings = { sources: { 'talking-photo': 'still-photo' }, resolution: '720p', theme: 'light' };

export function loadSettings(): Settings {
  try {
    // Older versions saved the provider key here. Only the launcher holds it now.
    for (const storage of [sessionStorage, localStorage]) storage.removeItem(KEYS + officialProviderId);
    const saved = localStorage.getItem(SETTINGS);
    if (!saved) return { ...defaults, sources:{...defaults.sources,voice:browserVoice.manifest.id} };
    const { ownTheme, ...s } = JSON.parse(saved) as Partial<Settings> & { ownTheme?: boolean };
    // 'system' was the default once, so without the mark nobody chose it.
    if (s.sources?.image === 'image-runner-' + officialProviderId) s.sources.image = officialProviderId;
    if (s.theme === 'system' && !ownTheme) s.theme = defaults.theme;
    return { ...defaults, ...s, sources: { ...defaults.sources, ...s.sources } };
  } catch { return defaults; }
}
/** Loading turns an unmarked 'system' into light, so one that gets here was chosen. */
export function saveSettings(s: Settings): void { try { localStorage.setItem(SETTINGS, JSON.stringify(s.theme === 'system' ? { ...s, ownTheme: true } : s)); } catch { /* Storage is full or turned off. */ } }

/** Keys last until the tab closes unless the user asks to keep them on this device. */
export function loadCredentials(providerId: string): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem(KEYS + providerId) ?? localStorage.getItem(KEYS + providerId) ?? '{}') as Record<string, string>; } catch { return {}; }
}
export function saveCredentials(providerId: string, values: Record<string, string>, remember: boolean): void {
  try { sessionStorage.removeItem(KEYS + providerId); } catch { /* Storage is turned off. */ }
  try { localStorage.removeItem(KEYS + providerId); } catch { /* Storage is turned off. */ }
  if (Object.values(values).some(Boolean)) try { (remember ? localStorage : sessionStorage).setItem(KEYS + providerId, JSON.stringify(values)); } catch { /* Storage is full or turned off. */ }
}
export function isRemembered(providerId: string): boolean { try { return localStorage.getItem(KEYS + providerId) !== null; } catch { return false; } }
