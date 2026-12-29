import type { EditorState } from '../state.ts';
import { replaceIn, SCRIPT_LIMIT, TEXT_LIMIT, type Places, type SearchOptions } from './match.ts';

/**
 * Replaces in the chosen scenes as one undo step. It goes through updateScene, so layer timings
 * that are tied to words move with the text. Returns how many scenes changed.
 */
export function replaceInScenes(state: EditorState, sceneIds: readonly string[], find: string, replacement: string, options: SearchOptions, places: Places = { script: true, screen: true }): number {
  const wanted = new Set(sceneIds);
  const swap = (text: string) => replaceIn(text, find, replacement, options);
  const changes = state.getSnapshot().project.scenes.filter((scene) => wanted.has(scene.id)).flatMap((scene) => {
    const script = places.script ? swap(scene.script) : scene.script;
    let written = false;
    const elements = scene.elements.map((element) => {
      if (!places.screen || element.type !== 'text') return element;
      const text = swap(element.text);
      if (text === element.text) return element;
      written = true;
      return { ...element, text };
    });
    if (script === scene.script && !written) return [];
    return [{ id: scene.id, script, elements: written ? elements : scene.elements }];
  });
  // Check everything first, so a replacement is never applied to only some scenes.
  const long = changes.some((change) => change.script.length > SCRIPT_LIMIT
    || change.elements.some((element) => element.type === 'text' && element.text.length > TEXT_LIMIT));
  if (long) throw new Error('This would make a text too long. Use a shorter replacement.');
  const key = `replace-${crypto.randomUUID()}`;
  for (const { id, script, elements } of changes) state.updateScene(id, { script, elements }, { key, hold: true });
  return changes.length;
}
