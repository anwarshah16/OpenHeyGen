// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { ProviderError } from '@openheygen/contracts';
import { generateScene, openStore, renderProject } from '@openheygen/studio-core';
import { afterEach, expect, test, vi } from 'vitest';
import type { AppServices } from '../../services.tsx';
import { draftProject } from '../common/projects.ts';
import { setUpBrowser } from '../../test/browser.ts';
import { queue, runBatch } from './queue.ts';
import { batchRows } from './state.ts';

vi.mock('@openheygen/studio-core', async load => ({
  ...await load<typeof import('@openheygen/studio-core')>(),
  generateScene: vi.fn(), renderProject: vi.fn(),
}));
afterEach(()=>{vi.restoreAllMocks(); localStorage.clear(); vi.clearAllMocks();});

async function setup() {
  setUpBrowser();
  const store = await openStore(crypto.randomUUID());
  await store.avatars.put({id:'a',name:'Self',photoAssetId:'asset',createdAt:1,consent:{basis:'self',attestedAt:1}});
  const app = {
    store, settings:{resolution:'720p'},toast:vi.fn(),
    bound:()=>({credentials:{}, adapter:{
      manifest:{id:'demo',name:'Demo',location:'browser',dataSent:'Local only'},
      voice:{maxChars:5000,estimate:()=>({usd:0.5,note:'Mock'})},
    }}),
  } as unknown as AppServices;
  const projects = ['One','Two'].map(title=>draftProject({title,avatarId:'a',scripts:[title],voice:{providerId:'demo',name:'Demo',voiceId:'1',volume:1,speed:1}}));
  return {app,projects,signal:new AbortController().signal,progress:vi.fn()};
}
test('declining the total leaves the queue and store untouched', async ()=>{
  const job = await setup();
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(false);
  await runBatch(job);
  expect(confirm.mock.calls[0]?.[0]).toContain('$1.00');
  expect(generateScene).not.toHaveBeenCalled();
  expect(queue.get()).toEqual([]);
  expect(await job.app.store.projects.list()).toEqual([]);
});
test('a failed second request resumes with only the unfinished video', async ()=>{
  const job = await setup();
  const dialog = vi.spyOn(window,'confirm').mockReturnValue(true);
  const take = { inputHash:'sample',durationSec:1,segments:[],words:[],talkingPhotoProviderId:null,createdAt:1 };
  vi.mocked(generateScene).mockResolvedValueOnce(take).mockRejectedValueOnce(Error('Interrupted')).mockResolvedValueOnce(take);
  vi.mocked(renderProject).mockResolvedValue({blob:new Blob(['demo']),mimeType:'video/webm',durationSec:1});
  await expect(runBatch(job)).rejects.toThrow('Interrupted');
  expect(queue.get()).toEqual([job.projects[1]!.id]);
  expect(await job.app.store.exports.list()).toHaveLength(1);
  await runBatch({...job,projects:undefined});
  expect(dialog).toHaveBeenCalledTimes(2);
  expect(generateScene).toHaveBeenCalledTimes(3);
  expect(await job.app.store.exports.list()).toHaveLength(2);
  expect(queue.get()).toEqual([]);
});
test('a missing avatar blocks the batch before any cost or work', async ()=>{
  const job = await setup();
  await job.app.store.avatars.remove('a');
  const dialog = vi.spyOn(window,'confirm').mockReturnValue(true);
  await expect(runBatch(job)).rejects.toThrow();
  expect(dialog).not.toHaveBeenCalled();
  expect(generateScene).not.toHaveBeenCalled();
});

test('a broken first job leaves a later success untouched when retrying just that project',async()=>{
  const job=await setup();
  vi.spyOn(window,'confirm').mockReturnValue(true);
  const take={ inputHash:'sample',durationSec:1,segments:[],words:[],talkingPhotoProviderId:null,createdAt:1 };
  vi.mocked(generateScene).mockRejectedValueOnce(Error('Source failed')).mockResolvedValue(take);
  vi.mocked(renderProject).mockResolvedValue({blob:new Blob(['demo']),mimeType:'video/webm',durationSec:1});
  await expect(runBatch(job)).rejects.toThrow('Source failed');
  const [first,second]=job.projects;
  expect(queue.get()).toEqual([first!.id]);
  const [saved]=await job.app.store.exports.list();
  expect(saved?.projectId).toBe(second!.id);
  await runBatch({...job,projects:undefined,only:first!.id});
  const results=await job.app.store.exports.list();
  expect(results).toHaveLength(2);
  expect(results).toContainEqual(saved);
  expect(queue.get()).toEqual([]);
});

test('an empty balance stops the batch, and the videos that did not start can be resumed',async()=>{
  const job=await setup();
  vi.spyOn(window,'confirm').mockReturnValue(true);
  const take={ inputHash:'sample',durationSec:1,segments:[],words:[],talkingPhotoProviderId:null,createdAt:1 };
  vi.mocked(generateScene).mockRejectedValueOnce(new ProviderError('demo','balance','Your balance is empty.')).mockResolvedValue(take);
  vi.mocked(renderProject).mockResolvedValue({blob:new Blob(['demo']),mimeType:'video/webm',durationSec:1});
  await expect(runBatch(job)).rejects.toThrow(/balance is empty.*1 video did not start/);
  expect(generateScene).toHaveBeenCalledTimes(1);
  expect(batchRows.get().map(row=>row.status)).toEqual(['failed','paused']);
  await runBatch({...job,projects:undefined});
  expect(await job.app.store.exports.list()).toHaveLength(2);
  expect(queue.get()).toEqual([]);
});

test('a generation result never overwrites a fresher script',async()=>{
  const job=await setup();
  vi.spyOn(window,'confirm').mockReturnValue(true);
  const [first]=job.projects;
  vi.mocked(generateScene).mockImplementationOnce(async()=>{
    await job.app.store.projects.put({...first!,title:'Saved during generation'});
    return {inputHash:'sample',durationSec:1,segments:[],words:[],talkingPhotoProviderId:null,createdAt:1};
  });
  await expect(runBatch({...job,projects:[first!]})).rejects.toThrow('another tab');
  const stored=await job.app.store.projects.get(first!.id);
  expect(stored?.title).toBe('Saved during generation');
  expect(stored?.scenes[0]?.take).toBeNull();
  expect(renderProject).not.toHaveBeenCalled();
});

test('a row reserved just before shutdown only reuses the exact matching export',async()=>{
  const job=await setup();
  const [first,second]=job.projects;
  const {store}=job.app;
  for(const p of job.projects)await store.projects.put(p);
  const raw=(id:string,output:string)=>({id,output,status:'pending'});
  localStorage.setItem('ov.batch.queue.v1',JSON.stringify([raw(first!.id,'exact'),raw(second!.id,'reserved')]));
  for(const [id,projectId] of [['exact',first!.id],['different',second!.id]] as const)
    await store.exports.put({id,projectId,assetId:'v',title:'Already saved',durationSec:1,createdAt:1,mimeType:'video/webm'});
  const dialog=vi.spyOn(window,'confirm').mockReturnValue(false);
  await runBatch({...job,projects:undefined});
  expect(dialog).toHaveBeenCalledTimes(1);
  expect(queue.get()).toEqual([second!.id]);
  expect(generateScene).not.toHaveBeenCalled();
});
