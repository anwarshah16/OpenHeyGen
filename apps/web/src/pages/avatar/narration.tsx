import type {Asset} from '@openheygen/contracts';
import {bindConsent,hasConsent} from '@openheygen/studio-core';
import {Button,Notice} from '@openheygen/ui-theme';
import {useEffect,useRef,useState} from 'react';
import {useApp,useCollection} from '../../services.tsx';
import {ConsentFields,consentFrom,NO_CONSENT} from '../avatars/consent.tsx';
import {checkAudio} from '../common/check-audio.ts';
import {useTask} from '../common/use-task.ts';

/** Generated voices never carry a permission, so this lists recordings only. */
const usable=(asset:Asset)=>asset.kind==='audio' && hasConsent(asset);

/** Uploaded audio stays in memory until the speaker approves it and opens a project. */
export function useNarration(locked:boolean) {
  const {store}=useApp();
  const saved=useCollection('assets')?.filter(usable) ?? [];
  const input=useRef<HTMLInputElement>(null);
  const [recording,select]=useState<File|Asset>();
  const [draft,answer]=useState(NO_CONSENT);
  const [url,show]=useState('');
  const task=useTask();
  const upload=recording instanceof File;
  const file=upload ? recording : recording?.blob;
  useEffect(()=>{
    if(!file){show('');return;}
    const next=URL.createObjectURL(file);
    show(next);
    return ()=>URL.revokeObjectURL(next);
  },[file]);
  const choose=(value?:File|Asset)=>{
    task.cancel();answer(NO_CONSENT);select(undefined);
    if(value instanceof File)void task.run(async({signal})=>{
      await checkAudio(value);
      if(!signal.aborted)select(value);
    });
    else select(value);
  };
  async function save(signal:AbortSignal) {
    signal.throwIfAborted();
    if (!recording) throw Error('Choose a recording first.');
    if (!(recording instanceof File)) {
      const current=await store.assets.get(recording.id);
      if (!current || !usable(current) || current.createdAt!==recording.createdAt || current.consent?.attestedAt!==recording.consent?.attestedAt)
        throw Error('This recording or its permission changed. Choose a recording again.');
      return {id:current.id,discard:()=>Promise.resolve()};
    }
    const consent=consentFrom(draft);
    if (!consent) throw Error('Confirm whose voice is in this recording.');
    const asset=await store.addAsset({kind:'audio',name:recording.name,blob:recording});
    const discard=()=>store.assets.remove(asset.id);
    try {
      signal.throwIfAborted();
      await store.assets.put({...asset,consent:await bindConsent(consent,asset.blob)});
      return {id:asset.id,discard};
    } catch(error) {await discard();throw error;}
  }
  return {save,ready:!!recording && !task.busy && (!upload || !!consentFrom(draft)),name:recording?.name,body:
    <section aria-label="Narration" className="av-narration">
      <input hidden ref={input} type="file" accept="audio/*" aria-label="Narration file" disabled={locked}
        onChange={e=>{const next=e.target.files?.[0]; e.target.value=''; if(next)choose(next);}}/>
      <div className="av-audio-options">
        <Button type="button" disabled={locked} onClick={()=>input.current?.click()}>Upload audio</Button>
        {!!saved.length && <select className="input" disabled={locked} aria-label="Saved recording" value={upload?'':recording?.id??''}
          onChange={e=>choose(saved.find(a=>a.id===e.target.value))}>
          <option value="">Choose a saved recording</option>
          {saved.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
        </select>}
      </div>
      {task.busy && <p role="status">Checking audio…</p>}
      {task.error && <Notice tone="danger">{task.error}</Notice>}
      {recording && url ? <>
        <strong>{recording.name}</strong>
        <audio aria-label="Preview narration" controls src={url}/>
        <Button type="button" disabled={locked} onClick={()=>choose()}>Remove recording</Button>
        {upload && <ConsentFields subject="voice" value={draft} onChange={answer}/>}
      </>: <p>MP3, WAV or M4A · Up to 100 MB. Only use a voice you have permission to animate.</p>}
    </section>};
}
