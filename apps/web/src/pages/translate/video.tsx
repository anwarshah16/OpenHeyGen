import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Notice } from '@openheygen/ui-theme';
import { useApp } from '../../services.tsx';
import { inspect, useUrl, type Media } from '../../modules/common/files.tsx';
import { OpenEdit } from '../../modules/common/edits.tsx';
import { DraftBar, Example, useVideoInput } from '../../modules/common/media-draft.tsx';
import { voiceSample, type DubCue, type DubOptions } from './dubbing.ts';
import { ModelStorage } from './model-storage.tsx';
import { Visuals } from './visuals.tsx';
import { paintRegions, type Region } from './regions.ts';
import { SourceTiming } from './source.tsx';
import { Proofread } from './proofread.tsx';
import { LANGUAGES } from '../common/languages.ts';
import { canTranslateHere, copyForLanguage, localMessage, planReview, translateText } from './text.ts';
import { progressText, useTask } from '../common/use-task.ts';
import { useToolDraft } from '../common/tool-draft.ts';
import { publicFile } from '../common/public-file.ts';
import { DataNote, SetupNotice } from '../common/sources.tsx';
import { CaptionTranscription } from '../platform/caption-transcribe.tsx';
import { importCaptions } from '../platform/caption-track.ts';
import { postcardScript, readScriptFile } from './intake.ts';
import type { pendingVideo } from './transfer.ts';
import { recording, spokenCues, track, updateTrack, type TranslationDraft } from './video-draft.ts';

const LocalDubbing = lazy(() => import('./local-dubbing.tsx'));
interface VideoDraft extends TranslationDraft {
  titles?: Record<string, Region[]>;
  dubbingOpen?: boolean;
  transcript?: NonNullable<TranslationDraft['transcript']> & { aligned?: boolean };
}
interface LegacyDraft {
  media: Media;
  original: string;
  languages: string[];
  time: number;
  dubbingOpen?: boolean;
  draft: {
    active: string;
    cues: DubCue[];
    results: Record<string, DubCue[]>;
    options: Record<string, DubOptions>;
    titles?: VideoDraft['titles'];
    transcript?: VideoDraft['transcript'];
  };
}

/** The earlier editor saved each language's words and settings in separate records. */
async function reopen(saved: LegacyDraft): Promise<VideoDraft> {
  if (!saved?.draft || !Array.isArray(saved.draft.cues) || !Array.isArray(saved.languages) || !(saved.media?.blob instanceof Blob))
    throw Error('Could not read the saved video.');
  const media = await inspect(saved.media.blob, saved.media.name);
  const { cues, results, options, active, transcript, titles } = saved.draft;
  const value = recording(saved.languages, saved.original || '', { ...media, assetId: saved.media.assetId });
  for (const [language, rows] of Object.entries({ ...results, '': cues })) {
    if (!Array.isArray(rows)) throw Error('Could not read the saved subtitles.');
    const settings = options?.[language] ?? {};
    // Early samples were row numbers. Resolve them before a split or merge moves the row.
    if (settings.samples) for (const [name, sample] of Object.entries(settings.samples)) {
      if (typeof sample !== 'number') continue;
      const source = cues[sample];
      if (source) settings.samples[name] = voiceSample(source);
      else delete settings.samples[name];
    }
    value.tracks.set(language, { rows, options: settings });
  }
  return { ...value, titles, transcript, active: value.tracks.has(active) ? active : '',
    position: Math.max(0, Math.min(media.seconds, saved.time || 0)), dubbingOpen: saved.dubbingOpen };
}

export function useVideoTranslation(targets: string[], incoming: ReturnType<typeof pendingVideo>) {
  const app = useApp(), task = useTask(), transcription = useTask(), source = app.bound('translate');
  const draft = useToolDraft<VideoDraft>('translation-video', recording(targets, ''));
  const { media, active, tracks, original, languages, transcript, titles = {}, dubbingOpen = false } = draft.value;
  const current = tracks.get(active)!;
  const cues = tracks.get('')!.rows;
  const video = useRef<HTMLVideoElement>(null);
  const [rendering, setRendering] = useState(false);
  const sampleEnd = useRef<number | undefined>(undefined);
  const [drawing, setDrawing] = useState(false);
  const [recordingVoices, setRecording] = useState(false);
  const busy = task.busy || transcription.busy || draft.saving || !draft.ready;
  const locked = busy || rendering || drawing || recordingVoices;
  const f = useVideoInput(file => draft.set(recording(languages, original, file)));
  const url = useUrl(media?.blob);
  const from = original || transcript?.language || '';
  const target = active || (languages.length === 1 ? languages[0]! : '');
  const regions = Object.hasOwn(titles, target) ? titles[target] : undefined;
  const paintText = useMemo(() => regions?.length ? paintRegions(regions) : undefined, [regions]);
  const seek = (seconds: number, end?: number) => {
    const player = video.current;
    if (!player) return;
    sampleEnd.current = end;
    player.currentTime = seconds;
    if (end !== undefined) void player.play().catch(error => {
      if (error.name !== 'AbortError') task.fail('The sample could not play. Check the sound in the original video.');
    });
  };
  const edit = (rows: DubCue[]) => draft.set(previous => updateTrack(previous, active, { rows }));
  const setOptions = (options: DubOptions) => draft.set(previous => updateTrack(previous, active, { options }));
  const consumed = useRef(false);
  useEffect(() => {
    if (!draft.ready || !incoming || consumed.current) return;
    consumed.current = true;
    let rows: DubCue[] = [];
    if (incoming.subtitles) {
      try { rows = spokenCues(importCaptions(incoming.subtitles, 'captions.srt', incoming.media.seconds)); }
      catch { task.fail('The saved captions could not be loaded. Import a caption file or transcribe this video.'); }
    }
    // Undo can bring back the previous saved video. Opening an input never overwrites that saved copy.
    draft.set(recording(incoming.language ? [incoming.language] : targets, '', incoming.media, rows));
  }, [draft.ready, draft.set, incoming, targets, task.fail]);

  const pending = languages.filter(language => !tracks.has(language));
  const selected = pending.length ? pending : languages;
  const local = canTranslateHere(from, selected);
  const ready = !!(source?.adapter.translate || local) && !!languages.length && !!cues.length && !locked && cues.every(row => row.text.trim());
  const translate = (here = !source?.adapter.translate) => task.run(async ctx => {
    if (!ready) return;
    const provider = here ? null : source;
    const plans = selected.map(language => ({ language, ...planReview(cues, tracks.get(language)?.rows) }));
    const count = plans.reduce((sum, p) => sum + p.lines.length, 0);
    if (!count) throw Error('All selected cues are locked. Unlock a cue to translate it again.');
    if (selected.some(l => tracks.has(l)) &&
      !confirm('Replace the unlocked cues and recordings in the selected languages? Locked cues stay as reviewed.')) return;
    if (here && !confirm(localMessage)) return;
    if (provider?.adapter.manifest.location === 'remote' &&
      !confirm(`Send ${count} subtitle lines to ${provider.adapter.manifest.name} for ${selected.join(', ')}? The charge is unknown. Your video stays here.`)) return;
    for (const plan of plans) {
      if (!plan.lines.length) continue;
      const values = await translateText(plan.lines, from, plan.language, provider, ctx);
      ctx.signal.throwIfAborted();
      draft.set(previous => updateTrack(previous, plan.language, { rows: plan.apply(values) }));
    }
  });
  const link = () => {
    const address = prompt('Paste a direct HTTPS link to a video you have rights to use. Your browser will request the file without credentials.');
    if (address) void task.run(async ({ signal }) => {
      const blob = await publicFile(address, 512, signal);
      signal.throwIfAborted();
      const selected = await inspect(blob, new URL(address).hostname);
      signal.throwIfAborted();
      draft.set(recording(languages, original, selected));
    });
  };
  const reset = (rows: DubCue[], words?: VideoDraft['transcript']) => draft.set({
    ...recording(languages, original, media, rows), titles, dubbingOpen, transcript: words,
  });
  const remove = () => {
    task.cancel();
    transcription.cancel();
    draft.set(recording(languages, original));
  };
  const load = (file: File, reviewed = false) => task.run(async ({ signal }) => {
    const rows = await readScriptFile(file, media!.seconds);
    signal.throwIfAborted();
    if (reviewed && active) {
      if (confirm(`Replace all ${active} cues and recordings with this reviewed script? The new lines will be locked.`))
        edit(rows.map(row => ({ ...row, locked: true })));
    } else if (!cues.length || confirm('Replace all existing cues and recordings with the new script?')) reset(rows);
  });
  const open = <OpenEdit<LegacyDraft> id="translation" disabled={locked} load={async saved => {
    draft.set(await reopen(saved));
  }}/>;
  const work = <>
    {f.input}
    {(media || draft.canUndo || draft.canRedo || draft.error) && <DraftBar draft={draft} locked={locked}
      snapshot={() => ({ ...draft.value, position: video.current?.currentTime ?? draft.value.position })}/>}
    {(task.error || task.warning) && <Notice tone="danger">{task.error ?? task.warning}</Notice>}
    {task.busy && <div className="pg-row">
      <span role="status">{progressText(task.progress, 'Reading the file…')}</span>
      <Button onClick={task.cancel}>Cancel</Button>
    </div>}
  </>;
  const example = <Example load={async (blob, name) => {
    const file = await inspect(blob, name);
    draft.set(recording(languages.length ? languages : ['Spanish'], 'English', file, postcardScript(file.seconds)));
  }}/>;
  const view = media ? (
    <section className="tr-card" aria-label="Source video">
      <div className="tr-top">
        <h2>{media.name}</h2>
        <Button disabled={locked} onClick={remove}>Choose something else</Button>
      </div>
      <SourceTiming key={`timing:${url}`} media={media} />
      <video controls playsInline src={url || undefined} ref={video}
        onPause={() => { sampleEnd.current = undefined; }}
        onTimeUpdate={e => {
          if (sampleEnd.current !== undefined && e.currentTarget.currentTime >= sampleEnd.current) e.currentTarget.pause();
        }}
        onLoadedMetadata={e => { e.currentTarget.currentTime = draft.value.position; }}
        style={{ width: '100%', maxHeight: 360, background: '#111', borderRadius: 12 }}/>
      <Visuals key={`visuals:${target}:${url}`} video={video} media={media} regions={regions ?? []} paint={paintText} from={from} target={target}
        onEdit={value => draft.set(previous => ({...previous, titles: {...titles, [target]: value}}))}
        disabled={busy || rendering || recordingVoices} onBusy={setDrawing}/>
      <div className="pg-row">
        <label className="btn pg-file">
          Import subtitles or script
          <input type="file" aria-label="Import subtitles or script" className="sr-only" disabled={locked}
            accept=".srt,.vtt,.txt,.md" onChange={e => {
              const file = e.target.files?.[0];
              if (file) void load(file);
              e.target.value = '';
            }}/>
        </label>
        {!cues.length && <Button disabled={locked}
          onClick={() => reset([{ start: 0, end: media.seconds, text: '' }])}>Type a voiceover</Button>}
      </div>
      <CaptionTranscription key={`captions:${url}`} media={media} task={transcription} locked={locked} language={original}
        onWords={(words, language) => draft.replace(previous => ({ ...previous, transcript: { words, language } }))}
        onCues={lines => reset(spokenCues(lines))}/>
      <ModelStorage busy={locked}/>
      <details className="tr-visuals" open={dubbingOpen} onToggle={e => {
        const open = e.currentTarget.open;
        if (open !== dubbingOpen) draft.replace(previous => ({ ...previous, dubbingOpen: open }));
      }}>
        <summary>Dub with original voices on your computer{recordingVoices && !dubbingOpen && ' · Working · Open to cancel'}</summary>
        {(dubbingOpen || recordingVoices) && <Suspense fallback={<p role="status">Opening dubbing…</p>}>
          <LocalDubbing key={url} media={media} source={cues} rows={current.rows} original={original} target={active}
            options={current.options} setOptions={setOptions} edit={edit} seek={seek} onBusy={setRecording}
            disabled={busy || drawing || rendering}
            transcript={(words, language, rows, aligned) => reset(rows, { words, language, aligned })}/>
        </Suspense>}
      </details>
      {transcript && <details className="tr-words">
        <summary>{transcript.language} · {transcript.words.length} word timings{transcript.aligned && ' · refined'}</summary>
        <p className="small muted">Original transcript. Select a word to check its timing in the video.</p>
        {transcript.words.map(({text,timestamp:[start,end]},i)=>
          <Button key={i} disabled={start===null} onClick={()=>{if(start!==null) seek(start);}}>
            {text.trim()} <small>{start?.toFixed(2) ?? '…'}–{end?.toFixed(2) ?? '…'} s</small>
          </Button>)}
      </details>}
      <p className="small muted">
        SRT and WebVTT keep their times. Text and Markdown divide the video by paragraph length.
        Set a language above to translate automatically, or make a copy below and edit it yourself.
      </p>
      {!local && <SetupNotice stage="translate" purpose="Automatic translation">Save the draft before leaving to keep your video.</SetupNotice>}
      <DataNote stage="translate"/>
      {current.rows.length > 0 && <>
        <p className="small muted">English to Spanish works on this device with a 120 MB download on first use.
          {' '}{source?.adapter.translate ? `Translate uses ${source.adapter.manifest.name}.` :
          <>For other languages, <a href="#/settings?stage=translate">connect a translation source</a> or edit a manual copy.</>}
        </p>
        {pending.length > 0 && pending.length < languages.length && <small>
          Translate will add {pending.join(', ')} and keep your existing drafts.
        </small>}
        {source?.adapter.translate && local && <Button disabled={!ready} onClick={() => void translate(true)}>Translate on this device</Button>}
        <div className="tr-pills">
          {[...tracks.keys()].map(key => (
            <button key={key} disabled={locked} aria-pressed={active === key}
              onClick={() => draft.replace(previous => ({ ...previous, active: key }))}>
              {key || 'Original'}
            </button>
          ))}
        </div>
        <label className="field">Create a manual translation
          <select className="input" disabled={locked} value="" onChange={e => {
            const target = e.target.value;
            if (!target) return;
            draft.set(previous => updateTrack(previous, target, track(cues.map(copyForLanguage))));
          }}>
            <option value="">Copy the original and edit locally…</option>
            {LANGUAGES.filter(l => !tracks.has(l) && l !== from).map(l => <option key={l}>{l}</option>)}
          </select>
        </label>
        {active && <div className="pg-row">
          <label className="btn pg-file">Import reviewed {active} subtitles
            <input className="sr-only" type="file" disabled={locked} accept=".srt,.vtt" onChange={e => {
              const file = e.target.files?.[0];
              if (file) void load(file, true);
              e.target.value = '';
            }}/>
          </label>
          <span className="small muted">Lock the exact text and timing from SRT or WebVTT.</span>
        </div>}
        {tracks.size > 1 && <p className="small muted">Each language keeps its own words, voices and timing. Importing a new source script clears all languages.</p>}
        <Proofread key={active + url} rows={current.rows} options={current.options} media={media} language={active || from}
          disabled={busy || drawing || recordingVoices} paintText={paintText}
          onBusy={setRendering} edit={edit} setOptions={setOptions} seek={seek}/>
      </>}
    </section>
  ) : null;
  return { ...f, media, view, ready, translate, link, work, remove, draft, locked, example, open };
}
