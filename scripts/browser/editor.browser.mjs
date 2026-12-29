import {button,createVideo,expect,test} from './fixtures.mjs';
const first='A green apple grows on a branch.';
const second='We pick it in autumn.';
const script=(page,i)=>page.getByLabel('Script for scene '+i,{exact:true});
const scene=(page,i)=>button(page,new RegExp('^Scene '+i+','));
const menu=async(page,i,action)=>{
  await button(page,'Scene '+i+' options').click();
  await page.getByRole('menuitem',{name:action,exact:true}).click();
};
async function open(page,width){
  await page.setViewportSize({width,height:860});
  await page.goto('./');
  await createVideo(page,first+'\n\n'+second);
  await expect(script(page,1)).toHaveValue(first);
  await expect(script(page,2)).toHaveValue(second);
}
async function screen(page,width,name){
  if(process.env.RECORD_WORKSPACE==='yes'){
    await page.evaluate(()=>document.fonts.ready);
    await page.locator('.toast').first().waitFor({state:'hidden',timeout:8000});
    await page.screenshot({path:'docs/screens/studio-'+name+'-'+width+'.jpg',type:'jpeg',quality:88,animations:'disabled'});
  }
}
async function save(page){
  await button(page,/Save now/).click();
  await expect(button(page,'Saved in this browser. Save now')).toBeVisible();
}
for(const width of [1440,390]){
  const phone=width===390;
  test('scene copy, ordering, undo, reload and canvas controls at '+width,async({page})=>{
    await open(page,width);
    await screen(page,width,'script');
    await menu(page,1,'Copy scene');
    await menu(page,2,'Paste scene below');
    await expect(script(page,3)).toHaveValue(first);
    await script(page,3).fill('A new ending.');
    await menu(page,3,'Move up');
    await expect(script(page,2)).toHaveValue('A new ending.');
    await button(page,'Undo').click();
    await expect(script(page,2)).toHaveValue(second);
    await button(page,'Redo').click();
    await expect(script(page,2)).toHaveValue('A new ending.');
    await save(page);
    await page.reload();
    await expect(script(page,2)).toHaveValue('A new ending.');
    await expect(script(page,1)).toHaveValue(first);
    await button(page,'Scene 1 options').click();
    await expect(page.getByRole('menuitem',{name:'Paste scene below'})).toBeDisabled();
    await page.keyboard.press('Escape');
    if(phone) await button(page,'Canvas').click();
    await scene(page,1).click();
    await scene(page,1).press('Control+c');
    await scene(page,3).click();
    await scene(page,3).press('Control+v');
    await expect(scene(page,4)).toBeVisible();
    await expect(scene(page,4)).toBeFocused();
    await page.keyboard.press('Control+z');
    await expect(scene(page,4)).toHaveCount(0);
    await expect(scene(page,3)).toHaveAttribute('aria-current','true');
    await button(page,'Hide the scenes').click();
    await button(page,'Show the scenes').click();
    const zoom=button(page,/^Zoom, /);
    const before=await zoom.getAttribute('aria-label');
    await button(page,'Zoom in').click();
    await expect(zoom).not.toHaveAttribute('aria-label',before);
    await button(page,'Fit the canvas').click();
    await expect(zoom).toHaveAttribute('aria-label',before);
    await button(page,'Portrait 9:16').click();
    await expect(button(page,'Portrait 9:16')).toHaveAttribute('aria-pressed','true');
    await screen(page,width,'canvas');
    if(phone) await button(page,'Tools').click();
    await button(page,'Elements').click();
    await expect(button(page,'Title')).toBeVisible();
    await screen(page,width,'tools');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await button(page,'Title').click();
    if(phone) await button(page,'Canvas').click();
    await expect(button(page,'Text: Your title')).toBeVisible();
    await save(page);
    await page.reload();
    if(phone) await button(page,'Canvas').click();
    await expect(button(page,'Portrait 9:16')).toHaveAttribute('aria-pressed','true');
    await scene(page,3).click();
    await expect(button(page,'Text: Your title')).toBeVisible();
  });
}
test('keyboard editing, moving, resizing, layer clipboard and undo retain scene independence',async({page})=>{
  await open(page,1440);
  await button(page,'Elements').click();
  await button(page,'Title').click();
  await button(page,'Close Elements').click();
  const layer=button(page,'Text: Your title');
  await layer.focus();
  await layer.press('Enter');
  await page.getByLabel('Edit text').fill('Orchard notes');
  await page.getByLabel('Edit text').press('Control+Enter');
  const title=button(page,'Text: Orchard notes');
  await title.focus();
  const box=await title.boundingBox();
  await title.press('Shift+ArrowRight');
  await expect.poll(async()=>(await title.boundingBox()).x).toBeGreaterThan(box.x+5);
  await title.press('Alt+Shift+ArrowLeft');
  await expect.poll(async()=>(await title.boundingBox()).width).toBeLessThan(box.width-5);
  await title.press('Control+c');
  await scene(page,2).click();
  await expect(title).toHaveCount(0);
  await scene(page,2).press('Control+v');
  await expect(title).toBeFocused();
  await title.press('Delete');
  await expect(title).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(title).toBeVisible();
  // Undo selects the layer again, so the script shows its timing first.
  await page.locator('#ed-time-from').press('Enter');
  await script(page,2).selectText();
  await script(page,2).press('Control+c');
  await script(page,2).press('Control+v');
  await expect(script(page,2)).toHaveValue(second);
  await expect(title).toHaveCount(1);
  await scene(page,1).click();
  await expect(title).toHaveCount(1);
});

test('tool changes refit the canvas before pending resize notifications arrive', async ({ page }) => {
  // Keep external resize notifications pending for just the stage. The editor
  // knows its own grid has changed when the tool panel opens or closes.
  await page.addInitScript(() => {
    window.ResizeObserver = class extends ResizeObserver {
      observe(target, options) {
        if (!target.matches('.ed-area')) super.observe(target, options);
      }
    };
  });
  await open(page, 1440);
  const frame = page.locator('.ed-stage .ed-frame');
  const width = () => frame.evaluate(node => node.clientWidth);
  const full = await width();
  expect(full).toBeGreaterThan(0);
  await button(page, 'Elements').click();
  await expect(button(page, 'Close Elements')).toBeVisible();
  expect(await width()).toBeLessThan(full);
  await button(page, 'Title').click();
  await button(page, 'Close Elements').click();
  await expect(button(page, 'Close Elements')).toHaveCount(0);
  expect(await width()).toEqual(full);
  const layer = button(page, 'Text: Your title');
  await layer.focus();
  const before = await layer.boundingBox();
  await layer.press('Shift+ArrowRight');
  await expect.poll(async () => (await layer.boundingBox()).x - before.x).toBeCloseTo(full * 0.05, 1);
});
