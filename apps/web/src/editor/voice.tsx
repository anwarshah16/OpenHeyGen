/** Hearing and choosing voices. */
import type { Scene, Voice, VoiceChoice } from '@openheygen/contracts';
import { spokenText, voiceLocale, voiceSpeedRange, type BoundProvider } from '@openheygen/studio-core';
import { Button, IconButton, Notice, Slider } from '@openheygen/ui-theme';
import { AudioLines, Check, Pause, Play } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { SetupNotice, useVoices, voiceChoice } from '../pages/common/sources.tsx';
import { SearchBox } from '../pages/common/ui.tsx';
import { messageOf, progressText, useTask } from '../pages/common/use-task.ts';
import { useApp } from '../services.tsx';
import { localPreview, localVoiceId } from '../lib/voice/local.ts';
import { watchVoiceWithdrawals } from '../lib/voice/withdrawal.ts';
import { directionIssue, narration, voiceSourceKey } from '../lib/voice/narrate.ts';
import { SpeakerControls } from '../pages/voices/tuning.tsx';
import { useEditor } from './context.tsx';
import { percent } from './controls.tsx';
import { describeEstimate } from './generate.ts';
import { Popover } from './menu.tsx';
import { playSound, stopSound, stopSoundFor, usePlaying } from './sound.ts';

const SAMPLE = 'Hello. This is how I sound when I read your script.';
const MAX_SAMPLE = 160;
/** Enough of the script to judge the voice, cut at a word, because every character may cost money. */
export function sampleText(script: string, maxChars = MAX_SAMPLE): string {
  const limit = Math.max(1, Math.min(MAX_SAMPLE, maxChars));
  const text = script.replace(/\s+/g, ' ').trim() || SAMPLE;
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit + 1); const space = cut.lastIndexOf(' ');
  return cut.slice(0, space > limit / 2 ? space : limit).replace(/⟦(?:ipa|rec)[^⟧]*$/u,'').trimEnd();
}
/** Paid samples, kept until the page is reloaded so the same words in the same voice are never paid for twice. */
const samples = new Map<string, Blob>();
const sampleKey = (source: BoundProvider | null, v: VoiceChoice, text: string, language?: string) =>
  JSON.stringify([voiceSourceKey(source), v.voiceId, v.speed, v.pitch, v.pauseSec, v.tuning, text, language]);

export function VoiceSample({ scene, voice, source, className = 'ed-mini' }: { scene: Scene; voice: VoiceChoice; source: BoundProvider | null; className?: string }) {
  const { toast } = useApp(); const size = className === 'ed-mini' ? 13 : 16;
  const stage = source?.adapter.voice; const text = sampleText(spokenText(scene), stage?.maxChars);
  const language = voiceLocale(scene.language); const key = sampleKey(source, voice, text, language);
  // Share cached words, not a playback session. A duplicate line or the other panel may still be playing.
  const playback = `${useId()}:${scene.id}:${key}:${voice.volume}`;
  const playing = usePlaying(playback); const { run, busy, error, cancel, progress, warning } = useTask();
  useEffect(() => () => { cancel(); stopSoundFor(playback); }, [playback, cancel]);
  useEffect(() => {
    if (!stage?.lab?.isRevoked) return;
    return watchVoiceWithdrawals(voice.providerId, id => {
      if (id !== voice.voiceId) return;
      samples.delete(key);
      cancel();
      stopSoundFor(playback);
    });
  }, [stage, voice.providerId, voice.voiceId, key, playback, cancel]);
  if (!stage || !source || directionIssue(source, voice)) return null;
  const { name, location } = source.adapter.manifest; const { estimate: cost, make: speak } = narration(stage, voice, text, undefined, language, source.credentials);
  const play = (blob: Blob) => {
    if (stage.lab?.isRevoked?.(voice.voiceId)) {
      samples.delete(key);
      toast('This voice was withdrawn. Choose another voice.');
      return;
    }
    return playSound(playback, blob, voice.volume).catch((e: unknown) => toast(messageOf(e)));
  };
  const make = async (close?: () => void) => {
    const made = await run((ctx) => speak({ credentials: source.credentials, ...ctx }));
    if (made) { samples.set(key, made); close?.(); await play(made); }
  };
  const saved = samples.get(key); const free = cost.usd === 0 && location !== 'remote';
  if (saved || playing) return <button type="button" className={className} aria-label={playing ? 'Stop the sample' : `Play a sample of ${voice.name}`} title={playing ? 'Stop' : 'Play the sample again. No extra cost.'} onClick={() => (playing ? stopSound() : saved && void play(saved))}>{playing ? <Pause size={size} /> : <Play size={size} />}</button>;
  return <Popover label={`Hear a sample of ${voice.name}`} title={`Hear this script in ${voice.name}. ${free ? 'Free.' : `Cost: ${describeEstimate(cost)}.`}`} className={className} width={250} trigger={<Play size={size} />}>
    {(close) => <div className="ed-form">
      {location === 'browser' || source.adapter.manifest.id === localVoiceId
        ? <p className="small">{name} reads up to {text.length} characters for free. {source.adapter.manifest.dataSent}</p>
        : <p className="small">Sends {text.length} characters to {name}. Cost: {describeEstimate(cost)}. {cost.usd === null ? cost.note : ''}</p>}
      {busy ? <p role="status" className="small">{progressText(progress, 'Preparing your sample…')}</p> : null}
      {warning ? <Notice tone="warn">{warning}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {busy ? <Button block onClick={cancel}>Making the sample. Cancel</Button> : <Button variant="primary" block onClick={() => void make(close)}><Play size={15} />{error ? 'Try again' : 'Play sample'}</Button>}
    </div>}
  </Popover>;
}

/** The small voice button in the script panel. */
export function VoicePill({ scene }: { scene: Scene }) {
  const { state, openTool, voiceFor } = useEditor(); const { voice } = scene;
  return <span className="ed-pill">
    <button type="button" className="ed-pill-name" title={voice ? 'Change the voice' : 'Choose a voice'} onClick={() => { state.select(scene.id); openTool('avatar'); }}>{voice ? voice.name : 'Pick a voice'}</button>
    {voice ? <VoiceSample scene={scene} voice={voice} source={voiceFor(scene)} /> : null}
  </span>;
}

/** Settings shared by the script and voice direction panels. */
export function VoiceSliders({ scene, voice }: { scene: Scene; voice: VoiceChoice }) {
  const { state, voiceFor } = useEditor(); const source = voiceFor(scene);
  const range = voiceSpeedRange(source);
  const set = (patch: Partial<VoiceChoice>, key: string) => state.updateScene(scene.id, (s) => (s.voice ? { ...s, voice: { ...s.voice, ...patch } } : s), { key: `${key}:${scene.id}` });
  return <>
    {!source && <p className="small muted"><a href="#/settings?stage=voice">Connect the source for {voice.name}</a> to hear this voice.</p>}
    {range.min === range.max
      ? <p className="small muted">This model speaks at its natural speed.</p>
      : <Slider label="Speed" min={range.min} max={range.max} step={0.05} value={voice.speed} format={(v) => `${v.toFixed(2)}x`} onChange={(speed) => set({ speed }, 'speed')} />}
    {(voice.speed < range.min || voice.speed > range.max) && <Button onClick={() => set({ speed: 1 }, 'speed')}>Reset speed to 1×</Button>}
    <Slider label="Pitch" min={-6} max={6} step={.5} value={voice.pitch ?? 0} format={(v) => v ? v + ' semitones' : 'Natural'} onChange={pitch => set({ pitch: pitch || undefined }, 'pitch')} />
    <Slider label="Added pause" min={0} max={3} step={.1} value={voice.pauseSec ?? 0} format={(v) => v ? v.toFixed(1) + 's' : 'Auto'} onChange={pauseSec => set({ pauseSec: pauseSec || undefined }, 'pauseSec')} />
    <p className="small muted">Add … after a word for a pause. Auto leaves timing to the speaker. <a href="#/glossary/terms">Edit pronunciations</a></p>
    <SpeakerControls source={source} value={voice.tuning} change={tuning => set({ tuning }, 'tuning')} />
    <Slider label="Volume" min={0} max={1} step={0.05} value={voice.volume} format={percent} onChange={(volume) => set({ volume }, 'volume')} />
  </>;
}
export function VoiceSettingsButton({ scene }: { scene: Scene }) {
  const { state, openTool } = useEditor(); const { voice } = scene;
  return <Popover label="Voice settings" className="ed-mini" width={260} trigger={<AudioLines size={15} />}>{(close) => <div className="ed-form">
    {scene.audioAssetId ? <p className="small">This scene uses a recording. These controls apply to generated voices.</p> : <>
      <b className="ed-clip">{voice ? voice.name : 'No voice yet'}</b>
      {voice ? <><VoiceSliders scene={scene} voice={voice} /><p className="small muted">Volume changes immediately. Generate this scene again to hear other changes.</p></> : null}
      <Button block onClick={() => { close(); state.select(scene.id); openTool('avatar'); }}>{voice ? 'Change the voice' : 'Choose a voice'}</Button></>}
  </div>}</Popover>;
}

export function VoicePicker({ value, onPick }: { value: VoiceChoice | null; onPick: (v: VoiceChoice) => void }) {
  const { source, voices, loading, error, reload } = useVoices();
  const [query, setQuery] = useState(''); const [limit, setLimit] = useState(30);
  useEffect(() => setLimit(30), [query]);
  useEffect(() => {
    if (source?.adapter.voice?.lab?.isRevoked) return watchVoiceWithdrawals(source.adapter.manifest.id, reload);
  }, [source?.adapter, reload]);
  if (!source) return <SetupNotice stage="voice" purpose="Choosing a voice" />;
  const id = source.adapter.manifest.id; const range = voiceSpeedRange(source); const licences = voices ? source.adapter.notices?.() ?? [] : []; const q = query.trim().toLowerCase();
  const shown = voices?.filter((v) => !q || [v.name, v.language, v.gender, v.description].some((x) => x?.toLowerCase().includes(q))) ?? [];
  return <div className="ed-stack">
    {id === localVoiceId && <a href="#/voices">Set up or manage local voices</a>}
    {error ? <Notice tone="danger">{error} <Button onClick={reload}>Try again</Button></Notice> : null}
    {loading ? <p className="small muted" role="status">Getting voices from {source.adapter.manifest.name}</p> : null}
    {licences.map((n) => <Notice key={n} tone="warn">{n}</Notice>)}
    {voices ? <><SearchBox label="Search voices" value={query} onChange={setQuery} />
      {shown.length ? <ul className="ed-voices">{shown.slice(0, limit).map((v) => <VoiceRow key={v.id} provider={id} voice={v} chosen={value?.providerId === id && value.voiceId === v.id}
        onPick={() => onPick({ ...voiceChoice(id, v), speed: Math.min(range.max, Math.max(range.min, value?.speed ?? 1)), volume: value?.volume ?? 1, pitch: value?.pitch, pauseSec: value?.pauseSec, tuning: id === value?.providerId && source.adapter.voice?.tuning?.(source.credentials) ? value.tuning : undefined })} />)}</ul> : <p className="small muted">{voices.length ? 'No voices match. Try another word.' : 'This source has no voices yet.'}</p>}
      {shown.length > limit ? <Button block onClick={() => setLimit((l) => l + 60)}>Show more voices</Button> : null}</> : null}
  </div>;
}
function VoiceRow({ voice, provider, chosen, onPick }: { voice: Voice; provider: string; chosen: boolean; onPick: () => void }) {
  const { toast } = useApp(); const key = `voice:${provider}:${voice.id}`; const playing = usePlaying(key);
  const { busy, run, cancel, error } = useTask();
  useEffect(() => () => stopSoundFor(key), [key]);
  const preview = async () => {
    if (playing) return stopSound();
    if (busy) return cancel();
    const clip = provider === localVoiceId ? await run(() => localPreview(voice.id)) : voice.previewUrl;
    if (clip) await playSound(key, clip).catch((e: unknown) => toast(messageOf(e)));
  };
  return <li>
    {voice.previewUrl || provider === localVoiceId ? <IconButton label={playing || busy ? `Stop ${voice.name}` : `Play the free sample of ${voice.name}`} onClick={() => void preview()}>{playing || busy ? <Pause size={15} /> : <Play size={15} />}</IconButton> : <AudioLines size={15} className="ed-voice-icon" aria-hidden="true" />}
    {error && <span role="alert" className="small">{error}</span>}
    <button type="button" className="ed-voice" aria-pressed={chosen} onClick={onPick}><span><b>{voice.name}</b><span className="small muted">{[voice.language, voice.gender, voice.description].filter(Boolean).join(', ')}</span></span>{chosen ? <Check size={15} /> : null}</button>
  </li>;
}
