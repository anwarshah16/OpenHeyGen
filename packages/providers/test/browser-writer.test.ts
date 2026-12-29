import {afterEach,expect,it,vi} from 'vitest';
import {browserWriter,setBrowserWriter} from '../src/adapters/browser-writer.ts';
import {context} from './helpers.ts';

afterEach(()=>setBrowserWriter(undefined));
const write = browserWriter.script!.write;

it('uses a local writer with explicit paragraph boundaries and truthful progress',async()=>{
  const mock=vi.fn();
  const {ctx,progress}=context(mock,{});
  setBrowserWriter(async({prompt,system,maxTokens,onProgress})=>{
    expect(prompt).toBe('An orchard tour.');
    expect(system).toContain('each slide');
    expect(system).toContain('33 words');
    expect(maxTokens).toBeGreaterThan(40);
    onProgress(12,'Downloading writer');
    onProgress(100,'Writing');
    return '1. Apples ripen. We pick them.\n\n2. We pack them.';
  });
  const result=await write({instruction:' An orchard tour. ',format:'slides',targetSeconds:15},ctx);
  expect(result.scenes).toEqual(['Apples ripen. We pick them.','We pack them.']);
  expect(progress).toEqual([
    {phase:'downloading',fraction:0.12,note:'Downloading writer · 12%'},
    {phase:'running',fraction:1,note:'Writing'},
  ]);
  expect(mock).not.toHaveBeenCalled();
});

it('keeps single-paragraph narration editable by sentence and declines empty results',async()=>{
  const {ctx}=context(vi.fn(),{});
  setBrowserWriter(async()=> 'First sentence. A second one!');
  expect((await write({instruction:'A short script.'},ctx)).scenes).toEqual(['First sentence.','A second one!']);
  setBrowserWriter(async()=> ' ');
  await expect(write({instruction:'Another script.'},ctx)).rejects.toMatchObject({code:'unknown'});
});

const scenesOf = async(reply:string)=>{
  setBrowserWriter(async()=>reply);
  return (await write({instruction:'An orchard tour.'},context(vi.fn(),{}).ctx)).scenes;
};
it('keeps a number that opens a scene, and still takes list markers off',async()=>{
  expect(await scenesOf('Our orchard is growing fast.\n3.5 million apples were picked last year.\n-5 degrees is too cold for blossom.'))
    .toEqual(['Our orchard is growing fast.','3.5 million apples were picked last year.','-5 degrees is too cold for blossom.']);
  expect(await scenesOf('1.5 billion people speak English. It is everywhere.')).toEqual(['1.5 billion people speak English.','It is everywhere.']);
  expect(await scenesOf('1. Apples ripen.\n2) We pack them.\n- Then we ship.\n* Done.\nScene 4: Bye.\nslide 5.Thanks.'))
    .toEqual(['Apples ripen.','We pack them.','Then we ship.','Done.','Bye.','Thanks.']);
});
it('does not end a scene after a title or initials',async()=>{
  expect(await scenesOf('Dr. Lee grows apples in Kent. The U.S. Navy buys them.')).toEqual(['Dr. Lee grows apples in Kent.','The U.S. Navy buys them.']);
  expect(await scenesOf('We met Prof. Okafor and Mrs. Diaz. "Mr. Lee" joined later. This is plan B. It works.'))
    .toEqual(['We met Prof. Okafor and Mrs. Diaz.','"Mr. Lee" joined later.','This is plan B.','It works.']);
});

it('rejects unsupported languages, empty or oversized input, and cancellation before inference',async()=>{
  const {ctx,stop}=context(vi.fn(),{});
  const writer=vi.fn();
  setBrowserWriter(writer);
  for(const req of [{instruction:'   '},{instruction:'hi',language:'French'},{instruction:'x'.repeat(4801)}]){
    await expect(write(req,ctx)).rejects.toThrow();
  }
  stop.abort();
  await expect(write({instruction:'test'},ctx)).rejects.toMatchObject({name:'AbortError'});
  expect(writer).not.toHaveBeenCalled();
});

it('ignores a model reply after the user has cancelled',async()=>{
  const {ctx,stop}=context(vi.fn(),{});
  setBrowserWriter(async()=>{stop.abort();return 'Ignored response.';});
  await expect(write({instruction:'test'},ctx)).rejects.toMatchObject({name:'AbortError'});
});
