import { button, choosePresenter, createVideo, expect, script, test } from './fixtures.mjs';

test('both brand links return to the composer without clearing a draft', async ({ page }) => {
  await page.goto('./#/');
  await script(page).fill('A first draft.');
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 720 });
    for (const section of ['header', 'footer']) {
      const logo = page.locator(section).getByRole('link', { name: 'OpenHeyGen', exact: true });
      await expect(logo).toHaveCount(1);
      await expect.poll(() => logo.locator('img').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
      await page.locator('footer').scrollIntoViewIfNeeded();
      await expect(script(page)).not.toBeInViewport();
      await logo.click();
      await expect(script(page)).toBeInViewport();
      await expect(script(page)).toHaveValue('A first draft.');
    }
  }
});

test('a pointer click pins each open navigation menu until dismissed', async ({ page }) => {
  await page.goto('./');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  for (const name of ['Platform', 'Project ideas', 'Developer links', 'Resources']) {
    const trigger = button(nav, name);
    await trigger.hover();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await trigger.click();
    // The expanded menu covers the prompt. Leave the header via the outer page margin.
    await page.mouse.move(1, 480);
    await expect.poll(() => page.locator('.hg-nav-wrap').evaluate(el=>el.matches(':hover'))).toBe(false);
    await expect(page.getByRole('region', { name: name + ' menu' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  }
});

for (const width of [320, 390, 1440]) {
  test('composer menus fit and return focus at ' + width + 'px', async ({ page }) => {
    const height = width === 320 ? 640 : 840;
    await page.setViewportSize({ width, height });
    await page.goto('./');
    for (const name of ['Add to video', /^Avatar:/, /^Aspect ratio:/, /^Script mode:/]) {
      const trigger = button(page, name);
      await trigger.click();
      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();
      const bounds = await menu.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(height);
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    }
    await button(page, /^Aspect ratio:/).press('ArrowDown');
    await expect(page.getByRole('menuitemradio', { checked: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(button(page, 'Aspect ratio: 9:16')).toBeFocused();
    await page.reload();
    await expect(button(page, 'Aspect ratio: 9:16')).toBeVisible();
  });
}

test('a starter portrait needs confirmation and carries through to each scene', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await choosePresenter(page);
  await createVideo(page, 'The first shot.\n\nThe next shot.');
  await expect(page.locator('.ed-scene .ed-face img')).toHaveCount(2);
});

test('mobile navigation keeps Home and Ask Vee reachable by keyboard across layout changes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./#/projects');
  const home = page.getByRole('link', { name: 'OpenHeyGen, home' });
  await expect(home).toBeInViewport({ ratio: 1 });
  await button(page, 'Open menu').focus();
  await page.keyboard.press('Tab');
  await expect(home).toBeFocused();
  await expect(home).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await home.boundingBox()).height).toBeGreaterThanOrEqual(24);
  await home.press('Enter');
  await expect(page).toHaveURL(/#\/home$/);

  await button(page, 'Open menu').press('Enter');
  const ask = button(page, 'Ask Vee');
  await expect(ask).toBeInViewport({ ratio: 1 });
  await ask.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Vee', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toBeFocused();

  await page.setViewportSize({ width: 1024, height: 640 });
  // The phone menu is also called Main, so wait until its button is gone.
  await expect(button(page, 'Open menu')).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(home).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Menu', exact: true })).toHaveCount(0);

  await button(page, 'Open menu').press('Enter');
  await button(page, 'Single scene').press('Enter');
  const shapes = page.getByRole('group', { name: 'Video shape' });
  await expect(shapes).toBeVisible();
  await expect(ask).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => document.fonts.ready);
  // Keep the badge on the shape controls' row, even with fractional text widths.
  const row = await shapes.boundingBox();
  const badge = await ask.boundingBox();
  expect(badge.y + badge.height / 2).toBeCloseTo(row.y + row.height / 2, 0);
});

test('the storyboard preserves a draft across reload and undoes a split at the caret', async ({ page }) => {
  await page.goto('./');
  await script(page).fill('North side. South side.\n\nFollow the river.');
  await button(page, 'Plan my video').click();
  await button(page, 'Draft scenes').click();
  const scene = (number) => page.getByLabel('Script of scene ' + number);
  await expect(scene(2)).toHaveValue('Follow the river.');
  await page.reload();
  await scene(1).focus();
  // Word-navigation shortcuts differ on macOS and Linux. Split after the first sentence.
  await scene(1).evaluate((area) => area.setSelectionRange(11, 11));
  await button(page, 'Actions for scene 1').click();
  await page.getByRole('menuitem', { name: 'Split at cursor' }).click();
  await expect(scene(1)).toHaveValue('North side.');
  await expect(scene(2)).toHaveValue('South side.');
  await expect(scene(3)).toHaveValue('Follow the river.');
  await button(page, 'Undo scene change').click();
  await expect(scene(1)).toHaveValue('North side. South side.');
  await expect(scene(3)).toHaveCount(0);
  await button(page, 'Open in the studio').click();
  await expect(page.locator('.ed-text')).toHaveCount(2);
});

async function reviewSpanishCopy(page) {
  await page.goto('./');
  await createVideo(page, 'Watch the clouds.');
  const original = page.url();
  await button(page, 'Project menu').click();
  await page.getByRole('menuitem', { name: 'Make a translated copy' }).click();
  await button(page, 'Translate to: Choose languages').click();
  const search = page.getByRole('searchbox', { name: 'Search languages' });
  await expect(search).toHaveAttribute('maxlength', '60');
  await search.fill('span');
  await expect(page.getByRole('checkbox', { name: 'French', exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Spanish', exact: true }).check();
  await page.keyboard.press('Escape');
  await button(page, 'Start').click();
  const save = button(page, 'Create translated copy');
  await expect(save).toBeDisabled();
  const field = page.getByRole('textbox', { name: 'Scene 1, Spanish' });
  await field.fill('Mira las nubes.');
  return { original, save, field };
}

test('manual translation survives reload and creates a separate project', async ({ page }) => {
  const { original, save, field } = await reviewSpanishCopy(page);
  await page.reload();
  await expect(field).toHaveValue('Mira las nubes.');
  await save.click();
  await expect(page.locator('.ed-text')).toHaveValue('Mira las nubes.');
  expect(page.url()).not.toBe(original);
  await page.goto(original);
  await expect(page.locator('.ed-text')).toHaveValue('Watch the clouds.');
});

test('translation review protects a source that changed in another tab', async ({ page, context }) => {
  const { original, save, field } = await reviewSpanishCopy(page);
  const editor = await context.newPage();
  await editor.goto(original);
  await editor.getByLabel('Script for scene 1', { exact: true }).fill('Watch the stars.');
  await button(editor, /Save now/).click();
  await expect(button(editor, 'Saved in this browser. Save now')).toBeVisible();
  await editor.close();

  await save.click();
  await expect(page.getByText(/The original project changed/)).toBeVisible();
  await expect(field).toHaveValue('Mira las nubes.');
});

test('the active homepage example opens a real illustrated Studio project with editable narration', async ({ page }) => {
  await page.goto('./');
  await button(page, 'Use this example template in Studio').click();
  await expect(page).toHaveURL(/#\/studio\//);
  const words = page.locator('textarea.ed-text');
  await expect(words).toHaveCount(3);
  await expect(words.first()).toHaveValue(/first espresso/);
  await expect(words.nth(1)).toHaveValue(/espresso machine/);
  await expect(page.getByRole('button', { name: 'Text: A quieter morning', exact: true })).toBeAttached();
  await words.nth(1).fill('A fresh cup, ready before sunrise.');
  await button(page, /Save now/).click();
  await expect(button(page, 'Saved in this browser. Save now')).toBeVisible();
  await page.reload();
  await expect(words.nth(1)).toHaveValue('A fresh cup, ready before sunrise.');
});

test('mobile Agent preserves example pictures, edited titles and scene order after reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await button(page, 'Visual explainer').click();
  await button(page, 'Plan my video').click();
  await button(page, 'Draft scenes').click();
  await expect(page.getByLabel('Script of scene 1')).toHaveValue(/submersible/);
  await page.getByLabel('Scene title', {exact:true}).first().fill('Our midnight dive');
  await button(page, 'Move scene 1 down').click();
  await expect(page.getByLabel('Scene title', {exact:true}).nth(1)).toHaveValue('Our midnight dive');
  await page.reload();
  await expect(page.getByLabel('Scene title', {exact:true}).nth(1)).toHaveValue('Our midnight dive');
  await expect(page.getByRole('img', {name:'Example background'})).toHaveCount(3);
  await button(page, 'Open in the studio').click();
  await expect(page.locator('.ed-text').nth(1)).toHaveValue(/submersible/);
  await expect(page.locator('.ed-text').first()).toHaveValue(/blue lights/);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
