/** Menus, small windows and switches that the app pages share. */
import type { LucideIcon } from 'lucide-react';
import { useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useAnchored } from '../../shell/use-anchored.ts';
import { useLinger } from '../../shell/use-linger.ts';
import './drop.css';

/** From the icon set, or one of our own filled ones. */
export type Sign = LucideIcon | ComponentType<{ size?: number }>;
const EDGE = 8;
interface DropProps {
  label: string; trigger: ReactNode; className?: string; panel?: string; width?: number; align?: 'start' | 'center' | 'end'; gap?: number; above?: boolean; /** With a line around it, for more than a list. */ box?: boolean;
  /** Lines up with this parent of the button instead of the button. */ inside?: string; children: (close: () => void) => ReactNode;
}
/** A button with a panel right under it. The browser's popover layer handles Escape, outside clicks and clipping. */
export function Drop({ label, trigger, className = '', panel: look = '', width, align = 'center', gap = 0, above, box, inside, children }: DropProps) {
  const id = useId(); const button = useRef<HTMLButtonElement>(null); const panel = useRef<HTMLDivElement>(null); const [open, setOpen] = useState(false); const filled = useLinger(open);
  const place = () => {
    const from = inside ? button.current?.closest(inside) : button.current; const b = from?.getBoundingClientRect(); const p = panel.current; if (!b || !p) return;
    const w = p.offsetWidth; const h = p.offsetHeight; const left = align === 'start' ? b.left : align === 'end' ? b.right - w : b.left + (b.width - w) / 2;
    const up = b.top - gap - h; const down = b.bottom + gap; const goUp = above ? up >= EDGE : down + h > innerHeight - EDGE && up >= EDGE;
    p.style.setProperty('--way', goUp ? '1' : '-1'); p.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - w - EDGE))}px`; p.style.top = `${goUp ? up : Math.max(EDGE, Math.min(down, innerHeight - h - EDGE))}px`;
  };
  useAnchored(open, button, panel);
  return <>
    <button ref={button} type="button" className={className} aria-label={label} aria-haspopup="dialog" aria-expanded={open} popoverTarget={id}>{trigger}</button>
    <div ref={panel} id={id} popover="auto" className={`menu dr ${box ? 'dr-box' : ''} ${look}`} style={{ width }} role="dialog" aria-label={label} onBeforeToggle={(e) => { if (e.newState === 'open') { panel.current?.style.setProperty('--way', above ? '1' : '-1'); setOpen(true); } }}
      onToggle={(e) => { if (e.newState === 'closed') setOpen(false); else { place(); panel.current?.querySelector<HTMLElement>('textarea, input, button:not(:disabled), a')?.focus({ preventScroll: true }); } }}>{filled ? children(() => { panel.current?.hidePopover(); button.current?.focus(); }) : null}</div>
  </>;
}
/** A menu entry always leads somewhere or runs an action. */
export function Item({ icon: Icon, size = 16, tile, on, name, note, end, href, onClick }: { icon?: Sign; size?: number; tile?: boolean; on?: boolean; name: string; note?: string; end?: ReactNode } & ({ href: string; onClick?: never } | { onClick: () => void; href?: never })) {
  const picture = Icon ? <Icon size={size} aria-hidden="true" /> : null;
  const body = <>{tile ? <i>{picture}</i> : picture}<span>{name}{note ? <small>{note}</small> : null}</span>{end}</>;
  return href !== undefined ? <a className="dr-item" href={href}>{body}</a> : <button type="button" className="dr-item" aria-pressed={on} onClick={onClick}>{body}</button>;
}
export function Switch<T extends string | number>({ label, value, options, onChange, className = '' }: { label: string; value: T; options: Array<{ value: T; label: string; /** Read out instead of the label. */ name?: string; icon?: LucideIcon; disabled?: boolean }>; onChange: (v: T) => void; className?: string }) {
  return <div className={`dr-seg ${className}`} role="group" aria-label={label}>{options.map(({ value: v, label: text, name, icon: Icon, disabled }) => <button key={v} type="button" aria-label={name} aria-pressed={v === value} disabled={disabled} onClick={() => onChange(v)}>{Icon ? <Icon size={14} aria-hidden="true" /> : null}{text}</button>)}</div>;
}
