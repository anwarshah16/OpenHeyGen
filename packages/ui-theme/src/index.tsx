import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
export { BRAND } from './brand.ts';
export { Popover, MenuItem } from './popover.tsx';

const PLAY = 'M12.2 10.1c0-1.15 1.24-1.86 2.23-1.28l8.6 5.02c.98.57.98 1.99 0 2.56l-8.6 5.02c-.99.58-2.23-.13-2.23-1.28V10.1Z';
/** Our own mark, drawn as in apps/web/public/icon.svg. plain leaves out the tile and takes the colour of the text around it. */
export function BrandMark({ size = 26, plain, className }: { size?: number; plain?: boolean; className?: string }) {
  const fill = useId();
  if (plain) return <svg className={className} width={size} height={size} viewBox="7 6 19 19" fill="currentColor" aria-hidden="true"><circle cx="10.2" cy="10.5" r="1.9" opacity=".6" /><path d={PLAY} /></svg>;
  return <svg className={className} width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" style={{ flex: 'none', display: 'block' }}>
    <defs><linearGradient id={fill} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse"><stop offset="0%" stopColor="#00C3FF" /><stop offset="55%" stopColor="#5B6CF9" /><stop offset="100%" stopColor="#8A4FFF" /></linearGradient></defs>
    <rect width="32" height="32" rx="9" fill={`url(#${fill})`} /><path d={PLAY} fill="#fff" /><circle cx="10.2" cy="10.5" r="1.9" fill="#DFF8FF" />
  </svg>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'danger' | 'quiet'; block?: boolean };
export function Button({ variant = 'default', block, className = '', ...rest }: BtnProps) {
  return <button type="button" className={`btn ${variant === 'default' ? '' : `btn-${variant}`} ${block ? 'btn-block' : ''} ${className}`} {...rest} />;
}
export function IconButton({ label, outlined, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; outlined?: boolean }) {
  return <button type="button" aria-label={label} title={label} className={`icon-btn ${outlined ? 'outlined' : ''} ${className}`} {...rest} />;
}
export function Field({ label, help, children }: { label: string; help?: ReactNode; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{help ? <span className="small muted">{help}</span> : null}</label>;
}
export function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format?: (v: number) => string; onChange: (v: number) => void }) {
  // Not an <output>: a label belongs to the first field in it, and that has to be the slider.
  const shown = format ? format(value) : String(value);
  return <label className="field"><span style={{ display: 'flex', justifyContent: 'space-between' }}>{label}<span className="muted" aria-hidden="true">{shown}</span></span>
    <input className="slider" type="range" aria-label={label} aria-valuetext={shown} {...{ min, max, step, value }} onChange={(e) => onChange(Number(e.target.value))} /></label>;
}
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: ReactNode; title?: string }>; onChange: (v: T) => void }) {
  return <div className="segmented" role="group" aria-label={label}>{options.map((o) => <button key={o.value} type="button" title={o.title} aria-label={o.title} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
}
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return <div className="tabs" role="tablist">{options.map((o) => <button key={o.value} type="button" role="tab" aria-selected={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
}
export function Notice({ tone = 'info', icon, children }: { tone?: 'info' | /** Something to set up, nothing is wrong. */ 'hint' | 'warn' | 'danger'; icon?: ReactNode; children: ReactNode }) {
  return <div className={`notice ${tone === 'info' ? '' : `notice-${tone}`}`} role={tone === 'danger' ? 'alert' : undefined}>{icon}<div>{children}</div></div>;
}
export function Chip({ tone, children }: { tone?: 'ok' | 'warn' | 'danger'; children: ReactNode }) { return <span className={`chip ${tone ? `chip-${tone}` : ''}`}>{children}</span>; }
export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty">{icon}<h3>{title}</h3>{children ? <p>{children}</p> : null}{action}</div>;
}
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return <div className="progress" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>;
}
/** A field with data-focus gets the focus when the window opens. Without one the browser picks the close button. */
export function Modal({ title, open, onClose, children, width, bare }: { title: string; open: boolean; onClose: () => void; children: ReactNode; width?: number; /** Only a close button in the corner. The content brings its own heading and padding. */ bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) { d.showModal(); d.querySelector<HTMLElement>('[data-focus]')?.focus(); } if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} className="modal" style={width ? { width: `min(${width}px, calc(100vw - 32px))` } : undefined} aria-label={title} /* React also passes on Escape from a dialog inside this one, and a file chooser that was closed. */ onCancel={e=>{if(e.target!==e.currentTarget)return;e.preventDefault();e.currentTarget.close();onClose();}} /* The event comes late. A window that is open again by then stays open. */ onClose={() => { if (open && !ref.current?.open) onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    {open ? bare ? <><IconButton label="Close" className="modal-close" onClick={onClose}><X size={18} /></IconButton>{children}</>
      : <><div className="modal-head"><h2>{title}</h2><IconButton label="Close" onClick={onClose}><X size={18} /></IconButton></div><div className="modal-body">{children}</div></> : null}</dialog>;
}
