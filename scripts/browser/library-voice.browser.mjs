import { button, expect, test } from './fixtures.mjs';
import { open } from './recorded-project.mjs';

for (const width of [1440, 390]) {
  test('match an avatar, filter voices, save a favorite and start a video at ' + width, async ({ page }) => {
    await open(page, width);
    await page.goto('./#/voices');
    await button(page, 'Avatar Voices').click();
    await page.getByLabel('Voice for Orchard').selectOption('am_michael');
    await expect(button(page, 'Preview Michael')).toBeVisible();
    const notes = page.getByLabel('Voice preferences');
    await notes.fill('Adam');
    await notes.blur();
    await button(page, 'Library').click();
    await page.getByLabel('Match an avatar').selectOption({label:'Orchard'});
    const list = page.locator('.vo-list').last();
    await expect(list.locator('li').first()).toContainText('Adam');
    await button(page, 'Filters, 0 on').click();
    await page.getByRole('checkbox', {name:'Male', exact:true}).check();
    await page.keyboard.press('Escape');
    await expect(list.locator('li')).toHaveCount(2);
    await page.getByRole('searchbox', {name:'Search voices'}).fill('Michael');
    await expect(list.locator('li')).toHaveCount(1);
    await button(page, 'Keep Michael in my voices').click();
    await page.reload();
    await button(page, 'Avatar Voices').click();
    await expect(page.getByLabel('Voice for Orchard')).toHaveValue('am_michael');
    await button(page, 'My Voices').click();
    await page.getByLabel('My voice collection').selectOption('favorites');
    await expect(list.locator('li')).toHaveCount(1);
    await expect(button(list, 'Remove Michael from my voices')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await button(list, 'Use Michael in a new video').click();
    await expect(page).toHaveURL(/#\/studio\//);
    // An empty scene offers ways to start a script. Its voice shows once there are words.
    await page.locator('textarea.ed-text').fill('Good morning.');
    await expect(button(page, 'Michael').first()).toBeVisible();
  });
}

import { useKokoro } from './kokoro.mjs';
if (process.env.KOKORO_DIR) test('listen to the selected Kokoro voice in the library',async ({page})=>{
  test.setTimeout(180000);
  const loaded = await useKokoro(page);
  await page.goto('./#/voices');
  await button(page,'Play Heart').click();
  await expect(button(page,'Stop Heart')).toBeVisible({timeout:130000});
  expect(loaded).toEqual(['cmudict.dict','af_heart.bin','model_quantized.onnx']);
  await button(page,'Stop Heart').click();
  await button(page,'Play Heart').click();
  await expect(button(page,'Stop Heart')).toBeVisible();
  expect(loaded).toHaveLength(3);
});
