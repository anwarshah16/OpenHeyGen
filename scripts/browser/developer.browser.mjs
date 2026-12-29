// Run in the deferred integration pass. Each process has a private workspace and an OS-assigned port.
import {test,expect} from '@playwright/test';
import {spawn,execFile} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,readFile} from 'node:fs/promises';
import {promisify} from 'node:util';
import {button} from './fixtures.mjs';
import {open} from './recorded-project.mjs';

test('pair Studio, approve a composition and render a revision with the scoped CLI',async({page,baseURL},info)=>{
  test.setTimeout(120000);
  const home=info.outputPath('service');
  await mkdir(home,{recursive:true});
  const program='scripts/studio-api.mjs';
  const env={...process.env,HOME:home,USERPROFILE:home,STUDIO_DEV_PORT:'0'};
  delete env.STUDIO_DEV_TOKEN;
  const child=spawn(process.execPath,[program,'start','--origin',new URL(baseURL).origin],{env,stdio:['ignore','pipe','pipe']});
  const stopped=once(child,'exit');
  try{
    let startup='';
    child.stdout.on('data',part=>{startup+=part;});
    await expect.poll(()=>/\n[A-Za-z0-9_-]{43}\n/.test(startup)).toBeTruthy();
    const port=startup.match(/127\.0\.0\.1:(\d+)/)[1];
    const owner=startup.match(/\n([A-Za-z0-9_-]{43})\n/)[1];
    const endpoint='http://127.0.0.1:'+port;
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin===new URL(baseURL).origin || u.origin===endpoint || u.protocol==='data:')return r.continue();
      errors.push('Unexpected request to '+u.origin);return r.abort();
    });
    const run=async(token,...args)=>{
      const {stdout}=await promisify(execFile)(process.execPath,[program,...args],{env:{...env,STUDIO_DEV_PORT:port,STUDIO_DEV_TOKEN:token}});
      return stdout?JSON.parse(stdout):undefined;
    };
    await open(page,1440);
    await button(page,'Generate').click();
    await button(page,'Generate 1 scene').click();
    await expect(button(page,'Export video')).toBeVisible();
    await button(page,'Close').click();
    await page.goto('./#/projects?code=1');
    const modal=page.getByRole('dialog',{name:'Make videos from code'});
    await modal.getByText('Advanced · start the service').click();
    await modal.getByLabel('Local port').fill(port);
    await modal.getByLabel('Private session code').fill(owner);
    await button(modal,'Pair service').click();
    await modal.getByRole('combobox',{name:'Project',exact:true}).selectOption({index:1});
    await modal.getByLabel('Copy type').selectOption('webm');
    await button(modal,'Send copy').click();
    await expect(button(modal,'Export webm')).toBeVisible();
    await button(modal,'Access').click();
    await modal.getByLabel('App name').fill('Field notes');
    for(const scope of ['projects:write','jobs:run','jobs:read','models:read','models:run'])await modal.getByLabel(scope,{exact:true}).check();
    await button(modal,'Issue seven-day key').click();
    const key=await modal.locator('article').filter({hasText:'Copy now.'}).locator('code').innerText();
    const [item]=(await run(key,'list','projects')).items;
    const scene=(await run(key,'project',item.id)).scenes[0];
    const revision=await run(key,'edit',item.id,scene.id,'1','--color','#8b3107');
    expect(revision.revision).toBe(2);
    const job=await run(key,'render',item.id,'2','webm','--key','field-notes');
    await expect.poll(async()=>(await run(key,'status',job.id)).status,{timeout:60000,intervals:[500,1500]}).toBe('done');
    const file=info.outputPath('field.webm');
    await run(key,'download',job.id,file);
    const bytes=await readFile(file);
    expect(bytes.length).toBeGreaterThan(10000);
    expect(bytes.subarray(0,4).toString('hex')).toBe('1a45dfa3');
    await button(modal,'Approvals').click();
    await button(modal,'Share source choices').click();
    await expect(modal.getByText(/Source choices shared/)).toBeVisible();
    const voice=(await run(key,'list','models')).items.find(m=>m.stage==='voice'&&m.selected);
    const request=await fetch(endpoint+'/v1/bulk',{method:'POST',
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'review-two'},
      body:JSON.stringify({operations:[{kind:'composition',title:'Birds',html:'<h1>On the wing</h1>',aspect:'16:9'},
        {kind:'voices',model:voice.id}]})});
    expect(request.status).toBe(202);
    const {items}=await request.json();
    await button(modal,'Refresh').click();
    await expect(button(modal,'Approve and run')).toHaveCount(2);
    for (const item of items) {
      const row=modal.locator('article').filter({hasText:item.id});
      await button(row,'Approve and run').click();
      await expect(row).toHaveCount(0);
      await expect.poll(async()=>(await run(key,'status',item.id)).status).toBe('done');
    }
    const output=info.outputPath('composition.json');
    await run(key,'download',items[0].id,output);
    const backup=JSON.parse(await readFile(output,'utf8'));
    expect(backup.project.scenes[0].elements[0].text).toBe('On the wing');
    await button(modal,'Access').click();
    await button(modal,'Revoke').click();
    await expect(button(modal,'Revoke')).toHaveCount(0);
    const revoked=await fetch(endpoint+'/v1/session',{headers:{Authorization:'Bearer '+key}});
    expect(revoked.status).toBe(401);
    expect(errors).toEqual([]);
  }finally{
    if(child.exitCode===null)child.kill('SIGTERM');
    await stopped;
  }
});
