/** Projects and files, kept in the browser with IndexedDB. */
import type { Asset, Avatar, BrandKit, Consent, ExportedVideo, Project } from '@openheygen/contracts';
import type { Collection, PendingJob, StoredBoard, StudioStore } from './api.ts';
import { probeMedia } from './media.ts';
import { hasConsent, migrateProject } from './project.ts';

const FIRST_COLLECTIONS = ['projects', 'avatars', 'assets', 'brandKits', 'exports'] as const;
type CollectionName = (typeof FIRST_COLLECTIONS)[number] | 'jobs' | 'storyboards';

/**
 * Database upgrades. Entry n moves the database from version n to n + 1. Append only, never edit a released entry.
 * Changes to the shape of a project belong in migrateProject instead.
 */
export type DbMigration = (db: IDBDatabase, tx: IDBTransaction) => void;
const DB_MIGRATIONS: DbMigration[] = [
  (db) => { for (const name of FIRST_COLLECTIONS) db.createObjectStore(name, { keyPath: 'id' }); },
  (db) => { db.createObjectStore('jobs', { keyPath: 'id' }); },
  // The first release kept the permission for a recording on the scene. It belongs to the recording, which several scenes can share.
  (_db, tx) => {
    const assets = tx.objectStore('assets'); const projects = tx.objectStore('projects').getAll() as IDBRequest<Array<{ scenes?: Array<{ audioAssetId?: string | null; audioConsent?: Consent }> }>>;
    projects.onsuccess = () => { for (const { audioAssetId, audioConsent } of projects.result.flatMap((p) => p.scenes ?? [])) {
      if (!audioAssetId || !hasConsent({ consent: audioConsent })) continue;
      const found = assets.get(audioAssetId) as IDBRequest<Asset | undefined>;
      found.onsuccess = () => { if (found.result && !hasConsent(found.result)) assets.put({ ...found.result, consent: audioConsent }); };
    } };
  },
  (db) => { db.createObjectStore('storyboards', {keyPath:'id'}); },
  // Finds the files of a project without reading the files themselves.
  (_db, tx) => { tx.objectStore('assets').createIndex('ownerId', 'ownerId'); },
];

const request = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

function openDb(name: string, migrations: DbMigration[]): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, migrations.length);
    req.onupgradeneeded = (e) => { for (let v = e.oldVersion; v < migrations.length; v++) migrations[v]!(req.result, req.transaction!); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function writeError(error: DOMException | null): Error {
  return error?.name === 'QuotaExceededError'
    ? new Error('Your browser is out of storage space. Delete videos or files you no longer need, then try again.')
    : new Error('Your browser could not save this. Reload the page and try again.', { cause: error });
}

type AssetRow = Omit<Asset, 'blob'> & { blob: Blob | { type: string; data: ArrayBuffer } };

function readAsset({ blob, ...asset }: AssetRow): Asset {
  if (blob instanceof Blob) return { ...asset, blob };
  if (!(blob?.data instanceof ArrayBuffer)) throw new Error('The saved media is unreadable.');
  return { ...asset, blob: new Blob([blob.data], { type: blob.type }) };
}

// Temporary WebKit profiles can store bytes but abort transactions containing a Blob.
// Keep native blobs elsewhere to avoid copying large recordings into memory.
function mediaWriter(save: (row: AssetRow) => Promise<void>): Collection<Asset>['put'] {
  let useBuffers = false;
  return async (asset) => {
    if (!useBuffers) {
      try { return await save(asset); } catch (error) {
        const cause = error instanceof Error ? error.cause : null;
        if (!(cause instanceof DOMException && cause.name === 'UnknownError' && cause.message.includes('Blob/File'))) throw error;
      }
    }
    const data = await asset.blob.arrayBuffer();
    await save({ ...asset, blob: { type: asset.blob.type, data } });
    useBuffers = true;
  };
}

/** Lists are newest first. `migrations` is a parameter so upgrades can be tested. */
export async function openStore(name = 'ov-studio', migrations: DbMigration[] = DB_MIGRATIONS): Promise<StudioStore> {
  let db = await openDb(name, migrations);
  let open = true;
  // Close when another tab needs to upgrade or the browser drops the connection. The next call opens it again.
  const watch = () => { db.onversionchange = () => { db.close(); open = false; }; db.onclose = () => { open = false; }; };
  watch();
  let reopening: Promise<void> | null = null;
  const connection = async () => {
    if (!open) await (reopening ??= openDb(name, migrations).then((next) => { db = next; open = true; watch(); }).finally(() => { reopening = null; }));
    return db;
  };
  const listeners = new Set<(collection: string) => void>();
  const notify = (collection: string) => { for (const listener of [...listeners]) listener(collection); };
  // Other tabs share the database, so they must hear about writes too.
  const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`${name}.changes`);
  if (tabs) tabs.onmessage = (e: MessageEvent<string>) => notify(e.data);
  // Node, unlike a browser, would stay running while the channel is open.
  (tabs as { unref?(): void } | null)?.unref?.();
  const announce = (collection: string) => { notify(collection); tabs?.postMessage(collection); };

  const write = async (store: CollectionName, action: (s: IDBObjectStore) => void) => {
    const tx = (await connection()).transaction(store, 'readwrite');
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(writeError(tx.error));
      action(tx.objectStore(store));
    });
    announce(store);
  };

  function collection<T extends { id: string; createdAt: number; updatedAt?: number }>(store: CollectionName, read: (raw: T) => T = (v) => v): Collection<T> {
    const reader = async () => (await connection()).transaction(store).objectStore(store);
    return {
      async list() {
        const rows = await request((await reader()).getAll() as IDBRequest<T[]>);
        return rows.flatMap((row) => {
          // One unreadable document must not hide the others.
          try { return [read(row)]; } catch (e) { console.warn(`Skipped ${store} item ${row.id}.`, e); return []; }
        }).sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt));
      },
      async get(id) {
        const row = await request((await reader()).get(id) as IDBRequest<T | undefined>);
        return row && read(row);
      },
      put: (value) => write(store, (s) => s.put(value)),
      remove: (id) => write(store, (s) => s.delete(id)),
    };
  }

  const assets = collection<Asset>('assets', readAsset);
  assets.put = mediaWriter((row) => write('assets', (s) => s.put(row)));
  return {
    async changeProject(id, edit) {
      // A separate get then put can overwrite another tab, even two saves in the same millisecond.
      const tx = (await connection()).transaction('projects', 'readwrite');
      const projects = tx.objectStore('projects');
      let changed = false;
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(writeError(tx.error));
        const req = projects.get(id) as IDBRequest<Project | undefined>;
        req.onsuccess = () => {
          try {
            const next = edit(req.result && migrateProject(req.result));
            if (next === undefined) return;
            if (next === null) projects.delete(id);
            else {
              if (next.id !== id) throw new Error('Cannot replace another project while saving.');
              projects.put(next);
            }
            changed = true;
          } catch (e) {
            tx.abort();
            reject(e instanceof DOMException ? writeError(e) : e);
          }
        };
      });
      if (changed) announce('projects');
    },
    storyboards: collection<StoredBoard>('storyboards'),
    projects: collection<Project>('projects', migrateProject), avatars: collection<Avatar>('avatars'), assets,
    brandKits: collection<BrandKit>('brandKits'), exports: collection<ExportedVideo>('exports'), jobs: collection<PendingJob>('jobs'),
    async addAsset({ kind, name: assetName, blob, creative, sound }) {
      const asset: Asset = { id: crypto.randomUUID(), kind, name: assetName, blob, ...(creative && {creative}), ...(kind === 'audio' && sound && {sound}), ...await probeMedia(kind, blob), createdAt: Date.now() };
      await assets.put(asset);
      return asset;
    },
    async ownedAssetIds(projectId) {
      const index = (await connection()).transaction('assets').objectStore('assets').index('ownerId');
      return await request(index.getAllKeys(projectId)) as string[];
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
