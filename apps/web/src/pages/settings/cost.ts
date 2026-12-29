import type { ProviderAdapter, Stage } from '@openheygen/contracts';
import type { Settings } from '../../settings.ts';
import { money } from '../common/format.ts';

/** About one minute of speech. */
const MINUTE_OF_TEXT = 'word '.repeat(150);
/** Uses the source's own estimate, never a number of ours. */
export function costNote(p: ProviderAdapter, stage: Stage, resolution: Settings['resolution'], credentials?: Readonly<Record<string, string>>): string {
  const say = (e: { usd: number | null; note: string } | undefined, unit: string) => !e ? 'Not known.' : e.usd ? `For ${unit}: ${money(e)}` : money(e);
  if (stage === 'voice') return say(p.voice?.estimate({ text: MINUTE_OF_TEXT, voiceId: '', speed: 1 }, credentials), 'one minute of speech');
  if (stage === 'talking-photo') return say(p.talkingPhoto?.estimate({ durationSec: 60, resolution }), `one minute at ${resolution}`);
  if (stage === 'image') return say(p.image?.estimate(), 'one picture');
  return p.manifest.location === 'remote' ? `Not known in advance. ${p.manifest.name} may charge your account by the amount of text.` : 'Free. It runs on your computer.';
}
