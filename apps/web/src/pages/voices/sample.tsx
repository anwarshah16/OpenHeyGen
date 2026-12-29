import type { VoiceChoice } from '@openheygen/contracts';
import { Play, Pause } from 'lucide-react';
import { useEffect } from 'react';
import { directionIssue, narration, voiceSourceKey, type NarrationCache } from '../../lib/voice/narrate.ts';
import { watchVoiceWithdrawals } from '../../lib/voice/withdrawal.ts';
import { useApp } from '../../services.tsx';
import { money } from '../common/format.ts';
import { usePreview } from './preview.ts';

export function PlayVoice({
  voice,
  text = 'Here is a short sample of my voice.',
  localSample,
  label,
  onChoose,
  enhance = false,
  target = 0,
  language,
  cache,
  rendered,
  readyMade,
  disabled,
  onBusy,
  className,
}: {
  voice?: VoiceChoice | null;
  text?: string;
  localSample?: (text:string, signal:AbortSignal, speak:(words:string)=>Promise<Blob>)=>Promise<Blob>;
  label: string;
  className?: string;
  enhance?: boolean;
  target?: number;
  language?: string;
  cache?: NarrationCache;
  rendered?: Blob | null;
  /** Use the free sample of the source where the voice has one, instead of making `text`. */
  readyMade?: boolean;
  disabled?: boolean;
  onBusy?: (busy:boolean) => void;
  onChoose?: () => void;
}) {
  const app = useApp(),
    preview = usePreview();
  const source = app.bound('voice');
  const key = JSON.stringify([voiceSourceKey(source), voice, text, enhance, target, language]);
  const busy = preview.loading === key;
  useEffect(() => { onBusy?.(busy); }, [onBusy, busy]);
  useEffect(() => preview.clear, [key, rendered, preview.clear]);
  useEffect(() => { if (disabled) preview.stop(); }, [disabled, preview.stop]);
  useEffect(() => {
    if (!voice || !source?.adapter.voice?.lab?.isRevoked) return;
    return watchVoiceWithdrawals(voice.providerId, id => {
      if (voice.voiceId === id) preview.clear();
    });
  }, [voice?.providerId, voice?.voiceId, source?.adapter, preview.clear]);
  const play = () => {
    if (!voice) return onChoose?.();
    const stage = source?.adapter.voice;
    if (!stage || !source || source.adapter.manifest.id !== voice.providerId) {
      app.toast('Choose a voice from the active source first.');
      return;
    }
    const issue = directionIssue(source, voice);
    if (issue) {
      preview.clear();
      app.toast(issue);
      return;
    }
    void preview.toggle(key, async (ctx) => {
      if (rendered) return rendered;
      if (readyMade && voice.speed === 1 && !voice.pitch && !voice.tuning) {
        const listed = (await stage.listVoices({ credentials: source.credentials, ...ctx })).find(v => v.id === voice.voiceId);
        ctx.signal.throwIfAborted();
        if (listed?.previewUrl) return listed.previewUrl;
      }
      const { estimate, count, make } = narration(stage, voice, text, cache, language, source.credentials);
      if (
        count > 0 && (estimate.usd !== 0 || source.adapter.manifest.location === 'remote') &&
        !confirm(`Send this sample to ${source.adapter.manifest.name} in ${count} ${count === 1 ? 'part' : 'parts'}? Estimated cost is ${money(estimate)}`)
      )
        throw Error('Sample cancelled.');
      if (localSample && voice.providerId === 'browser-voice') {
        return localSample(text, ctx.signal, words =>
          narration(stage, voice, words, undefined, language).make({credentials: source.credentials, ...ctx}, {enhance, volume: voice.volume, target}));
      }
      return make({ credentials: source.credentials, ...ctx }, { enhance, volume: voice.volume, target });
    });
  };
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={play}
        disabled={disabled || !text.trim() || (!voice && !onChoose)}
        aria-busy={busy}
        aria-label={busy ? 'Cancel ' + label : preview.playing === key ? 'Stop ' + label : label}
        title={busy ? 'Cancel sample' : preview.playing === key ? 'Stop sample' : label}
      >
        {busy ? <i className="pg-spin" /> : preview.playing === key ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
      </button>
      {busy && <span role="status" className="small">{preview.progress?.note || 'Preparing a sample…'}</span>}
      {preview.error ? (
        <span role="alert" className="small">
          {preview.error}
        </span>
      ) : null}
    </>
  );
}
