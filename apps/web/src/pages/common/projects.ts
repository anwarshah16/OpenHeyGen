import { changeProject, nextRevision } from '../../lib/project-change.ts';
import { startBrand } from '../brand/policy.ts';
import { brandFiles } from '../brand/kits.ts';
import { workflowAssets } from '../workflows/plan.ts';
import type { Aspect, ExportedVideo, Project, Scene, VoiceChoice } from '@openheygen/contracts';
import { createProject, createScene, hasConsent, isSilentScene, references, takeResolution, type StudioStore } from '@openheygen/studio-core';
import { go } from '../../router.ts';
import type { Settings } from '../../settings.ts';

export interface Draft { title?: string; aspect?: Aspect; scripts?: string[]; avatarId?: string | null; voice?: VoiceChoice | null }
export function draftProject({ title = 'Untitled Video', aspect = '16:9', scripts = [], avatarId = null, voice = null }: Draft): Project {
  return { ...createProject(aspect, title), scenes: (scripts.length ? scripts : ['']).map((script) => ({ ...createScene(), script, avatarId, voice })) };
}
/** A presenter saved in a draft can be deleted or lose permission in another tab. */
export async function openDraft(store: StudioStore, draft: Draft, start?: 'audio' | 'captions'): Promise<void> {
  const avatar = draft.avatarId && await store.avatars.get(draft.avatarId);
  const avatarId = avatar && hasConsent(avatar) ? avatar.id : null;
  await openNew(store, draftProject({ ...draft, avatarId }), start);
}

export async function openNew(store: StudioStore, project: Project, start?: 'audio' | 'captions'): Promise<void> {
  await store.projects.put(await startBrand(store, project));
  go('studio/' + project.id + (start ? '?start=' + start : ''));
}
export function duplicateProject(project: Project): Project {
  if (project.trashedAt) throw new Error('This project is in the trash. Restore it first, then duplicate it.');
  const now = Date.now();
  return { ...structuredClone(project), id: crypto.randomUUID(), title: `Copy of ${project.title}`, createdAt: now, updatedAt: now };
}
export function templateCopy(project:Project, title=project.title):Project {
 const copy=duplicateProject(project);
 return {...copy, title, template:true, folderId:null, notes:[], scenes:copy.scenes.map(s=>({...s,take:null}))};
}
export function projectAssetIds(p: Project): string[] {
  const ids = [p.music?.assetId, ...p.scenes.flatMap((s) => [
    s.audioAssetId, s.background.kind === 'image' ? s.background.assetId : null,
    ...s.elements.flatMap((e) => (e.type === 'image' ? [e.assetId,e.clipAssetId] : [])),
    ...(s.take?.segments.flatMap((t) => [t.audioAssetId, t.videoAssetId]) ?? []),
  ])];
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}
/** A cleaned recording may be used only while the recording it was made from is still there. */
async function withOriginals(store: StudioStore, recordings: string[]): Promise<Set<string>> {
  const all = new Set(recordings);
  for (const id of all) { const from = (await store.assets.get(id))?.consent?.derivedFrom; if (from) all.add(from); }
  return all;
}
/**
 * Projects share assets after a copy, so an asset goes only when nothing points at it.
 * With a project id, earlier versions of its recordings, voices and scenes go too, even though no scene names them any more.
 */
export async function removeUnusedAssets(store: StudioStore, candidates: string[], projectId?: string): Promise<void> {
  const [projects, avatars, kits, videos] = await Promise.all([store.projects.list(), store.avatars.list(), store.brandKits.list(), store.exports.list()]);
  const made = projectId ? await store.ownedAssetIds(projectId) : [];
  const recordings = await withOriginals(store, [...projects.flatMap((p) => references(p).recordings), ...videos.flatMap((v) => v.permissions?.recordings ?? [])]);
  const used = new Set([...workflowAssets(), ...projects.flatMap(projectAssetIds), ...projects.flatMap(p => p.brandSnapshot ? brandFiles(p.brandSnapshot) : []), ...avatars.map((a) => a.photoAssetId), ...kits.flatMap(brandFiles), ...videos.map((v) => v.assetId), ...recordings]);
  for (const id of new Set([...candidates, ...made])) if (!used.has(id)) await store.assets.remove(id);
}
/**
 * After a video is deleted. A saved video holds on to the recordings it was made with, because their
 * permission is checked on every download. Without its project, those recordings go with it.
 */
export async function removeVideoFiles(store: StudioStore, video: ExportedVideo): Promise<void> {
  const project = await store.projects.get(video.projectId);
  const recordings = project ? [] : await withOriginals(store, video.permissions?.recordings ?? []);
  await removeUnusedAssets(store, [video.assetId, ...recordings]);
}
/** Changes where projects are kept, or their name. Reads each one again first, so newer edits from the studio are not lost. */
export async function patchProjects(store: StudioStore, ids: string[], patch: Partial<Pick<Project, 'title' | 'folderId' | 'trashedAt' | 'updatedAt'>>): Promise<void> {
  for (const id of new Set(ids)) await changeProject(store, id, p => {
    if (!p) return;
    return { ...p, ...patch, updatedAt: nextRevision(p.updatedAt, patch.updatedAt) };
  });
}
/** Only for projects that are in the trash. Exported videos stay. */
export async function deleteForEver(store: StudioStore, ids: string[]): Promise<void> {
  for (const id of ids) {
    let candidates: string[] | undefined;
    await changeProject(store, id, p => {
      if (!p?.trashedAt) return;
      candidates = projectAssetIds(p);
      return null;
    });
    if (candidates) await removeUnusedAssets(store, candidates, id);
  }
}
export interface TakeInputs { resolution: Settings['resolution']; provider: string }
/** The settings a take was made with, or null when the scene has changed since. */
export async function takeInputs(scene: Scene): Promise<TakeInputs | null> {
  if (!scene.take) return null;
  const resolution = await takeResolution(scene);
  return resolution && { resolution, provider: scene.take.talkingPhotoProviderId ?? '' };
}
/** Explicitly timed scenes need no narration. All others need a current take. */
export async function isReady(p: Project): Promise<boolean> {
  return p.scenes.length > 0 && (await Promise.all(p.scenes.map(s => isSilentScene(s) || takeInputs(s)))).every(Boolean);
}
