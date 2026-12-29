import { Button, Notice } from '@openheygen/ui-theme';
import { useState } from 'react';
import { useApp } from '../../services.tsx';
import { useEditor } from '../context.tsx';
import { replaceInScenes } from '../find-replace/apply.ts';
import { findHits } from '../find-replace/match.ts';

export default function FindReplace() {
  const { project, state } = useEditor();
  const { toast } = useApp();
  const [find, setFind] = useState('');
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [script, setScript] = useState(true);
  const [screen, setScreen] = useState(true);
  const [error, setError] = useState('');
  const places = { script, screen };
  const options = { matchCase, wholeWord };
  const hits = findHits(project.scenes, find, options, places);
  const total = hits.reduce((sum, hit) => sum + hit.count, 0);
  // Changing spoken text makes a finished scene out of date. Making it again may cost money.
  const spoken = new Set(findHits(project.scenes, find, options, { script, screen: false }).map((hit) => hit.sceneId));
  const redo = project.scenes.filter((scene) => spoken.has(scene.id) && scene.take && !scene.audioAssetId).length;
  const replace = (ids: string[]) => {
    setError('');
    try {
      const changed = replaceInScenes(state, ids, find, replacement, options, places);
      if (changed) toast(`Changed ${changed} ${changed === 1 ? 'scene' : 'scenes'}. Undo brings the old text back.`);
    } catch (e) { setError((e as Error).message); }
  };
  return <div className="ed-stack">
    <label className="field">Find<input className="input" value={find} maxLength={200} onChange={(e) => setFind(e.target.value)} /></label>
    <label className="field">Replace with<input className="input" value={replacement} maxLength={200} onChange={(e) => setReplacement(e.target.value)} /></label>
    <label><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case</label>
    <label><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Whole words only</label>
    <label><input type="checkbox" checked={script} onChange={(e) => setScript(e.target.checked)} /> Scripts</label>
    <label><input type="checkbox" checked={screen} onChange={(e) => setScreen(e.target.checked)} /> Text on screen</label>
    <p className="small muted" role="status">{!find ? 'Search every scene.' : total ? `${total} found in ${hits.length} ${hits.length === 1 ? 'scene' : 'scenes'}.` : 'Nothing found.'}</p>
    {redo > 0 && <Notice tone="warn">{redo} finished {redo === 1 ? 'scene' : 'scenes'} will need generating again. Your source may charge for that.</Notice>}
    {hits.length > 0 && <Button variant="primary" onClick={() => replace(hits.map((hit) => hit.sceneId))}>Replace all</Button>}
    <ul>{hits.map((hit) => <li key={hit.sceneId}>
      <Button onClick={() => state.select(hit.sceneId)}>Show scene {hit.scene} ({hit.count})</Button>
      <p className="small">{hit.preview}</p>
      <Button onClick={() => replace([hit.sceneId])}>Replace in scene {hit.scene}</Button>
    </li>)}</ul>
    {error && <Notice tone="danger">{error}</Notice>}
  </div>;
}
