import { Colab } from '../common/colab.tsx';
import type { ProviderAdapter, Stage } from '@openheygen/contracts';
import { Chip, Notice } from '@openheygen/ui-theme';
import { AudioLines, ImagePlus, Languages, PenLine, SmilePlus, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../../services.tsx';
import { ModuleSetup } from '../../lib/local-module.tsx';
import { portraitId } from '../../lib/portrait.ts';
import { localVoiceId } from '../../lib/voice/local.ts';
import { STAGE_NAMES } from '../common/sources.tsx';
import { ImageRunnerConnection } from './image-runner.tsx';
import { Connection } from './connection.tsx';
import { costNote } from './cost.ts';

const ABOUT: Record<Stage, string> = {
  voice: 'Reads your script aloud.', 'talking-photo': 'Moves the face in the photo to match the voice.', script: 'Writes scenes from a short description.',
  translate: 'Translates your scripts.', image: 'Creates backgrounds, scene images and synthetic portraits.',
};
const ICONS: Record<Stage, LucideIcon> = { voice: AudioLines, 'talking-photo': SmilePlus, script: PenLine, translate: Languages, image: ImagePlus };
/** One job per card: what it is at the left, the choices at the right. */
export function StageCard({ id, icon: Icon, title, about, status, slim, children }: { /** One small control, at the right end. */ slim?: boolean; id: string; icon: LucideIcon; title: string; about: string; status?: ReactNode; children: ReactNode }) {
  return <section className={`card pg-stage ${slim ? 'pg-slim' : ''}`} id={id} aria-labelledby={`${id}-title`}>
    <header><i className="pg-icon" aria-hidden="true"><Icon size={20} /></i><h2 id={`${id}-title`}>{title}</h2><p className="muted">{about}</p>{status}</header>
    <div className="pg-stack">{children}</div></section>;
}
export function StageSection({ stage, keysShownIn }: { stage: Stage; keysShownIn: Stage }) {
  const { providers, settings, updateSettings, isReady, setPortraitReady, setLocalVoiceReady, device, credentialsFor } = useApp();
  const options = providers.filter((p) => p.manifest.stages.includes(stage));
  const chosen = options.find((p) => p.manifest.id === settings.sources[stage]);
  const choose = (id: string | undefined) => updateSettings({ sources: { ...settings.sources, [stage]: id } });
  const groups: Array<[string, ProviderAdapter[]]> = [['On this computer', options.filter((p) => p.manifest.location !== 'remote')], ['Your own API key', options.filter((p) => p.manifest.location === 'remote')]];
  const details = chosen ? <div className="pg-option-more">
    {!chosen.manifest.worksInBrowser && chosen.manifest.id !== localVoiceId ? <Notice tone="warn">{chosen.manifest.name} does not accept requests from web pages, so this page cannot use it directly. Run the app with the local runner on your own computer to use it.</Notice> : null}
    <dl className="pg-facts"><dt>What is sent</dt><dd>{chosen.manifest.dataSent}</dd><dt>Estimated cost</dt><dd>{costNote(chosen, stage, settings.resolution, credentialsFor(chosen.manifest.id))}</dd></dl>
    {chosen.manifest.id === portraitId ? <ModuleSetup key={device ? 'paired' : 'unpaired'} id={portraitId} onReady={setPortraitReady} />
      : chosen.manifest.id === localVoiceId ? <>
        <ModuleSetup key={device ? 'paired' : 'unpaired'} id={localVoiceId} onReady={setLocalVoiceReady} />
        <a href="#/voices">Manage local voices</a>
      </> : chosen.imageRunner ? <ImageRunnerConnection key={chosen.manifest.id} provider={chosen} runner={chosen.imageRunner} />
      : keysShownIn === stage ? <Connection key={chosen.manifest.id} provider={chosen} /> : <p className="small">Uses the same connection as <a href={`#/settings?stage=${keysShownIn}`}>{STAGE_NAMES[keysShownIn]}</a>.</p>}
  </div> : null;
  const row = (id: string | undefined, name: string, text: string, tag?: string) => { const on = chosen?.manifest.id === id; return <div key={id ?? 'none'} className={`pg-option ${on ? 'pg-on' : ''}`}>
    <label className="pg-source"><input type="radio" name={`source-${stage}`} checked={on} onChange={() => choose(id)} />
      <span><b>{name}{tag ? <Chip tone="warn">{tag}</Chip> : null}</b><small>{text}</small></span></label>{on ? details : null}</div>; };
  return <StageCard id={`stage-${stage}`} icon={ICONS[stage]} title={STAGE_NAMES[stage]} about={ABOUT[stage]} status={!chosen ? <Chip>Not set up</Chip> : isReady(chosen) ? <Chip tone="ok">{chosen.manifest.name}</Chip> : <Chip tone="warn">{chosen.imageRunner || chosen.manifest.id === portraitId || chosen.manifest.id === localVoiceId ? 'Setup required' : 'Key missing'}</Chip>}>
    {stage === 'image' && <Colab />}
    {groups.map(([title, list]) => list.length ? <fieldset key={title} className="pg-set"><legend>{title}</legend><div className="pg-options">{list.map((p) => row(p.manifest.id, p.manifest.name, p.manifest.tagline, p.manifest.worksInBrowser ? undefined : 'Needs the local runner'))}</div></fieldset> : null)}
    {/* The still photo choice already covers "no animation". */}
    {stage !== 'talking-photo' ? <div className="pg-options">{row(undefined, 'None', options.length ? 'Leave this off.' : 'No source for this job is available yet.')}</div> : null}
  </StageCard>;
}
