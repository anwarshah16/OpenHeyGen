import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CloudUp } from '../../shell/icons.tsx';
import { useCollection } from '../../services.tsx';
import { useTask } from '../../pages/common/use-task.ts';
import { useToolDraft } from '../../pages/common/tool-draft.ts';
import { inspect, useUrl, type Media } from '../common/files.tsx';
import { DraftBar, Example, useVideoInput } from '../common/media-draft.tsx';
import { bindChoices } from './control.js';
import { preparePlayer, playerFile, questionTime, goals, reached, timings, type Choice, type Next, type NextSteps, type PlayerData } from './export.ts';
import { Drop } from '../common/float.tsx';
import { Pic, Switch } from '../common/parts.tsx';
import { AppPage } from '../frame.tsx';
import './interactive.css';

// A blob iframe would inherit the deployed page's restriction on inline scripts.
function Preview({data}:{data:PlayerData}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(()=>bindChoices(root.current!,data),[data]);
  return <div ref={root} className="iv-player" aria-label="Interactive player">
    <div className="iv-stage">
      <video controls playsInline tabIndex={0}/>
      <section hidden/>
    </div>
    <button data-restart="" className="md-btn">Restart</button>
    <p role="alert"/>
  </div>;
}

type Video = Pick<Media, 'name' | 'blob'>;
type Branch = Choice & { video?: Video };
type Step = Next & { video?: Video };
interface Document {
  media?: Media;
  ask: string;
  when: string;
  second: number;
  side: string;
  list: Branch[];
  /** Older drafts do not have it. */
  next?: NextSteps<Step>;
}

function UploadBranch({choose}: {choose: (media: Media) => void}) {
  const file = useVideoInput(choose);
  return <div className="iv-upload">
    {file.input}
    <button className="md-btn" type="button" onClick={file.choose}>Upload a branch video</button>
  </div>;
}
function PickVideo({label, value, videos, assets, choose}: {
  label: string;
  value?: string;
  videos: Map<string, Video>;
  assets?: { id: string; name: string; blob: Blob }[];
  choose: (picked: { assetId: string; video?: Video }) => void;
}) {
  return <>
    <select className="input" aria-label={label} value={value??''} onChange={e=>{
      const assetId = e.target.value;
      const video = videos.get(assetId) ?? assets?.find(asset=>asset.id===assetId);
      choose({assetId,video:video && {name:video.name,blob:video.blob}});
    }}>
      <option value="">Choose a library video</option>
      {[...videos].filter(([id])=>!assets?.some(asset=>asset.id===id)).map(([id,video])=>
        <option key={id} value={id}>{video.name} · In this draft</option>)}
      {assets?.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
    <UploadBranch choose={({name,blob})=>choose({assetId:crypto.randomUUID(),video:{name,blob}})}/>
    {value && assets && !videos.has(value) && <p role="alert">The saved video is missing. Choose another video.</p>}
  </>;
}
const initial: Document = {
  ask: 'What would you like to see next?', when: timings[2]!, second: 0, side: 'Bottom',
  list: [{ id:1, text:'Watch again', goal:goals[0]!, time:0 }, { id:2, text:'Finish', goal:goals[3]! }],
};

export default function InteractiveScreen() {
  const draft = useToolDraft('viewer-choices', initial);
  const { media, ask, when, second, side, list, next = {} } = draft.value;
  const field = useRef('');
  const edit = (patch: Partial<Document>, key = '') => {
    const update = key && field.current === key && !draft.saved && !draft.canRedo ? draft.replace : draft.set;
    field.current = key;
    update(old => {
      const doc = { ...old, ...patch };
      if (!doc.next) return doc;
      // The buttons of a video that no button leads to any more go with it. Undo brings them back.
      const ids = reached(doc.list, doc.next);
      return { ...doc, next: Object.fromEntries(Object.entries(doc.next).filter(([id]) => ids.includes(id))) };
    });
  };
  const file = useVideoInput(media => edit({media}));
  const task = useTask();
  const assets = useCollection('assets')?.filter(a=>a.kind==='video');
  const [player,setPlayer] = useState<{blob:Blob;doc:Document;data:PlayerData}>();
  const preview = useRef<HTMLVideoElement>(null);
  const source = useUrl(media?.blob);
  const url = useUrl(player?.doc === draft.value ? player.blob : undefined);
  // A finished player contains all the encoded videos. Release it when its draft is replaced.
  useEffect(() => { if (player && player.doc !== draft.value) setPlayer(undefined); }, [player,draft.value]);
  // Old drafts stored only library IDs. Keep a private copy of each active branch on the next save.
  const snapshot = () => {
    const keep = <T extends Branch | Step>(choice: T): T => {
      if (!choice.assetId || choice.video) return choice;
      const asset = assets?.find(item => item.id === choice.assetId);
      return asset ? {...choice, video: {blob:asset.blob, name:asset.name}} : choice;
    };
    const resolved = list.map(choice => choice.goal === 'Another video' ? keep(choice) : choice);
    const later = Object.entries(next).map(([id,steps]) => [id, steps.map(keep)] as const);
    return resolved.some((choice,i) => choice !== list[i]) || later.some(([id,steps]) => steps.some((step,i) => step !== next[id]![i]))
      ? {...draft.value, list:resolved, next:Object.fromEntries(later)} : draft.value;
  };
  const branches = reached(list, next);
  const videos = new Map<string, Video>();
  for (const {assetId, video:own} of [...list.filter(c => c.goal === 'Another video'), ...branches.flatMap(id => next[id] ?? [])]) {
    if (!assetId || videos.has(assetId)) continue;
    const video = own ?? assets?.find(asset => asset.id === assetId);
    if (video) videos.set(assetId, video);
  }
  const bytes = [...videos.values()].reduce((n,video) => n + video.blob.size, media?.blob.size ?? 0);
  const oversized = bytes > 100 * 1024 ** 2;
  const missingBranch = branches.some(id => !videos.has(id));
  const mode = timings.indexOf(when);
  const duration = media?.seconds ?? 0;
  const at = duration ? questionTime(duration,mode,Math.max(0,Math.min(second,duration))) : 0;
  const position = duration ? at / duration : mode === 2 ? 1 : mode === 1 ? .5 : 0;
  const seek = () => {
    const el = preview.current;
    if (el && el.readyState > 0) el.currentTime = Math.min(at, Math.max(0,duration-.03));
  };
  useEffect(seek,[at,duration]);
  const create = () => task.run(async ({signal}) => {
    if (!media) throw Error('Choose your main video first.');
    const data = await preparePlayer(media.blob,duration,ask,side,mode,list, async id => {
      signal.throwIfAborted();
      const branch = videos.get(id);
      if (!branch) return;
      // Library records can come from a different browser with different codecs.
      await inspect(branch.blob, branch.name);
      signal.throwIfAborted();
      return branch.blob;
    }, second, signal, next);
    signal.throwIfAborted();
    setPlayer({data,blob:playerFile(data),doc:draft.value});
  });
  const change = (id: number, part: Partial<Branch>, key = '') =>
    edit({list:list.map(c=>c.id===id ? {...c,...part} : c)}, key && id+'-'+key);
  const setSteps = (video: string, steps: Step[], key = '') => edit({next:{...next,[video]:steps}}, key);
  if (!draft.ready) return <p role="status">Opening your edits…</p>;
  return <AppPage title="Viewer choices" className="md">
    <p className="md-sub">Pause a video for a question and let viewers choose what to play or open next.</p>
    <DraftBar draft={draft} locked={task.busy || (missingBranch && !assets)} snapshot={snapshot} closeTo="#/apps"/>
    <fieldset className="iv" disabled={task.busy || draft.saving} onBlurCapture={() => {field.current='';}}>
      <section className="iv-video" aria-label="Preview">
        <div className="iv-screen" data-side={side.toLowerCase()}>
          {media ? <video muted playsInline ref={preview} src={source || undefined} onLoadedMetadata={seek}/> : <Pic of="maker" at="50% 30%" />}
          <div>
            <b>{ask || 'Your question'}</b>
            <p>{list.map(c=><span key={c.id}>{c.text || 'Button'}</span>)}</p>
          </div>
        </div>
        <div className="iv-time" aria-hidden="true"><i style={{left:position*100+'%',translate:-position*100+'%'}} /></div>
        <p className="iv-when">{media ? media.name+' · '+duration.toFixed(2)+'s' : 'Example layout'} · {mode===3 ? second+'s' : when}</p>
        <div className="iv-add" {...(!task.busy && !draft.saving && file.drop)}>
          <h2>Your video</h2><p>Use MP4, MOV or WebM. All videos together must fit within 100 MB.</p>
          {file.input}
          <button onClick={file.choose} className="md-dark"><CloudUp size={16} aria-hidden="true"/>{media?'Change video':'Choose a video'}</button>
          <button className="md-btn" onClick={file.library}>Library</button>
          {!media && <Example load={file.load}/>}
        </div>
      </section>
      <section className="iv-set" aria-label="Question and buttons">
        <label className="md-label" htmlFor="iv-ask">Question</label>
        <div className="md-box"><input id="iv-ask" type="text" value={ask} maxLength={80} onChange={e=>edit({ask:e.target.value},'ask')}/></div>
        <h2>Show it</h2><Switch label="Show it" className="iv-timing" value={when} onChange={when=>edit({when})} options={timings.map(value=>({value}))}/>
        {mode===3 && <label>Question time (s)<input className="input" type="number" min={0} max={duration || undefined} step=".1"
          value={second} onChange={e=>edit({second:Number(e.target.value)},'second')}/></label>}
        <h2>Place of the buttons</h2>
        <Switch label="Place of the buttons" value={side} onChange={side=>edit({side})} options={['Bottom','Side'].map(value=>({value}))}/>
        <h2>Buttons</h2>
        <ul>{list.map((c,i)=><li key={c.id}>
          <div className="md-box"><input type="text" aria-label={'Text of button '+(i+1)} placeholder="Text on the button"
            maxLength={40} value={c.text} onChange={e=>change(c.id,{text:e.target.value},'text')}/></div>
          <Drop label={'Button '+(i+1)+' leads to'} value={c.goal} options={goals} onChange={goal=>{
            if (c.goal!==goal) change(c.id,{goal,video:undefined,assetId:undefined,address:undefined,time:undefined});
          }}/>
          <button type="button" className="md-btn md-round" aria-label={'Remove button '+(i+1)} disabled={list.length===1}
            onClick={()=>edit({list:list.filter(o=>o.id!==c.id)})}><Trash2 size={16} aria-hidden="true"/></button>
          {c.goal==='A web page' && <input className="input" aria-label="Destination URL" type="text" inputMode="url" placeholder="https://"
            value={c.address??''} onChange={e=>change(c.id,{address:e.target.value},'address')}/>}
          {c.goal==='Next part' && <label>Jump to second <input type="number" min={0} max={duration || undefined} step=".1" className="input"
            value={c.time??0} onChange={e=>change(c.id,{time:Number(e.target.value)},'time')}/></label>}
          {c.goal==='Another video' && <PickVideo label="Next video" value={c.assetId} videos={videos} assets={assets}
            choose={picked=>change(c.id,picked)}/>}
        </li>)}</ul>
        <div className="iv-foot">
          <button type="button" className="md-btn" disabled={list.length===4}
            onClick={()=>edit({list:[...list,{id:Math.max(...list.map(c=>c.id))+1,text:'',goal:goals[0]!}]})}>
            <Plus size={14} aria-hidden="true"/>Add a button
          </button>
          <button disabled={!media || oversized || missingBranch} onClick={()=>void create()} className="md-dark">Create player</button>
        </div>
        {branches.length>0 && <div className="iv-next">
          <h2>When a branch video ends</h2>
          <p>Viewers can always watch it again or start over. Add buttons to lead them to more videos.</p>
          {branches.map(id=>{
            const name = videos.get(id)?.name ?? 'Missing video';
            const steps = next[id] ?? [];
            const set = (step: number, part: Partial<Step>, key = '') =>
              setSteps(id, steps.map(s=>s.id===step ? {...s,...part} : s), key && id+'-'+step+'-'+key);
            return <section key={id} aria-label={'After '+name}>
              <h3>After {name}</h3>
              <ul>{steps.map((s,i)=><li key={s.id}>
                <div className="md-box"><input type="text" aria-label={'Text of button '+(i+1)+' after '+name} placeholder="Text on the button"
                  maxLength={40} value={s.text} onChange={e=>set(s.id,{text:e.target.value},'text')}/></div>
                <button type="button" className="md-btn md-round" aria-label={'Remove button '+(i+1)+' after '+name}
                  onClick={()=>setSteps(id,steps.filter(o=>o.id!==s.id))}><Trash2 size={16} aria-hidden="true"/></button>
                <PickVideo label={'Video of button '+(i+1)+' after '+name} value={s.assetId} videos={videos} assets={assets} choose={picked=>set(s.id,picked)}/>
              </li>)}</ul>
              <button type="button" className="md-btn" aria-label={'Add a button after '+name} disabled={steps.length===4}
                onClick={()=>setSteps(id,[...steps,{id:Math.max(0,...steps.map(s=>s.id))+1,text:''}])}>
                <Plus size={14} aria-hidden="true"/>Add a button
              </button>
            </section>;
          })}
        </div>}
        {oversized && <p role="alert">These videos exceed 100 MB together. Choose smaller files to create a player.</p>}
      </section>
    </fieldset>
    {task.busy && <p role="status">Preparing the player… <button type="button" className="md-btn" onClick={task.cancel}>Cancel</button></p>}
    {task.error && <p role="alert">{task.error}</p>}
    {player && url && <article className="mg-result">
      <h2>Test your player</h2>
      <Preview data={player.data}/>
      <a className="md-dark" download="interactive.html" href={url}>Download standalone HTML</a>
    </article>}
  </AppPage>;
}
