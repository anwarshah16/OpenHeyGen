import {button,expect,test} from './fixtures.mjs';

const screen=async(page,width,title)=>{
  if(process.env.RECORD_WORKSPACE==='yes') {
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.loading!=='lazy').map(i=>i.decode().catch(()=>{})));});
    await page.screenshot({path:'docs/screens/nav-'+title+'-'+width+'.jpg',type:'jpeg',quality:85,animations:'disabled'});
  }
};
for(const width of [1440,390]) {
  const phone=width===390;
  test('navigation, panel and focus at '+width,async({page})=>{
    await page.setViewportSize({width,height:860});
    await page.goto('./#/home');
    await expect(page.getByRole('region',{name:'Recent creations'})).toBeVisible();
    const menu=button(page,'Open menu');
    const drawer=page.getByRole('dialog',{name:'Menu',exact:true});
    if(phone){
      await menu.click();
      await expect(drawer).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
      await menu.click();
    }else{
      await button(page,'Hide the Home menu').click();
      await expect(button(page,'Show the Home menu')).toBeFocused();
      await page.reload();
      await expect(button(page,'Show the Home menu')).toBeVisible();
      await button(page,'Show the Home menu').click();
      await expect(button(page,'Hide the Home menu')).toBeFocused();
    }
    const rail=page.getByRole('navigation',{name:'Main',exact:true});
    expect(await rail.getByRole('link').allTextContents()).toEqual(phone?['Home','Avatar','Scene planner','Apps','Projects','Rates']:['Home','Avatar','Brand','Apps','Projects','Rates']);
    await rail.getByRole('link',{name:'Apps',exact:true}).click();
    await expect(page).toHaveURL(/#\/apps$/);
    if(phone) await expect(drawer).toBeVisible();
    await expect(page.getByRole('heading',{name:'Apps',exact:true}).first()).toBeVisible();
    await expect(page.locator('main h1')).toHaveText('App Library');
    await screen(page,width,'apps');
    await page.locator('.sh-panel a[href="#/workflows"]').click();
    await expect(page).toHaveURL(/#\/workflows$/);
    await expect(page.getByRole('heading',{name:'Workflows',level:1})).toBeVisible();
    if(phone) await expect(drawer).not.toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
  test('create menu and keyboard shortcuts at '+width,async({page})=>{
    await page.setViewportSize({width,height:860});
    await page.goto('./#/home');
    await expect(page.getByRole('region',{name:'Recent creations'})).toBeVisible();
    const create=button(page,phone?'New video':'Create New');
    const panel=page.getByRole('dialog',{name:'Create',exact:true});
    await create.click();
    await expect(panel).toBeVisible();
    await screen(page,width,'create');
    await button(panel,'Make a translation').click();
    await expect(button(panel,'Translate a project')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(create).toBeFocused();
    await page.keyboard.press('Alt+c');
    await expect(panel).toBeVisible();
    await button(panel,'Start a project').click();
    await button(panel,'Open the studio, Portrait 9:16').click();
    await expect(page).toHaveURL(/#\/studio\//);
    await expect(page.locator('.ed-text').first()).toBeAttached();
  });
  test('workspace search cancellation, arrow navigation and page selection at '+width,async({page})=>{
    await page.setViewportSize({width,height:860});
    await page.goto('./#/home');
    await expect(page.getByRole('region',{name:'Recent creations'})).toBeVisible();
    const search=button(page,'Search workspace');
    await search.click();
    const dialog=page.getByRole('dialog',{name:'Search workspace'});
    const box=dialog.getByRole('searchbox');
    await expect(box).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(box).toBeFocused();
    await button(dialog,'Pages').click();
    await box.fill('zzzzzzzzzzzz');
    await expect(dialog.getByText(/No matches/)).toBeVisible();
    await box.fill('');
    await box.press('ArrowDown');
    await expect(dialog.locator('[data-current=true]')).toHaveAttribute('id','qf-1');
    await box.press('ArrowUp');
    await expect(dialog.locator('[data-current=true]')).toHaveAttribute('id','qf-0');
    await box.fill('Workflows');
    await expect(dialog.locator('[data-current=true]')).toContainText('Workflows');
    await screen(page,width,'search');
    await box.press('Enter');
    await expect(page).toHaveURL(/#\/workflows$/);
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole('heading',{name:'Workflows',level:1})).toBeVisible();
  });
}
