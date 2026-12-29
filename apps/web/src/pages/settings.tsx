import { officialProvider } from '@openheygen/providers';
import type { Stage } from '@openheygen/contracts';
import { BRAND, Button, Notice, Segmented } from '@openheygen/ui-theme';
import { MonitorUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LocalUsage } from './account/billing.tsx';
import { QuickSetup } from './settings/quick.tsx';
import { useRoute } from '../router.ts';
import { useApp } from '../services.tsx';
import { STAGE_NAMES } from './common/sources.tsx';
import { Page } from './common/ui.tsx';
import { BackupCard } from './settings/backup/backup-card.tsx';
import { DangerZone } from './settings/danger-zone.tsx';
import { StageCard, StageSection } from './settings/stage-section.tsx';
import './settings/settings.css';

const STAGES = Object.keys(STAGE_NAMES) as Stage[];
export default function Settings() {
  const { providers, settings, updateSettings } = useApp();
  const {query} = useRoute();
  const wanted = query.get('stage');
  const stage = STAGES.find(s=>s===wanted) ?? 'image';
  const deepLink = query.get('advanced')==='1';
  const [advanced,expand] = useState<Stage|undefined>(()=>deepLink ? stage : undefined);
  useEffect(()=>{ if (deepLink) expand(stage); },[stage,deepLink]);
  useEffect(() => { if (advanced) document.getElementById('stage-'+advanced)?.scrollIntoView({ block:'start' }); }, [advanced]);
  // A source used for several jobs shows its key fields once, at the first of them.
  const firstUse = new Map<string, Stage>();
  for (const s of STAGES) { const id = settings.sources[s]; if (id && !firstUse.has(id)) firstUse.set(id, s); }
  const animator = providers.find((p) => p.manifest.id === settings.sources['talking-photo'])?.talkingPhoto;
  return <Page title="AI Sources" intro="Start in your browser or use a model on your computer.">
    <div className="pg-row"><a href="#/imagine">{officialProvider} · Model studio</a><a href="#/rates">Compare model rates</a></div>
    {!advanced && <QuickSetup key={stage} stage={stage} advanced={expand}/>}
    <Button aria-expanded={Boolean(advanced)} className="qs-advanced" onClick={()=>expand(advanced?undefined:stage)}>{advanced?'Close advanced settings':'Advanced'}</Button>
    {advanced && <>
    {STAGES.map((s) => <StageSection key={s} stage={s} keysShownIn={firstUse.get(settings.sources[s] ?? '') ?? s} />)}
    <StageCard slim id="resolution" icon={MonitorUp} title="Animation resolution" about="Higher looks sharper, takes longer and usually costs more. Scenes you already animated stay as they are until you generate them again.">
      <Segmented label="Animation resolution" value={settings.resolution} onChange={(resolution) => updateSettings({ resolution })} options={[{ value: '480p', label: '480p' }, { value: '720p', label: '720p' }]} />
      {animator && !animator.resolutions.includes(settings.resolution) ? <Notice tone="warn">Your animation source does not offer {settings.resolution}. Choose {animator.resolutions.join(' or ')}.</Notice> : null}</StageCard>
    <DangerZone />
    </>}
    <BackupCard />
    <LocalUsage/>
    <p><a href="#/account">Account, teams and billing</a></p>
    <p className="small muted">{officialProvider} makes {BRAND.name}. Other providers own their names and set their own prices. <a href="third-party-notices.txt" target="_blank" rel="noopener">Licences of included software</a> ·{' '}
      <a href="timeline/notices.txt" target="_blank" rel="noopener">Timeline licences and source code</a>
    </p>
  </Page>;
}
