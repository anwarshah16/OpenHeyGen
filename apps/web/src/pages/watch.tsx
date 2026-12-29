import type { ExportedVideo } from '@openheygen/contracts';
import { BRAND, Button, EmptyState, Modal, Notice } from '@openheygen/ui-theme';
import { buildSrt, withCurrentTakes } from '@openheygen/studio-core';
import { ArrowLeft, ChartLine, Clapperboard, ClosedCaption, Film, ImageDown, AudioLines, Languages, MessageSquare, MessageSquareMore, Pencil, SmilePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { go, useRoute } from '../router.ts';
import { useApp, useCollection, useProjects } from '../services.tsx';
import { Share, SharedClip } from './videos/share.tsx';
import { Published } from './watch/published.tsx';
import { blank, insights, recordPlay, reviews, type Review } from './watch/reviews.ts';
import { CardMenu } from './common/card-menu.tsx';
import { clock, download, fileName } from './common/format.ts';
import { removeVideoFiles } from './common/projects.ts';
import { Loading } from './common/ui.tsx';
import { useTask } from './common/use-task.ts';
import { saveAudio, saveFrame, saveVideo, videoBlob } from './videos/file.ts';
import { handVideo } from './translate/transfer.ts';
import { Player } from './watch/player.tsx';
import './common/cards.css';
import './watch/watch.css';

const REACTIONS: Array<[label: string, sign: string]> = [['Love it', '\u{1F60D}'], ['Funny', '\u{1F923}'], ['Like', '\u{1F44D}'], ['Do not like', '\u{1F44E}'], ['Raised hands', '\u{1F64C}'], ['Heart', '\u2764\uFE0F']];
export default function Watch() {
  const { id, query } = useRoute(); const videos = useCollection('exports'); const video = videos?.find((v) => v.id === id);
  const { store, toast } = useApp(); const project = useProjects()?.find((p) => p.id === video?.projectId); const task = useTask(); const [removed, setRemoved] = useState(false); const [asking, setAsking] = useState(false);
  useEffect(() => { document.title = `${video?.title ?? 'Watch'} - ${BRAND.name}`; }, [video?.title]);
  // Captions from a newer draft may not match a legacy export. Offer them separately.
  const [frame,setFrame] = useState<{ id:string; ratio:number }>();
  const source = reviews(id ?? ''); const current = source.use();
  const [panel, show] = useState<'comments'|'share'|'stats'|'hosted'|null>(null);
  const [author, name] = useState(''); const [note, write] = useState(''); const [at, seek] = useState(0);
  const [extra, expand] = useState(false);
  const session = useRef(''); const player = useRef<HTMLDivElement>(null);
  const film = () => player.current?.querySelector('video');
  function save(value: Review) {
    try { source.set(value); return true; } catch { toast('No storage space for feedback.'); return false; }
  }
  function log(event: 'start'|'pause'|'end') {
    if (event === 'start') session.current ||= crypto.randomUUID();
    if (!session.current) return;
    save(recordPlay(source.get(), { id: session.current, position: film()?.currentTime ?? 0, ended: event === 'end' }));
    if (event === 'end') session.current = '';
  }
  function comment() {
    const v = film(); if (v && !v.paused) v.pause();
    seek(v?.currentTime ?? 0); show('comments');
  }
  if (query.has('clip')) return <SharedClip payload={query.get('clip')!} title={query.get('title')?.slice(0,150) || 'Shared video'} type={query.get('type') ?? ''} />;
  if (!videos || removed) return <div className="pg"><Loading label={removed ? 'Deleting the video' : 'Opening the video'} /></div>;
  if (!video) return <div className="pg"><EmptyState icon={<Film />} title="This video is not in this browser" action={<a className="btn" href="#/videos">Go to exported videos</a>}>It may have been deleted, or exported on another device.</EmptyState></div>;
  const ratio = frame?.id===video.id ? frame.ratio : 16/9;
  const stats = insights(current.plays, video.durationSec);
  const signs: typeof REACTIONS = extra ? [...REACTIONS, ['Applause','👏'], ['Amazing','🤩'], ['Thinking','🤔']] : REACTIONS;
  const words = video.subtitles;
  const captions = (ext:'srt'|'vtt'='srt') => task.run(async ({signal}) => {
    const text = words?.[ext] ?? (project && buildSrt(await withCurrentTakes(project), ext === 'vtt'));
    signal.throwIfAborted();
    if (!text) throw Error('This draft has no timed captions. Open it in Studio and add narration first.');
    download(new Blob([text], { type: ext==='vtt' ? 'text/vtt' : 'application/x-subrip' }), fileName(words ? video.title : project!.title + ' - draft', ext));
  });
  const translate = () => task.run(async ({ signal }) => {
    const current = film();
    if (!current?.videoWidth || !current.videoHeight) throw new Error('Wait for the video to load, then try translating again.');
    const { videoWidth: width, videoHeight: height } = current;
    const blob = await videoBlob(store, video);
    signal.throwIfAborted();
    handVideo({ blob, width, height, name: video.title, seconds: video.durationSec, video: true }, undefined, video.subtitles?.srt);
  });
  const remove = () => task.run(async () => {
    setAsking(false);
    setRemoved(true);
    try { await store.exports.remove(video.id); }
    catch { setRemoved(false); throw Error('The video could not be deleted. Reload and try again.'); }
    save(blank());
    try {
      await removeVideoFiles(store, video);
      toast(`Deleted "${video.title}"`);
    } catch { toast('Video removed from the library. Its file may still take up space in this browser.'); }
    go('videos');
  });
  return <div className="wa"><header className="wa-head"><a className="icon-btn" href="#/videos" aria-label="Back to exported videos" title="Back to exported videos"><ArrowLeft size={18} aria-hidden="true" /></a><h1 title={video.title}>{video.title}</h1>
    {project ? <a className="btn" href={`#/studio/${project.id}`}><Pencil size={16} aria-hidden="true" />Edit Video</a> : null}
    <div className="wa-end"><Button disabled={task.busy} onClick={() => void task.run(() => saveVideo(store, video))}>Download</Button><button onClick={() => show('share')} className="btn btn-primary">Share</button>
      <CardMenu width={268} name={video.title} className="outlined" actions={[
        { label: 'Download audio (WAV)', icon: AudioLines, disabled: task.busy, onSelect: () => void task.run(({ signal }) => saveAudio(store, video, signal)) },
        { label: 'Download current frame (PNG)', icon: ImageDown, disabled: task.busy, onSelect: () => void task.run(({ signal }) => saveFrame(film() ?? null, video.title, signal)) },
        ...(project ? [{ label: 'Translate source draft', icon: Languages, onSelect: () => go('translate?project=' + encodeURIComponent(project.id)) }] : []),
        ...(words?.vtt || (!words && project) ? [{label:words ? 'Download WebVTT' : 'Download current draft WebVTT',icon:ClosedCaption,disabled:task.busy,onSelect:()=>void captions('vtt')}] : []), ...(project ? [{ label: 'Open project', icon: Clapperboard, onSelect: () => go(`studio/${project.id}`) }] : []), { label: 'Delete for ever', icon: Trash2, disabled:task.busy, danger: true, onSelect: () => setAsking(true) }]} /></div></header>
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
    <div className="wa-main"><div className="wa-player" ref={player}
      style={{aspectRatio:ratio,maxWidth:ratio<=1 ? 'max(320px,'+(ratio*66)+'svh)' : undefined}}
      onLoadedMetadataCapture={e=>{
        const target=e.target;
        if (target instanceof HTMLVideoElement && target.videoHeight>0 && target.videoWidth>0)
          setFrame({id:video.id,ratio:target.videoWidth/target.videoHeight});
      }} onPlayCapture={() => log('start')} onPauseCapture={() => log('pause')} onEndedCapture={() => log('end')}><Player key={video.id} video={video} captions={words?.vtt || null} /></div>
      <div className="wa-side"><button onClick={comment}><i><MessageSquareMore size={22} aria-hidden="true" /></i>Comments</button>
        <button type="button" disabled={task.busy} onClick={() => void translate()} title="Translate this saved version"><i><Languages size={22} aria-hidden="true" /></i>Translate</button>
        <button onClick={() => show('stats')}><i><ChartLine size={22} aria-hidden="true" /></i>Insights</button>
        {(words?.srt || (!words && project)) && <button type="button" disabled={task.busy} title={words ? 'Download captions saved with this video' : 'Download captions from the current draft. They may differ from this video.'} onClick={() => void captions()}><i><ClosedCaption size={22} aria-hidden="true" /></i>{words ? 'Captions' : 'Draft captions'}</button>}</div>
      <div className="wa-react" role="group" aria-label="Reactions">{signs.map(([label, sign]) => {
        const count = current.reactions.filter(s => s === sign).length;
        return <button key={label} aria-label={label} title={label + ' · ' + count} onClick={() => save({...current, reactions: [...current.reactions, sign].slice(-5000)})}><span aria-hidden="true">{sign}</span>{count > 0 && <small>{count}</small>}</button>;
      })}<button onClick={() => expand(!extra)} aria-expanded={extra} aria-label="More reactions"><SmilePlus size={19} aria-hidden="true" /></button>
        <button onClick={comment} className="btn"><MessageSquare size={17} aria-hidden="true" />Comment</button></div></div>
    {panel === 'share' && <Share video={video} close={() => show(null)} />}
    <Modal title="Comments" open={panel === 'comments'} onClose={() => show(null)} width={500}>
      <form className="ov-stack" onSubmit={e => {
        e.preventDefault(); if (!note.trim()) return;
        const latest = source.get();
        if (save({...latest, comments: [...latest.comments, {id: crypto.randomUUID(), author: author.trim() || 'Guest', text: note.trim(), at}]})) write('');
      }}>
        <div className="ov-comments">{current.comments.map(c => <div className="ov-comment" key={c.id}>
          <button className="btn" type="button" onClick={() => { const v = film(); if (v) v.currentTime = c.at; show(null); }}>{clock(c.at)}</button> <b>{c.author}</b>
          <p>{c.text}</p><button type="button" onClick={() => save({...current, comments: current.comments.filter(i => i.id !== c.id)})}>Remove comment</button>
        </div>)}</div>
        <input aria-label="Your name" placeholder="Name (optional)" maxLength={60} value={author} onChange={e => name(e.target.value)} />
        <textarea aria-label="Comment text" maxLength={1500} placeholder="Leave feedback in this browser" value={note} onChange={e => write(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={!note.trim()}>Add comment at {clock(at)}</button>
      </form>
    </Modal>
    <Modal title="Insights" open={panel === 'stats'} onClose={() => show(null)} width={460}>
      <div className="ov-stack">
        <Button variant="primary" onClick={()=>show('hosted')}>Review link activity and feedback</Button>
        <p>This browser only · Last 1,000 plays</p><strong>{stats.started} plays · {stats.finished} completed</strong>
        <p>{current.reactions.length} reactions · {current.comments.length} comments</p>
        <b>Last pause or start of unfinished plays</b>
        {stats.buckets.map((n,i) => <div key={i}>{i*25}–{(i+1)*25}% <progress max={stats.started || 1} value={n} /> {n}</div>)}
        <Button onClick={() => download(new Blob([JSON.stringify({title: video.title, ...current, stats}, null, 2)], {type: 'application/json'}), fileName(video.title + ' feedback','json'))}>Download feedback</Button>
      </div>
    </Modal>
    <Modal title="Review link activity" open={panel === 'hosted'} onClose={()=>show(null)} width={600}>
      <Published video={video} jump={seconds=>{const v=film(); if(v){v.pause();v.currentTime=seconds;} show(null);}} />
    </Modal>
    <Modal title="Delete for ever?" open={asking} onClose={() => setAsking(false)} width={460}><p>"{video.title}" will be deleted from this browser. This cannot be undone. Its project and any published review links stay available.</p>
      <div className="pg-row"><Button variant="danger" onClick={() => void remove()}>Delete for ever</Button><Button onClick={() => setAsking(false)}>Keep</Button></div></Modal>
  </div>;
}
