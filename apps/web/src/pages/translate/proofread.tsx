import { Button, Notice } from '@openheygen/ui-theme';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { DataNote, SetupNotice } from '../common/sources.tsx';
import { convert } from '../../modules/common/convert.ts';
import { useRender, useUrl, type Media } from '../../modules/common/files.tsx';
import { useApp } from '../../services.tsx';
import { download, fileName } from '../common/format.ts';
import { useTask } from '../common/use-task.ts';
import { pronunciations } from '../glossary/apply.ts';
import { locale } from '../glossary/locale.ts';
import { termStore } from '../glossary/terms.ts';
import { VoiceDialog } from '../voices/dialog.tsx';
import { SpeakerFace } from './speaker-face.tsx';
import { findSpeakers, suggestSpeakers } from './speakers.ts';
import { addDialogue, assignVoice, canDivide, changeCue, combine, divide, dubPlan, type DubCue, type DubOptions } from './dubbing.ts';
import { BackgroundAudio } from './background-audio.tsx';
import { LipSync } from './lipsync.tsx';
import { renderMix } from './dub-mix.ts';
import { dub, paintTranslation, subtitles, type PaintText } from './timed.ts';

interface Props {
  media: Media;
  language: string;
  rows: DubCue[];
  options?: DubOptions;
  setOptions?: (value: DubOptions) => void;
  paintText?: PaintText;
  onBusy?: (busy: boolean) => void;
  edit: (rows: DubCue[]) => void;
  disabled: boolean;
  seek: (seconds: number) => void;
}

export function Proofread({ rows, media, language, edit, disabled, seek, onBusy, options, setOptions, paintText }: Props) {
  const [picking, choose] = useState<number | string | null>(null);
  const [local, setLocal] = useState<DubOptions>({});
  const settings = options ?? local;
  const update = (change: Partial<DubOptions>) => (setOptions ?? setLocal)({ ...settings, ...change });
  const voice = settings.voice ?? null;
  const captions = settings.captions !== false;
  const [face, mark] = useState<number>();
  const [listening, listen] = useState<File>();
  const take = useUrl(listening && rows.some(row => row.recording === listening) ? listening : undefined);
  const [progress, report] = useState('');
  const detect = useTask();
  const choices = useId();
  const speakers = Array.from(new Set(rows.map(row => row.speaker?.trim()).filter((name):name is string => !!name)));
  const app = useApp(), prep = useTask(), saveAudio = useTask();
  const source = app.bound('voice'), stage = source?.adapter.voice;
  const synth = rows.some(c => !c.recording);
  const revoked = rows.some(c => !c.recording && stage?.lab?.isRevoked?.((c.voice ?? voice)?.voiceId ?? ''));
  const englishOnly = synth && source?.adapter.manifest.id === 'browser-voice' && language && !/^en(?:-|$)/i.test(locale(language) || language);
  const cache = useRef(new Map<string,Blob>());
  const providerId = source?.adapter.manifest.id;
  const unavailable = rows.some(row => !row.recording && (row.voice || voice) &&
    (row.voice ?? voice)?.providerId !== providerId);
  const say = pronunciations(termStore.use(), language, providerId);
  const provider = JSON.stringify([providerId,source?.credentials,rows.map(r => r.recording ? null : say(r.text))]);
  useEffect(() => { cache.current.clear(); },[providerId, media]);
  const [mix, setMix] = useState<Awaited<ReturnType<typeof renderMix>> & {
    rows: DubCue[]; settings:DubOptions; language:string; media: Media; provider:string;
  }>();
  const audio = mix?.rows === rows && mix.media === media && mix.settings === settings &&
    mix.language === language && mix.provider === provider && !revoked ? mix : undefined;
  const url = useUrl(audio?.wav);
  const dubbed = useMemo(() => audio &&
    new File([audio.wav], fileName(media.name + '-' + language, 'wav'), {type:'audio/wav'}),
    [audio,media.name,language]);
  const [saved, markSaved] = useState<Blob>();
  const revision = useMemo(() => ({rows, settings, language, media, paintText, provider, revoked}),
    [rows, settings, language, media, paintText, provider, revoked]);
  const job = useRender('Translated video', revision);
  useEffect(() => { job.reset(); }, [job.reset, revision]);
  const busy = job.busy || prep.busy || detect.busy || disabled;
  useEffect(() => { onBusy?.(job.busy || prep.busy || detect.busy); }, [job.busy, prep.busy, detect.busy, onBusy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);
  const wrong = rows.some((c) => !c.text.trim() || !Number.isFinite(c.start+c.end) || c.start < 0 || c.start >= media.seconds || c.end <= c.start || c.end > media.seconds + 0.001);
  const missing = rows.filter(c => !c.recording && !c.voice && !voice).length;
  const tooLong = media.seconds > 600 || rows.length > 200;
  const blocked = wrong || busy || !!missing || revoked || unavailable || !!englishOnly || (synth && !stage) || tooLong;
  const patch = (i: number, part: Partial<DubCue>) =>
    edit(rows.map((cue, j) => j === i ? changeCue(cue, part) : cue));
  const save = (vtt: boolean) => download(
    new Blob([subtitles(rows, vtt)], { type: vtt ? 'text/vtt' : 'application/x-subrip' }),
    fileName(media.name + '-' + language, vtt ? 'vtt' : 'srt'),
  );
  const burn = () => job.render((signal, tick) => {
    report('Rendering the captioned video…');
    return convert(media, {
      width:media.width, height:media.height, paint:paintTranslation(rows,true,paintText),
      paintTimes: rows.flatMap(row => [row.start, row.end]),
    }, signal, tick);
  });
  const build = async (signal: AbortSignal) => {
    if (audio) return audio.track;
    if (tooLong) throw Error('Dub up to ten minutes and 200 cues at a time.');
    const plan = dubPlan(rows, voice, providerId, say);
    for (const row of plan) if ('request' in row) row.request.language = locale(language) || language;
    const cacheKey = (index:number) => JSON.stringify([source?.credentials,index,plan[index],language]);
    const cached = plan.map((_,i) => cache.current.get(cacheKey(i)));
    const requests = plan.flatMap((row,i) => 'request' in row && !cached[i] ? [row.request] : []);
    if (requests.length) {
      if (!stage || !source) throw Error('Select a voice source or attach local recordings.');
      if (requests.some(r => r.text.length > stage.maxChars)) throw Error('A subtitle is too long for this voice. Shorten the cue.');
      const costs = requests.map(r => stage.estimate(r, source.credentials).usd);
      const cost = costs.includes(null) ? 'unknown' : '$' + costs.reduce<number>((n, v) => n + (v ?? 0), 0).toFixed(4);
      if ((source.adapter.manifest.location !== 'browser' || costs.some(c => c !== 0)) &&
        !confirm('Send ' + requests.length + ' subtitle texts to ' + source.adapter.manifest.name +
        ' for speech? Estimated cost ' + cost + '. Your recordings and video stay local.'))
        throw Error('Voice generation cancelled.');
    }
    const clips: Blob[] = [];
    for (const [i,row] of plan.entries()) {
      signal.throwIfAborted();
      if ('clip' in row) {
        clips.push(row.clip);
        continue;
      }
      if (!source || !stage || stage.lab?.isRevoked?.(row.request.voiceId))
        throw Error('Choose an available voice for cue ' + (i+1) + '.');
      const key = cacheKey(i);
      let clip = cached[i];
      if (!clip) {
        const status = 'Speaking cue ' + (i+1) + ' of ' + plan.length;
        report(status);
        clip = (await stage.speak(row.request, {
          signal, credentials:source.credentials,
          onProgress:p=>{ if (!signal.aborted && p.note) report(status + ' · ' + p.note); },
        })).audio;
        signal.throwIfAborted();
        cache.current.set(key,clip);
        if (cache.current.size > 200) cache.current.delete(cache.current.keys().next().value!);
      }
      clips.push(clip);
    }
    const rendered = await renderMix(media.seconds, rows, clips, signal, settings, report);
    signal.throwIfAborted();
    setMix({rows, settings, language, media, provider, ...rendered});
    return rendered.track;
  };
  const replace = () => job.render(async (signal, tick) => {
    if (!window.VideoEncoder || !window.AudioEncoder) throw Error('Video export needs a recent Chrome browser on HTTPS or localhost.');
    const track = await build(signal);
    report('Rendering the dubbed video…');
    return dub(media, rows, track, signal, tick, captions, paintText);
  });
  return <>
    <div className="tr-end">
      <h3>Review and edit · {rows.length} {rows.length === 1 ? 'cue' : 'cues'}</h3>
      <Button disabled={busy} onClick={() => choose(-1)}>{voice?.name ?? 'Choose dubbing voice'}</Button>
    </div>
    <p className="small muted">Set a default voice, override it by cue or attach authorized recordings. Lock a cue to protect its words and timing. Long lines speed up to fit, up to 2×, without raising pitch. Merging keeps the first voice. Dubbing replaces the entire soundtrack.</p>
    {rows.some(row => row.generated) && <p className="small muted">
      Changing the words, speaker or timing of a generated line clears its recording. Record it again under Dub with original voices.
    </p>}
    <div className="pg-row">
      {detect.busy ? <><span role="status">{progress}</span><Button onClick={detect.cancel}>Cancel detection</Button></> :
        <Button disabled={busy || wrong || rows.every(r => r.speaker?.trim()) || media.seconds > 60 || media.seconds < .2}
          onClick={() => void detect.run(async ({signal}) => {
            const turns = await findSpeakers(media, signal, report);
            signal.throwIfAborted();
            const next = suggestSpeakers(rows, turns);
            if (!next.some((row,i) => row !== rows[i])) throw Error('No speech matched the unlabeled cues. Check the times or name them by hand.');
            edit(next.map((cue, i) => cue === rows[i] ? cue : changeCue(rows[i]!, cue)));
          })}>Find speakers</Button>}
      <small>Suggest up to three speakers in clips up to one minute. First use downloads 6 MB. Your video stays here.{' '}
        <a href={import.meta.env.BASE_URL+'pyannote.LICENSE.txt'} target="_blank" rel="noreferrer">License</a></small>
    </div>
    {detect.error && <Notice tone="danger">{detect.error}</Notice>}
    <p className="small muted">Check each suggestion or enter names yourself. To dub two people at once, add another line at the same time and assign its speaker.</p>
    <datalist id={choices}>{speakers.map(name => <option key={name}>{name}</option>)}</datalist>
    {speakers.length > 0 && <div className="pg-row">
      {speakers.map(name => <Button key={name} disabled={busy || !rows.some(r => r.speaker?.trim() === name && !r.recording)}
        onClick={() => choose(name)}>Set voice for {name}</Button>)}
    </div>}
    <div className="tr-cues">
      {rows.map((row, i) => <article className="tr-cue" key={i}>
        <div className="pg-row">
          <Button onClick={() => seek(row.start)}>Cue {i + 1}</Button>
          {(['start', 'end'] as const).map(k => <label key={k}>
            {k === 'start' ? 'Start' : 'End'} (s){' '}
            <input type="number" min={0} max={media.seconds} step=".001" disabled={busy || row.locked}
              value={Number(row[k].toFixed(3))} onChange={e => patch(i, { [k]: Number(e.target.value) })} />
          </label>)}
          <Button variant="quiet" disabled={busy || row.locked || !!row.recording || !canDivide(row.text) || row.end - row.start < .2 || rows.length >= 1000} onClick={() => edit(divide(rows, i))}>Split</Button>
          <Button variant="quiet" disabled={busy || row.locked || rows[i+1]?.locked || row.speaker !== rows[i+1]?.speaker || !rows[i+1] || !!row.recording || !!rows[i+1]?.recording || row.end > (rows[i+1]?.start ?? 0)} onClick={() => edit(combine(rows, i))}>Merge next</Button>
        </div>
        <div className="pg-row">
          <Button variant="quiet" aria-label={(row.locked ? 'Unlock' : 'Lock')+' cue '+(i+1)} disabled={busy}
            onClick={() => patch(i,{locked:!row.locked})}>{row.locked ? 'Unlock cue' : 'Lock cue'}</Button>
          <label>Speaker <input className="input" disabled={busy} maxLength={48} placeholder="e.g. Alex" list={choices}
            aria-label={'Speaker for cue '+(i+1)} style={{width:'min(190px,100%)'}} value={row.speaker ?? ''}
            onChange={e => patch(i, { speaker:e.target.value })}/></label>
          <Button disabled={busy || wrong} onClick={() => mark(i)}>{row.face ? 'Review face' : 'Mark face'}</Button>
          <Button disabled={busy || rows.length >= 1000} onClick={() => edit(addDialogue(rows, i))}>Add overlapping line</Button>
          <Button variant="quiet" disabled={busy || row.locked || rows.length === 1}
            onClick={() => {if (confirm('Remove this cue and its recording?')) edit(rows.filter((_,j) => j !== i));}}>Remove cue</Button>
        </div>
        {row.overlap && <small>Possible simultaneous speakers · {row.overlap.join(', ')}</small>}
        <textarea rows={2} className="input" aria-label={'Cue ' + (i+1) + ' text'} dir="auto" value={row.text} disabled={busy || row.locked} onChange={e => patch(i, { text: e.target.value })}/>
        <div className="pg-row">
          {row.recording ? <>
            <span>{row.generated && 'Generated · '}{row.recording.name}</span>
            <Button variant="quiet" onClick={() => listen(listening === row.recording ? undefined : row.recording)}>
              {listening === row.recording ? 'Close player' : 'Listen to cue ' + (i + 1)}
            </Button>
            {listening === row.recording && take && <>
              <audio aria-label={'Recording for cue ' + (i + 1)} controls autoPlay src={take} style={{maxWidth:'100%'}}/>
              <a className="btn" href={take} download={row.recording.name}>Download recording</a>
            </>}
            <Button disabled={busy} onClick={() => patch(i, { recording: undefined })}>Remove recording</Button>
          </> : <>
            <Button disabled={busy} onClick={() => choose(i)}>{row.voice?.name ?? voice?.name ?? 'Set cue voice'}</Button>
            {row.voice && <Button variant="quiet" disabled={busy} onClick={() => patch(i, { voice: undefined })}>Use default</Button>}
            <label className="btn pg-file">Attach recording
              <input className="sr-only" type="file" accept="audio/*" disabled={busy} aria-label={'Recording for cue ' + (i + 1)}
                onChange={e => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (!f.type.startsWith('audio/') || f.size > 25 * 1024 ** 2) return prep.fail('Choose an audio file up to 25 MB.');
                  if (confirm('Do you have permission to use this recording and the voices in it for this dub? It stays in this browser.'))
                    patch(i, { recording: f });
                }} />
            </label>
          </>}
        </div>
      </article>)}
    </div>
    {wrong && <Notice tone="danger">Correct missing text and times outside the video.</Notice>}
    <div className="pg-row">
      <Button disabled={wrong} onClick={() => save(false)}>Download SRT</Button>
      <Button disabled={wrong} onClick={() => save(true)}>Download WebVTT</Button>
      <Button disabled={wrong || busy} onClick={() => void burn()}>Burn captions into video</Button>
    </div>
    <BackgroundAudio options={settings} update={update} disabled={busy} fail={prep.fail}/>
    <label className="pg-check"><input type="checkbox" disabled={busy} checked={captions} onChange={e => update({ captions:e.target.checked })} />Include captions in dubbed video</label>
    {synth && <>
      <SetupNotice stage="voice" purpose="Synthesized dubbing">You can also attach a recording to each line.</SetupNotice>
      <DataNote stage="voice"/>
      {(englishOnly || revoked || unavailable) && <Notice tone="warn">
        {revoked ? 'A voice was withdrawn. Select a new one.' : unavailable ? 'A selected voice belongs to another source.' : 'This voice source speaks English only.'}{' '}
        <a href="#/settings?stage=voice">Choose another voice source</a> or attach recordings.
      </Notice>}
    </>}
    {tooLong && <Notice tone="warn">Dub up to ten minutes and 200 cues at a time. Shorten the video or download the captions.</Notice>}
    {(prep.busy || job.busy) && <span role="status">{progress}</span>}
    {missing > 0 && <p className="small muted">{missing} {missing === 1 ? 'cue needs' : 'cues need'} a voice or recording.</p>}
    <div className="pg-row">
      {prep.busy ? <Button onClick={prep.cancel}>Cancel audio</Button> :
        <Button disabled={blocked || !!audio} onClick={() => prep.run(({ signal }) => build(signal))}>Preview dub</Button>}
      <Button variant="primary" disabled={blocked} onClick={replace}>Dub and export WebM</Button>
    </div>
    {prep.error && <Notice tone="danger">{prep.error}</Notice>}
    {prep.warning && <Notice tone="warn">{prep.warning}</Notice>}
    {audio?.warnings.map(message => <p className="small" key={message}>{message}</p>)}
    {audio && url && <div className="pg-row">
      <audio aria-label="Dub preview" style={{ maxWidth:'100%' }} controls src={url} />
      <a href={url} className="btn" download={fileName(media.name + '-' + language, 'wav')}>Download WAV</a>
      {dubbed && <LipSync media={media} dubbed={dubbed} />}
      <Button disabled={saveAudio.busy || saved === audio.wav} onClick={() => void saveAudio.run(async () => {
        await app.store.addAsset({kind:'audio', name:fileName(media.name+'-'+language,'wav'),blob:audio.wav});
        markSaved(audio.wav);
      })}>{saved === audio.wav ? 'Audio saved' : 'Save audio to library'}</Button>
    </div>}
    {saveAudio.error && <Notice tone="danger">{saveAudio.error}</Notice>}
    {face !== undefined && rows[face] && <SpeakerFace media={media} row={rows[face]} close={() => mark(undefined)}
      change={point => { patch(face,{face:point}); mark(undefined); }}/>}
    {picking !== null && <VoiceDialog open value={(typeof picking === 'number' ? rows[picking] : rows.find(r => r.speaker?.trim() === picking))?.voice ?? voice}
      onPick={v => {
        if (typeof picking === 'string') edit(assignVoice(rows,picking,v));
        else if (picking === -1) update({voice:v});
        else patch(picking, { voice: v });
        choose(null);
      }}
      onClose={() => choose(null)} />}
    {job.status}
  </>;
}
