import { Check, ChevronDown } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useAnchored } from '../../shell/use-anchored.ts';
import { useLinger } from '../../shell/use-linger.ts';

interface Props {
  /** The name of the button. */ label?: string; /** The name of the panel, when the button is named by its words. */ name: string; trigger: ReactNode; className?: string; panel?: string;
  /** As wide as the button when left out. */ width?: number; /** Between button and panel. */ gap?: number; /** Opens over the button when there is room. */ above?: boolean; center?: boolean;
  /** Free space to the edge of the window. */ edge?: number; role?: 'dialog' | 'menu' | 'listbox'; children: (close: () => void) => ReactNode;
}
const ITEMS = '[role=option], [role=menuitem], [role=radio]';
/** Arrow keys walk through the rows of a list, a menu or a group of choices. */
export function walk(e: KeyboardEvent<HTMLElement>): void {
  if (e.target instanceof HTMLTextAreaElement || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || (e.target instanceof HTMLInputElement && e.key !== 'ArrowDown')) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(ITEMS)].filter((b) => !b.disabled); if (!rows.length) return;
  e.preventDefault(); const at = rows.indexOf(e.target as HTMLButtonElement);
  rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : e.key === 'ArrowDown' ? (at + 1) % rows.length : (at - 1 + rows.length) % rows.length]?.focus();
}
/** A button with a floating panel. The browser's popover layer handles Escape, outside clicks and clipping. */
export function Float({ label, name, trigger, className = '', panel: look = '', width, gap = 8, above, center, edge = 8, role = 'dialog', children }: Props) {
  const id = useId(); const button = useRef<HTMLButtonElement>(null); const panel = useRef<HTMLDivElement>(null); const [open, setOpen] = useState(false); const filled = useLinger(open);
  const place = () => {
    const b = button.current?.getBoundingClientRect(); const p = panel.current; if (!b || !p) return;
    p.style.maxHeight = ''; const w = Math.min(width ?? b.width, innerWidth - 2 * edge); p.style.width = `${w}px`; const h = p.offsetHeight;
    const over = b.top - gap - edge; const under = innerHeight - b.bottom - gap - edge; const up = above ? over >= h || over >= under : under < h && over > under;
    const room = Math.min(h, up ? over : under); p.style.setProperty('--way', up ? '1' : '-1'); p.style.maxHeight = `${Math.max(120, up ? over : under)}px`;
    p.style.top = `${up ? b.top - gap - room : b.bottom + gap}px`; p.style.left = `${Math.max(edge, Math.min(center ? b.left + (b.width - w) / 2 : b.left, innerWidth - w - edge))}px`;
  };
  useAnchored(open, button, panel);
  const close = () => { panel.current?.hidePopover(); button.current?.focus(); };
  return <>
    <button ref={button} type="button" className={className} aria-label={label} aria-haspopup={role} aria-expanded={open} popoverTarget={id}>{trigger}</button>
    <div ref={panel} id={id} popover="auto" className={`menu md-float ${look}`} role={role} aria-label={name} onKeyDown={walk} onBeforeToggle={(e) => { if (e.newState === 'open') { panel.current?.style.setProperty('--way', above ? '1' : '-1'); setOpen(true); } }}
      onToggle={(e) => { if (e.newState === 'closed') setOpen(false); else { place(); (panel.current?.querySelector<HTMLElement>('input, textarea') ?? panel.current?.querySelector<HTMLElement>(':is([aria-selected=true], [aria-checked=true])') ?? panel.current?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus({ preventScroll: true }); } }}>{filled ? children(close) : null}</div>
  </>;
}
/** A field that opens a short list as wide as itself. */
export function Drop({ label, value, options, onChange, className = '' }: { label: string; value: string; options: Array<string | { value: string; mark: ReactNode }>; onChange: (v: string) => void; className?: string }) {
  return <Float label={`${label}: ${value}`} name={label} role="listbox" className={`md-drop ${className}`} panel="md-list" trigger={<><span>{value}</span><ChevronDown size={16} aria-hidden="true" /></>}>{(close) => options.map((o) => {
    const text = typeof o === 'string' ? o : o.value; const on = text === value;
    return <button key={text} type="button" role="option" aria-selected={on} onClick={() => { onChange(text); close(); }}><span>{text}{typeof o === 'string' ? null : o.mark}</span>{on ? <Check size={16} aria-hidden="true" /> : null}</button>;
  })}</Float>;
}
