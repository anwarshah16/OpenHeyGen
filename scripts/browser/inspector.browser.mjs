import {button,createVideo,expect,test} from './fixtures.mjs';

const tile=(page,n)=>button(page,new RegExp('^Scene '+n+','));
const line=(page,n)=>page.getByRole('listitem',{name:'Scene '+n,exact:true});
const panel=(page,id)=>page.locator('.ed-panel').filter({has:page.getByRole('button',{name:'Close '+id})});
async function screen(page,name,width){
  if(process.env.RECORD_WORKSPACE!=='yes')return;
  await page.evaluate(()=>document.fonts.ready);
  await page.locator('.toast').first().waitFor({state:'hidden',timeout:9000});
  await page.screenshot({path:'docs/screens/studio-'+name+'-'+width+'.jpg',type:'jpeg',quality:87,animations:'disabled'});
}
async function open(page,width){
  await page.setViewportSize({width,height:860});
  await page.goto('./');
  await createVideo(page,'Two green apples grow on a branch.\n\nPick the ripe fruit.');
}
async function save(page){
  await button(page,/Save now/).click();
  await expect(button(page,'Saved in this browser. Save now')).toBeVisible();
}

for(const width of [1440,390]){
  const phone=width===390;
  test('inspector keeps framing across speaker changes and applies it separately at '+width,async({page})=>{
    await open(page,width);
    await button(line(page,1),'Pick a voice').click();
    const avatar=panel(page,'Avatar');
    await button(avatar,'Circle').click();
    await avatar.getByLabel('Zoom, %').fill('135');
    await button(avatar,'Choose a voice').click();
    await avatar.locator('.ed-voice').filter({hasText:'Heart'}).click();
    await button(avatar,'Heart').click();
    await avatar.locator('.ed-voice').filter({hasText:'Bella'}).click();
    await expect(button(avatar,'Circle')).toHaveAttribute('aria-pressed','true');
    await expect(avatar.getByLabel('Zoom, %')).toHaveValue('135');
    if(!phone){
      const canvas=await page.locator('.ed-stage').boundingBox();
      const box=await avatar.boundingBox();
      const bar=await page.locator('.ed-rail').boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(canvas.x+canvas.width-1);
      expect(bar.x).toBeGreaterThanOrEqual(box.x+box.width-1);
    }
    const speed=avatar.getByRole('slider',{name:'Speed',exact:true});
    const volume=avatar.getByRole('slider',{name:'Volume',exact:true});
    await expect(speed).toBeInViewport();
    await expect(volume).toBeInViewport();
    // Speech controls sit in two columns: speed shares its row with pitch.
    expect((await speed.boundingBox()).y).toEqual((await avatar.getByRole('slider',{name:'Pitch',exact:true}).boundingBox()).y);
    await speed.press('ArrowRight');
    await volume.press('ArrowLeft');
    await expect(speed).toHaveValue('1.05');
    await expect(volume).toHaveValue('0.95');
    await screen(page,'framing',width);
    await avatar.locator('summary').filter({hasText:'Use in All Scenes'}).click();
    await button(avatar,'This layout').click();
    if(phone) await button(page,'Script').click();
    await expect(button(line(page,1),'Bella')).toBeVisible();
    await button(line(page,2),'Pick a voice').click();
    await expect(button(avatar,'Circle')).toHaveAttribute('aria-pressed','true');
    await expect(avatar.getByLabel('Zoom, %')).toHaveValue('135');
    await expect(button(avatar,'Choose a voice')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  });

  test('the selected font appears inline and survives applying a layer across scenes at '+width,async({page})=>{
    await open(page,width);
    if(phone)await button(page,'Tools').click();
    await button(page,'Elements').click();
    await button(page,'Title').click();
    if(phone)await button(page,'Canvas').click();
    await expect(page.getByRole('toolbar',{name:'Title options'})).toBeVisible();
    await expect(button(page,'More for Title')).toBeInViewport({ratio:1});
    await button(page,'Preview fonts').click();
    const sample=button(page,'Monospace');
    await expect(sample).toContainText('Your title');
    await expect(sample.locator('strong')).toHaveCSS('font-family','monospace');
    await screen(page,'fonts',width);
    await sample.click();
    const title=button(page,'Text: Your title');
    await title.press('Enter');
    const inline=page.getByLabel('Edit text');
    await expect(inline).toHaveCSS('font-family','monospace');
    await inline.fill('Our orchard');
    await inline.press('Control+Enter');
    await button(page,'Apply to all').click();
    await button(page,'Apply to all').click();
    await save(page);
    await page.reload();
    if(phone)await button(page,'Canvas').click();
    await tile(page,2).click();
    const copied=button(page,'Text: Our orchard');
    await expect(copied).toHaveCount(1);
    await copied.click();
    await button(page,'Preview fonts').click();
    await expect(button(page,'Monospace')).toHaveAttribute('aria-pressed','true');
    await button(page,'Serif').click();
    await tile(page,1).click();
    await copied.click();
    await button(page,'Preview fonts').click();
    await expect(button(page,'Monospace')).toHaveAttribute('aria-pressed','true');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  });

  test('timeline describes a scene jump even after reordering at '+width,async({page})=>{
    await open(page,width);
    if(phone)await button(page,'Tools').click();
    await button(page,'Interactivity').click();
    await button(page,'Add button').click();
    if(phone)await button(page,'Canvas').click();
    await expect(tile(page,1)).toHaveAccessibleName(/Jump to scene 2/);
    await expect(tile(page,1).locator('.ed-flow')).toBeVisible();
    if(phone)await button(page,'Script').click();
    await button(page,'Scene 1 options').click();
    await page.getByRole('menuitem',{name:'Move down'}).click();
    if(phone)await button(page,'Canvas').click();
    await expect(tile(page,2)).toHaveAccessibleName(/Jump to scene 1/);
    await expect(tile(page,1).locator('.ed-flow')).toHaveCount(0);
  });
}

test('keyboard layer order, word timing and canvas zoom keep the selected layer',async({page})=>{
  await open(page,1440);
  await button(page,'Elements').click();
  await button(page,'Title').click();
  await button(page,'Text').click();
  await button(page,'Layers').click();
  const stack=page.locator('[data-layer] .ed-layer-name');
  await expect(stack).toHaveText(['Text','Title']);
  await button(page,/^Move Title\./).press('ArrowUp');
  await expect(stack).toHaveText(['Title','Text']);
  await button(page,'Select Title').click();
  await button(page,'Script words').click();
  await button(page,/^Show on:/).click();
  await button(page,/^apples, word 3,/).click();
  await expect(page.locator('#ed-time-from')).toHaveAttribute('aria-valuenow','3');
  await button(page,'Zoom in').click();
  await button(page,'Fit the canvas').click();
  await expect(button(page,'Select Title')).toHaveAttribute('aria-pressed','true');
  await expect(button(page,/^Show on: apples/)).toBeVisible();
});
