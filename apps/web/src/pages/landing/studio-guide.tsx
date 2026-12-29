import type { Stage } from '@openheygen/contracts';
import { BRAND } from '@openheygen/ui-theme';
import { ArrowRight, ArrowUpRight, Captions, Plus, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../../services.tsx';
import { STAGE_NAMES } from '../common/sources.tsx';
import type { Start } from '../common/workflows.ts';
import { icons, stageIcons } from '../../icons.ts';
import { GitHubMark, repo } from './navigation.tsx';

const workflows: Array<[string, LucideIcon, string, string, string, string]> = [
  ['Write a storyboard', icons.agent, 'Start with a brief or a finished script. Rearrange scenes and review the words before your presenter says them.', 'hero-studio', 'Draft a scene plan', '#/agent'],
  ['Frame a portrait', icons.photo, 'Use a clear portrait you have permission to animate. Adjust its framing and choose a still photo or a talking presenter.', 'avatar-presenter', 'Add a portrait', '#/avatars?new=video'],
  ['Record a voiceover', icons.audio, 'Read the script into your microphone or upload a recording. The words in your script become captions.', 'model-cinema', 'Add narration', 'audio'],
  ['Time your captions', Captions, 'Choose a style, position the text and follow the spoken words. Download a separate subtitle file from the editor.', 'hero-ocean', 'Open captions', 'captions'],
  ['Translate a project', icons.translate, 'Compare each translated line with your original script, then save a separate version with its own voice.', 'hero-commercial', 'Translate a copy', '#/translate'],
];

const answers = [
  ['Can I make a video without an API key?', 'Yes. Add a photo and your own recording to each scene, then choose the still photo option. You can edit, preview and export right in this browser. Talking Avatar can animate our illustrations locally. Lip sync for photos needs a compatible local or hosted model.'],
  ['Where do my projects live?', 'This browser stores your projects and media on this device. Download a project backup before you clear browser data or switch devices. A connected provider receives the inputs it needs when you run its tools.'],
  ['Who can I use as a presenter?', 'Use your own image or a photo you have permission to animate. You can also create a fictional presenter. You’ll confirm permission for the portrait and any voice recording. Exports include an AI disclosure by default.'],
  ['What does a generation cost?', 'Editing and still-photo rendering run in the browser. Hosted models may charge your account. Review the estimate and data sharing details before generating. Changes to captions, layers and layout reuse completed takes.'],
  ['How do I share the result?', 'Download the rendered video from Exports. Your browser determines the supported file format. To continue editing elsewhere, export a project backup from Projects.'],
];

const groups = [
  ['Workspace', ['Home', '#/home'], ['Projects', '#/projects'], ['Scene planner', '#/agent'], ['Tools', '#/apps'], ['Exports', '#/videos']],
  ['Create', ['Avatars', '#/avatars'], ['Voices', '#/voices'], ['Templates', '#/templates'], ['Brand kits', '#/brand'], ['Translate', '#/translate']],
  ['Developers', ['GitHub', repo()], ['Architecture', repo('ARCHITECTURE.md')], ['Model licences', repo('docs/architecture/safety-and-licences.md')], ['Local runner', repo('apps/runner/README.md')], ['Data and deletion', repo('docs/architecture/data-and-deletion.md')], ['Unfinished features', repo('docs/todo.md')]],
] as const;

export function StudioGuide({ start }: { start: Start }) {
  const { providers } = useApp();
  const [active, setActive] = useState<number | null>(0);
  const selected = workflows[active ?? 0]!;
  return <>
    <section className="site-guide site-width">
      <h2>What can you edit?</h2>
      <div className="site-workflows">
        <div className="site-workflow-list">
          {workflows.map(([title, Icon, description, , label, target], i) =>
            <div key={title} className="site-workflow">
              <h3><button type="button" onClick={() => setActive(active === i ? null : i)} aria-expanded={active === i} aria-controls={`workflow-${i}`}>
                <Icon size={22} />{title}<Plus size={19} /></button></h3>
              <div id={`workflow-${i}`} hidden={active !== i}>
                <p>{description}</p>
                {target === 'audio' || target === 'captions'
                  ? <button className="site-action" type="button" onClick={() => start(target)}>{label} <ArrowRight size={17} /></button>
                  : <a className="site-action" href={target}>{label} <ArrowRight size={17} /></a>}
              </div>
            </div>)}
        </div>
        <img className="site-guide-image" loading="lazy" alt="" src={`./showcase/${selected[3]}.jpg`} />
      </div>
    </section>

    <section className="site-engine" id="models">
      <div className="site-width">
        <div>
          <h2>Choose where<br />your video runs.</h2>
          <p>Edit in the browser, connect a hosted model, or run one on your own machine. Choose a source for each step.</p>
          <a href="#/settings" className="site-btn">Set up AI sources <ArrowRight size={17} /></a>
          <a href={repo('apps/runner/README.md')} target="_blank" rel="noreferrer" className="site-action">Local runner guide <ArrowUpRight size={17} /></a>
        </div>
        <div className="site-stages">
          {(Object.keys(STAGE_NAMES) as Stage[]).map((stage) => {
            const StageIcon = stageIcons[stage];
            return <a key={stage} href={`#/settings?stage=${stage}`}>
              <StageIcon size={23} aria-hidden="true" />
              <strong>{STAGE_NAMES[stage]}</strong>
              <span>{providers.filter((p) => p.manifest.stages.includes(stage)).map((p) => p.manifest.name).join(' · ')}</span>
              <ArrowRight size={18} aria-hidden="true" />
            </a>;
          })}
        </div>
      </div>
    </section>

    <section className="site-questions site-width">
      <h2>Before you record</h2>
      <div>{answers.map(([question, answer]) => <details key={question}><summary>{question}<Plus size={19} /></summary><p>{answer}</p></details>)}</div>
    </section>

    <footer className="site-footer">
      <div className="site-width">
        <div><a className="site-brand" href="#/"><img src="./icons/wordmark.svg" width={190} height={38} alt={BRAND.name} /></a>
          <p>{BRAND.tagline}</p>
          <p>Independent project. Not affiliated with HeyGen.</p>
          <a href={repo('LICENSE')} target="_blank" rel="noreferrer">Apache 2.0 licence <ArrowUpRight size={14} /></a>
        </div>
        {groups.map(([name, ...links]) => <div key={name}><h3>{name}</h3>{links.map(([label, href]) =>
          <a key={label} href={href} target={href.startsWith('https') ? '_blank' : undefined} rel="noreferrer">{href === repo() && <GitHubMark size={16} />}{label}</a>)}</div>)}
      </div>
    </footer>
  </>;
}
