/** Pure drag, resize and snap maths. Everything is a fraction of the frame, 0 to 1. */
export interface Box { x: number; y: number; w: number; h: number }
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export const MIN_SIZE = 0.02;
/** At least this much stays inside the frame, so nothing can be lost off the edge. */
const KEEP = 0.02;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 1e4) / 1e4;
const keepIn = (b: Box): Box => ({ x: round(clamp(b.x, KEEP - b.w, 1 - KEEP)), y: round(clamp(b.y, KEEP - b.h, 1 - KEEP)), w: round(b.w), h: round(b.h) });

export function move(box: Box, dx: number, dy: number, snapX = 0, snapY = 0): { box: Box; guideX: boolean; guideY: boolean } {
  const next = { ...box, x: box.x + dx, y: box.y + dy };
  const guideX = Math.abs(next.x + next.w / 2 - 0.5) < snapX; const guideY = Math.abs(next.y + next.h / 2 - 0.5) < snapY;
  if (guideX) next.x = 0.5 - next.w / 2;
  if (guideY) next.y = 0.5 - next.h / 2;
  return { box: keepIn(next), guideX, guideY };
}
/** With keepRatio every handle keeps the shape: a corner holds the opposite corner, an edge holds the middle of the opposite edge. */
export function resize(box: Box, handle: Handle, dx: number, dy: number, keepRatio = false): Box {
  const right = box.x + box.w; const bottom = box.y + box.h;
  let w = box.w + (handle.includes('e') ? dx : handle.includes('w') ? -dx : 0);
  let h = box.h + (handle.includes('s') ? dy : handle.includes('n') ? -dy : 0);
  const edge = keepRatio && handle.length === 1;
  if (keepRatio) {
    // An arrow key changes one side only. The other side has not moved, so it must not hold the size back.
    const wide = (edge ? handle === 'e' || handle === 'w' : dx !== 0 || dy === 0) ? w / box.w : 0;
    const high = (edge ? handle === 'n' || handle === 's' : dy !== 0 || dx === 0) ? h / box.h : 0;
    const k = Math.max(wide, high, MIN_SIZE / box.w, MIN_SIZE / box.h);
    w = box.w * k; h = box.h * k;
  }
  w = clamp(w, MIN_SIZE, 2); h = clamp(h, MIN_SIZE, 2);
  if (edge && (handle === 'n' || handle === 's')) return keepIn({ x: box.x + (box.w - w) / 2, y: handle === 'n' ? bottom - h : box.y, w, h });
  if (edge) return keepIn({ x: handle === 'w' ? right - w : box.x, y: box.y + (box.h - h) / 2, w, h });
  return keepIn({ x: handle.includes('w') ? right - w : box.x, y: handle.includes('n') ? bottom - h : box.y, w, h });
}
/** Largest size with the given shape that fits. */
export function fit(ratio: number, width: number, height: number): { width: number; height: number } {
  const w = Math.max(0, Math.min(width, height * ratio));
  return { width: Math.floor(w), height: Math.floor(w / ratio) };
}
/** Two digits for the minutes, for the playhead. */
export const stamp = (sec: number): string => clock(sec).padStart(5, '0');
export const clock = (sec: number): string => {
  // Audio resampling can land a few samples short of a whole second. Match the SRT clock.
  const s = Math.max(0, Math.floor(Math.round(sec * 1000) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

type Placement={x:number;y:number;scale:number};
/** Match the compositor's translate, scale around the centre, translate back sequence. */
export function motionBounds(box:Box,shift:Placement,undo=false):Box{
  if(shift.x===0&&shift.y===0&&shift.scale===1)return box;
  const k=undo?1/shift.scale:shift.scale;
  const sign=undo?-1:1;
  return {
    x:box.x+sign*shift.x+box.w*(1-k)/2,
    y:box.y+sign*shift.y+box.h*(1-k)/2,
    w:box.w*k,h:box.h*k,
  };
}
