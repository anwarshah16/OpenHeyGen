/** The script on a teleprompter. It scrolls while recording, or alone to find a comfortable pace. */
import { Button, Slider } from '@openheygen/ui-theme';
import { Pause, Play } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { percent } from './controls.tsx';
import { clock } from './geometry.ts';
import { advance, prompterStore, readingSeconds, SIZE, SPEED, type PrompterSettings } from './prompter.ts';

export function usePrompter() {
  const [settings, show] = useState(prompterStore.get);
  const change = (patch: Partial<PrompterSettings>) => {
    const next = { ...settings, ...patch }; show(next);
    // Full storage must not stop a recording. The choice then lasts until the window closes.
    try { prompterStore.set(next); } catch { /* Kept in memory. */ }
  };
  return { settings, change };
}

/** waiting = the microphone was requested or the countdown is running. */
export type PrompterPhase = 'idle' | 'waiting' | 'recording';
export function Prompter({ script, phase, count, settings, change }: { script: string; phase: PrompterPhase; count: number } & ReturnType<typeof usePrompter>) {
  const page = useRef<HTMLDivElement>(null); const progress = useRef(0);
  const [rehearsing, rehearse] = useState(false); const [held, hold] = useState(false);
  const { speed, size, countdown } = settings; const seconds = readingSeconds(script, speed);
  const pace = useRef(seconds); useEffect(() => { pace.current = seconds; }, [seconds]);
  const moving = phase === 'recording' ? !held : phase === 'idle' && rehearsing;
  const toStart = () => { if (page.current) page.current.scrollTop = 0; progress.current = 0; };

  useLayoutEffect(() => { if (phase === 'idle') return; rehearse(false); hold(false); toStart(); }, [phase]);
  // Larger text takes more lines, so return to the same part of the script.
  useLayoutEffect(() => { const el = page.current; if (el) el.scrollTop = progress.current * (el.scrollHeight - el.clientHeight); }, [size]);
  useEffect(() => {
    const el = page.current; if (!el || !moving) return;
    const steps = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let at = el.scrollTop; let shown = at; let last = performance.now(); let frame = 0;
    const tick = (now: number) => {
      const end = el.scrollHeight - el.clientHeight;
      // The reader moved the text by hand. Carry on from there.
      if (Math.abs(el.scrollTop - shown) > 2) at = el.scrollTop;
      at = advance(at, end, (now - last) / 1000, pace.current); last = now;
      const row = parseFloat(getComputedStyle(el).lineHeight) || 1;
      el.scrollTop = steps && at < end ? Math.floor(at / row) * row : at; shown = el.scrollTop;
      if (phase === 'idle' && at >= end) { rehearse(false); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving, phase]);

  const toggle = () => {
    if (phase === 'recording') { hold(!held); return; }
    if (!rehearsing) toStart();
    rehearse(!rehearsing);
  };
  return <div className="ed-prompter">
    <div className="ed-prompt">
      <div ref={page} className="ed-prompt-page" role="region" aria-label="Teleprompter" tabIndex={0} style={{ fontSize: size }}
        onScroll={(e) => { const el = e.currentTarget; progress.current = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight); }}><p dir="auto">{script.trim()}</p></div>
      <i className="ed-prompt-mark" aria-hidden="true" />
      {count ? <b className="ed-prompt-count" aria-hidden="true">{count}</b> : null}
      <span className="sr-only" role="status">{count ? `Recording starts in ${count}` : ''}</span>
    </div>
    <div className="ed-prompt-set">
      <Slider label="Scroll speed" {...SPEED} value={speed} format={percent} onChange={(v) => change({ speed: v })} />
      <Slider label="Text size" {...SIZE} value={size} format={(v) => `${v} px`} onChange={(v) => change({ size: v })} />
    </div>
    <div className="ed-row">
      <Button disabled={phase === 'waiting'} onClick={toggle}>{moving ? <Pause size={15} /> : <Play size={15} />}{phase === 'recording' ? held ? 'Continue scrolling' : 'Pause scrolling' : rehearsing ? 'Stop rehearsing' : 'Rehearse'}</Button>
      <span className="small muted">About {clock(Math.round(seconds))} at this speed</span>
    </div>
    <label className="ed-switch"><span>Count down from 3 before recording</span><input type="checkbox" role="switch" checked={countdown} disabled={phase !== 'idle'} onChange={(e) => change({ countdown: e.target.checked })} /></label>
  </div>;
}
