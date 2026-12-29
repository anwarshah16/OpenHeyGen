import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { button, createVideo, expect, test } from './fixtures.mjs';
import { open } from './recorded-project.mjs';

async function compose(page, width) {
  if (width === 390) await button(page,'Tools').click();
  await button(page,'Interactivity').click();
  await button(page,'Add quiz').click();
  await page.getByLabel('Quiz question').fill('Which fruit did we see?');
  await page.getByLabel('Answer 1',{exact:true}).fill('Apple');
  await page.getByLabel('Answer 2',{exact:true}).fill('Plum');
  await button(page,'Appearance').click();
  await page.getByLabel('Interaction font').selectOption('serif');
  await page.getByLabel('Placement').selectOption('right');
  await button(page,'Content').click();
}

for (const width of [1440,390]) test('interactive branch editing and keyboard preview at '+width, async ({page}) => {
  await page.setViewportSize({width,height:860});
  await page.goto('./');
  await createVideo(page,'First scene.\n\nSecond scene.');
  await compose(page,width);
  await button(page,'Add button').click();
  await expect(page.getByRole('switch',{name:/Wait for click/})).toBeDisabled();
  await page.getByRole('combobox',{name:'Jump to',exact:true}).selectOption({index:0});
  await expect(page.getByText('Loop',{exact:true})).toBeVisible();
  await expect(page.getByText('Skipped',{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Jump to',exact:true}).selectOption({index:1});
  await expect(page.getByText('Loop',{exact:true})).toHaveCount(0);
  await button(page,'Test interactions').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Plum').check();
  await button(dialog,'Check answer').click();
  await expect(dialog.getByRole('status')).toContainText('Try again');
  await dialog.getByLabel('Apple').check();
  await button(dialog,'Check answer').click();
  await button(dialog,'Next scene').press('Enter');
  await expect(dialog).toContainText('Scene 2');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

async function generate(page) {
  await open(page,1440);
  await button(page,'Generate').click();
  const dialog = page.getByRole('dialog');
  await button(dialog,'Generate 1 scene').click();
  await expect(button(dialog,'Export video')).toBeVisible({timeout:30000});
  await button(dialog,'Close').click();
  await compose(page,1440);
}

async function download(page, name) {
  const event = page.waitForEvent('download',{timeout:45000});
  await button(page,name).click();
  return readFile(await (await event).path());
}

test('the saved standalone player pauses, focuses a quiz and safely replays a loop', async ({page}) => {
  test.setTimeout(90000);
  await generate(page);
  await button(page,'Add button').click();
  const html = await download(page,'Download interactive HTML');
  await page.route('**/standalone.html', r => r.fulfill({contentType:'text/html',body:html}));
  await page.goto('./standalone.html');
  await expect(page.locator('section')).toHaveClass('right');
  const video = page.locator('video');
  await video.evaluate(async v => {v.muted=true;v.playbackRate=4;await v.play()});
  await expect(page.getByLabel('Apple')).toBeFocused({timeout:10000});
  await expect(video).toHaveJSProperty('paused',true);
  await page.keyboard.press('Space');
  await button(page,'Check answer').click();
  await expect(button(page,'Replay')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(video).toHaveJSProperty('paused',false);
  await expect(page.getByLabel('Apple')).not.toBeChecked();
});

// Load each extracted SCO in a parent page running the actual scorm-again LMS runtime.
for (const version of ['1.2','2004']) test('SCORM '+version+' import, seek, scoring, suspend and completion', async ({page,baseURL}) => {
  test.setTimeout(120000);
  const legacy = version === '1.2';
  await generate(page);
  await page.getByText('SCORM course',{exact:true}).click();
  await page.getByRole('combobox',{name:'Learning system',exact:true}).selectOption(version);
  await page.getByRole('slider',{name:/Complete after/}).fill('60');
  let update;
  if (!legacy) {
    await page.getByLabel('Use hosted updates').check();
    await page.getByLabel('Published course address').fill(new URL('lms/course.json',baseURL).href);
    update = unzipSync(await download(page,'Download update files'));
  }
  const files = unzipSync(await download(page,'Download SCORM package'));
  expect(Object.keys(files).some(k=>k.startsWith('video.'))).toBe(legacy);
  const launch = await page.evaluate(({xml,legacy})=>{
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    const item=doc.querySelector('item');
    const resource=doc.querySelector('resource');
    if (!resource || resource.getAttribute('identifier') !== item.getAttribute('identifierref')) throw Error('Invalid manifest');
    if (resource.getAttribute(legacy?'adlcp:scormtype':'adlcp:scormType') !== 'sco') throw Error('No launchable SCO');
    return {href:resource.getAttribute('href'),files:[...resource.querySelectorAll('file')].map(f=>f.getAttribute('href'))};
  },{xml:strFromU8(files['imsmanifest.xml']),legacy});
  expect(launch.files.sort()).toEqual(Object.keys(files).filter(k=>k!=='imsmanifest.xml').sort());
  const runtime=await readFile('node_modules/scorm-again/dist/scorm-again.js');
  await page.route('**/lms/*', async route=>{
    const path=new URL(route.request().url()).pathname.split('/').pop();
    if(path==='start')return route.fulfill({contentType:'text/html',body:'<script src="runtime.js"></script><main></main>'});
    const type={js:'application/javascript',webm:'video/webm',mp4:'video/mp4',json:'application/json',html:'text/html'}[path.split('.').pop()];
    const body=path==='runtime.js'?runtime:Buffer.from(files[path]??update[path]);
    // Like a real server, send parts of the video on request. Without that, Chrome cannot seek.
    const part=/^bytes=(\d+)-(\d*)$/.exec(await route.request().headerValue('range')??'');
    if(!part)return route.fulfill({contentType:type,body});
    const from=Number(part[1]),to=part[2]?Number(part[2]):body.length-1;
    return route.fulfill({status:206,contentType:type,headers:{'accept-ranges':'bytes','content-range':`bytes ${from}-${to}/${body.length}`},body:body.subarray(from,to+1)});
  });
  await page.goto('./lms/start');
  const start=async saved => {
    await page.evaluate(({legacy,href,saved})=>{
      document.querySelector('iframe')?.remove();
      const API=legacy ? window.Scorm12API : window.Scorm2004API;
      window.lms = window[legacy?'API':'API_1484_11'] = new API({logLevel:5});
      if(saved) window.lms.loadFromJSON(saved);
      const frame = document.createElement('iframe');
      frame.width=1000;frame.height=760;frame.src=href;
      document.querySelector('main').append(frame);
    },{legacy,href:launch.href,saved});
    const sco=page.frameLocator('iframe');
    await expect(sco.getByRole('status')).toContainText('watched',{timeout:10000});
    return sco;
  };
  const get = key=>page.evaluate(({key,legacy})=>legacy?window.lms.LMSGetValue(key):window.lms.GetValue(key),{legacy,key});
  const score=legacy?'cmi.core.score.raw':'cmi.score.raw';
  const completion=legacy?'cmi.core.lesson_status':'cmi.completion_status';
  const loc=legacy?'cmi.core.lesson_location':'cmi.location';
  let sco = await start();
  await sco.getByLabel('Plum').check();
  await button(sco,'Check answer').click();
  expect(Number(await get(score))).toEqual(0);
  await sco.getByLabel('Apple').check();
  await button(sco,'Check answer').click();
  expect(Number(await get(score))).toEqual(100);
  const seek = (sco,fraction)=>sco.locator('video').evaluate((v,f)=>new Promise(resolve=>{
    v.addEventListener('seeked',()=>resolve(),{once:true}); v.currentTime=v.duration*f;
  }),fraction);
  await seek(sco,.9);
  expect(await get(completion)).toEqual('incomplete');
  await seek(sco,.24);
  const location=await get(loc);
  expect(Number(location)).toBeGreaterThan(1);
  const suspend_data=await get('cmi.suspend_data');
  const saved=legacy?{core:{lesson_location:location},suspend_data}:{location,suspend_data};
  sco=await start(saved);
  await expect.poll(()=>sco.locator('video').evaluate(v=>v.currentTime)).toBeCloseTo(Number(location),1);
  await sco.locator('video').evaluate(async v=>{v.muted=true;v.playbackRate=3;await v.play()});
  await expect.poll(()=>get(completion),{timeout:12000}).toEqual(legacy?'passed':'completed');
  if (!legacy) {
    const next=JSON.parse(strFromU8(update['course.json']));
    next.revision='new';next.scenes[0].quiz.question='Updated lesson';
    update['course.json']=Buffer.from(JSON.stringify(next));
    sco=await start(saved);
    await expect(sco.getByText('Updated lesson')).toBeVisible();
    expect(await sco.locator('video').evaluate(v=>v.currentTime)).toBe(0);
    expect(await get(completion)).toBe('incomplete');
  }
});

test('single-video choices survive undo, redo, saving and reopening with the original movie', async ({page})=>{
  await page.goto('./#/interactive');
  await page.locator('.iv-add input[type=file]').setInputFiles('docs/local-runs/postcard.mp4');
  await expect(button(page,'Change video')).toBeVisible();
  await page.getByLabel('Question',{exact:true}).fill('Replay this clip?');
  await button(page,'At the start').click();
  await button(page,'Undo').click();
  await expect(button(page,'At the end')).toHaveAttribute('aria-pressed','true');
  await button(page,'Redo').click();
  await button(page,'Save draft').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Question',{exact:true})).toHaveValue('Replay this clip?');
  await button(page,'Create player').click();
  await expect(button(page,'Watch again')).toBeFocused();
  const download=page.waitForEvent('download');
  await page.getByRole('link',{name:'Download standalone HTML'}).click();
  const html=await readFile(await (await download).path(),'utf8');
  expect(html).toContain('data:video/mp4;base64,');
  expect(html).toContain('Replay this clip?');
  await button(page,'Watch again').click();
  await expect(page.locator('.iv-player video')).toHaveJSProperty('paused',false);
});
