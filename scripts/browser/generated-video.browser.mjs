import { readFile } from 'node:fs/promises';
import { button, expect, test } from './fixtures.mjs';

async function connect(page, ready = true) {
  const origin = 'http://127.0.0.1:51917';
  const sent = [];
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.addInitScript(origin => {
    window.__OPEN_STUDIO__ = { origin, token: 'test-video', comfy: location.origin + '/__comfy' };
  }, origin);
  await page.route(origin + '/**', async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ headers });
    if (req.url().endsWith('/status')) return route.fulfill({ headers, json: {
      memoryGB: 24, vramGB: 24, diskGB: 45, gpu: 'Test', models: [], providers: ['fal'],
      recommendation: null, comfy: true, progress: 0, installing: false, reason: 'Available',
    } });
    const data = req.postDataJSON();
    if (data.action !== 'inspect') sent.push(data);
    expect(req.url()).toBe(origin + '/local-video');
    const info = {
      model: 'wan-t2v', name: 'Wan', ready: true, installed: true, reason: 'Ready',
      license: 'Apache-2.0', gb: 11.3, referenceMode: 'guide', supportsReference: true, supportsFirstFrame: true,
    };
    if (data.action === 'inspect') return route.fulfill({ headers, json: info });
    if (data.action === 'submit') return route.fulfill({ headers, json: { id: 'shot' } });
    expect(data.id).toBe('shot');
    if (data.action === 'cancel') return route.fulfill({ headers, json: { state: 'cancelled' } });
    if (!ready) return route.fulfill({ headers, json: { state: 'pending', phase: 'queued' } });
    const clip = await readFile(new URL('../../docs/local-runs/postcard.mp4', import.meta.url));
    return route.fulfill({ headers, json: { state: 'completed', video: 'data:video/mp4;base64,' + clip.toString('base64') } });
  });
  return sent;
}

for (const width of [390, 1440]) {
  test('the photo tool keeps camera moves and sends a confirmed first frame at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const sent = await connect(page);
    await page.goto('./#/tool/image-to-video');
    await expect(button(page, 'Export WebM')).toBeVisible();
    await page.getByRole('link', { name: /Generate motion/ }).click();
    await button(page, 'Use example photo').click();
    await expect(page.getByLabel('Start on this picture')).toBeChecked();
    await expect(button(page, 'Generate')).toBeDisabled();
    await page.getByLabel(/permission to animate/).check();
    await button(page, '5s').click();
    await button(page, 'Generate').click();
    await expect(page.locator('.cr-shot-result video')).toHaveJSProperty('videoWidth', 1280);
    expect(sent[0]).toMatchObject({ action: 'submit', referenceMode: 'first-frame', seconds: 5, ratio: '16:9' });
    expect(sent[0].images[0]).toMatch(/^data:image\/jpeg;base64,/);
    await page.reload();
    await expect(page.getByLabel(/permission to animate/)).toHaveCount(0);
    await page.getByRole('region', { name: 'Recent results' }).getByRole('button', { name: /jellyfish/i }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await button(page, 'Open in a new Studio project').click();
    await expect(page).toHaveURL(/#\/studio\//);
    await page.reload();
    if (width === 390) await button(page, 'Canvas').click();
    await expect(page.locator('.ed-stage canvas')).toBeVisible();
    const saved = await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('ov-studio');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const request = db.transaction('projects').objectStore('projects').get(location.hash.slice('#/studio/'.length));
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const scene = request.result.scenes[0];
          db.close();
          resolve({ scene: scene.silentDurationSec, clip: scene.elements[0].video.durationSec });
        };
      };
    }));
    expect(saved.clip).toBeGreaterThan(5);
    expect(saved.scene).toBe(saved.clip);
  });

  test('an animation queues the actual description, then stops by ticket at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const sent = await connect(page, false);
    await page.goto('./#/tool/ai-animation-generator');
    await button(page, 'Paper cutouts').click();
    const description = await page.getByLabel('Describe your shot').inputValue();
    await button(page, '9:16').click();
    await button(page, 'Generate').click();
    await expect(page.getByText(/Waiting in the video queue/)).toBeVisible();
    await expect(page.getByLabel('Make the clip with')).toBeDisabled();
    await button(page, 'Stop').click();
    await expect.poll(() => sent.at(-1)?.action).toBe('cancel');
    expect(sent[0]).toMatchObject({ prompt: description, ratio: '9:16' });
    expect(sent.at(-1).id).toBe('shot');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('declining charges keeps the video description and sends nothing', async ({ page }) => {
  const sent = await connect(page);
  await page.goto('./#/tool/ai-video-generator');
  await page.getByLabel('Make the clip with').selectOption('1');
  await button(page, 'Wide landscape').click();
  const prompt = page.getByLabel('Describe your shot');
  const original = await prompt.inputValue();
  page.once('dialog', async dialog => { expect(dialog.message()).toMatch(/charged/); await dialog.dismiss(); });
  await button(page, 'Generate').click();
  await expect(page.getByRole('alert')).toContainText('declined');
  await expect(prompt).toHaveValue(original);
  expect(sent).toEqual([]);
});
