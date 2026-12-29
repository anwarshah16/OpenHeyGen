import 'fake-indexeddb/auto';
import type { Project } from '@openheygen/contracts';
import { afterEach, expect, test, vi } from 'vitest';
import type { StudioCore } from '../src/api.ts';
import * as core from '../src/index.ts';
import { openStore, type DbMigration } from '../src/store.ts';
import { createProject, createScene, migrateProject } from '../src/project.ts';

afterEach(() => { vi.restoreAllMocks(); });

test('index exports the whole StudioCore contract', () => { const typed: StudioCore = core; expect(typed.CAPTION_STYLES.length).toBeGreaterThanOrEqual(6); });

test('saves, lists newest first, removes and notifies', async () => {
  const store = await openStore('basic'); const seen: string[] = [];
  const off = store.subscribe((c) => seen.push(c));
  await store.projects.put({ ...createProject(), id: 'old', updatedAt: 1 });
  await store.projects.put({ ...createProject(), id: 'new', updatedAt: 2 });
  expect((await store.projects.list()).map((p) => p.id)).toEqual(['new', 'old']);
  await store.projects.remove('old'); off(); await store.projects.remove('new');
  expect(seen).toEqual(['projects', 'projects', 'projects']);
  expect(await store.projects.get('new')).toBeUndefined();
});

test('blobs survive reopening', async () => {
  const a = await (await openStore('blobs')).addAsset({ kind: 'audio', name: 'a.wav', blob: new Blob(['abc'], { type: 'audio/wav' }) });
  const back = await (await openStore('blobs')).assets.get(a.id);
  expect(back?.name).toBe('a.wav'); expect(back?.blob.type).toBe('audio/wav'); expect(await back?.blob.text()).toBe('abc');
});

// WebKit accepts the put request, then aborts its transaction when preparing the file.
const put = IDBObjectStore.prototype.put;
function abortPut(error: DOMException) {
  return function (this: IDBObjectStore, value: unknown) {
    const req = put.call(this, value);
    this.transaction.abort();
    Object.defineProperty(this.transaction, 'error', { value: error });
    return req;
  };
}
const blobError = new DOMException('Error preparing Blob/File data to be stored in object store', 'UnknownError');

test('a rejected file survives reopening and a consent update alongside native blobs', async () => {
  const store = await openStore('mixed-media');
  const writes = vi.spyOn(IDBObjectStore.prototype, 'put');
  const photo = await store.addAsset({ kind: 'image', name: 'photo', blob: new Blob(['photo'], { type: 'image/png' }) });
  const notify = vi.fn(); store.subscribe(notify);
  writes.mockImplementationOnce(abortPut(blobError));
  const bytes = new Uint8Array([0, 255, 129, 17]);
  const voice = await store.addAsset({ kind: 'audio', name: 'voice', blob: new File([bytes], 'voice.wav', { type: 'audio/wav' }) });
  const consent = { basis: 'self' as const, attestedAt: 10 };
  await store.assets.put({ ...voice, consent, ownerId: 'project' });
  expect(writes.mock.calls.map(([row]) => row.blob instanceof Blob)).toEqual([true, true, false, false]);
  expect(notify.mock.calls).toEqual([['assets'], ['assets']]);

  const reopened = await openStore('mixed-media');
  const saved = await reopened.assets.get(voice.id);
  expect(saved).toMatchObject({ consent, ownerId: 'project', name: 'voice' });
  expect(saved?.blob).toBeInstanceOf(Blob);
  expect(saved?.blob.type).toBe('audio/wav');
  expect(new Uint8Array(await saved!.blob.arrayBuffer())).toEqual(bytes);
  const all = await reopened.assets.list();
  expect(await all.find((a) => a.id === photo.id)!.blob.text()).toBe('photo');
  expect(new Uint8Array(await all.find((a) => a.id === voice.id)!.blob.arrayBuffer())).toEqual(bytes);
});

test('one damaged media row does not hide the rest of the library', async () => {
  const store = await openStore('damaged-asset');
  const asset = await store.addAsset({ kind: 'image', name: 'photo', blob: new Blob(['photo']) });
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (this: IDBObjectStore) {
    return put.call(this, { ...asset, id: 'broken', blob: null });
  });
  await store.assets.put(asset);
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect((await store.assets.list()).map((item) => item.id)).toEqual([asset.id]);
  expect(warning).toHaveBeenCalledOnce();
});

test.each([
  { failure: 'quota', errors: [new DOMException('full', 'QuotaExceededError')], message: /out of storage/ },
  { failure: 'disk', errors: [new DOMException('disk error', 'UnknownError')], message: /could not save/ },
  { failure: 'quota on retry', errors: [blobError, new DOMException('full', 'QuotaExceededError')], message: /out of storage/ },
])('a failed asset write reports $failure without notifying or retrying unrelated errors', async ({ errors, message }) => {
  const store = await openStore(crypto.randomUUID());
  const notify = vi.fn(); store.subscribe(notify);
  const writes = vi.spyOn(IDBObjectStore.prototype, 'put');
  for (const error of errors) writes.mockImplementationOnce(abortPut(error));
  await expect(store.addAsset({ kind: 'video', name: 'clip', blob: new Blob(['clip']) })).rejects.toThrow(message);
  expect(writes).toHaveBeenCalledTimes(errors.length);
  expect(await store.assets.list()).toEqual([]);
  expect(notify).not.toHaveBeenCalled();
});

test('a database upgrade keeps data, and the older tab reconnects or fails clearly', async () => {
  const v1: DbMigration = (db) => { for (const n of ['projects', 'avatars', 'assets', 'brandKits', 'exports']) db.createObjectStore(n, { keyPath: 'id' }); };
  const v2 = vi.fn<DbMigration>((_db, tx) => { tx.objectStore('projects').createIndex('title', 'title'); });
  const old = await openStore('up', [v1]);
  await old.projects.put({ ...createProject(), id: 'p' });
  const next = await openStore('up', [v1, v2]);
  expect(v2).toHaveBeenCalledOnce(); expect((await next.projects.get('p'))?.id).toBe('p');
  await expect(old.projects.list()).rejects.toThrow();
});

test('permission for a recording from the first release moves to the recording', async () => {
  const v1: DbMigration = (db) => { for (const n of ['projects', 'avatars', 'assets', 'brandKits', 'exports']) db.createObjectStore(n, { keyPath: 'id' }); };
  const old = await openStore('consent', [v1]); const blob = new Blob(['abc'], { type: 'audio/wav' });
  const [asked, unasked] = [await old.addAsset({ kind: 'audio', name: 'a', blob }), await old.addAsset({ kind: 'audio', name: 'b', blob })];
  const scene = (audioAssetId: string, attestedAt: number) => ({ ...createScene(), audioAssetId, audioConsent: { basis: 'self', attestedAt } });
  await old.projects.put({ ...createProject(), scenes: [scene(asked.id, 5), scene(unasked.id, 0), scene('gone', 5)] });
  const next = await openStore('consent');
  expect((await next.assets.get(asked.id))).toMatchObject({ name: 'a', consent: { basis: 'self', attestedAt: 5 } }); expect(await (await next.assets.get(asked.id))!.blob.text()).toBe('abc');
  expect((await next.assets.get(unasked.id))!.consent).toBeUndefined(); expect(await next.projects.list()).toHaveLength(1);
});

test('finds the files made for a project without reading them, in a database from before too', async () => {
  const v1: DbMigration = (db) => { for (const n of ['projects', 'avatars', 'assets', 'brandKits', 'exports']) db.createObjectStore(n, { keyPath: 'id' }); };
  const old = await openStore('owned', [v1]); const blob = new Blob(['abc'], { type: 'audio/wav' });
  const file = (id: string, ownerId?: string) => ({ id, kind: 'audio' as const, name: id, blob, createdAt: 1, ...(ownerId ? { ownerId } : {}) });
  for (const a of [file('mine', 'p1'), file('other', 'p2'), file('free')]) await old.assets.put(a);
  const next = await openStore('owned'); await next.assets.put(file('later', 'p1'));
  const reads = [vi.spyOn(IDBObjectStore.prototype, 'getAll'), vi.spyOn(IDBObjectStore.prototype, 'get')];
  expect((await next.ownedAssetIds('p1')).sort()).toEqual(['later', 'mine']); expect(await next.ownedAssetIds('nobody')).toEqual([]);
  for (const read of reads) { expect(read).not.toHaveBeenCalled(); read.mockRestore(); }
  expect(await (await next.assets.get('mine'))!.blob.text()).toBe('abc');
});

test('one unreadable project does not hide the others', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const store = await openStore('future');
  await store.projects.put({ ...createProject(), id: 'ok' });
  await store.projects.put({ ...createProject(), id: 'later', schemaVersion: 99 } as unknown as Project);
  expect((await store.projects.list()).map((p) => p.id)).toEqual(['ok']);
  await expect(store.projects.get('later')).rejects.toThrow(/newer version/); expect(warn).toHaveBeenCalled();
});

test('project migrations run in order', () => {
  const steps = { 1: (d: Record<string, unknown>) => ({ ...d, a: 1 }), 2: (d: Record<string, unknown>) => ({ ...d, b: d.a }) };
  expect(migrateProject({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, a: 1, b: 1 });
  expect(() => migrateProject({ schemaVersion: 0 })).toThrow(/cannot read/);
});

test('notes are cleaned when a project is opened, and are not part of a scene', async () => {
  const project = createProject(); const sceneId = project.scenes[0]!.id; const good = { id: 'n', sceneId, text: 'Check the date', createdAt: 5, done: false };
  expect('notes' in migrateProject(project)).toBe(false);
  const bad = [null, 7, 'x', { ...good, id: '' }, { ...good, id: 'other', sceneId: 'gone' }, { ...good, id: 'blank', text: ' ' }, { ...good, text: 'same id' }];
  expect(migrateProject({ ...project, notes: [good, ...bad] }).notes).toEqual([good]);
  expect(migrateProject({ ...project, notes: 'all of them' }).notes).toEqual([]);
  expect(migrateProject({ ...project, notes: [{ ...good, text: 'x'.repeat(9000), createdAt: Infinity, done: 'yes', extra: 1 }] }).notes).toEqual([{ ...good, text: 'x'.repeat(2000), createdAt: 0 }]);
  const store = await openStore('notes'); await store.projects.put({ ...project, notes: [good] }); expect((await store.projects.get(project.id))?.notes).toEqual([good]);
});

test('a damaged folder or trash mark is dropped when a project is opened', () => {
  const project = createProject();
  expect(migrateProject({ ...project, folderId: 'f', trashedAt: 7 })).toMatchObject({ folderId: 'f', trashedAt: 7 });
  for (const bad of ['', 5, {}, null]) expect(migrateProject({ ...project, folderId: bad }).folderId).toBeUndefined();
  for (const bad of [0, -1, NaN, '7', true, null]) expect(migrateProject({ ...project, trashedAt: bad }).trashedAt).toBeUndefined();
});

test('copying a scene gives new ids and shares nothing', () => {
  const from = { ...createScene(), elements: [{ id: 'e', name: 'Box', type: 'shape' as const, shape: 'rect' as const, color: '#000', x: 0, y: 0, w: 1, h: 1, from: 0, to: 1 }] };
  const copy = createScene(from);
  expect(copy.id).not.toBe(from.id); expect(copy.elements[0]!.id).not.toBe('e'); expect(copy.layout).toEqual(from.layout); expect(copy.layout).not.toBe(from.layout);
});

test('upgrading a version three workspace keeps existing work and stores independent board copies', async()=>{
  const name='before-storyboards';
  await new Promise<void>((resolve,reject)=>{
    const open=indexedDB.open(name,3);
    open.onupgradeneeded=()=>{
      for(const table of ['projects','assets','avatars','brandKits','exports','jobs']){
        const created=open.result.createObjectStore(table,{keyPath:'id'});
        if(table==='projects') created.put({...createProject('16:9','Earlier project'),id:'kept'});
      }
    };
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{open.result.close();resolve();};
  });
  const upgraded=await openStore(name);
  expect((await upgraded.projects.get('kept'))?.title).toBe('Earlier project');
  const content={text:'First draft',picture:new Blob(['data'],{type:'image/png'})};
  await upgraded.storyboards.put({id:'board',title:'A draft',createdAt:1,content});
  content.text='Changed in memory';
  const another=await openStore(name);
  const saved=(await another.storyboards.get('board'))?.content as typeof content;
  expect(saved.text).toBe('First draft');
  expect(await saved.picture.text()).toBe('data');
  await another.storyboards.remove('board');
  expect(await upgraded.storyboards.list()).toEqual([]);
  expect(await upgraded.projects.list()).toHaveLength(1);
});

test('two connections check revisions and write in the same transaction', async () => {
  const first = await openStore('draft-race');
  const project = { ...createProject(), updatedAt: 9 };
  await first.projects.put(project);
  const second = await openStore('draft-race');
  // Each tab hears its own write at once and the other tab's write a moment later.
  const writes: string[] = [];
  const heard = (...expected: string[]) => vi.waitFor(() => expect([...writes].sort()).toEqual(expected));
  first.subscribe(c => writes.push('first ' + c));
  second.subscribe(c => writes.push('second ' + c));
  const results = await Promise.allSettled([first, second].map((store, i) => store.changeProject!(project.id, p => {
    if (p?.updatedAt !== 9) throw new Error('Another tab has saved changes.');
    return { ...p, updatedAt: 10, title: 'Draft ' + i };
  })));
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.find(r => r.status === 'rejected')?.reason.message).toContain('Another tab');
  const latest = await first.projects.get(project.id);
  expect(latest?.updatedAt).toBe(10);
  await second.changeProject!(project.id, () => undefined);
  await expect(second.changeProject!(project.id, () => ({ ...project, id: 'different' }))).rejects.toThrow('another project');
  expect(await second.projects.get(project.id)).toEqual(latest);
  expect(await second.projects.get('different')).toBeUndefined();
  await heard('first projects', 'second projects');
  await first.changeProject!(project.id, () => null);
  expect(await second.projects.get(project.id)).toBeUndefined();
  // An edit that was refused or changed nothing would have been heard before this one.
  await heard('first projects', 'first projects', 'second projects', 'second projects');
});
test('tells other tabs about writes', async () => {
  const here = await openStore('tabs'); const there = await openStore('tabs'); const seen: string[] = [];
  there.subscribe((c) => seen.push(c));
  await here.projects.put({ ...createProject(), id: 'p' });
  await here.projects.remove('p');
  await vi.waitFor(() => expect(seen).toEqual(['projects', 'projects']));
});
