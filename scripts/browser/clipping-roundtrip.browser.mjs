import { readFile } from 'node:fs/promises';
import { button, expect, test } from './fixtures.mjs';
import { sourceClip } from './marker-video.mjs';

test('clips keep framing, caption edits, batch and playhead, and export the actual marked interval', async ({page}) => {
  test.setTimeout(70000);
  await page.setViewportSize({width:390,height:840});
  await page.goto('./#/clipping');
  await page.locator('.cl-video input[type=file]').setInputFiles(await sourceClip(page));
  await page.getByLabel(/Add timed captions/).setInputFiles({
    name:'Markers.srt', mimeType:'application/x-subrip',
    buffer:Buffer.from('1\n00:00:00,200 --> 00:00:01,850\nOriginal line\n'),
  });
  const caption = page.getByLabel('Caption 1',{exact:true});
  const crop = page.getByLabel('Horizontal framing');
  await expect(caption).toHaveValue('Original line');
  await caption.fill('Bright colors');
  await page.keyboard.press('Control+z');
  await expect(caption).toHaveValue('Original line');
  await page.keyboard.press('Control+Shift+z');
  await expect(caption).toHaveValue('Bright colors');
  await button(page,'Retro Gold').click();
  await crop.press('End');
  await page.getByLabel('Start (s)').fill('0.65');
  await page.getByLabel('End (s)').fill('1.55');
  await button(page,'Add to batch').click();
  await button(page,'0.20s').click();
  await button(page,'Save draft').click();
  await expect(page.getByText('Draft saved in this browser.',{exact:true})).toBeVisible();
  await page.reload();
  await button(page,'Open saved draft').click();
  await expect(page.getByLabel('Start (s)')).toHaveValue('0.65');
  await expect(page.getByLabel('End (s)')).toHaveValue('1.55');
  await expect(caption).toHaveValue('Bright colors');
  await expect(crop).toHaveValue('100');
  await expect(button(page,'Retro Gold')).toHaveAttribute('aria-pressed','true');
  await expect(button(page,'Export batch')).toBeVisible();
  await expect.poll(()=>page.locator('.cl-film video').evaluate(el=>el.currentTime)).toBeCloseTo(.2,1);
  await button(page,'Export batch').click();
  const link = page.getByRole('link',{name:'Download',exact:true});
  await expect(link).toBeVisible({timeout:30000});
  const download = page.waitForEvent('download');
  await link.click();
  const bytes = await readFile(await (await download).path());
  expect(bytes.subarray(0,4).toString('hex')).toBe('1a45dfa3');
  const result = await page.locator('.mg-result video').evaluate(async el=>{
    await new Promise((resolve,reject)=>{
      el.onerror=()=>reject(Error('Unreadable exported clip'));
      el.onseeked=resolve;
      el.currentTime=.2;
    });
    const canvas=document.createElement('canvas');
    canvas.width=el.videoWidth;
    canvas.height=el.videoHeight;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(el,0,0);
    const data=ctx.getImageData(0,960,720,260).data;
    let gold=0;
    for(let i=0;i<data.length;i+=4) if(data[i]>180 && data[i+1]>145 && data[i+2]<130) gold++;
    return {duration:el.duration,width:canvas.width,height:canvas.height,gold};
  });
  expect(result).toMatchObject({width:720,height:1280});
  expect(result.duration).toBeCloseTo(.9,1);
  expect(result.gold).toBeGreaterThan(200);
  await caption.fill('Another edit');
  await expect(link).toHaveCount(0);
});
