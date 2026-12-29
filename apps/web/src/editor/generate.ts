/** Decides which scenes need work and runs them one at a time. No React in here. */
import { ProviderError, type Asset, type Avatar, type Estimate, type Progress, type Project, type Scene, type SceneTake } from '@openheygen/contracts';
import { estimateScene, isSilentScene, sceneInputHash, sceneProblems, seenBySource, usesMotion, type BoundProvider, type SceneProblem } from '@openheygen/studio-core';
import { getProvider, STILL_PHOTO_ID } from '@openheygen/providers';
import { directionIssue } from '../lib/voice/narrate.ts';

/** Voiceovers use the built-in browser path even if a paid presenter source was selected elsewhere. */
export function photoSource(scene: Scene, chosen: BoundProvider | null): BoundProvider | null {
  return scene.avatarId ? chosen : { adapter: getProvider(STILL_PHOTO_ID)!, credentials: {} };
}

export type Resolution = '480p' | '720p';
export interface ScenePlan {
  scene: Scene; index: number; state: 'ready' | 'needed' | 'blocked';
  /** Missing take media can be regenerated. Missing inputs must be replaced first. */
  repair?: boolean;
  problems: SceneProblem[]; voice: BoundProvider | null; estimate: Estimate | null;
}
export interface PlanInput {
  project: Project; avatars: Avatar[]; resolution: Resolution; face: BoundProvider | null;
  /** Stored files, so recordings can be checked. */
  assets?: Asset[] | undefined;
  /** Only set when the complete project asset inventory has loaded. */
  inventory?: ReadonlyMap<string, Asset>;
  /** The chosen voice source, or null when it is not the one this scene's voice came from. A script never goes to a source nobody chose. */
  voiceFor(scene: Scene): BoundProvider | null;
}

/** Everything that stops a scene, including missing AI sources. */
export function problemsFor(scene: Scene, avatars: Avatar[], voice: BoundProvider | null, face: BoundProvider | null, assets?: Asset[]): SceneProblem[] {
  const found = [...sceneProblems(scene, avatars, assets)];
  const add = (code: SceneProblem['code'], message: string) => { if (!found.some((p) => p.code === code)) found.push({ code, message }); };
  if (!scene.audioAssetId && scene.voice && !voice) add('no-voice-provider', `The voice "${scene.voice.name}" is not from your chosen voice source. Pick another voice, or change the source.`);
  if (!scene.audioAssetId && scene.voice && voice) {
    const issue = directionIssue(voice, scene.voice);
    if (issue) add('no-voice', issue);
  }
  if (scene.avatarId && !face && !isSilentScene(scene)) add('no-animation-provider', 'No AI source is set up to animate the photo.');
  return found;
}

export function stopsExport(problems: SceneProblem[]) {
  return problems.some(p=>['no-avatar','no-consent','missing-recording','no-recording-consent'].includes(p.code));
}

export async function planScenes({ project, avatars, resolution, face: chosen, voiceFor, assets, inventory }: PlanInput): Promise<ScenePlan[]> {
  return Promise.all(project.scenes.map(async (scene, index): Promise<ScenePlan> => {
    const face = photoSource(scene, chosen);
    const voice = scene.audioAssetId || isSilentScene(scene) ? null : voiceFor(scene);
    const problems = problemsFor(scene, avatars, voice, face, assets);
    const length = scene.audioAssetId ? assets?.find((a) => a.id === scene.audioAssetId)?.durationSec : undefined;
    // These also stop an export, so a finished scene is not ready while one is open.
    const photo = avatars.find(a=>a.id===scene.avatarId)?.photoAssetId;
    if(inventory && photo && inventory.get(photo)?.kind!=='image')
      problems.push({code:'no-avatar', message:'The avatar picture is missing. Choose a different avatar.'});
    if(inventory && scene.audioAssetId && inventory.get(scene.audioAssetId)?.kind!=='audio' && !problems.some(p => p.code === 'missing-recording'))
      problems.push({code:'missing-recording',message:'The recording is missing. Upload a replacement or choose a voice.'});
    if (isSilentScene(scene)) return { scene, index, state: problems.length ? 'blocked' : 'ready', problems, voice, estimate: null };
    const repair = !!(inventory && scene.take && (!scene.take.segments.length || scene.take.segments.some(s=>
      inventory.get(s.audioAssetId)?.kind!=='audio' || !!s.videoAssetId && inventory.get(s.videoAssetId)?.kind!=='video'
    )));
    const unusable = repair || stopsExport(problems) || (!scene.avatarId && scene.take?.segments.some(s => s.videoAssetId));
    if (!unusable && scene.take && face && scene.take.inputHash === await sceneInputHash(seenBySource(scene, usesMotion(face)), resolution, face.adapter.manifest.id)) {
      // Finished even if its voice source was disconnected since. The estimate is for making it again, null when that is not possible.
      const redo = !problems.length && (voice || face.adapter.manifest.location !== 'browser');
      return { scene, index, state: 'ready', problems: [], voice, estimate: redo ? estimateScene(scene, voice, face, resolution, length) : null };
    }
    if (problems.length || !face) return { scene, index, state: 'blocked', repair, problems, voice, estimate: null };
    return { scene, index, state: 'needed', repair, problems, voice, estimate: estimateScene(scene, voice, face, resolution, length) };
  }));
}

export interface CostTotal { usd: number; unknown: number }
export const totalCost = (estimates: Array<Estimate | null>): CostTotal =>
  estimates.reduce<CostTotal>((t, e) => (e?.usd == null ? { ...t, unknown: t.unknown + 1 } : { ...t, usd: t.usd + e.usd }), { usd: 0, unknown: 0 });
export function money(usd: number): string { return usd === 0 ? 'free' : usd < 0.01 ? 'under $0.01' : `about $${usd.toFixed(2)}`; }
export function describeCost({ usd, unknown }: CostTotal, count: number): string {
  if (unknown === 0) return money(usd);
  if (unknown === count) return 'unknown';
  return `${money(usd)} plus ${unknown} ${unknown === 1 ? 'scene' : 'scenes'} with unknown cost`;
}
export const describeEstimate = (e: Estimate): string => (e.usd === null ? 'unknown' : money(e.usd));
/** For use on its own, without the word cost before it. */
export const costLabel = (e: Estimate | null): string => { if (!e || e.usd === null) return 'Cost unknown'; const m = money(e.usd); return m.charAt(0).toUpperCase() + m.slice(1); };

export type RowStatus =
  | { kind: 'waiting' } | { kind: 'running'; step: string; fraction?: number } | { kind: 'done' }
  | { kind: 'failed'; message: string; /** It may already be paid for, so sending it again needs a yes. */ unconfirmed?: boolean }
  /** Was running when the user cancelled. */ | { kind: 'cancelled'; message: string }
  /** Never started. */ | { kind: 'stopped' };

export function errorMessage(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.';
}
/** The online sources a scene uses. Work already sent to them may be charged, whatever happens next. */
export function chargedBy(plan: ScenePlan, face: BoundProvider | null): string[] {
  return [...new Set([plan.voice, plan.scene.avatarId ? face : null].flatMap((p) => (p?.adapter.manifest.location === 'remote' ? [p.adapter.manifest.name] : [])))];
}
export const cancelNote = (names: string[]): string => (names.length ? `Cancelled. ${names.join(' and ')} may still charge you for work already sent. Finished parts are kept.` : 'Cancelled. Finished parts are kept.');
/** These fail the same way for every scene, so stop instead of repeating the error. */
export const isFatal = (e: unknown) => e instanceof ProviderError && (e.code === 'auth' || e.code === 'balance');

export async function runScenes(plans: ScenePlan[], options: {
  signal: AbortSignal; face: BoundProvider | null;
  generate(plan: ScenePlan, onProgress: (p: Progress & { step: string }) => void): Promise<SceneTake>;
  onRow(sceneId: string, status: RowStatus): void;
  onTake(plan: ScenePlan, take: SceneTake): void;
}): Promise<void> {
  const { signal, generate, onRow, onTake, face } = options;
  let stop = false;
  for (const { scene } of plans) onRow(scene.id, { kind: 'waiting' });
  for (const plan of plans) {
    const id = plan.scene.id;
    if (stop || signal.aborted) { onRow(id, { kind: 'stopped' }); continue; }
    onRow(id, { kind: 'running', step: 'Starting' });
    try {
      const take = await generate(plan, (p) => {
        if (!signal.aborted) onRow(id, { kind: 'running', step: p.note ? `${p.step}: ${p.note}` : p.step, ...(p.fraction === undefined ? {} : { fraction: p.fraction }) });
      });
      onTake(plan, take); onRow(id, { kind: 'done' });
    } catch (e) {
      if (signal.aborted || (e instanceof ProviderError && e.code === 'cancelled')) { stop = true; onRow(id, { kind: 'cancelled', message: cancelNote(chargedBy(plan, face)) }); }
      else { stop = isFatal(e); onRow(id, { kind: 'failed', message: errorMessage(e), ...(e instanceof ProviderError && e.code === 'unconfirmed' ? { unconfirmed: true } : {}) }); }
    }
  }
}
