import 'fake-indexeddb/auto';
import { openStore, type StudioStore } from '@openheygen/studio-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readable, styles } from '../brand/styles.ts';
import { deleteForEver, draftProject, duplicateProject, patchProjects } from '../common/projects.ts';
import { byLetter, exportTerms, filterTerms, mergeTerms, newTerm, parseTerms, readTerms, TERM_LIMIT, type Term } from '../glossary/terms.ts';
import { addFolder, childrenOf, folderOf, folderPath, FOLDER_LIMIT, moveFolder, readFolders, removeFolder, renameFolder, type Folder } from '../projects/folders.ts';
import { exportProject, importProject, toBlob } from '../projects/project-file.ts';

let store: StudioStore; let n = 0;
beforeEach(async () => { store = await openStore(`library-${n++}`); });
const tree = (...pairs: Array<[string, string | null]>): Folder[] => pairs.map(([id, parentId]) => ({ id, name: id, parentId, createdAt: 1 }));

describe('folders', () => {
  it('reads only what it understands from storage', () => {
    for (const junk of [null, 'text', 7, {}, [null, 3, [], { id: 'a' }, { id: '', name: 'x' }, { id: 'b', name: '   ' }, { id: 5, name: 'x' }]]) expect(readFolders(junk)).toEqual([]);
    const [f] = readFolders([{ id: 'a', name: `  ${'x'.repeat(500)}\n`, parentId: { evil: 1 }, createdAt: 'soon', extra: 'no' }, { id: 'a', name: 'twice' }]);
    expect(f!.name).toHaveLength(FOLDER_LIMIT.name); expect(f!.parentId).toBeNull(); expect(Object.keys(f!).sort()).toEqual(['createdAt', 'id', 'name', 'parentId']);
    expect(readFolders(Array.from({ length: 900 }, (_, i) => ({ id: `f${i}`, name: 'x' })))).toHaveLength(FOLDER_LIMIT.count);
  });
  it('keeps every folder reachable when parents are missing or go in a circle', () => {
    const got = readFolders([...tree(['a', 'b'], ['b', 'a'], ['c', 'c'], ['d', 'gone'], ['e', 'a'])]);
    for (const f of got) expect(folderPath(got, f.id)[0]!.parentId).toBeNull();
    expect(got).toHaveLength(5);
  });
  it('never puts a folder inside itself', () => {
    const folders = tree(['a', null], ['b', 'a'], ['c', 'b']);
    expect(() => moveFolder(folders, 'a', 'c')).toThrow('inside itself'); expect(() => moveFolder(folders, 'a', 'a')).toThrow('inside itself');
    expect(folderPath(moveFolder(folders, 'c', null), 'c').map((f) => f.id)).toEqual(['c']);
  });
  it('adds, renames and removes, and what was inside moves one level up', () => {
    const { folders, folder } = addFolder(tree(['a', null], ['b', 'a'], ['c', 'b']), '  Spring   ', 'a');
    expect(folder).toMatchObject({ name: 'Spring', parentId: 'a' }); expect(() => addFolder(folders, '  ', null)).toThrow('name');
    expect(addFolder(folders, 'x', 'gone').folder.parentId).toBeNull(); expect(renameFolder(folders, 'a', ' ')).toBe(folders);
    const after = removeFolder(folders, 'b'); expect(after.parentId).toBe('a'); expect(childrenOf(after.folders, 'a').map((f) => f.name)).toEqual(['c', 'Spring']);
  });
  it('shows a project whose folder is gone at the top', () => { expect(folderOf(tree(['a', null]), { ...draftProject({}), folderId: 'gone' })).toBeNull(); expect(folderOf(tree(['a', null]), { ...draftProject({}), folderId: 'a' })).toBe('a'); });
});

describe('trash', () => {
  it('hides and brings back without changing the rest', async () => {
    const p = draftProject({ title: 'Keep me' }); await store.projects.put(p);
    await patchProjects(store, [p.id, 'gone'], { trashedAt: 5 }); const trashed = (await store.projects.get(p.id))!;
    expect(trashed.trashedAt).toBe(5); expect(() => duplicateProject(trashed)).toThrow('Restore it first');
    await patchProjects(store, [p.id], { trashedAt: null }); const back = (await store.projects.get(p.id))!;
    expect(back.trashedAt ?? null).toBeNull(); expect(back.scenes).toEqual(p.scenes); expect(await store.projects.list()).toHaveLength(1);
  });
  it('deletes replaced recordings with their project, and keeps the media library and recordings a copy uses', async () => {
    const add = async (name: string, ownerId?: string) => { const a = await store.addAsset({ kind: 'audio', name, blob: new Blob([name], { type: 'audio/wav' }) }); if (ownerId) await store.assets.put({ ...a, ownerId, consent: { basis: 'self', attestedAt: 1 } }); return a.id; };
    const gone = draftProject({ title: 'Gone' });
    const [replaced, current, copied, music] = [await add('replaced', gone.id), await add('current', gone.id), await add('copied', gone.id), await add('music')];
    gone.scenes[0]!.audioAssetId = current; const copy = duplicateProject(gone); copy.scenes[0]!.audioAssetId = copied;
    await store.projects.put({ ...gone, trashedAt: 9 }); await store.projects.put(copy);
    const list = vi.spyOn(store.assets, 'list'); await deleteForEver(store, [gone.id]); expect(list).not.toHaveBeenCalled(); list.mockRestore();
    expect((await store.assets.list()).map((a) => a.id).sort()).toEqual([copied, music].sort()); expect(await store.assets.get(replaced)).toBeUndefined();
  });
  it('gives the voices and scenes of an imported project to it, and leaves music and pictures in the library', async () => {
    const add = async (kind: 'audio' | 'image' | 'video', name: string) => (await store.addAsset({ kind, name, blob: new Blob([name], { type: { audio: 'audio/wav', image: 'image/png', video: 'video/mp4' }[kind] }) })).id;
    const p = draftProject({ title: 'Shared' }); const s = p.scenes[0]!;
    s.audioAssetId = await add('audio', 'recording'); s.background = { kind: 'image', assetId: await add('image', 'wall') }; p.music = { assetId: await add('audio', 'song'), name: 'song', volume: 0.3 };
    await store.projects.put(p); const text = await (await exportProject(store, p)).text();
    const { project } = await importProject(store, text);
    const owned = await store.ownedAssetIds(project.id); expect(owned).toEqual([project.scenes[0]!.audioAssetId]);
    await store.projects.put({ ...project, trashedAt: 9, scenes: [{ ...project.scenes[0]!, audioAssetId: null }] }); await deleteForEver(store, [project.id]);
    expect(await store.assets.get(owned[0]!)).toBeUndefined(); expect(await store.assets.get(s.audioAssetId)).toBeDefined();
  });
  it('deletes for ever only what is in the trash, with files nothing else uses', async () => {
    const add = (name: string) => store.addAsset({ kind: 'image', name, blob: new Blob([name], { type: 'image/png' }) });
    const [own, shared, video] = [await add('own'), await add('shared'), await store.addAsset({ kind: 'video', name: 'film', blob: new Blob(['v'], { type: 'video/mp4' }) })];
    const make = (title: string, assetId: string) => { const p = draftProject({ title }); p.scenes[0]!.background = { kind: 'image', assetId }; return p; };
    const gone = make('Gone', own.id); const alsoGone = make('Also gone', shared.id); const kept = make('Kept', shared.id);
    for (const p of [gone, alsoGone]) await store.projects.put({ ...p, trashedAt: 9 });
    await store.projects.put(kept); await store.exports.put({ id: 'e', projectId: gone.id, title: 'Film', assetId: video.id, mimeType: 'video/mp4', durationSec: 1, createdAt: 1 });
    await deleteForEver(store, [gone.id, alsoGone.id, kept.id, 'nothing']);
    expect((await store.projects.list()).map((p) => p.id)).toEqual([kept.id]); expect(await store.assets.get(own.id)).toBeUndefined(); expect(await store.assets.get(shared.id)).toBeDefined();
    expect(await store.exports.list()).toHaveLength(1); expect(await store.assets.get(video.id)).toBeDefined();
  });
  it('keeps folders and the trash out of project files, and ignores them coming in', async () => {
    const p = { ...draftProject({ title: 'Out' }), folderId: 'private-folder', trashedAt: 123456 }; await store.projects.put(p);
    const text = await (await exportProject(store, p)).text(); expect(text).not.toMatch(/folderId|trashedAt|private-folder/);
    const file = JSON.parse(text); file.project.folderId = 'theirs'; file.project.trashedAt = 99;
    const { project } = await importProject(store, JSON.stringify(file)); const saved = (await store.projects.get(project.id))!;
    expect(saved.folderId ?? null).toBeNull(); expect(saved.trashedAt ?? null).toBeNull();
  });
});

describe('glossary', () => {
  const term = (text: string, more: Partial<Term> = {}): Term => ({ id: text, text, keep: false, say: [], translate: [], createdAt: 1, ...more });
  const file = (terms: unknown, more = {}) => JSON.stringify({ format: 'talking-video-glossary', version: 1, terms, ...more });
  it('comes back the same from its own file, with new ids', async () => {
    const terms = [term('Lagoon', { keep: true, say: [{ id: 's', language: '', text: 'la-GOON' }], translate: [{ id: 't', language: 'Spanish', text: 'Laguna' }] })];
    const [got] = parseTerms(await exportTerms(terms).text()); expect(got).toMatchObject({ text: 'Lagoon', keep: true, say: [{ language: '', text: 'la-GOON' }], translate: [{ language: 'Spanish', text: 'Laguna' }] });
    expect(got!.id).not.toBe('Lagoon'); expect(got!.say[0]!.id).not.toBe('s');
  });
  it('refuses files that are something else, damaged, newer or too long', () => {
    for (const bad of ['', '{', 'null', '[]', '"x"', '{"format":"other","version":1,"terms":[]}']) expect(() => parseTerms(bad)).toThrow('not a glossary file');
    expect(() => parseTerms(file([], { version: 2 }))).toThrow('newer'); expect(() => parseTerms(file({ length: 3 }))).toThrow('damaged'); expect(() => parseTerms(file([{ text: 5 }, null, 'x', []]))).toThrow('no terms');
    expect(() => parseTerms(file(Array.from({ length: TERM_LIMIT.count + 1 }, (_, i) => ({ text: `t${i}` }))))).toThrow('limit');
  });
  it('takes only known fields and cuts what is too long', () => {
    const got = parseTerms(file([{ text: 'a'.repeat(9000), keep: 'yes', say: Array.from({ length: 400 }, () => ({ text: 'x', language: { a: 1 }, html: '<b>' })), translate: 'no', createdAt: -5, admin: true }, { text: 'Two\n\u0000lines' }, { text: 'two lines' }]));
    expect(got[0]!.text).toHaveLength(TERM_LIMIT.text); expect(got[0]!.keep).toBe(false); expect(got[0]!.say).toHaveLength(TERM_LIMIT.entries); expect(got[0]!.say[0]!.language).toBe(''); expect(got[0]!.translate).toEqual([]);
    expect(Object.keys(got[0]!).sort()).toEqual(['createdAt', 'id', 'keep', 'say', 'text', 'translate']); expect(got).toHaveLength(2);
    parseTerms('{"format":"talking-video-glossary","version":1,"terms":[{"text":"x","__proto__":{"polluted":1}}]}'); expect(({} as { polluted?: number }).polluted).toBeUndefined();
    expect(readTerms([{ id: 'a', text: 'x' }, { id: 'a', text: 'y' }, { id: 'b', text: 'X' }])).toHaveLength(1);
  });
  it('adds from a file but never replaces a term that is here', () => {
    const mine = term('Lagoon', { keep: true }); const { terms, added, skipped } = mergeTerms([mine], [term('LAGOON', { id: 'z' }), term('Pine', { id: 'y' })]);
    expect(terms[0]).toBe(mine); expect([added, skipped, terms.length]).toEqual([1, 1, 2]); expect(() => newTerm(terms, ' pine ', false)).toThrow('already');
  });
  it('filters by word, rule and language, and groups by letter', () => {
    const terms = [term('Émile', { say: [{ id: '1', language: 'French', text: 'ay-MEEL' }] }), term('Eva', { keep: true }), term('3D print'), term('Zed', { translate: [{ id: '2', language: 'Dutch', text: 'zet' }] })];
    expect(byLetter(terms).map((g) => [g.letter, g.terms.length])).toEqual([['#', 1], ['E', 2], ['Z', 1]]);
    const names = (f: Parameters<typeof filterTerms>[1]) => filterTerms(terms, f).map((t) => t.text);
    expect(names({ query: 'MEEL', rule: '', language: '' })).toEqual(['Émile']); expect(names({ query: '', rule: 'keep', language: '' })).toEqual(['Eva']); expect(names({ query: '', rule: '', language: 'Dutch' })).toEqual(['Zed']);
  });
});

it('gives every brand style its own id, whole colours and a readable logo colour', () => {
  expect(new Set(styles.map((s) => s.id)).size).toBe(styles.length);
  for (const s of styles) { expect(s.colors.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true); expect(s.fits.length).toBeGreaterThan(0); }
  expect([readable('#ffffff'), readable('#101010'), readable('nonsense')]).toEqual(['#111111', '#ffffff', '#111111']);
});

it('preserves word cues and local animation settings through project transfer and validates imported anchors', async () => {
  const source = draftProject({scripts:['Stop, then go.']});
  source.scenes[0]!.elements.push({
    id:'tag',type:'shape',shape:'rect',color:'#4038ba',x:.1,y:.2,w:.5,h:.5,name:'Tag',
    cue:{start:1,end:2},from:.2,to:1,enter:'rise',transitionMs:320,
  });
  const json = await (await exportProject(store,source)).text();
  const copy = await importProject(store,json);
  expect(copy.project.scenes[0]?.elements[0]).toMatchObject({cue:{start:1,end:2},enter:'rise',transitionMs:320});
  for(const cue of [{start:4,end:null},{start:1,end:0},{start:1.2,end:2},{start:'other',end:null}]){
    const data=JSON.parse(json);
    data.project.scenes[0].elements[0].cue=cue;
    await expect(importProject(store,JSON.stringify(data))).rejects.toThrow();
  }
});

it('retains edits while moving across tabs and advances revisions within a clock tick', async () => {
  const p = { ...draftProject({ title: 'A' }), updatedAt: Date.now()+1000 };
  await store.projects.put(p);
  await Promise.all([
    patchProjects(store, [p.id], { folderId: 'new' }),
    patchProjects(store, [p.id], { title: 'B', updatedAt: p.updatedAt - 10 }),
  ]);
  expect(await store.projects.get(p.id)).toMatchObject({ title: 'B', folderId: 'new', updatedAt: p.updatedAt + 2 });
  await patchProjects(store, [p.id], { trashedAt: 1 });
  await patchProjects(store, [p.id], { trashedAt: null });
  await deleteForEver(store, [p.id]);
  expect(await store.projects.get(p.id)).toMatchObject({ title: 'B', folderId: 'new', updatedAt: p.updatedAt + 4 });
});

it('reads media of any length in a project file, and refuses broken data', async () => {
  for (const length of [0, 1, 24_575, 24_576, 24_577, 60_000]) {
    const bytes = Buffer.from(Array.from({ length }, (_, i) => i % 251)); const data = bytes.toString('base64');
    for (const text of [data, data.replace(/.{76}/g, '$&\n')]) {
      const blob = toBlob({ data: text, type: 'image/png' });
      expect(blob.type).toBe('image/png'); expect(Buffer.from(await blob.arrayBuffer()).equals(bytes)).toBe(true);
    }
  }
  for (const data of ['?', 'A', `${'A'.repeat(32_766)}==${'A'.repeat(8)}`]) expect(() => toBlob({ data, type: 'image/png' })).toThrow('media');
});
