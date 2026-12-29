import { Share } from './videos/share.tsx';
import { Published } from './watch/published.tsx';
import { Collect, collections, CollectionPlayer } from './videos/collections.tsx';
import type { ExportedVideo } from '@openheygen/contracts';
import { Button, EmptyState, Modal, Notice } from '@openheygen/ui-theme';
import { Clapperboard, Download, Film, LibraryBig, Play, Share2, Trash2 } from 'lucide-react';
import { useCallback,useState } from 'react';
import { go, useRoute } from '../router.ts';
import { useApp, useAssetUrl, useCollection, useProjects } from '../services.tsx';
import { CardMenu } from './common/card-menu.tsx';
import { clock, relativeTime } from './common/format.ts';
import { LibraryCard } from './common/project-card.tsx';
import { removeVideoFiles } from './common/projects.ts';
import { Loading, Page, SearchBox } from './common/ui.tsx';
import { useUndo } from './common/undo.tsx';
import { useTask } from './common/use-task.ts';
import { extension, saveVideo } from './videos/file.ts';

export default function Videos() {
  const { id } = useRoute(); const groups = collections.use(); const [add, select] = useState(''); const [sharing, share] = useState<ExportedVideo>();
  const { store } = useApp(); const videos = useCollection('exports'); const projects = useProjects();
  const [query, setQuery] = useState(''); const task = useTask(); const undo = useUndo();
  const [managing, manage] = useState(false);
  const remove = (v: ExportedVideo) => task.run(async () => {
    await store.exports.remove(v.id);
    undo.offer({ label: `Deleted "${v.title}"`, key: v.id, undo: () => store.exports.put(v), finish: () => { localStorage.removeItem('ov.review.' + v.id); return removeVideoFiles(store, v); } });
  });
  const shown = videos?.filter((v) => v.title.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => b.createdAt - a.createdAt);
  if (id) return <Page title="Video collection" className="pg-lib pg-wide"><CollectionPlayer key={id} id={id} /></Page>;
  return <Page title="Exported Videos" className="pg-lib pg-wide" actions={<Button onClick={()=>manage(true)}>Manage review links</Button>} beside={videos?.length ? <SearchBox label="Search videos" value={query} onChange={setQuery} /> : undefined}>
    <Modal title="Manage review links" open={managing} onClose={()=>manage(false)} width={600}><Published /></Modal>
    {!!groups.length && <nav className="ov-collections" aria-label="Collections">{groups.map(g => <a className="btn" key={g.id} href={'#/videos/' + encodeURIComponent(g.id)}>{g.title}</a>)}</nav>}
    {sharing && <Share video={sharing} close={() => share(undefined)} />}
    {add && <Collect videos={[add]} close={() => select('')} />}
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
    {!videos || !shown ? <Loading /> : !videos.length ? <EmptyState icon={<Film />} title="No videos yet" action={<a className="btn" href="#/projects">Go to projects</a>}>Open a project and export it. The finished video appears here.</EmptyState>
      : !shown.length ? <EmptyState icon={<Film />} title="No videos match">Try a different name.</EmptyState>
        : <ul className="lc-grid">{shown.map((v) => <LibraryCard key={v.id} itemKey={v.id} name={v.title} href={`#/watch/${encodeURIComponent(v.id)}`} open={<Play size={18} />} art={<Poster assetId={v.assetId} />} tag={clock(v.durationSec)} meta={`${relativeTime(v.createdAt)}, ${extension(v.mimeType).toUpperCase()}`}
          menu={<CardMenu name={v.title} actions={[
            { label: 'Play', icon: Play, onSelect: () => go(`watch/${encodeURIComponent(v.id)}`) }, { label: 'Download', icon: Download, onSelect: () => void task.run(() => saveVideo(store, v)) },
            ...(projects?.some((p) => p.id === v.projectId) ? [{ label: 'Open project', icon: Clapperboard, onSelect: () => go(`studio/${v.projectId}`) }] : []),
            { label: 'Share', icon: Share2, onSelect: () => share(v) },
            { label: 'Add to a collection', icon: LibraryBig, onSelect: () => select(v.id) },
            { label: 'Delete', icon: Trash2, danger: true, onSelect: () => void remove(v) },
          ]} />} />)}</ul>}
    {videos?.length ? <p className="small muted">Download a backup of local videos. Removing an export here leaves published review links active.</p> : null}
    {undo.bar}
  </Page>;
}
export function Poster({ assetId }: { assetId: string }) {
  const url = useAssetUrl(assetId);
  const preview = useCallback((video: HTMLVideoElement | null) => {
    if (!video || !url) return;
    video.src = url;
    // Stop an in-flight metadata request before useAssetUrl revokes the source.
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }, [url]);
  return url ? <video ref={preview} muted playsInline preload="metadata" tabIndex={-1} /> : null;
}
