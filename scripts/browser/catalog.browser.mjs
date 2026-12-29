import { button, expect, test } from './fixtures.mjs';

for (const width of [1440,390]) {
  const phone = width === 390;
  test('catalog categories, navigation, Back and the scene editor at ' + width, async ({ page }) => {
    await page.setViewportSize({width,height:844});
    await page.goto('./#/apps');
    const grid = page.locator('.ap-group');
    const search = page.getByRole('searchbox',{name:'Search apps'});
    await expect(grid).toHaveCount(3);
    await expect(page.locator('.ap-featured li')).toHaveCount(3);
    const paths = new Set(await grid.locator('a.ap-go').evaluateAll(as => as.map(a=>a.hash)));
    expect(paths.size).toBe(13);
    for (const [name,count] of [['Create',9],['Enhance',4],['Edit',3],['Interactive',2]]) {
      await button(page,name).click();
      await expect(grid.locator('li')).toHaveCount(count);
      await expect(button(page,name)).toHaveAttribute('aria-pressed','true');
    }
    await search.fill('zzzzzzzzzz');
    await expect(page.getByText(/No apps found/)).toBeVisible();
    await search.fill('Viewer choices');
    const tile = page.getByRole('link',{name:'Try Viewer choices'});
    await tile.click();
    await expect(page).toHaveURL(/#\/interactive$/);
    await expect(page.locator('main')).toContainText(/Viewer choices/i);
    await page.goBack();
    await expect(tile).toBeFocused();
    await expect(search).toHaveValue('Viewer choices');
    await expect(button(page,'Interactive')).toHaveAttribute('aria-pressed','true');
    await search.clear();
    await button(page,'All Apps').click();
    for (const path of paths) {
      const link = grid.locator('a[href="'+path+'"]').first();
      await link.click();
      await expect.poll(()=>page.evaluate(()=>location.hash)).toBe(path);
      await expect(page.locator('main').first()).toBeVisible();
      await expect(page.locator('main').first()).not.toContainText(/This page (does not exist|stopped working)/);
      await page.goBack();
      await expect(link).toBeFocused();
    }
    await button(page,'Try Scene editor').click();
    await expect(page.locator('.ed-text').first()).toBeAttached();
    await expect(page).toHaveURL(/#\/studio\//);
  });

  test('workspace language, focus, search and recovery at ' + width, async ({page}) => {
    await page.setViewportSize({width,height:844});
    await page.goto('./#/home');
    if (phone) await button(page,'Open menu').click();
    await button(page,'Preferences').click();
    await page.getByRole('combobox',{name:'Language',exact:true}).selectOption('es');
    await expect(page.locator('html')).toHaveAttribute('lang','es');
    await page.keyboard.press('Escape');
    await expect(button(page,'Preferencias')).toBeFocused();
    if (phone) {
      await page.keyboard.press('Escape');
      await expect(button(page,'Abrir menú')).toBeFocused();
      await page.locator('.hm-phone-compose summary').click();
    }
    await expect(page.getByRole('textbox',{name:'Describe el vídeo'})).toBeVisible();
    const recent = page.getByRole('searchbox',{name:'Buscar creación reciente'});
    await recent.fill('absent');
    await expect(page.getByText('Sin resultados.',{exact:true})).toBeVisible();
    await page.reload();
    await button(page,'Buscar en el espacio').click();
    const box = page.getByRole('searchbox',{name:'Buscar una página, proyecto o vídeo'});
    await expect(box).toBeFocused();
    await box.fill('Biblioteca de apps');
    await box.press('Enter');
    await expect(page.locator('main h1')).toHaveText('Biblioteca de apps');
    await expect(page.locator('main')).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto('./#/not-a-page');
    await page.getByRole('link',{name:'Ir al inicio'}).click();
    await expect(page.getByRole('region',{name:'Creaciones recientes'})).toBeVisible();
  });
}
