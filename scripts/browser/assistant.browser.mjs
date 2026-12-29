import {button,expect,test} from './fixtures.mjs';

const panel=page=>page.getByRole('dialog',{name:'Vee',exact:true});
const askBox=page=>panel(page).getByRole('textbox',{name:'Ask Vee'});
const send=async(page,text)=>{
  await askBox(page).fill(text);
  await button(panel(page),'Send').click();
};
async function enter(page,width=1440) {
  await page.setViewportSize({width,height:860});
  await page.goto('./#/home');
  await expect(page.getByRole('region',{name:'Recent creations'})).toBeVisible();
  if(width===390) await button(page,'Open menu').click();
  await button(page,'Ask Vee').click();
  await expect(askBox(page)).toBeFocused();
}
const projects=page=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('ov-studio');
  open.onsuccess=()=>{
    const db=open.result;
    const request=db.transaction('projects').objectStore('projects').getAll();
    request.onsuccess=()=>{resolve(request.result);db.close();}; request.onerror=()=>reject(request.error);
  };
}));
for (const width of [1440,390]) {
  test('assistant opens suggested pages and keeps follow-up details at '+width,async({page})=>{
    await enter(page,width);
    await send(page,'Find projects');
    await button(panel(page),'Add details').click();
    await expect(panel(page)).toContainText(/Who is this for/);
    await send(page,'A portrait tour for gardeners.');
    await expect(panel(page)).toContainText('Find projects');
    await expect(panel(page)).toContainText('A portrait tour for gardeners.');
    await expect(panel(page)).toContainText('Create a project before making a portrait copy.');
    await expect(button(panel(page),'Draft locally · 367 MB')).toBeEnabled();
    if(process.env.RECORD_WORKSPACE==='yes') await page.screenshot({path:'docs/screens/assistant-'+width+'.jpg',type:'jpeg',quality:87,animations:'disabled'});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await panel(page).locator('a[href="#/projects"]').click();
    await expect(page).toHaveURL(/#\/projects$/);
    await expect(panel(page)).not.toBeVisible();
    await expect(page.getByRole('dialog',{name:'Menu',exact:true})).not.toBeVisible();
  });
}

test('assistant makes an editable portrait copy and leaves its source intact',async({page})=>{
  await enter(page);
  await send(page,'The first green leaves.');
  await button(panel(page),'Use as script').click();
  await expect(page.locator('textarea.ed-text').first()).toHaveValue('The first green leaves.');
  const [original]=await projects(page);
  await enter(page);
  await send(page,'Make a portrait copy');
  await button(panel(page),'Create portrait copy').click();
  await expect(page.locator('textarea.ed-text').first()).toHaveValue('The first green leaves.');
  const updated=await projects(page);
  expect(updated).toHaveLength(2);
  expect(updated.find(p=>p.id===original.id)).toMatchObject({aspect:'16:9',scenes:original.scenes});
  const copy=updated.find(p=>p.id!==original.id);
  expect(copy).toMatchObject({aspect:'9:16',title:'Copy of '+original.title});
  await page.locator('textarea.ed-text').first().fill('A portrait edition.');
  await expect.poll(async()=>(await projects(page)).find(p=>p.id===copy.id).scenes[0].script).toBe('A portrait edition.');
  expect((await projects(page)).find(p=>p.id===original.id).scenes[0].script).toBe('The first green leaves.');
});

test('voice entry needs permission and ignores stale results after stop or close',async({page})=>{
  await page.addInitScript(()=>{
    window.testSpeech={starts:0,aborts:0};
    window.SpeechRecognition=class {
      start(){window.testSpeech.starts++;window.testSpeech.current=this;}
      abort(){window.testSpeech.aborts++;this.onerror?.();}
    };
  });
  await enter(page);
  const speak=async permitted=>{
    page.once('dialog',async dialog=>{
      expect(dialog.message()).toMatch(/microphone.*speech service/);
      await (permitted?dialog.accept():dialog.dismiss());
    });
    await button(panel(page),'Speak').click();
  };
  await speak(false);
  expect(await page.evaluate(()=>window.testSpeech.starts)).toBe(0);
  await askBox(page).fill('Please find');
  await speak(true);
  await button(panel(page),'Stop listening').click();
  await page.evaluate(()=>window.testSpeech.current.onresult({results:[[{transcript:'ignore this'}]]}));
  await expect(askBox(page)).toHaveValue('Please find');
  await speak(true);
  await page.evaluate(()=>window.testSpeech.current.onresult({results:[[{transcript:'my projects'}]]}));
  await expect(askBox(page)).toHaveValue('Please find my projects');
  await speak(true);
  await button(panel(page),'Close Vee').click();
  expect(await page.evaluate(()=>window.testSpeech.aborts)).toBe(3);
  await page.evaluate(()=>window.testSpeech.current.onresult({results:[[{transcript:'stale'}]]}));
  await button(page,'Ask Vee').click();
  await expect(askBox(page)).toHaveValue('Please find my projects');
  await speak(true);
  await page.evaluate(()=>window.testSpeech.current.onerror());
  await expect(page.getByText('Speech input stopped. Type your question instead.')).toBeVisible();
  await expect(button(panel(page),'Speak')).toBeVisible();
});

test('writing stays opt-in, cancellation releases the worker and the revised draft reaches Studio',async({page})=>{
  await page.addInitScript(()=>{
    window.testWriter={runs:0,terminated:0};
    window.Worker=class {
      terminate(){window.testWriter.terminated++;}
      postMessage(request) {
        if(!request.system)throw Error('Unexpected worker');
        window.testWriter.runs++;
        window.testWriter.job=this;
        this.onmessage?.({data:{percent:47,label:'Reading writer'}});
      }
    };
  });
  await enter(page);
  await send(page,'Explain the harvest');
  expect(await page.evaluate(()=>window.testWriter.runs)).toBe(0);
  const start=button(panel(page),'Draft locally · 367 MB');
  await start.click();
  await expect(panel(page)).toContainText('Reading writer · 47%');
  await button(panel(page),'Cancel').click();
  expect(await page.evaluate(()=>window.testWriter.terminated)).toBe(1);
  await start.click();
  await expect(panel(page)).toContainText('Reading writer · 47%');
  await page.evaluate(()=>window.testWriter.job.onmessage({data:{text:'Fruit ripens. We pick it.'}}));
  const script=panel(page).getByLabel('Draft script');
  await expect(script).toHaveValue('Fruit ripens.\n\nWe pick it.');
  await script.fill('');
  await expect(button(panel(page),'Use as script')).toBeDisabled();
  await script.fill('We pick the apples in autumn.');
  await button(panel(page),'Use as script').click();
  await expect(page.locator('textarea.ed-text').first()).toHaveValue('We pick the apples in autumn.');
});

test('automatic writing setup selects browser inference but does not download or draft',async({page})=>{
  await page.goto('./#/settings?stage=script');
  await button(page,'Pick the best available model').click();
  await expect(page.locator('main')).toContainText('SmolLM2 English selected.');
  await expect(page.locator('main')).toContainText('367 MB');
  await page.getByRole('link',{name:'Draft a script',exact:true}).click();
  await expect(page).toHaveURL(/#\/agent$/);
  await expect(page.locator('.ag-below .ag-note')).toContainText('Free on this device.');
  await expect(page.locator('.ag-card .ag-note')).toBeVisible();
  await expect(page.locator('.ag-note').filter({hasText:/cost is not known|does not report a price/})).toHaveCount(0);
});

test('the real WASM worker rejects an invalid local model before inference',async({page})=>{
  await page.addInitScript(()=>{window.__OPEN_STUDIO__={origin:location.origin,token:'session-only',comfy:location.origin+'/__comfy'};});
  await page.route('**/status',route=>route.fulfill({status:503,json:{error:'offline'}}));
  const reads=[];
  await page.route('**/__models/**',route=>{
    const path=new URL(route.request().url()).pathname;
    reads.push(path);
    expect(route.request().headers().authorization).toBeUndefined();
    return route.fulfill({contentType:'application/octet-stream',body:'invalid'});
  });
  await enter(page);
  await send(page,'The spring garden');
  await button(panel(page),'Draft locally · 367 MB').click();
  await expect(panel(page).getByRole('alert')).toContainText(/verify|could not start/i,{timeout:12000});
  expect(reads.length).toBeGreaterThan(0);
  expect(reads.every(p=>/^\/__models\/smollm2\/(?:[a-z_]+\.json|onnx\/model_quantized\.onnx)$/.test(p))).toBeTruthy();
  await expect(panel(page).getByLabel('Draft script')).toHaveCount(0);
  expect(await projects(page)).toHaveLength(0);
});

test('native speech permission can be declined without starting a recording',async({page,context})=>{
  await context.clearPermissions();
  await enter(page);
  await askBox(page).fill('Show my projects');
  const supported=await page.evaluate(()=>Boolean(window.SpeechRecognition||window.webkitSpeechRecognition));
  let asked=false;
  page.once('dialog',async dialog=>{
    asked=true;
    expect(dialog.message()).toMatch(/microphone.*speech service/i);
    await dialog.dismiss();
  });
  await button(panel(page),'Speak').click();
  if(supported) expect(asked).toBe(true);
  else await expect(page.getByText('Voice input is unavailable in this browser.')).toBeVisible();
  await expect(button(panel(page),'Speak')).toHaveAttribute('aria-pressed','false');
  await expect(askBox(page)).toHaveValue('Show my projects');
  expect(await page.evaluate(async()=>(await navigator.permissions.query({name:'microphone'})).state)).not.toBe('granted');
  await button(panel(page),'Send').click();
  await panel(page).locator('a[href="#/projects"]').click();
  await expect(page).toHaveURL(/#\/projects$/);
});
