import { Button, Modal, Notice } from '@openheygen/ui-theme';
import type { ExportedVideo } from '@openheygen/contracts';
import { useRef, useState } from 'react';
import { useApp, useAssetState, useCollection } from '../../services.tsx';
import { items, line, key, localValue } from '../common/local.ts';
import { download, fileName } from '../common/format.ts';
import { useTask } from '../common/use-task.ts';
import { collectionPage } from './gallery.ts';
import { useSavedTrack } from './track.ts';
import { go } from '../../router.ts';
import './sharing.css';

interface Group { id: string; title: string; projects: string[]; videos: string[] }
const ids = (r: unknown) => Array.isArray(r) ? [...new Set(r.map(key).filter(Boolean))] : [];
export const collections = localValue<Group[]>('ov.video-collections', raw => items(raw).map(g => ({
  id: key(g.id), title: line(g.title, 100), projects: ids(g.projects), videos: ids(g.videos)
})).filter(g => g.id && g.title));
export const contains = (g: Group, v: ExportedVideo) => g.projects.includes(v.projectId) || g.videos.includes(v.id);
export function Collect({ projects = [], videos = [], close }: { projects?: string[]; videos?: string[]; close: () => void }) {
  const groups = collections.use();
  const [title, set] = useState('');
  const { toast } = useApp();
  function add(group?: Group) {
    const target = group ?? { id: crypto.randomUUID(), title: title.trim(), projects: [], videos: [] };
    try {
      collections.set([{ ...target, projects: ids([...target.projects, ...projects]), videos: ids([...target.videos, ...videos]) }, ...groups.filter(g => g.id !== target.id)]);
      close(); toast('Saved to ' + target.title);
    } catch (e) { toast((e as Error).message); }
  }
  return <Modal open title="Add to a collection" onClose={close} width={480}>
    <div className="ov-stack">
      {!!projects.length && <p>All current and future exports of these projects will appear together in Exported Videos.</p>}
      {groups.map(g => <Button key={g.id} onClick={() => add(g)}>{g.title}</Button>)}
      <form className="pg-row" onSubmit={e => { e.preventDefault(); if (title.trim()) add(); }}>
        <input aria-label="Collection name" value={title} onChange={e => set(e.target.value)} maxLength={100} placeholder="New collection" />
        <Button type="submit" disabled={!title.trim()} variant="primary">Create</Button>
      </form>
      <a href="#/videos" onClick={close}>View collections</a>
    </div>
  </Modal>;
}

export function CollectionPlayer({ id }: { id: string }) {
  const { store, toast } = useApp();
  const task = useTask();
  const player = useRef<HTMLVideoElement>(null);
  const groups = collections.use();
  const group = groups.find(g => g.id === id);
  const list = useCollection('exports')?.filter(v => group && contains(group,v)).sort((a,b) => a.createdAt-b.createdAt);
  const projects = useCollection('projects');
  const [picked, pick] = useState('');
  const current = list?.find(v => v.id === picked) ?? list?.[0];
  const { url, error } = useAssetState(current?.assetId);
  const track = useSavedTrack(current?.subtitles?.vtt, current?.subtitles?.linePercent);
  if (!group) return <a href="#/videos">Return to collections</a>;
  const edit = (next?: Group) => {
    try {
      collections.set(groups.flatMap(g => g.id !== id ? g : next ? [next] : []));
      if (!next) go('videos');
    } catch (e) { toast((e as Error).message); }
  };
  const play = (videoId: string) => {
    const film = player.current;
    if (!film || videoId !== current?.id) { pick(videoId); return; }
    if (!film.paused) film.pause();
    else void film.play().catch(reason => {
      if (reason?.name !== 'AbortError') toast('Playback failed. Open Review and download the video.');
    });
  };
  const save = () => task.run(async ({ signal }) => {
    const page = await collectionPage(store, group.title, list ?? [], signal);
    signal.throwIfAborted();
    download(page, fileName(group.title, 'html'));
  });
  return <section className="ov-stack">
    <div className="pg-row"><a href="#/videos">All videos</a><h2>{group.title}</h2>
      <Button disabled={!list?.length || task.busy} onClick={() => void save()}>Download web page</Button>
      <Button onClick={() => { if (confirm('Delete this collection? Videos and projects will stay.')) edit(); }}>Delete collection</Button>
    </div>
    {task.busy && <div className="pg-row"><span role="status">Preparing the page…</span><Button onClick={task.cancel}>Cancel</Button></div>}
    {task.error && <Notice tone="danger">{task.error}</Notice>}
    {!!list?.length && <p className="small muted">The web page is one HTML file with these videos inside. Nothing is uploaded. Anyone you send it to can keep a copy.</p>}
    {error && <Notice tone="danger">{error === 'missing' ? 'This video file is missing. Choose another video or export the project again.' : 'Could not read this video. Reload and try again.'}</Notice>}
    {current && url && <video key={current.id} ref={player} style={{ width: '100%', maxHeight: '55vh', background: 'black' }} aria-label={current.title} src={url} controls playsInline onError={()=>toast('Could not play this file. Open Review and download the video.')} onEnded={() => {
      const next = list?.[list.indexOf(current) + 1]; if (next) pick(next.id);
    }} autoPlay={picked === current.id}>
      {track && <track kind="captions" label="Captions" src={track}/>}
    </video>}
    {list?.length === 0 && <p>Export a selected project to play it here.</p>}
    {list?.map(v => <div className="pg-row" key={v.id}>
      <Button aria-pressed={v.id === current?.id} disabled={v.id === current?.id && !url} onClick={() => play(v.id)}>{v.title}</Button>
      <a href={'#/watch/' + encodeURIComponent(v.id)}>Review</a>
      {group.videos.includes(v.id) && <Button onClick={() => edit({ ...group, videos: group.videos.filter(x => x !== v.id) })}>{group.projects.includes(v.projectId) ? 'Keep only through project' : 'Remove video'}</Button>}
    </div>)}
    {group.projects.map(pid => <div className="pg-row" key={pid}>
      <span>{projects?.find(p => p.id === pid)?.title ?? 'Unavailable project'}</span>
      <Button onClick={() => edit({ ...group, projects: group.projects.filter(x => x !== pid) })}>Remove project</Button>
    </div>)}
  </section>;
}
