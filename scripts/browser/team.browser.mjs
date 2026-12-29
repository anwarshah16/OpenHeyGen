import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { teamServer } from '../../apps/runner/src/team/server.mjs';

test('sign up, share a draft, invite a guest, discuss a scene and sync a Studio revision',async ({browser})=>{
  test.setTimeout(90_000);
  const db = new DatabaseSync(':memory:');
  const port = Number(process.env.TEAM_TEST_PORT || 7485);
  const origin='http://127.0.0.1:'+port;
  const folder=process.env.PLAYWRIGHT_ISOLATE ? '/'+process.env.PLAYWRIGHT_PORT : '';
  const webRoot = fileURLToPath(new URL('../../apps/web/dist'+folder,import.meta.url));
  const server = await teamServer({db,origin,secret:randomBytes(48).toString('hex'),webRoot});
  const contexts = [];
  async function client(name,path,width){
    const context = await browser.newContext({viewport:{width,height:840},serviceWorkers:'block'});
    contexts.push(context);
    await context.route('**/*',route=>{
      const target = new URL(route.request().url());
      return (target.origin===origin || ['data:','blob:'].includes(target.protocol)) ? route.continue() : route.abort();
    });
    const page=await context.newPage();
    await page.goto(path);
    await press(page,'Create account');
    await page.getByLabel('Your display name').fill(name);
    await page.getByLabel('Email',{exact:true}).fill(name+'@example.org');
    await page.locator('input[name=password]').fill(randomBytes(18).toString('hex'));
    await press(page,'Create account');
    await expect(page.getByText(name+'@example.org',{exact:true})).toBeVisible();
    return page;
  }
  const press=(page,name)=>page.getByRole('button',{name,exact:true}).click();
  try {
    server.listen(port,'127.0.0.1');
    await once(server,'listening');
    const owner=await client('alex',origin+'/#/account',1440);
    await owner.getByLabel('New team',{exact:true}).fill('Workshop');
    await press(owner,'Create team');
    await owner.getByRole('link',{name:'Team projects',exact:true}).click();
    await owner.getByLabel('Invite someone').fill('bea@example.org');
    await press(owner,'Make invitation link');
    const link=await owner.getByLabel('Invitation for bea@example.org').inputValue();
    const guest=await client('bea',link,390);
    await press(guest,'Accept invitation');
    await expect(guest.getByText(/Ask a team administrator/)).toBeVisible();
    await owner.reload();
    await owner.getByText('Projects · team editors',{exact:true}).click();
    await owner.locator('details').filter({hasText:'Projects · team editors'}).getByLabel('bea · guest').check();
    await press(owner,'Save folder');
    await expect(owner.getByText('Folder access saved.')).toBeVisible();
    await owner.goto(origin+'/#/projects');
    await press(owner,'New Video');
    await owner.locator('.ed-text').first().fill('How to plan a journey.');
    await press(owner,'Back to projects');
    await owner.getByRole('link',{name:'Team projects',exact:true}).click();
    await press(owner,'Share a team copy');
    await press(owner,'Edit in Studio');
    await owner.locator('.ed-text').first().fill('How to plan a journey together.');
    await press(owner,'Save and finish');
    await expect(owner.getByText(/Revision 2/)).toBeVisible();
    await guest.reload();
    await press(guest,'Review');
    await expect(guest.locator('.team-script')).toHaveText('How to plan a journey together.');
    await expect(guest.getByRole('button',{name:'Edit in Studio'})).toHaveCount(0);
    await guest.getByLabel('Comment on scene 1').fill('Where will we stay?');
    await guest.getByLabel('Mention someone').selectOption({label:'alex'});
    await press(guest,'Post comment');
    await press(owner,'Review');
    await expect(owner.getByText('@alex Where will we stay?')).toBeVisible({timeout:15000});
    await press(owner,'Resolve');
    await expect(owner.getByRole('button',{name:'Reopen'})).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context=>context.close()));
    if (server.listening) await new Promise(resolve=>server.close(resolve));
    db.close();
  }
});
