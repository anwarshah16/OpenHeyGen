import { Language, useT } from './language.ts';
import { BRAND, EmptyState } from '@openheygen/ui-theme';
import { MapPinOff } from 'lucide-react';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StubProvider } from '../stubs/ui.tsx';
import { features, sections, Studio } from '../features.ts';
import { Loading } from '../pages/common/ui.tsx';
import { useProgress } from '../pages/home/progress.ts';
import { useRoute } from '../router.ts';
import { useApp } from '../services.tsx';
import { CreateMenu } from './create-menu.tsx';
import { ErrorBoundary } from './error-boundary.tsx';
import { FrameContext, type Frame } from './frame.ts';
import { Glow } from './glow.tsx';
import { ImportScript } from './import-script.tsx';
import { marksOn, showMarks } from './marks.ts';
import { Drawer, Sidebar, TopBar } from './sidebar.tsx';
import { Tips } from './tips.tsx';
import { SourcesPill, TopActions } from './top-actions.tsx';
import { PHONE, useMedia } from './use-media.ts';
import './shell.css';

const COLLAPSED = 'ov.sidebar';
const typing = (e: EventTarget | null) => e instanceof HTMLElement && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));

export function App() {
  const { theme, language } = useApp().settings;
  const route = useRoute();
  const locale = language === 'es' ? 'es' : 'en';
  useLayoutEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = locale;
    return () => { document.documentElement.lang = previous; };
  }, [locale]);
  const darkDevice = useMedia('(prefers-color-scheme: dark)'); const look = theme === 'system' ? (darkDevice ? 'dark' : 'light') : theme;
  useLayoutEffect(() => { document.documentElement.dataset.theme = look; }, [look]);
  useEffect(() => showMarks(marksOn()), []);
  return <Language value={locale}><StubProvider><Tips />{route.page === 'studio' && route.id
    ? <ErrorBoundary key={route.id}><Suspense fallback={<Loading label="Opening the studio" />}><Studio /></Suspense></ErrorBoundary>
    : <ErrorBoundary><Layout page={route.page} id={route.id} /></ErrorBoundary>}</StubProvider></Language>;
}

function Layout({ page, id }: { page: string; id: string | null }) {
  const t = useT();
  const narrow = useMedia(PHONE);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSED) === '1'; } catch { return false; } });
  const [drawer, setDrawer] = useState(false);
  const [creating, setCreating] = useState<{ at?: DOMRect } | null>(null);
  const [importing, setImporting] = useState(false);
  const main = useRef<HTMLElement>(null);
  const previous = useRef(page);
  // The drawer belongs to the narrow layout only.
  useEffect(() => { setDrawer(false); }, [narrow]);
  useEffect(() => {
    if (previous.current === page) return;
    previous.current = page; setCreating(null);
    // The drawer stays for a section's first page, so its other pages are one tap away.
    setDrawer((d) => d && sections.some((s) => s.page === page));
    scrollTo(0, 0); main.current?.focus({ preventScroll: true });
  }, [page]);
  const frame = useMemo<Frame>(() => ({ openCreate: (at) => { const box = at?.getBoundingClientRect(); setCreating(box?.width ? { at: box } : {}); }, openImport: () => setImporting(true) }), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyC' || typing(e.target) || document.querySelector('dialog[open]')) return; e.preventDefault(); frame.openCreate(); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [frame]);
  // The long list of terms starts with the rail alone. Opening the panel there does not touch the saved choice.
  const still = page === 'glossary' && id === 'terms'; const [stillOpen, setStillOpen] = useState(false); useEffect(() => setStillOpen(false), [still]);
  const open = still ? stillOpen : !collapsed;
  const toggle = () => still ? setStillOpen((o) => !o) : setCollapsed((c) => { try { localStorage.setItem(COLLAPSED, c ? '0' : '1'); } catch { /* Storage is full or turned off. */ } return !c; });
  const feature = features.find((f) => f.page === page); const found = sections.find((s) => s.id === feature?.section);
  // Keep Create and the workspace shortcuts available on the first visit.
  const settled = useProgress()?.done ?? false; const section = found?.id === 'home' ? { ...found, title: 'Home' } : found;
  const wide = open && !narrow && Boolean(section?.title);
  return <FrameContext value={frame}><div className={`sh-app ${wide ? 'sh-wide' : ''}`} data-page={page} data-settled={settled || undefined}>
    {page === 'apps' ? <Glow area="middle" /> : page === 'home' ? <Glow key={String(settled)} area={settled || narrow ? 'full' : 'low'} /> : null}
    <button type="button" className="btn sh-skip" onClick={() => main.current?.focus()}>{t('Jump to workspace')}</button>
    {narrow ? <><TopBar onMenu={() => setDrawer(true)}><SourcesPill current={page === 'settings'} /></TopBar><Drawer open={drawer} onClose={() => setDrawer(false)} page={page} id={id} section={section} settled={settled} /></>
      : <><Sidebar page={page} id={id} section={section} settled={settled} open={open} still={still} onToggle={toggle} /><TopActions current={page === 'settings'} /></>}
    <div className="sh-body">
      <main ref={main} tabIndex={-1} className="sh-main" key={page}>
        <ErrorBoundary><Suspense fallback={<Loading label={t('Loading')} />}>
          {feature ? <feature.Page /> : <NotFound />}
        </Suspense></ErrorBoundary>
      </main>
    </div>
    <CreateMenu open={creating !== null} at={creating?.at} onClose={() => setCreating(null)} onImport={() => { setCreating(null); setImporting(true); }} />
    <ImportScript open={importing} onClose={() => setImporting(false)} />
  </div></FrameContext>;
}

function NotFound() {
  const t = useT();
  useEffect(() => { document.title = `${t('Page not found')} - ${BRAND.name}`; }, [t]);
  return <EmptyState icon={<MapPinOff />} title={t('This page does not exist')} action={<a className="btn" href="#/home">{t('Go to home')}</a>}>{t('The link may be old or mistyped.')}</EmptyState>;
}
