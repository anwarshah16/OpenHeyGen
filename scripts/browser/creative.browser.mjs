import {readFile} from 'node:fs/promises';
import {button,expect,test} from './fixtures.mjs';

const apple=await readFile(new URL('../../docs/local-runs/workflow.png',import.meta.url));
const tab=(page,name)=>page.getByRole('tab',{name,exact:true});
async function paired(page,paid=false){
  const origin='http://127.0.0.1:51891';
  await page.addInitScript(origin=>{window.__OPEN_STUDIO__={origin,token:'test-pairing',comfy:location.origin+'/__comfy'};},origin);
  const replies=[];
  await page.route(origin+'/**',async route=>{
    const req=route.request();
    const headers={'access-control-allow-origin':'*'};
    if(req.method()==='OPTIONS')return route.fulfill({headers});
    const name='Z-Image Turbo';
    if(req.url()===origin+'/status')return route.fulfill({headers,json:{
      gpu:'Example GPU',memoryGB:24,vramGB:12,diskGB:50,models:[name],providers:paid?['fal']:[],preferredProvider:paid?'fal':undefined,
      recommendation:{name,id:'z-image',url:'https://example.org',installed:true,license:'Apache-2.0',gb:12.2},
      installing:false,progress:0,comfy:true,reason:'Available',
    }});
    expect(req.url()).toBe(origin+'/generate');
    replies.push(req.postDataJSON());
    if(replies.length===1)return route.fulfill({headers,status:503,json:{error:'Not ready yet'}});
    return route.fulfill({headers,json:{image:'data:image/png;base64,'+apple.toString('base64')}});
  });
  await page.goto('./#/creative/image');
  await expect(page.getByRole('link',{name:paid?'fal via image runner':'Z-Image Turbo'})).toBeVisible();
  return replies;
}

for(const width of [390,1440]){
  test('restore four drafts, preserve only local settings and clear one tab at '+width,async({page})=>{
    await page.setViewportSize({width,height:860});
    await page.goto('./#/creative/video');
    const prompt=page.getByLabel('Describe your shot');
    await prompt.fill('A paper airplane sweeps over a still lake.');
    await button(page,'4s').click();
    await button(page,'9:16').click();
    await page.getByLabel('Variation').fill('17');
    await page.getByLabel('Video reference',{exact:true}).setInputFiles({name:'apple.png',mimeType:'image/png',buffer:apple});
    await expect(page.getByRole('checkbox',{name:/permission to animate/})).toBeVisible();
    await tab(page,'Image').click();
    await page.getByLabel('Describe your image').fill('A folded paper sailboat');
    await page.getByLabel('Variation').fill('81');
    await tab(page,'Voice').click();
    await page.getByLabel('Script',{exact:true}).fill('A quiet afternoon by the lake.');
    await tab(page,'Music').click();
    await page.getByLabel('Prompt',{exact:true}).fill('Rain on the water');
    await page.reload();
    await expect(page.getByLabel('Prompt',{exact:true})).toHaveValue('Rain on the water');
    await tab(page,'Voice').click();
    await expect(page.getByLabel('Script',{exact:true})).toHaveValue('A quiet afternoon by the lake.');
    await button(page,'Clear text').click();
    await expect(page.getByLabel('Script',{exact:true})).toHaveValue('');
    await tab(page,'Image').click();
    await expect(page.getByLabel('Describe your image')).toHaveValue('A folded paper sailboat');
    await expect(page.getByLabel('Variation')).toHaveValue('81');
    await tab(page,'Video').click();
    await expect(prompt).toHaveValue('A paper airplane sweeps over a still lake.');
    await expect(page.getByLabel('Variation')).toHaveValue('17');
    await expect(button(page,'4s')).toHaveAttribute('aria-pressed','true');
    await expect(button(page,'9:16')).toHaveAttribute('aria-pressed','true');
    await expect(page.getByRole('checkbox',{name:/permission to animate/})).toHaveCount(0);
    const stored=await page.evaluate(()=>JSON.stringify(sessionStorage));
    expect(stored).not.toMatch(/data:image|apple.png|permission to animate|afternoon by the lake/);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    if(process.env.RECORD_CREATIVE==='yes')await page.screenshot({path:'docs/screens/creative-draft-'+width+'.jpg',quality:88});
  });
  test('retry failed image, reopen its exact file and edit a Studio copy at '+width,async({page})=>{
    await page.setViewportSize({width,height:860});
    const replies=await paired(page);
    const prompt=page.getByLabel('Describe your image');
    const title='A pixel apple with a leaf';
    await prompt.fill(title);
    await button(page,'1:1').click();
    await button(page,'Generate').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(prompt).toHaveValue(title);
    await expect(page.getByRole('region',{name:'Recent results'})).toHaveCount(0);
    expect(replies).toHaveLength(1);
    await button(page,'Generate').click();
    await expect(page.getByText(/Saved in Media/).first()).toBeVisible();
    expect(replies).toHaveLength(2);
    expect(replies[0]).toEqual(replies[1]);
    await page.reload();
    await expect(prompt).toHaveValue(title);
    await expect(button(page,'1:1')).toHaveAttribute('aria-pressed','true');
    const recent=page.getByRole('region',{name:'Recent results'});
    await recent.getByRole('button',{name:/A pixel apple/}).click();
    const img=recent.getByRole('img');
    await expect(img).toBeVisible();
    await img.evaluate(i=>i.decode());
    const [file]=await Promise.all([page.waitForEvent('download'),recent.getByRole('link',{name:'Download saved file'}).click()]);
    expect((await readFile(await file.path())).equals(apple)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    if(process.env.RECORD_CREATIVE==='yes')await page.screenshot({path:'docs/screens/creative-recent-'+width+'.jpg',quality:88});
    await button(recent,'Open in a new Studio project').click();
    await expect(page).toHaveURL(/#\/studio\/[^/?]+$/);
    await expect(page.locator('textarea.ed-text').first()).toBeAttached();
    expect(replies).toHaveLength(2);
  });
}
test('declining the image account cost creates no job and keeps the description',async({page})=>{
  const replies=await paired(page,true);
  const prompt=page.getByLabel('Describe your image');
  await prompt.fill('Quiet afternoon');
  const modal=page.waitForEvent('dialog');
  const pending=button(page,'Generate').click();
  const dialog=await modal;
  expect(dialog.message()).toMatch(/^Send this description to fal via image runner\?[^]*accept any charges/);
  await dialog.dismiss();
  await pending;
  await expect(prompt).toHaveValue('Quiet afternoon');
  expect(replies).toHaveLength(0);
  expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain('test-pairing');
});
test('malformed drafts and unsupported dimensions are discarded before editing',async({page})=>{
  await page.addInitScript(()=>{
    sessionStorage.setItem('ov.draft.creative','{"image":false}');
    sessionStorage.setItem('ov.draft.creative-shot','{"seconds":90,"ratio":"4:5","seed":"99"}');
    sessionStorage.setItem('ov.draft.creative-picture','{"quality":"ultra","aspect":"5:4","seed":"99"}');
  });
  await page.goto('./#/creative/video');
  await expect(page.getByLabel('Describe your shot')).toHaveValue('');
  await expect(button(page,'3s')).toHaveAttribute('aria-pressed','true');
  await expect(button(page,'16:9')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByLabel('Variation')).toHaveValue('42');
  await tab(page,'Image').click();
  await expect(page.getByLabel('Variation')).toHaveValue('42');
});
for(const width of [1440,390])test('image menu lists ready sources and selects a free model without sending a prompt at '+width,async({page})=>{
  await page.setViewportSize({width,height:860});
  const replies=await paired(page,true);
  const opener=button(page,'Choose an image model');
  await opener.click();
  const menu=page.locator('.cm-list-image');
  await expect(menu).toBeVisible();
  await expect(menu.getByText(/Check the price in your provider account/)).toBeVisible();
  await expect(menu.getByRole('button',{name:/fal via image runner/})).toHaveAttribute('aria-pressed','true');
  await menu.getByRole('button',{name:/Z-Image Turbo/}).click();
  await expect(page.getByRole('link',{name:'Z-Image Turbo',exact:true})).toBeVisible();
  await expect(button(page,'Full resolution')).toBeVisible();
  await opener.click();
  await expect(menu.getByRole('button',{name:/Z-Image Turbo/})).toHaveAttribute('aria-pressed','true');
  await expect(menu.getByRole('link',{name:'Set up more image models'})).toHaveAttribute('href','#/settings?stage=image');
  await expect(menu.getByRole('heading',{name:'Image models',exact:true})).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  if(process.env.RECORD_CREATIVE==='yes')await page.screenshot({path:'docs/screens/creative-sources-'+width+'.jpg',quality:88});
  await menu.getByRole('button',{name:/Mini Pixel Art/}).click();
  await expect(button(page,'Pixel art')).toHaveAttribute('aria-pressed','true');
  await expect(button(page,'Full resolution')).toHaveCount(0);
  await page.reload();
  await expect(button(page,'Pixel art')).toHaveAttribute('aria-pressed','true');
  expect(replies).toHaveLength(0);
});
