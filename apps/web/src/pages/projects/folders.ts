/** Folders on the Projects page. A project only remembers the id of its folder, so a folder can go without taking projects with it. */
import type { Project } from '@openheygen/contracts';
import { items, key, line, localValue, when } from '../common/local.ts';

export interface Folder { id: string; name: string; parentId: string | null; createdAt: number }
export const FOLDER_LIMIT = { count: 500, name: 80 } as const;

export function readFolders(raw: unknown): Folder[] {
  const found = new Map<string, Folder>();
  for (const f of items(raw)) {
    const id = key(f.id); const name = line(f.name, FOLDER_LIMIT.name);
    if (id && name && !found.has(id) && found.size < FOLDER_LIMIT.count) found.set(id, { id, name, parentId: key(f.parentId) || null, createdAt: when(f.createdAt) });
  }
  const list = [...found.values()];
  // A folder whose parent is gone, or that is inside itself, goes to the top so that it can always be reached.
  for (const f of list) if (f.parentId && (!found.has(f.parentId) || inside(list, f.parentId, f.id))) f.parentId = null;
  return list;
}
export const folderStore = localValue('ov.folders', readFolders);

/** From the outermost folder to this one. */
export function folderPath(folders: Folder[], id: string | null | undefined): Folder[] {
  const path: Folder[] = [];
  for (let f = folders.find((x) => x.id === id); f && !path.includes(f); f = folders.find((x) => x.id === f!.parentId)) path.unshift(f);
  return path;
}
/** True for the folder itself and for everything in it. */
export const inside = (folders: Folder[], id: string, outer: string): boolean => folderPath(folders, id).some((f) => f.id === outer);
/** Where a project shows. A folder that no longer exists counts as none. */
export const folderOf = (folders: Folder[], p: Project): string | null => (p.folderId && folders.some((f) => f.id === p.folderId) ? p.folderId : null);
export const childrenOf = (folders: Folder[], id: string | null): Folder[] => folders.filter((f) => f.parentId === id).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

export function addFolder(folders: Folder[], name: string, parentId: string | null): { folders: Folder[]; folder: Folder } {
  const clean = line(name, FOLDER_LIMIT.name);
  if (!clean) throw new Error('Give the folder a name.');
  if (folders.length >= FOLDER_LIMIT.count) throw new Error(`There is room for ${FOLDER_LIMIT.count} folders. Delete one you no longer need.`);
  const folder: Folder = { id: crypto.randomUUID(), name: clean, parentId: folders.some((f) => f.id === parentId) ? parentId : null, createdAt: Date.now() };
  return { folders: [...folders, folder], folder };
}
export const renameFolder = (folders: Folder[], id: string, name: string): Folder[] => { const clean = line(name, FOLDER_LIMIT.name); return clean ? folders.map((f) => (f.id === id ? { ...f, name: clean } : f)) : folders; };
export function moveFolder(folders: Folder[], id: string, parentId: string | null): Folder[] {
  if (parentId && inside(folders, parentId, id)) throw new Error('A folder cannot go inside itself.');
  return folders.map((f) => (f.id === id ? { ...f, parentId } : f));
}
/** What was in the folder moves one level up. The caller does the same with its projects. */
export function removeFolder(folders: Folder[], id: string): { folders: Folder[]; parentId: string | null } {
  const parentId = folders.find((f) => f.id === id)?.parentId ?? null;
  return { parentId, folders: folders.filter((f) => f.id !== id).map((f) => (f.parentId === id ? { ...f, parentId } : f)) };
}
/** Puts a removed folder back, with the folders that were in it. Others made or renamed since stay as they are. */
export const restoreFolder = (folders: Folder[], removed: Folder, childIds: string[]): Folder[] =>
  [...folders.filter((f) => f.id !== removed.id).map((f) => (childIds.includes(f.id) ? { ...f, parentId: removed.id } : f)), removed];
