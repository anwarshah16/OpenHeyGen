// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { playerFile, preparePlayer, questionTime, reached, type Choice, type NextSteps } from './export.ts';
import { bindChoices } from './control.js';

const blob = new Blob(['video'],{type:'video/webm'});
const label = '</script><div>Question</div>';
const prepare = (items: Choice[]) => preparePlayer(blob,5,label,'Side',3,items,async id=>id==='v'?blob:undefined,2.1);

test('rejects invalid times, private links and unavailable branch videos', async () => {
  expect(questionTime(5,1)).toBe(2.5);
  expect(()=>questionTime(5,3,5.1)).toThrow(/inside/);
  await expect(prepare([{id:1,text:'Clip',goal:'Another video',assetId:'missing'}])).rejects.toThrow(/missing/);
  await expect(prepare([{id:1,text:'Read',goal:'A web page',address:'https://secret@example.org'}])).rejects.toThrow(/HTTPS/);
  await expect(prepare([{id:1,text:'Jump',goal:'Next part',time:5}])).rejects.toThrow(/jump/);
});

test('packages branch media once, excludes abandoned links and escapes the payload', async () => {
  const data = await prepare([
    {id:1,text:'Clip',goal:'Another video',assetId:'v',address:'https://private.invalid'},
    {id:2,text:'Repeat',goal:'Another video',assetId:'v'},
    {id:3,text:'Jump',goal:'Next part',time:1.25},
  ]);
  expect(data.clips).toHaveLength(1);
  expect(data.clips[0]).toMatch(/^data:video\/webm/);
  expect(data.choices).toEqual([{text:'Clip',clip:0},{text:'Repeat',clip:0},{text:'Jump',time:1.25}]);
  const output = playerFile(data);
  const html = await new Promise<string>(resolve=>{
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(output);
  });
  expect(html).not.toContain('private.invalid');
  expect(html).not.toContain(label);
  expect(html).toContain('"at":2.1');
  expect(html).toContain('data:video/webm;base64,');
  expect(html).toContain('function bindChoices(root, data)');
  expect(html).not.toContain('export function bindChoices');
});

test('custom timing pauses once, moves focus and honors the selected jump, then rearms on restart', async () => {
  const data = await prepare([{id:1,text:'Jump',goal:'Next part',time:1.25}]);
  const root = document.createElement('main');
  root.innerHTML = '<video></video><section hidden></section><button data-restart>Restart</button><p role="alert"></p>';
  document.body.append(root);
  const video = root.querySelector('video')!;
  Object.defineProperty(video,'readyState',{value:2});
  const play = vi.spyOn(video,'play').mockResolvedValue(undefined);
  vi.spyOn(video,'pause').mockImplementation(()=>{});
  vi.spyOn(video,'load').mockImplementation(()=>{});
  const box = root.querySelector('section')!;
  const release = bindChoices(root,data);
  const seek = (time:number)=>{
    video.currentTime = time;
    video.dispatchEvent(new Event('timeupdate'));
  };
  try {
    seek(2);
    expect(box.hidden).toBe(true);
    seek(2.1);
    expect(box.hidden).toBe(false);
    expect(box.querySelector('h2')!.textContent).toBe(label);
    expect(box.className).toBe('side');
    expect(document.activeElement).toBe(box.querySelector('button'));
    box.querySelector('button')!.click();
    expect(video.currentTime).toBe(1.25);
    expect(play).toHaveBeenCalledOnce();
    seek(2.5);
    expect(box.hidden).toBe(true);
    root.querySelector<HTMLButtonElement>('[data-restart]')!.click();
    seek(2.1);
    expect(box.hidden).toBe(false);
  } finally {
    release();
    root.remove();
  }
});

const start: Choice[] = [{id:1,text:'Tour',goal:'Another video',assetId:'a'},{id:2,text:'Finish',goal:'End of the video',assetId:'old'}];
const branch = (next: NextSteps, get = async (id: string): Promise<Blob | undefined> => new Blob([id],{type:'video/webm'})) =>
  preparePlayer(blob,5,'Where to?','Bottom',2,start,get,0,undefined,next);

test('branch videos lead on to more videos, also in a loop, and nothing out of reach is packed', async () => {
  const next: NextSteps = {
    a:[{id:1,text:'Kitchen',assetId:'b'}], b:[{id:1,text:'Back to the tour',assetId:'a'}],
    old:[{id:1,text:'Secret',assetId:'c'}],
  };
  expect(reached(start,next)).toEqual(['a','b']);
  const asked: string[] = [];
  const data = await branch(next, async id => { asked.push(id); return new Blob([id],{type:'video/webm'}); });
  expect(asked).toEqual(['a','b']);
  expect(data.clips).toHaveLength(2);
  expect(data.next).toEqual([[{text:'Kitchen',clip:1}],[{text:'Back to the tour',clip:0}]]);
  expect(JSON.stringify(data)).not.toContain('Secret');
});

test('says what a later button still needs', async () => {
  await expect(branch({a:[{id:1,text:' ',assetId:'b'}]})).rejects.toThrow(/label for each button after/);
  await expect(branch({a:[{id:1,text:'Kitchen'}]})).rejects.toThrow(/Choose the next video/);
  await expect(branch({a:[{id:1,text:'Kitchen',assetId:'b'}]}, async id => id==='a' ? blob : undefined)).rejects.toThrow(/missing/);
});

test('a branch video ends with its buttons, a replay and a way back to the first question', async () => {
  const label = '<img src=x>';
  const data = await branch({a:[{id:1,text:label,assetId:'b'}]});
  const root = document.createElement('main');
  root.innerHTML = '<video></video><section hidden></section><button data-restart>Restart</button><p role="alert"></p>';
  document.body.append(root);
  const video = root.querySelector('video')!;
  const play = vi.spyOn(video,'play').mockResolvedValue(undefined);
  vi.spyOn(video,'pause').mockImplementation(()=>{});
  vi.spyOn(video,'load').mockImplementation(()=>{});
  const box = root.querySelector('section')!;
  const labels = () => [...box.querySelectorAll('button')].map(b=>b.textContent);
  const press = (text: string) => [...box.querySelectorAll('button')].find(b=>b.textContent===text)!.click();
  const end = () => video.dispatchEvent(new Event('ended'));
  const release = bindChoices(root,data);
  try {
    end();
    expect(labels()).toEqual(['Tour','Finish']);
    press('Tour');
    expect(video.getAttribute('src')).toBe(data.clips[0]);
    expect(box.hidden).toBe(true);
    end();
    expect(box.hidden).toBe(false);
    expect(labels()).toEqual([label,'Watch again','Start over']);
    expect(box.querySelector('img')).toBeNull();
    expect(document.activeElement).toBe(box.querySelector('button'));
    video.currentTime = 3;
    press('Watch again');
    expect(video.currentTime).toBe(0);
    end();
    press(label);
    expect(video.getAttribute('src')).toBe(data.clips[1]);
    end();
    expect(labels()).toEqual(['Watch again','Start over']);
    press('Start over');
    expect(video.getAttribute('src')).toBe(data.url);
    expect(box.hidden).toBe(true);
    expect(play).toHaveBeenCalledTimes(4);
    end();
    expect(box.querySelector('h2')!.textContent).toBe('Where to?');
    expect(labels()).toEqual(['Tour','Finish']);
  } finally {
    release();
    root.remove();
  }
});
