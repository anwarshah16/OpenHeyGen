import { test, expect, button } from './fixtures.mjs';
for (const width of [1440,390]) test('fill a template, save its copy as a version and reopen it at '+width,async({page})=>{
  await page.setViewportSize({width,height:860});
  await page.goto('./#/templates?tab=recommended');
  await page.getByRole('searchbox',{name:'Search templates'}).fill('Quick update');
  await button(page,'Open the template Quick update').click();
  // Fields may stay in brackets, to be finished in Studio.
  await expect(button(page,'Use template')).toBeEnabled();
  const inputs=page.locator('.tp-fields input');
  expect(await inputs.count()).toBeGreaterThan(2);
  for (const [i,input] of (await inputs.all()).entries()) await input.fill('Orchard '+(i+1));
  await button(page,'Undo').click();
  await expect(inputs.last()).toHaveValue('');
  await button(page,'Redo').click();
  await expect(inputs.last()).toHaveValue('Orchard '+await inputs.count());
  await button(page,'Use template').click();
  await expect(page.locator('.ed-text').first()).toHaveValue(/Orchard 1/);
  await page.goto('./#/templates');
  await button(page,'Create Template').click();
  await button(page,'Quick update · Landscape').click();
  await page.getByText('Save a new version from a project').click();
  await page.getByLabel('Project for new version').selectOption({index:1});
  await button(page,'Save new version').click();
  await expect(page.locator('.tp-edit select').first().locator('option')).toHaveCount(2);
  await page.reload();
  await button(page,/Quick update/).click();
  await expect(page.locator('.tp-edit select').first().locator('option')).toHaveCount(2);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
});
