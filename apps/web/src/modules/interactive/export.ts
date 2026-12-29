import control from './control.js?raw';
import { page, dataUrl } from '../common/html.ts';

export const goals = ['Next part', 'Another video', 'A web page', 'End of the video'];
export const timings = ['At the start', 'In the middle', 'At the end', 'Custom time'];
export interface Choice {
  id: number;
  text: string;
  goal: string;
  address?: string;
  assetId?: string;
  time?: number;
}

/** A button shown when a branch video ends. It leads to another video. */
export interface Next { id: number; text: string; assetId?: string }
/** The buttons of each branch video, by its library ID. */
export type NextSteps<T extends Next = Next> = Record<string, T[]>;

/** Every branch video a viewer can get to, in the order the buttons name them. Loops are fine. */
export function reached(list: Choice[], next: NextSteps): string[] {
  const ids = new Set<string>();
  for (const {goal, assetId} of list) if (goal === 'Another video' && assetId) ids.add(assetId);
  // A set also visits what is added while it is read.
  for (const id of ids) for (const {assetId} of next[id] ?? []) if (assetId) ids.add(assetId);
  return [...ids];
}

function link(raw = '') {
  try {
    const url = new URL(raw.trim());
    if (/^https:\/\//i.test(raw.trim()) && url.protocol === 'https:' && !url.username && !url.password)
      return url.href;
  } catch { /* Report invalid and incomplete addresses alike. */ }
  throw Error('Use an HTTPS web address without a username or password.');
}

export function questionTime(duration: number, when: number, second = 0) {
  if (!Number.isFinite(duration) || duration <= 0) throw Error('Choose a playable video.');
  if (when === 0) return 0;
  if (when === 1) return duration / 2;
  if (when === 2) return duration;
  if (when === 3 && Number.isFinite(second) && second >= 0 && second <= duration) return second;
  throw Error('Set the question time inside the video.');
}

interface Destination { text: string; time?: number; address?: string; end?: boolean; clip?: number }
export interface PlayerData { url: string; choices: Destination[]; clips: string[]; next: { text: string; clip: number }[][]; ask: string; side: string; at: number; duration: number }

export async function preparePlayer(
  blob: Blob,
  duration: number,
  ask: string,
  side: string,
  when: number,
  list: Choice[],
  get: (id: string) => Promise<Blob | undefined>,
  second = 0,
  signal?: AbortSignal,
  next: NextSteps = {},
) {
  signal?.throwIfAborted();
  const at = questionTime(duration, when, second);
  if (!ask.trim() || !list.length || list.some(c => !c.text.trim() || !goals.includes(c.goal)))
    throw Error('Write a question and a label for each choice.');
  const branches = reached(list, next);
  const steps = branches.map(id => next[id] ?? []);
  if (steps.flat().some(step => !step.text.trim())) throw Error('Write a label for each button after a branch video.');
  if (steps.flat().some(step => !step.assetId)) throw Error('Choose the next video from the library.');
  const check = (source: Blob) => {
    size += source.size;
    if (!source.size || !source.type.startsWith('video/')) throw Error('Choose a playable video.');
    if (size > 100 * 1024 ** 2) throw Error('Use up to 100 MB of video per interactive player.');
  };
  let size = 0;
  check(blob);
  const choices: Destination[] = [];
  const clips: string[] = [];
  for (const {goal, text, address, time = 0, assetId} of list) {
    // Only include the active destination. Never publish abandoned links or library identifiers.
    if (goal === 'A web page') choices.push({text, address: link(address)});
    if (goal === 'End of the video') choices.push({text, end:true});
    if (goal === 'Next part') {
      if (!Number.isFinite(time) || time < 0 || time >= duration)
        throw Error('Choose a jump time before the end of the video.');
      choices.push({text, time});
    }
    if (goal === 'Another video') {
      if (!assetId) throw Error('Choose the next video from the library.');
      choices.push({text, clip: branches.indexOf(assetId)});
    }
  }
  for (const id of branches) {
    const file = await get(id);
    if (!file) throw Error('This video is missing. Choose another library video.');
    check(file);
    clips.push(await dataUrl(file, signal));
  }
  return {
    url: await dataUrl(blob, signal), choices, clips, ask, side, at, duration,
    next: steps.map(buttons => buttons.map(({text, assetId}) => ({text, clip: branches.indexOf(assetId!)}))),
  };
}

export type Player = PlayerData;

/** The preview and offline player share a single script. The HTML includes only fixed markup and inert data. */
export function playerFile(data: Player) {
  return page(
    'Viewer choices',
    '<div style="position:relative"><video controls playsinline tabindex="0"></video><section hidden></section></div><button data-restart>Restart</button><p role="alert"></p>',
    data,
    control.replace('export function bindChoices', 'function bindChoices') + '\nbindChoices(document.querySelector("main"),data);',
  );
}

export async function exportPlayer(...args:Parameters<typeof preparePlayer>) {
  return playerFile(await preparePlayer(...args));
}
