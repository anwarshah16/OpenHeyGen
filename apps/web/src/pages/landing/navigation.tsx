/** One catalogue supplies both the desktop navigation and the smaller disclosure panels. */
import { BRAND, BrandMark } from '@openheygen/ui-theme';
import {
  ArrowRight, ArrowUpRight, CalendarDays, ChartColumn, ChevronDown, DatabaseBackup, FileBadge,
  GraduationCap, ListOrdered, LockKeyhole, Megaphone, Menu, MonitorPlay, Network, PlugZap,
  Rocket, Server, Settings, Smartphone, SquareTerminal, UserRoundPlus, X, type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { icons, stageIcons } from '../../icons.ts';
import { workflows, type Launch, type Start, type WorkflowId } from '../common/workflows.ts';
import { SourcePreview } from './source-preview.tsx';

export const repo = (file = '') => BRAND.repoUrl + (file ? '/blob/main/' + file : '');

export function GitHubMark({ size }: { size: number }) {
  return <img className="site-github-mark" src="./icons/github.svg" width={size} height={size} alt="" />;
}

type Item = [label: string, description: string, Icon: LucideIcon | typeof GitHubMark, target: Launch | `#/${string}` | `https://${string}`];
const item = (id: WorkflowId): Item => {
  const { label, hint, icon, target } = workflows[id];
  return [label, hint, icon, target];
};
interface Group { heading: string; items: Item[] }
interface MenuSection { name: string; groups: Group[]; feature: [string, string, string] }
const doc = (path: string) => repo(path) as `https://${string}`;
const sections: MenuSection[] = [
  {
    name: 'Platform',
    groups: [
      { heading: 'Create', items: [item('studio'), item('agent'), item('photo'), item('audio')] },
      { heading: 'Edit & adapt', items: [item('captions'), item('translate'), item('importScript'), item('brand')] },
      { heading: 'Library', items: [
        item('projects'), ['Avatars', 'Choose or create a presenter', icons.avatars, '#/avatars'], item('voice'), item('videos'),
      ] },
    ],
    feature: ['hero-studio', 'Find a starting point', '#/templates'],
  },
  {
    name: 'Project ideas',
    groups: [
      { heading: 'Promotions', items: [
        ['Product tours', 'Show how a product works', MonitorPlay, '#/templates?template=product-tour'],
        ['Social shorts', 'Share one tip in portrait format', Smartphone, '#/templates?template=vertical-tip'],
        ['Event invitations', 'Invite viewers with a square post', CalendarDays, '#/templates?template=event-invite'],
      ] },
      { heading: 'Learning', items: [
        ['Onboarding', 'Welcome a new teammate', UserRoundPlus, '#/templates?template=welcome-aboard'],
        ['Short lessons', 'Explain one idea at a time', GraduationCap, '#/templates?template=short-lesson'],
        ['Countdowns', 'Build a three-point list', ListOrdered, '#/templates?template=three-reasons'],
      ] },
      { heading: 'Internal comms', items: [
        ['Team updates', 'Share news with your team', Megaphone, '#/templates?template=quick-update'],
        ['Results recap', 'Walk through the numbers', ChartColumn, '#/templates?template=results-recap'],
        ['Localisation', 'Adapt a project for a new audience', icons.translate, '#/translate'],
      ] },
    ],
    feature: ['hero-commercial', 'Preview the product tour', '#/templates?template=product-tour'],
  },
  {
    name: 'Developer links',
    groups: [
      { heading: 'Project files', items: [
        ['The repository', 'Explore the code on GitHub', GitHubMark, doc('')],
        ['Architecture', 'See how modules connect', Network, doc('ARCHITECTURE.md')],
        ['Model licences', 'Review terms for weights', FileBadge, doc('docs/architecture/safety-and-licences.md')],
      ] },
      { heading: 'Run & extend', items: [
        ['Local runner', 'Set up local model plugins', SquareTerminal, doc('apps/runner/README.md')],
        ['Provider guide', 'Connect stages and adapters', PlugZap, doc('docs/architecture/stages-and-providers.md')],
        ['Self-hosting', 'Serve the web app yourself', Server, doc('docs/architecture/pages-and-runner.md')],
      ] },
      { heading: 'Configure', items: [
        ['Speech', 'Set up a voice source', stageIcons.voice, '#/settings?stage=voice'],
        ['Portrait animation', 'Choose an animation source', stageIcons['talking-photo'], '#/settings?stage=talking-photo'],
        ['Script writing', 'Connect a writing model', stageIcons.script, '#/settings?stage=script'],
      ] },
    ],
    feature: ['sources', 'Explore AI sources', '#/settings'],
  },
  {
    name: 'Resources',
    groups: [
      { heading: 'Get started', items: [
        ['Quick start', 'Make your first video', Rocket, doc('README.md')],
        ['Templates', 'Explore editable layouts', icons.templates, '#/templates'],
        ['Tools', 'Browse all workflows', icons.apps, '#/apps'],
      ] },
      { heading: 'Manage your work', items: [
        ['Project backups', 'Import and export project files', DatabaseBackup, '#/projects'],
        ['Data and deletion', 'Understand what stays on your device', LockKeyhole, doc('docs/architecture/data-and-deletion.md')],
        ['Workspace settings', 'Review your connected sources', Settings, '#/settings'],
      ] },
    ],
    feature: ['avatar-presenter', 'Create a photo avatar', '#/avatars?new=video'],
  },
];

function Links({ section, start, close }: { section: MenuSection; start: Start; close: () => void }) {
  const [image, label, href] = section.feature;
  return <div className="site-menu-columns">
    {section.groups.map(({ heading, items }) => <div key={heading}>
      <h3>{heading}</h3>
      {items.map(([title, hint, Icon, target]) => {
        const external = target.startsWith('https:');
        const body = <><Icon size={22} aria-hidden="true" /><span>{title}{external && <ArrowUpRight size={13} aria-hidden="true" />}<small>{hint}</small></span></>;
        return external || target.startsWith('#/')
          ? <a key={title} className="site-menu-row" href={target} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined} onClick={close}>{body}</a>
          : <button key={title} type="button" className="site-menu-row" onClick={() => { close(); start(target as Launch); }}>{body}</button>;
      })}
    </div>)}
    <a className="site-feature" href={href} onClick={close}>
      {image === 'sources' ? <SourcePreview /> : <img alt="" src={`./showcase/${image}.jpg`} />}
      <span>{label} <ArrowRight size={17} /></span>
    </a>
  </div>;
}

export function SiteNavigation({ start }: { start: Start }) {
  const [active, setActive] = useState<number | null>(null);
  const [mobile, setMobile] = useState(false);
  const [pinned, setPinned] = useState(false);
  const header = useRef<HTMLElement>(null);
  const drawer = useRef<HTMLButtonElement>(null);
  const triggers = useRef<Array<HTMLButtonElement | null>>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancel = () => clearTimeout(timer.current);
  const close = () => { cancel(); setActive(null); setMobile(false); setPinned(false); };
  useEffect(() => {
    const outside = (event: Event) => { if (!header.current?.contains(event.target as Node)) close(); };
    const mode = matchMedia('(max-width: 1100px)');
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    mode.addEventListener('change', close);
    return () => {
      cancel(); document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside);
      mode.removeEventListener('change', close);
    };
  }, []);
  const hover = (index: number) => {
    cancel();
    if (!mobile && !pinned) timer.current = setTimeout(() => setActive(index), active === null ? 115 : 55);
  };
  const toggle = (index: number) => {
    cancel();
    if (active === index && pinned) { setActive(null); setPinned(false); }
    else { setActive(index); setPinned(true); }
  };
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && (active !== null || mobile)) {
      e.preventDefault();
      if (active !== null) { triggers.current[active]?.focus(); setActive(null); setPinned(false); cancel(); }
      else { drawer.current?.focus(); close(); }
    }
    const index = triggers.current.indexOf(e.target as HTMLButtonElement);
    if (index < 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); cancel(); setActive(index); setPinned(true);
      const last = e.key === 'ArrowUp';
      requestAnimationFrame(() => {
        const choices = document.getElementById('site-menu-' + index)?.querySelectorAll<HTMLElement>('a,button');
        if (choices) choices[last ? choices.length - 1 : 0]?.focus();
      });
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (index + sections.length + (e.key === 'ArrowRight' ? 1 : -1)) % sections.length;
      triggers.current[next]?.focus();
      if (active !== null) setActive(next);
    }
  };
  return <header ref={header} className="site-header" onKeyDown={keys}
    onPointerLeave={() => { cancel(); if (!mobile && !pinned) timer.current = setTimeout(close, 150); }}>
    <div className="site-nav">
      <a className="site-brand" href="#/" aria-label={BRAND.name} onClick={close}>
        <span>{BRAND.words[0]}<BrandMark size={22} /></span>
        <span>{BRAND.words[1]}</span>
      </a>
      <nav className="site-links" id="site-links" data-open={mobile} aria-label="Primary">
        {sections.map((section, i) => <div key={section.name} className="site-disclosure" onPointerEnter={(e) => { if (e.pointerType === 'mouse') hover(i); }} onPointerLeave={cancel}>
          <button type="button" className="site-trigger" ref={(el) => { triggers.current[i] = el; }}
            aria-expanded={active === i} aria-controls={`site-menu-${i}`} onClick={() => toggle(i)}>
            {section.name} <ChevronDown size={14} aria-hidden="true" />
          </button>
          {active === i && <section id={`site-menu-${i}`} aria-label={`${section.name} menu`} className="site-menu" onPointerEnter={cancel}>
            <Links section={section} close={close} start={start} />
          </section>}
        </div>)}
        <a href="#/templates" onClick={close}>Templates</a>
        <a href="#/settings" onClick={close}>AI sources</a>
        <a className="site-mobile-extra" href="#/projects" onClick={close}>Project library</a>
        <a className="site-mobile-extra" href={repo()} target="_blank" rel="noreferrer" onClick={close}><GitHubMark size={19} />GitHub <ArrowUpRight size={15} /></a>
      </nav>
      <div className="site-actions">
        <a className="site-git" href={repo()} target="_blank" rel="noreferrer"><GitHubMark size={19} />GitHub <ArrowUpRight size={14} /></a>
        <a className="site-btn dark" href="#/home">Open studio <ArrowRight size={17} /></a>
        <button type="button" ref={drawer} className="site-toggle" aria-label={mobile ? 'Close menu' : 'Open menu'} aria-controls="site-links" aria-expanded={mobile}
          onClick={() => {
            if (mobile) close();
            else { setMobile(true); requestAnimationFrame(() => triggers.current[0]?.focus({ preventScroll: true })); }
          }}>
          {mobile ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
    </div>
  </header>;
}
