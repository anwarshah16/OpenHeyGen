import { FRAME_SIZE, type Project } from '@openheygen/contracts';
import { prepareCover, sceneDuration } from '@openheygen/studio-core';
import { Button, Notice } from '@openheygen/ui-theme';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { download, fileName } from '../pages/common/format.ts';
import { messageOf } from '../pages/common/use-task.ts';
import { useApp } from '../services.tsx';
import './cover-picker.css';

type Painter = Awaited<ReturnType<typeof prepareCover>>;
type Preview = { painter: Painter; time: number; captions: boolean; blob: Blob; url: string };

export function CoverPicker({ project, initial }: { project: Project; initial: { index: number; time: number } }) {
  const { store } = useApp();
  const [index, setIndex] = useState(initial.index);
  const [time, setTime] = useState(initial.time);
  const [captions, setCaptions] = useState(project.captions.enabled && project.captions.burnIn !== false);
  const [source, setSource] = useState<{ project: Project; index: number; paint: Painter } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const scene = project.scenes[index];
  const length = scene ? sceneDuration(scene) : 0;
  const seconds = Math.min(length, Math.max(0, time));
  const size = FRAME_SIZE[project.aspect];
  const paint = source?.project === project && source.index === index ? source.paint : null;
  const current = preview && preview.painter === paint && preview.time === seconds && preview.captions === captions ? preview : null;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setSource(null);
    void prepareCover(store, project, index, controller.signal).then((paint) => {
      if (!controller.signal.aborted) setSource({ project, index, paint });
    }, (e: unknown) => { if (!controller.signal.aborted) setError(messageOf(e)); });
    return () => controller.abort();
  }, [store, project, index]);

  useEffect(() => {
    if (!paint) return;
    const controller = new AbortController();
    let url: string | undefined;
    setError('');
    setPreview(null);
    // Scrubbing should only decode the last requested frame, even if a seek finishes out of order.
    const timer = setTimeout(() => {
      void paint(seconds, captions, controller.signal).then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview({ painter: paint, time: seconds, captions, url, blob });
      }, (e: unknown) => { if (!controller.signal.aborted) setError(messageOf(e)); });
    }, 90);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [paint, seconds, captions]);

  const choose = (next: number) => {
    setIndex(next);
    setTime(0);
  };
  return <div className="ed-cover">
    <label className="field"><span>Scene</span>
      <select className="input" value={index} onChange={(e) => choose(Number(e.target.value))}>
        {project.scenes.map((s, i) => <option key={s.id} value={i}>
          {i + 1}. {s.script.trim().slice(0, 60) || 'Untitled scene'}
        </option>)}
      </select>
    </label>
    <div className="ed-cover-preview" aria-busy={!current && !error}>
      {current ? <img src={current.url} alt={'Cover preview for scene ' + (index + 1)} />
        : error ? <Notice tone="danger">{error}</Notice> : <span role="status">Preparing frame…</span>}
    </div>
    <label className="field">
      <span className="ed-row ed-between">Time in scene <span className="ed-cover-time">{seconds.toFixed(2)} / {length.toFixed(2)} s</span></span>
      <input type="range" className="slider" aria-label="Time in scene" min={0} max={length} step="any" value={seconds}
        aria-valuetext={seconds.toFixed(2) + ' seconds'} disabled={!scene || !length}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const direction = e.key === 'ArrowLeft' ? -1 : 1;
          setTime(Math.max(0, Math.min(length, seconds + direction * (e.shiftKey ? 1 : 0.01))));
        }}
        onChange={(e) => setTime(e.target.valueAsNumber)} />
    </label>
    <div className="ed-row ed-between">
      <label className="ed-check"><input type="checkbox" checked={captions && project.captions.enabled} disabled={!project.captions.enabled}
        onChange={(e) => setCaptions(e.target.checked)} />Show captions on cover</label>
      <span className="small muted">{size.width} × {size.height} px</span>
    </div>
    {!scene?.take && <p className="small muted">This scene has no generated video yet. The cover uses the still layout.</p>}
    <Button block variant="primary" disabled={!current} onClick={() => {
      if (current) download(current.blob, fileName(project.title, 'cover.png'));
    }}><Download size={16} />Download PNG</Button>
  </div>;
}
