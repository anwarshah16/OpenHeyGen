import type { Project } from '@openheygen/contracts';
import { createScene, type FrameImages } from '@openheygen/studio-core';
import { Button } from '@openheygen/ui-theme';
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { templates, type Template } from '../../pages/templates-data.ts';
import { projectFromTemplate } from '../../pages/templates/build.ts';
import { plural } from '../../pages/common/format.ts';
import { ASPECTS, SearchBox } from '../../pages/common/ui.tsx';
import { useApp } from '../../services.tsx';
import { useEditor } from '../context.tsx';
import { Thumb } from '../frames.tsx';

const NO_IMAGES: FrameImages = { get: () => undefined };
export default function TemplatesPanel() {
  const { project, state, scene } = useEditor(); const { toast } = useApp(); const [query, setQuery] = useState(''); const q = query.trim().toLowerCase();
  // A layout made for another shape would stretch, so only matching ones are offered.
  const fitting = templates.filter((t) => t.aspect === project.aspect); const shown = fitting.filter((t) => `${t.name} ${t.summary}`.toLowerCase().includes(q)); const shape = ASPECTS.find((a) => a.value === project.aspect)!.name;
  const insert = (t: Template) => {
    const added = projectFromTemplate(t).scenes.map((s) => ({ ...createScene(s), avatarId: scene.avatarId, voice: scene.voice }));
    state.update((p) => { const at = p.scenes.findIndex((s) => s.id === scene.id) + 1; return { ...p, scenes: [...p.scenes.slice(0, at), ...added, ...p.scenes.slice(at)] }; });
    state.select(added[0]!.id); toast(`${plural(added.length, 'scene')} added after the selected one.`);
  };
  return <><SearchBox label="Search templates" value={query} onChange={setQuery} />
    <h3 className="ed-group">{shape} ({shown.reduce((n, t) => n + t.scenes.length, 0)})</h3>
    {shown.length ? <div className="ed-grid2 ed-layouts">{shown.map((t) => <Layouts key={t.id} template={t} />)}</div> : <p className="small muted">{fitting.length ? 'No templates match. Try another word.' : `No templates for ${project.aspect} video yet.`}</p>}
    <p className="small muted">A template changes the background, avatar position, text and shapes of the selected scene. Your script, avatar, voice and media stay.</p>
    {shown.length ? <><h3 className="ed-group">Add all scenes</h3><div className="ed-stack">{shown.map((t) => <Button key={t.id} block onClick={() => insert(t)}><Plus size={15} aria-hidden="true" />{t.name} ({plural(t.scenes.length, 'scene')})</Button>)}
      <p className="small muted">They go after the selected scene, with their example script and your avatar and voice.</p></div></> : null}</>;
}
function Layouts({ template }: { template: Template }) {
  const { state, scene } = useEditor(); const { toast } = useApp();
  const built = useMemo<Project>(() => { const p = projectFromTemplate(template); return { ...p, captions: { ...p.captions, enabled: false } }; }, [template]);
  const apply = (i: number) => {
    const { background, layout, elements } = built.scenes[i]!;
    // No layout has pictures of its own, so the ones in the scene stay, in front.
    state.updateScene(scene.id, (s) => ({ ...s, background, layout, elements: [...elements.map((e) => ({ ...e, id: crypto.randomUUID() })), ...s.elements.filter((e) => e.type === 'image')] }));
    toast('Layout applied. Use undo to go back.');
  };
  return <>{built.scenes.map((s, i) => <button key={s.id} type="button" className="ed-layout" aria-label={`Apply ${template.name}, layout ${i + 1}`} onClick={() => apply(i)}><Thumb project={built} index={i} images={NO_IMAGES} /><span>{template.name} {i + 1}</span></button>)}</>;
}
