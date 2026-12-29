import { button, expect, test } from './fixtures.mjs';
// Chrome supplies a virtual camera and accepts the permission request, because the headless browser has no prompt.
test.use({launchOptions:{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']}});

for (const width of [1440,390]) {
  test('guide-based picker shares favorites, view, search and assigned voice at '+width, async ({page}) => {
    await page.setViewportSize({width,height:880});
    await page.goto('./#/avatars?tab=public');
    await page.getByLabel('Search public avatars').fill('sag');
    await expect(page.locator('.ppl-public li')).toHaveCount(1);
    await button(page,'Favorite Sage').click();
    await page.getByLabel('Search public avatars').clear();
    await button(page,'Favorites').click();
    await expect(page.locator('.ppl-public li')).toHaveCount(1);
    await button(page,'List').click();
    await expect(page.locator('.cw-list')).toBeVisible();
    await button(page,'Grid').click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await button(page,'Sage').click();
    await button(page,'Default voice').click();
    const dialog=page.getByRole('dialog');
    await button(dialog,/^Bella/).click();
    await button(dialog,'Next').click();
    await expect(button(page,'Default voice · Bella')).toBeVisible();
    await page.reload();
    await page.getByRole('link',{name:'All avatars'}).click();
    await button(page,'List').click();
    await button(page,'Favorites').click();
    await page.getByLabel('Search avatars',{exact:true}).fill('bella');
    await expect(button(page,'Favorite Sage')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.ppl-list .ppl-card')).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.goto('./#/avatar');
    await button(page,'Browse all').click();
    await button(page.getByRole('dialog'),'Favorites').click();
    await button(page.getByRole('dialog'),'Sage').click();
    await expect(button(page,'Voice · Bella')).toBeVisible();
    await page.goto('./#/platform/identity-vault');
    await button(page,'Withdraw permission').click();
    await button(page,'Withdraw now').click();
    await expect(button(page,'Review permission')).toBeVisible();
    await page.goto('./#/avatars');
    await button(page,'Confirm permission for Sage').click();
    await expect(button(page.getByRole('dialog'),'Confirm')).toBeDisabled();
  });
}

for (const method of ['photo','frame']) test('permission gates an imported '+method,async({page})=>{
  await page.goto('./#/avatars?new='+(method==='frame'?'frame':'1'));
  if(method==='frame'){
    await page.getByLabel('Choose a video').setInputFiles('docs/local-runs/postcard.mp4');
    await button(page,'Use this frame').click();
  } else await page.locator('.mk-pic input').setInputFiles('docs/local-runs/image.png');
  await page.getByRole('textbox',{name:'Name',exact:true}).fill('Orchard');
  await expect(button(page,'Save avatar')).toBeDisabled();
  await page.getByRole('radio',{name:/AI-generated/}).check();
  await page.getByRole('checkbox').check();
  await button(page,'Save avatar').click();
  await expect(button(page,'New video with Orchard').locator('img')).toBeVisible();
});

test.describe('camera capture with a browser video device',()=>{
  test.use({permissions:['camera']});
  test('camera capture, stop tracks, retake and review',async({page})=>{
    await page.goto('./#/avatars?new=camera');
    await button(page,'Start camera').click();
    await expect(button(page,'Take photo')).toBeVisible();
    const track=await page.getByLabel('Live camera').evaluateHandle(video=>video.srcObject.getVideoTracks()[0]);
    await button(page,'Take photo').click();
    await expect(page.getByAltText('Camera preview')).toBeVisible();
    expect(await track.evaluate(track=>track.readyState)).toBe('ended');
    await button(page,'Retake').click();
    await button(page,'Take photo').click();
    await button(page,'Use photo').click();
    await expect(page.getByAltText('Your photo')).toBeVisible();
    await expect(button(page,'Save avatar')).toBeDisabled();
  });
});
test('denied camera offers an upload',async({page})=>{
  await page.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('No permission','NotAllowedError');};
  });
  await page.goto('./#/avatars?new=camera');
  await button(page,'Start camera').click();
  await expect(page.getByRole('alert')).toContainText('Allow camera access in your browser or upload a photo.');
});
