import { button, expect, test } from './fixtures.mjs';

for (const width of [390, 1440]) test('first project exports an edited file and reopens in Studio at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 840 });
  await page.goto('./#/');
  await page.getByRole('link', { name: 'Try a first project' }).click();
  await button(page, 'Science lesson').click();
  await page.getByLabel('Video script').fill('Into the sea.\n\nA blue lantern.');
  await page.getByLabel('Scene length').selectOption('3');
  await page.getByRole('combobox', {name:'Format', exact:true}).selectOption('9:16');
  await button(page, 'Undo').click();
  await expect(page.getByRole('combobox', {name:'Format', exact:true})).toHaveValue('16:9');
  await button(page, 'Redo').click();
  await button(page, 'Save draft').click();
  await expect(page.getByText('Saved in this browser', {exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Video script')).toHaveValue('Into the sea.\n\nA blue lantern.');
  await button(page, 'Export WebM').click();
  const result = page.locator('.mg-result video');
  await expect(result).toBeVisible({ timeout: 45000 });
  await expect.poll(() => result.evaluate(v => [v.videoWidth,v.videoHeight,Math.round(v.duration)])).toEqual([720,1280,6]);
  const download = page.waitForEvent('download');
  await page.getByRole('link', {name:'Download',exact:true}).click();
  expect((await download).suggestedFilename()).toMatch(/\.webm$/);
  await button(page, 'Edit 2 scenes in Studio').click();
  await expect(page.locator('textarea.ed-text').first()).toHaveValue('Into the sea.');
  await page.reload();
  await expect(page.locator('textarea.ed-text').first()).toHaveValue('Into the sea.');
});
