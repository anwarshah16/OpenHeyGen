import {bindConsent, checkPermission} from '@openheygen/studio-core';
/** Use a recording instead of a generated voice: upload a file or record here. */
import type { Asset, Consent, Scene } from '@openheygen/contracts';
import { decodeAudio, encodeWav, hasConsent } from '@openheygen/studio-core';
import { Button, IconButton, Modal, Notice } from '@openheygen/ui-theme';
import { AudioLines, Mic, Pause, Play, Square, Trash2, TriangleAlert, Scissors } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ConsentFields, consentFrom, NO_CONSENT } from '../pages/avatars/consent.tsx';
import { messageOf, useTask } from '../pages/common/use-task.ts';
import { useApp, useCollection } from '../services.tsx';
import { useCapture } from './capture.ts';
import { useEditor } from './context.tsx';
import { clock } from './geometry.ts';
import { COUNT_FROM } from './prompter.ts';
import { Prompter, usePrompter } from './prompter.tsx';
import { playSound, stopSound, usePlaying } from './sound.ts';

const RecordingCleaner = lazy(async () => ({default:(await import('../pages/cleanup/workspace.tsx')).RecordingCleaner}));
import { checkAudio } from '../pages/common/check-audio.ts';
export { checkAudio };

/** A cloned or borrowed voice can harm someone as much as a borrowed face, so both need an answer first. */
function VoiceConsent({ name, action, onAgree }: { name: string; action: string; onAgree: (consent: Consent) => Promise<void> }) {
  const [draft, setDraft] = useState(NO_CONSENT); const task = useTask(); const consent = consentFrom(draft);
  return <form className="pg-form" onSubmit={(e) => { e.preventDefault(); if (consent) void task.run(() => onAgree(consent)); }}>
    <p className="muted">{name}</p>
    <ConsentFields subject="voice" value={draft} onChange={setDraft} />
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
    <Button type="submit" variant="primary" disabled={!consent || task.busy}>{action}</Button>
  </form>;
}

/** Two buttons in the script panel lead here, so the file picker and the windows are shared. */
export function useSceneAudio(scene: Scene): { upload(): void; record(): void; dialogs: ReactNode } {
  const { store, toast } = useApp(); const { state } = useEditor(); const [recording, setRecording] = useState(false); const [ready, setReady] = useState<{ name: string; blob: Blob } | null>(null); const input = useRef<HTMLInputElement>(null);
  const attach = async (consent: Consent) => {
    if (!ready) return;
    // The recording goes with the project, even after its scene lets go of it.
    const asset = await store.addAsset({ kind: 'audio', ...ready }); await store.assets.put({ ...asset, consent: await bindConsent(consent,asset.blob), ownerId: state.getSnapshot().project.id });
    state.updateScene(scene.id, { audioAssetId: asset.id }); setReady(null);
  };
  return { upload: () => input.current?.click(), record: () => setRecording(true), dialogs: <>
    <input ref={input} type="file" accept="audio/*" hidden aria-label="Upload audio" onChange={(e) => {
      const file = e.target.files?.[0]; e.target.value = '';
      if (file) checkAudio(file).then(() => setReady({ name: file.name, blob: file })).catch((x: unknown) => toast(messageOf(x)));
    }} />
    <Modal title="Record narration" width={640} open={recording} onClose={() => setRecording(false)}><Recorder script={scene.script} onUse={async (blob) => { setRecording(false); setReady({ name: 'Recording', blob }); }} /></Modal>
    <Modal title="Before you use this recording" open={ready !== null} onClose={() => setReady(null)}><VoiceConsent name={ready?.name ?? ''} action="Use this recording" onAgree={attach} /></Modal>
  </> };
}

/** Shown in place of the voice when a scene uses a recording. */
export function RecordingPill({ scene }: { scene: Scene }) {
  const { state } = useEditor(); const { store, toast } = useApp(); const asset = useCollection('assets')?.find((a) => a.id === scene.audioAssetId); const [asking, setAsking] = useState(false);
  const [cleaning,clean] = useState<Asset|null>(null);
  const applyClean = async (blob:Blob,name:string) => {
    const valid = () => state.getSnapshot().project.scenes.find(s=>s.id===scene.id)?.audioAssetId===cleaning?.id;
    if (!cleaning || !valid()) throw Error('The source recording changed. Reopen Recording cleanup.');
    const original = await store.assets.get(cleaning.id);
    if (!original || !hasConsent(original)) throw Error('Confirm permission for the original recording first.');
    await checkPermission(store,original,'derive');
    const asset = await store.addAsset({kind:'audio',blob,name});
    try {
      await store.assets.put({...asset,ownerId:state.getSnapshot().project.id,consent:await bindConsent({...original.consent!,derivedFrom:original.id},blob)});
      if (!valid()) throw Error('The source recording changed. Reopen Recording cleanup.');
      state.updateScene(scene.id,{audioAssetId:asset.id});
      clean(null);
    } catch (error) { await store.assets.remove(asset.id); throw error; }
  };
  const key = `recording:${scene.id}`; const playing = usePlaying(key); const name = asset?.name ?? 'Recording';
  return <span className="ed-pill">
    <span className="ed-pill-name" title={`${name}. The script is used only for captions.`}><AudioLines size={12} aria-hidden="true" /> {name}</span>
    <button type="button" className="ed-mini" disabled={!asset} aria-label={playing ? 'Stop the recording' : 'Play the recording'} onClick={() => (playing ? stopSound() : asset && void playSound(key, asset.blob).catch((e: unknown) => toast(messageOf(e))))}>{playing ? <Pause size={13} /> : <Play size={13} />}</button>
    {asset && !hasConsent(asset) ? <button type="button" className="ed-mini ed-bad" aria-label="Confirm whose voice this is" title="Confirm whose voice this is before you use it" onClick={() => setAsking(true)}><TriangleAlert size={13} /></button> : null}
    {asset && hasConsent(asset) && <button type="button" className="ed-mini" aria-label="Clean up recording" title="Clean up recording" onClick={()=>{stopSound();clean(asset);}}><Scissors size={13}/></button>}
    {cleaning && <Modal open title="Recording cleanup" width={920} onClose={()=>clean(null)}>
      <Suspense fallback={<p>Opening Recording cleanup…</p>}><RecordingCleaner file={cleaning} apply={applyClean}/></Suspense>
    </Modal>}
    <button type="button" className="ed-mini" aria-label="Remove the recording" title="Remove the recording and use a generated voice" onClick={() => { stopSound(); state.updateScene(scene.id, { audioAssetId: null }); }}><Trash2 size={12} /></button>
    <Modal title="Whose voice is this?" open={asking} onClose={() => setAsking(false)}><VoiceConsent name={name} action="Confirm" onAgree={async (consent) => { if (asset) await store.assets.put({ ...asset, consent:await bindConsent(consent,asset.blob) }); setAsking(false); }} /></Modal>
  </span>;
}

export function Recorder({ script, onUse, local = false }: { local?:boolean; script: string; onUse: (blob: Blob) => Promise<void> }) {
  const capture = useCapture('microphone'); const prompter = usePrompter(); const reading = !!script.trim();
  const [take, review] = useState<{blob:Blob;seconds:number}>();
  const [error,setError] = useState<string>();
  const [busy,setBusy] = useState(false);
  const playing = usePlaying('recorder');
  useEffect(()=>()=>stopSound(),[]);
  const start = async () => {
    setError(undefined);
    stopSound();
    const made = await capture.record(true, reading && prompter.settings.countdown ? COUNT_FROM : 0);
    if(!made) return;
    setBusy(true);
    try {
      const audio = await decodeAudio(made.blob);
      review({blob:encodeWav(audio),seconds:audio.durationSec});
    } catch { setError('The recording was empty or could not be read. Check your microphone, then record again.'); }
    finally { setBusy(false); }
  };
  return <>
    {reading ? <Prompter script={script} phase={capture.active ? 'recording' : capture.busy ? 'waiting' : 'idle'} count={capture.count} {...prompter} /> : local ? null : <p className="muted">Tip: write your script first, so you can read it here while you record.</p>}
    {error || capture.error ? <Notice tone="danger">{capture.error ?? error}</Notice> : null}
    <p className="ed-clock" role="timer">{clock(capture.active ? capture.seconds : take?.seconds ?? 0)}</p>
    <div className="ed-row">
      {capture.busy ? <>
        {capture.active && <Button variant="primary" onClick={capture.finish}><Square size={15}/>Stop</Button>}
        <Button onClick={capture.discard}>{capture.active?'Cancel recording':capture.count?'Cancel countdown':'Cancel request'}</Button>
      </> : <>
        <Button variant={take?'default':'primary'} disabled={busy} onClick={()=>void start()}><Mic size={15}/>{take?'Record again':'Start recording'}</Button>
        {take && <>
          <IconButton outlined label={playing ? 'Stop' : 'Play the recording'} onClick={() => (playing ? stopSound() : void playSound('recorder', take.blob).catch((e: unknown) => setError(messageOf(e))))}>{playing ? <Pause size={16} /> : <Play size={16} />}</IconButton>
          <Button variant="primary" disabled={busy} onClick={() => { setBusy(true);stopSound();onUse(take.blob).catch((e: unknown) => { setError(messageOf(e)); setBusy(false); }); }}>Use recording</Button>
        </>}
      </>}
    </div>
    {local ? <p className="small muted">The recording stays in this browser. Keep it under ten minutes.</p> : <p className="small muted">The recording stays in this browser until you generate. It is then sent to the AI source that animates the photo, if you chose one.</p>}
  </>;
}
