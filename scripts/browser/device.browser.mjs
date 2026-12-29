import {readFile} from 'node:fs/promises';
import {button,expect,test} from './fixtures.mjs';

const recommended='Z-Image Turbo';
const legacy='sd_xl_base_1.0.safetensors';
async function launch(page,ready,{picture,restricted=false,first=false,override={},afterInstall=[],afterStart=[],startError=false}={}) {
  let installing = false, starting = false;
  const calls=[];
  const origin='http://127.0.0.1:51891';
  await page.addInitScript(origin=>{window.__OPEN_STUDIO__={origin,token:'launcher-test',comfy:location.origin+'/__comfy'};},origin);
  await page.route(origin+'/**',async route=>{
    const req=route.request();
    const path=new URL(req.url()).pathname;
    if (req.method()==='OPTIONS') return route.fulfill({headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
    expect(req.headers().authorization).toBe('Bearer launcher-test');
    calls.push([path,req.postData()?req.postDataJSON():null]);
    const headers={'access-control-allow-origin':'*'};
    if (path==='/start-comfy') {
      expect(req.method()).toBe('POST');
      if (startError) return route.fulfill({status:503,headers,json:{error:'failed /private/example'}});
      starting = true;
      return route.fulfill({status:202,headers,json:{desktop:'opening'}});
    }
    if (path==='/install') {
      installing = true;
      return route.fulfill({status:202,headers,json:{installing:true,progress:0}});
    }
    if (path==='/generate') return route.fulfill({headers,json:{image:picture??'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}});
    const part = installing ? afterInstall.shift() : starting ? afterStart.shift() ?? {desktop:'opening'} : {};
    const installed = ready || !!part?.ready;
    const limit = {id:'sdxl',name:legacy,gb:6.9,license:'CreativeML Open RAIL++-M',url:'https://example.org',installed:installed&&restricted};
    return route.fulfill({headers,json:{
      gpu:'Example',memoryGB:24,vramGB:12,diskGB:40,comfy:true,providers:[],reason:'Available',installing:false,progress:0,
      models:installed?['Another_model.safetensors',restricted?legacy:recommended]:[],
      recommendation:restricted
        ? limit
        : {id:'z-image',name:recommended,gb:12.2,license:'Apache-2.0',url:'https://example.org',installed},
      manualOptions:restricted?undefined:[limit],...override,...part,
    }});
  });
  await page.goto(first?'./':'./#/settings?stage=image');
  await expect(page.getByText('Connected to this computer',{exact:true})).toBeVisible();
  return calls;
}
test('dynamic launcher address selects the recommendation, allows manual choices and supplies the chosen model for generation',async({page})=>{
  const calls=await launch(page,true);
  await expect(page.getByText('Using Z-Image Turbo on your computer.')).toBeVisible();
  await button(page,'Choose a model').click();
  await button(page,'Another model').click();
  await expect(page.getByText('Using Another model on your computer.')).toBeVisible();
  await button(page,'Pick the best available model').click();
  await expect(page.getByText('Z-Image Turbo selected for image creation.')).toBeVisible();
  expect(await page.evaluate(()=>JSON.stringify([sessionStorage,localStorage]))).not.toContain('launcher-test');
  await page.getByRole('link',{name:'Create an image',exact:true}).click();
  await expect(page.getByRole('link',{name:recommended,exact:true})).toBeVisible();
  await page.getByLabel('Describe your image').fill('Blue sky');
  await button(page,'Generate').click();
  await expect(page.getByText(/Saved in Media/).first()).toBeVisible();
  expect(calls.map(([path])=>path)).toEqual(['/status','/status','/generate']);
  expect(calls[2][1]).toMatchObject({model:recommended,prompt:'Blue sky'});
});
test('phone with a connected computer cannot install a restricted model without approval',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const calls=await launch(page,false,{restricted:true});
  await button(page,'Pick the best available model').click();
  await expect(page.getByText(/No installed image model is ready/)).toBeVisible();
  await expect(button(page,'Download model')).toHaveCount(0);
  await button(page,'Choose a model').click();
  await expect(button(page,'Download model')).toBeDisabled();
  await expect(page.getByText(/Manual only · Usage restrictions/)).toBeVisible();
  expect(calls.map(([path])=>path)).toEqual(['/status','/status']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
test('a browser-only session exposes free workflows and keeps all technical setup under Advanced',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('./#/settings');
  await button(page,'Pick the best available model').click();
  await expect(page.getByText(/No local model is connected/)).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/safetensors|terminal|localhost|pairing token/i);
  await expect(page.getByRole('link',{name:'Download OpenHeyGen'})).toHaveAttribute('href',/releases\/latest$/);
  await button(page,'Advanced').click();
  await expect(page.locator('#stage-image')).toBeVisible();
  await button(page,'Close advanced settings').click();
  await page.getByRole('link',{name:'Writing',exact:true}).click();
  await page.getByText('Summarize your notes').click();
  await expect(page.getByLabel('Presentation notes')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});

for (const width of [390,1440]) test('first launch at '+width+' shows size before download, polls progress and opens the selected local model',async({page})=>{
  await page.setViewportSize({width,height:860});
  const calls=await launch(page,false,{first:true,afterInstall:[{installing:true,progress:47},{ready:true}]});
  await expect(page.getByRole('heading',{level:1})).toHaveText('Which image model would you like to use?');
  await expect(page.locator('main')).not.toContainText(/safetensors|terminal|localhost|pairing token|127\.0\.0\.1|SDXL/i);
  await expect(button(page,'Download model')).toHaveCount(0);
  await button(page,'Use the best model for my computer').click();
  await expect(page.getByText('Z-Image Turbo · 12.2 GB')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(button(page,'Download model')).toBeEnabled();
  if (process.env.RECORD_SETUP==='1') {
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:'docs/screens/setup-'+width+'.jpg',type:'jpeg',quality:90});
  }
  expect(calls.map(([path])=>path)).toEqual(['/status','/status']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  await button(page,'Download model').click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('value','47');
  await expect(button(page,'Choose a model')).toBeDisabled();
  await expect(page).toHaveURL(/#\/creative\/image$/);
  await expect(page.getByRole('link',{name:recommended,exact:true})).toBeVisible();
  expect(calls.filter(([path])=>path==='/install')).toEqual([['/install',{id:'z-image'}]]);
  expect(calls.map(([path])=>path)).toEqual(['/status','/status','/install','/status','/status']);
  expect(await page.evaluate(()=>JSON.stringify([sessionStorage,localStorage]))).not.toContain('launcher-test');
});

test('manual restricted options have their own approval and cannot be silently activated',async({page})=>{
  const calls=await launch(page,true,{restricted:true,first:true});
  await button(page,'Use the best model for my computer').click();
  await expect(page.getByText(/No installed image model is ready/)).toBeVisible();
  await button(page,'Choose a model').click();
  await button(page,'SDXL Base · Usage restrictions').click();
  await expect(page.getByRole('link',{name:'SDXL Base',exact:true})).toBeVisible();
  expect(calls.map(([path])=>path)).toEqual(['/status','/status']);
});

test('manual options can be inspected while the open model remains the default',async({page})=>{
  const calls=await launch(page,false,{first:true});
  await button(page,'Choose a model').click();
  const manual = page.locator('.qs-download').filter({hasText:'SDXL Base'});
  await expect(button(manual,'Download model')).toBeDisabled();
  await expect(manual.getByRole('checkbox')).not.toBeChecked();
  await expect(button(page.locator('.qs-download').filter({hasText:recommended}),'Download model')).toBeEnabled();
  await button(page,'Advanced').click();
  await expect(page.locator('#stage-image')).toBeVisible();
  expect(calls.filter(([path])=>path==='/install')).toEqual([]);
});

test('interrupted download gives usable guidance and requires a separate retry',async({page})=>{
  const calls=await launch(page,false,{first:true,afterInstall:[{error:'internal error /unreadable/folder'}]});
  await button(page,'Use the best model for my computer').click();
  await button(page,'Download model').click();
  await expect(page.getByText(/The download stopped/)).toBeVisible();
  await expect(page.locator('main')).not.toContainText('/unreadable/folder');
  await expect(button(page,'Download model')).toBeEnabled();
  expect(calls.filter(([path])=>path==='/install')).toEqual([['/install',{id:'z-image'}]]);
});

test('an offline engine offers a recovery link, status refresh and browser-only path',async({page})=>{
  const calls=await launch(page,false,{first:true,override:{comfy:false}});
  await button(page,'Use the best model for my computer').click();
  await expect(page.getByRole('link',{name:'ComfyUI'})).toHaveAttribute('href','https://www.comfy.org/download');
  await expect(button(page,'Download model')).toHaveCount(0);
  await button(page,'Check again').click();
  await expect(button(page,'Check again')).toBeEnabled();
  expect(calls.map(([path])=>path)).toEqual(['/status','/status','/status']);
  await page.getByRole('link',{name:'Continue without a model'}).click();
  await expect(page).toHaveURL(/#\/home$/);
});

test('phone launcher opens the desktop app only after one explicit click and checks until ready',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const calls=await launch(page,false,{first:true,override:{comfy:false,desktop:'start'},
    afterStart:[{desktop:'opening'},{desktop:undefined,comfy:true}]});
  await expect(button(page,'Start ComfyUI')).toHaveCount(0);
  await button(page,'Use the best model for my computer').click();
  await expect(button(page,'Start ComfyUI')).toBeEnabled();
  await expect(button(page,'Download model')).toHaveCount(0);
  expect(calls.map(([path])=>path)).toEqual(['/status','/status']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  if (process.env.RECORD_SETUP==='1') {
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:'docs/screens/start-comfy-390.jpg',type:'jpeg',quality:90});
  }
  await button(page,'Start ComfyUI').click();
  await expect(page.getByText(/Opening ComfyUI/)).toBeVisible();
  await expect(button(page,'Start ComfyUI')).toHaveCount(0);
  await expect(button(page,'Use the best model for my computer')).toBeDisabled();
  await expect(page.getByText('Z-Image Turbo · 12.2 GB')).toBeVisible({timeout:9500});
  await expect(button(page,'Download model')).toBeEnabled();
  await expect(page.locator('main')).not.toContainText(/127\.0\.0\.1|launcher-test|\/status|\/start-comfy/);
  expect(calls).toEqual([['/status',null],['/status',null],['/start-comfy',{}],['/status',null],['/status',null]]);
});

for (const [desktop,instruction] of [['install',/Install ComfyUI/],['manual',/Open ComfyUI separately/],['restart',/reopen OpenHeyGen/]]) {
  test('launcher recovery for '+desktop+' only offers the appropriate next step',async({page})=>{
    const calls=await launch(page,false,{first:true,override:{comfy:false,desktop}});
    await button(page,'Choose a model').click();
    await expect(page.locator('main')).toContainText(instruction);
    const link=page.getByRole('link',{name:'ComfyUI'});
    if (desktop==='install') await expect(link).toHaveAttribute('href','https://www.comfy.org/download');
    else await expect(link).toHaveCount(0);
    await expect(button(page,'Start ComfyUI')).toHaveCount(0);
    await expect(button(page,'Download model')).toHaveCount(0);
    await expect(button(page,'Check again')).toBeEnabled();
    await expect(page.getByRole('link',{name:/Make pixel art/})).toBeVisible();
    expect(calls).toEqual([['/status',null]]);
  });
}

test('a failed start never retries opening the program or leaks its technical error',async({page})=>{
  const calls=await launch(page,false,{first:true,override:{comfy:false,desktop:'start'},startError:true});
  await button(page,'Use the best model for my computer').click();
  await button(page,'Start ComfyUI').click();
  await expect(page.locator('main')).toContainText('Open ComfyUI separately');
  await expect(page.locator('main')).not.toContainText('/private');
  await button(page,'Check again').click();
  await expect(button(page,'Start ComfyUI')).toBeEnabled();
  expect(calls.map(([path])=>path)).toEqual(['/status','/status','/start-comfy','/status']);
});

test('an already opening desktop app stops after 30 checks and never sends a new launch request',async({page})=>{
  // Compress just the two-second startup delay so this exercises all 30 network round trips.
  await page.addInitScript(()=>{
    const schedule=window.setTimeout;
    window.setTimeout=(fn,delay,...args)=>schedule(fn,delay===2000?5:delay,...args);
  });
  const calls=await launch(page,false,{first:true,override:{comfy:false,desktop:'opening'}});
  await button(page,'Use the best model for my computer').click();
  await expect(page.locator('main')).toContainText('taking longer than expected',{timeout:10000});
  await expect(button(page,'Check again')).toBeEnabled();
  expect(calls).toHaveLength(32);
  expect(calls.every(([path])=>path==='/status')).toBeTruthy();
});

test('leaving the first screen stops checking and never starts a download',async({page})=>{
  const calls=await launch(page,false,{first:true,override:{comfy:false,desktop:'opening'}});
  await button(page,'Use the best model for my computer').click();
  await expect(page.getByText(/Opening ComfyUI/)).toBeVisible();
  await page.getByRole('link',{name:'Continue without a model'}).click();
  await page.waitForTimeout(2200);
  expect(calls.map(([path])=>path)).toEqual(['/status','/status']);
});

for(const width of [1440,390])test('full resolution from first launch preserves the received PNG through download and Studio at '+width,async({page})=>{
  await page.setViewportSize({width,height:860});
  // Marked synthetic response for protocol checks only. Never written to the real-run folder.
  const picture=await page.evaluate(()=>{
    const c=document.createElement('canvas');
    c.width=768;c.height=768;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#ca5273';ctx.fillRect(0,0,768,768);
    ctx.fillStyle='white';ctx.fillText('Fixture',20,20);
    return c.toDataURL();
  });
  const calls=await launch(page,true,{first:true,picture});
  await button(page,'Use the best model for my computer').click();
  await expect(page).toHaveURL(/#\/creative\/image$/);
  await expect(button(page,'Full detail')).toHaveAttribute('aria-pressed','true');
  await expect(button(page,'Draft')).toHaveAttribute('aria-pressed','true');
  await button(page,'1:1').click();
  await expect(page.getByText(/512 × 512 px/)).toBeVisible();
  await button(page,'Full resolution').click();
  await expect(page.getByText(/768 × 768 px/)).toBeVisible();
  await button(page,'9:16').click();
  await expect(page.getByText(/576 × 1024 px/)).toBeVisible();
  await button(page,'1:1').click();
  await page.getByLabel('Describe your image').fill('A ceramic teapot');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  if(process.env.RECORD_SETUP==='1')await page.screenshot({path:'docs/screens/full-resolution-'+width+'.jpg',type:'jpeg',quality:87});
  await button(page,'Generate').click();
  const ready=page.locator('.cr-image figure img');
  await expect(ready).toHaveJSProperty('naturalWidth',768);
  await expect(ready).toHaveJSProperty('naturalHeight',768);
  expect(calls.filter(([p])=>p==='/generate')).toEqual([['/generate',{provider:'comfyui',model:recommended,prompt:'A ceramic teapot',quality:'full',width:768,height:768}]]);
  const event=page.waitForEvent('download');
  await button(page,'Download image').click();
  const file=await event;
  expect((await readFile(await file.path())).toString('base64')).toBe(picture.split(',')[1]);
  await button(page,'Use as background in a new video').click();
  await expect(page).toHaveURL(/#\/studio\/[^/]+$/);
  await page.reload();
  if(width===390)await button(page,'Canvas').click();
  await expect(button(page,'Square 1:1')).toHaveAttribute('aria-pressed','true');
  const stage=page.locator('.ed-stage canvas');
  await expect.poll(()=>stage.evaluate(c=>Array.from(c.getContext('2d').getImageData(100,100,1,1).data))).toEqual([202,82,115,255]);
});

test('an older launcher returning a small picture never reports full resolution',async({page})=>{
  await launch(page,true,{first:true});
  await button(page,'Use the best model for my computer').click();
  await button(page,'1:1').click();
  await button(page,'Full resolution').click();
  await page.getByLabel('Describe your image').fill('A pear');
  await button(page,'Generate').click();
  await expect(page.getByText(/did not return the requested size/)).toBeVisible();
  await expect(button(page,'Download image')).toHaveCount(0);
  await button(page,'Draft').click();
  await button(page,'Generate').click();
  await expect(button(page,'Download image')).toBeVisible();
});

for(const width of [1440,390]) {
  test('Choose a model explains private provider setup without collecting credentials at '+width,async({page})=>{
    await page.setViewportSize({width,height:860});
    await page.goto('./#/settings?stage=image');
    await button(page,'Choose a model').click();
    const card=page.getByRole('region',{name:'Use your own provider'});
    await expect(card).toContainText('Start with provider');
    await expect(card).toContainText('Older downloads may lack this shortcut');
    await expect(page.getByRole('link',{name:/provider setup guide/})).toHaveAttribute('href','https://github.com/imagine-art/OpenHeyGen#use-your-own-provider-account');
    await expect(card).toContainText('arrow keys');
    await expect(card).toContainText('may charge');
    await expect(card.locator('input')).toHaveCount(0);
    await expect(card.getByRole('link')).toHaveAttribute('href','https://github.com/imagine-art/OpenHeyGen/releases/latest');
    await expect(page.locator('main')).not.toContainText(/terminal|localhost|pairing token|FAL_KEY/i);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    if(process.env.RECORD_PROVIDER==='yes')await page.screenshot({path:'docs/screens/provider-manual-'+width+'.jpg',quality:88});
  });
  for(const name of ['fal','Replicate','ImagineArt']) {
    test('private launcher selects '+name+' without making a paid request at '+width,async({page})=>{
      await page.setViewportSize({width,height:860});
      const preferredProvider=name.toLowerCase();
      const ready=name==='Replicate';
      // With ImagineArt connected, Studio also reads the public price list. That request must stay anonymous.
      const prices=[];
      await page.route('https://api.imagine.art/v1/**',async route=>{
        const req=route.request();
        prices.push([req.method(),await req.headerValue('authorization'),req.postData()]);
        return route.fulfill({status:503,headers:{'access-control-allow-origin':'*'}});
      });
      const calls=await launch(page,ready,{first:true,override:{preferredProvider,providers:['imagineart','fal','replicate'],comfy:ready}});
      await expect(page.getByRole('heading',{name:'Use '+name+' for images?'})).toBeVisible();
      await expect(page.getByText(/may charge your account/)).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
      if(process.env.RECORD_PROVIDER==='yes' && ready)await page.screenshot({path:'docs/screens/provider-ready-'+width+'.jpg',quality:88});
      await page.getByRole('link',{name:'Create an image',exact:true}).click();
      await expect(page.getByRole('link',{name:name==='ImagineArt'?name:name+' via image runner',exact:true})).toBeVisible();
      await expect(page.getByText(/may be charged to your account/)).toBeVisible();
      await page.getByLabel('Describe your image').fill('A barn at sunrise');
      await expect(button(page,'Generate')).toBeEnabled();
      expect(calls.map(([path])=>path)).toEqual(['/status']);
      expect(prices.length).toBeGreaterThan(0);
      for(const read of prices)expect(read).toEqual(['GET',null,null]);
      const stored=await page.evaluate(()=>JSON.stringify([sessionStorage,localStorage]));
      expect(stored).not.toContain('launcher-test');
      expect(stored).not.toContain('image-runner-'+preferredProvider);
      if(ready) {
        await page.goBack();
        await button(page,'Use the best model for my computer').click();
        await expect(page.getByRole('link',{name:recommended,exact:true})).toBeVisible();
        expect(calls.map(([path])=>path)).toEqual(['/status','/status']);
      }
    });
  }
}
for(const preferredProvider of [undefined,'fal','other']) {
  test('provider preselection requires an explicit supported and available choice ('+preferredProvider+')',async({page})=>{
    const calls=await launch(page,false,{first:true,override:{preferredProvider,providers:['replicate','other'],comfy:false}});
    await expect(page.getByRole('heading',{name:'Which image model would you like to use?'})).toBeVisible();
    await expect(page.getByRole('link',{name:'Create an image',exact:true})).toHaveCount(0);
    await button(page,'Choose a model').click();
    await button(page,'Choose Replicate').click();
    await expect(page.getByRole('heading',{name:'Use Replicate for images?'})).toBeVisible();
    expect(calls.map(([path])=>path)).toEqual(['/status']);
  });
}
