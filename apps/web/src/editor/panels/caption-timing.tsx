import type { CaptionTiming, Scene } from '@openheygen/contracts';
import { captionAudio, cueText, decodeAudio, moveCaption, recordingCues, snapCaption, waveform, type DecodedAudio } from '@openheygen/studio-core';
import { Button } from '@openheygen/ui-theme';
import { useEffect, useMemo, useRef, useState } from 'react';
import { messageOf } from '../../pages/common/use-task.ts';
import { useApp } from '../../services.tsx';
import { useEditor } from '../context.tsx';
import { Section } from '../controls.tsx';
import { playSound, stopSound, usePlaying } from '../sound.ts';
import './caption-timing.css';

type Edge = 'start' | 'end';
type Wave = ReturnType<typeof waveform>;
const seconds = (n: number) => n.toFixed(3);

export function CaptionTimingEditor({ scene }: { scene: Scene }) {
  const { store } = useApp();
  const [audio, setAudio] = useState<DecodedAudio | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void store.assets.get(scene.audioAssetId!).then(async (asset) => {
      if (!asset) throw new Error('The recording is missing. Upload it again.');
      const decoded = await decodeAudio(asset.blob);
      if (!decoded.samples.length || !decoded.durationSec) throw new Error('This recording has no audio.');
      if (active) setAudio(decoded);
    }).catch((e: unknown) => { if (active) setError(messageOf(e)); });
    return () => { active = false; };
  }, [store, scene.audioAssetId]);
  return <Section title="Recording timing">
    {error ? <p role="alert">{error}</p> : !audio ? <p role="status">Reading the recording…</p>
      : <TimingControls scene={scene} audio={audio} />}
  </Section>;
}

export function TimingControls({ scene, audio }: { scene: Scene; audio: DecodedAudio }) {
  const { state, player } = useEditor();
  const { toast } = useApp();
  const wave = useMemo(() => waveform(audio), [audio]);
  const lines = useMemo(() => recordingCues(scene.script, audio.durationSec), [scene.script, audio.durationSec]);
  const [selected, select] = useState(0);
  const index = Math.min(selected, lines.length - 1);
  const key = 'caption:' + scene.id;
  const playing = usePlaying(key);
  const drag = useRef<string | undefined>(undefined);
  useEffect(() => () => { if (playing) stopSound(); }, [playing, index, scene.script]);
  if (!lines.length) return <p className="small muted">Type what the recording says in the script panel first.</p>;
  const saved = scene.captionTiming;
  const timing: CaptionTiming = saved && saved.ranges.length === lines.length && saved.durationSec === audio.durationSec
    ? saved : { durationSec: audio.durationSec, ranges: lines.map(({ start, end }) => ({ start, end })) };
  const range = timing.ranges[index]!;
  const commit = (next: CaptionTiming | null) => {
    if (next === timing) return;
    if (playing) stopSound();
    player.pause();
    state.updateScene(scene.id, { captionTiming: next }, drag.current ? { key: drag.current, hold: true } : undefined);
  };
  const listen = () => {
    if (playing) return stopSound();
    player.pause();
    void playSound(key, captionAudio(audio, range)).catch((e: unknown) => toast(messageOf(e)));
  };
  const snap = (edge: Edge) => {
    const next = snapCaption(timing, index, edge, wave.pauses);
    if (next === timing) toast('No closer pause fits within 0.6 seconds of this edge.');
    else commit(next);
  };
  return <div className="ed-captime">
    <label>Caption {index + 1} of {lines.length}
      <select aria-label="Caption to adjust" value={index} onChange={(e) => select(Number(e.target.value))}>
        {lines.map((line, i) => <option key={i} value={i}>{i + 1}. {cueText(line)}</option>)}
      </select>
    </label>
    <p dir="auto">{cueText(lines[index]!)}</p>
    {saved && saved !== timing && <p role="status">The script or recording changed. Adjust a line to save new timing.</p>}
    <Waveform wave={wave} timing={timing} index={index} onMove={(edge, time) => commit(moveCaption(timing, index, edge, time))}
      onDrag={(active) => { drag.current = active ? crypto.randomUUID() : undefined; }} />
    <div className="ed-row ed-between small muted"><span>0 s</span><span>{seconds(audio.durationSec)} s</span></div>
    {(['start', 'end'] as const).map((edge) => <div key={edge} className="ed-edge">
      <label>{edge === 'start' ? 'Start' : 'End'} (s)
        <input type="number" min={0} max={audio.durationSec} step="any" key={range[edge]} defaultValue={seconds(range[edge])}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onBlur={(e) => {
            const input = e.currentTarget;
            const next = moveCaption(timing, index, edge, input.valueAsNumber);
            input.value = seconds(next.ranges[index]![edge]);
            commit(next);
          }} />
      </label>
      <Button onClick={() => snap(edge)}>Snap {edge}</Button>
      <input type="range" aria-label={edge === 'start' ? 'Caption start' : 'Caption end'} min={0} max={audio.durationSec}
        step="any" value={range[edge]} aria-valuetext={seconds(range[edge]) + ' seconds'}
        onPointerDown={() => { drag.current = crypto.randomUUID(); }}
        onPointerUp={() => { drag.current = undefined; }}
        onPointerCancel={() => { drag.current = undefined; }}
        onBlur={() => { drag.current = undefined; }}
        onChange={(e) => commit(moveCaption(timing, index, edge, e.target.valueAsNumber))} />
    </div>)}
    <div className="ed-row">
      <Button onClick={listen}>{playing ? 'Stop' : 'Listen'}</Button>
      <Button disabled={!saved} onClick={() => commit(null)}>Reset timing</Button>
    </div>
    <p className="small muted">Drag an edge on the waveform or enter seconds. Snap moves an edge to a nearby pause. Reset restores estimates for this scene.</p>
  </div>;
}

function Waveform({ wave, timing, index, onMove, onDrag }: {
  wave: Wave; timing: CaptionTiming; index: number; onMove: (edge: Edge, time: number) => void; onDrag: (active: boolean) => void;
}) {
  const handle = useRef<Edge | null>(null);
  const x = (s: number) => s / timing.durationSec * 240;
  const path = useMemo(() => Array.from(wave.bars, (bar, i) => {
    const height = Math.max(0.6, bar * 29);
    return 'M' + (i + 0.5) * 240 / wave.bars.length + ' ' + (32 - height) + 'V' + (32 + height);
  }).join(''), [wave]);
  return <svg className="ed-waveform" viewBox="0 0 240 64" preserveAspectRatio="none" aria-hidden="true"
    onPointerDown={(e) => {
      if (e.button !== 0 || handle.current) return;
      const box = e.currentTarget.getBoundingClientRect();
      const time = (e.clientX - box.left) / box.width * timing.durationSec;
      const line = timing.ranges[index]!;
      handle.current = time < (line.start + line.end) / 2 ? 'start' : 'end';
      e.currentTarget.setPointerCapture(e.pointerId);
      onDrag(true);
    }}
    onPointerMove={(e) => {
      if (!handle.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const box = e.currentTarget.getBoundingClientRect();
      onMove(handle.current, (e.clientX - box.left) / box.width * timing.durationSec);
    }}
    onLostPointerCapture={() => { handle.current = null; onDrag(false); }}>
    {timing.ranges.map((r, i) => <rect key={i} x={x(r.start)} y={0} width={x(r.end - r.start)} height={64}
      fill={i === index ? 'var(--accent-soft)' : 'var(--surface-3)'} />)}
    <path d={path} stroke="var(--ink-2)" strokeWidth={0.8} />
    {(['start', 'end'] as const).map((edge) => <line key={edge} x1={x(timing.ranges[index]![edge])}
      x2={x(timing.ranges[index]![edge])} y1={0} y2={64} stroke="var(--accent)" strokeWidth={2} />)}
  </svg>;
}
