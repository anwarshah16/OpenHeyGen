import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
import { button, expect, test } from './fixtures.mjs';

test('translated picture text changes only the selected pixels and ships the exact source in a playable archive',async({page})=>{
  test.setTimeout(60000);
  await page.goto('./#/translate');
  await button(page,'Try an example video').click();
  await expect(page.locator('.tr-card video')).toHaveJSProperty('videoWidth',1280);
  await page.getByText('Replace text in the picture',{exact:true}).click();
  await button(page,'Add text box').click();
  const text=page.getByLabel('Replacement text');
  await text.fill('Una pausa junto al mar');
  const preview=page.getByLabel('Text replacement preview');
  const pixels=()=>preview.evaluate(c=>{
    const input=document.querySelector('.tr-card video');
    const reference=document.createElement('canvas');
    reference.width=c.width;
    reference.height=c.height;
    const g=reference.getContext('2d');
    g.drawImage(input,0,0);
    const original=g.getImageData(0,0,c.width,c.height).data;
    const changed=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let inside=0,outside=0;
    for(let y=0;y<c.height;y++) for(let x=0;x<c.width;x++) {
      const p=(y*c.width+x)*4;
      if(original[p]===changed[p]&&original[p+1]===changed[p+1]&&original[p+2]===changed[p+2]) continue;
      if(x>=128&&x<1152&&y>=72&&y<180) inside++; else outside++;
    }
    return [inside,outside];
  });
  await expect.poll(async()=> (await pixels())[0]).toBeGreaterThan(5000);
  expect((await pixels())[1]).toBe(0);
  await page.getByLabel('Show original').check();
  await expect.poll(pixels).toEqual([0,0]);
  await page.getByLabel('Show original').uncheck();
  await button(page,'Undo').click();
  await expect(text).toHaveValue('');
  await button(page,'Redo').click();
  await expect(text).toHaveValue('Una pausa junto al mar');
  await button(page,'Save draft').click();
  await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
  await page.reload();
  // The saved draft opens by itself, with its one text box.
  await expect(page.getByText('Replace text in the picture · 1',{exact:true})).toBeVisible();
  await expect(text).toHaveValue('Una pausa junto al mar');
  const event=page.waitForEvent('download');
  await button(page,'Download player ZIP').click();
  const files=unzipSync(await readFile(await (await event).path()));
  expect(Buffer.from(files['video.mp4']).equals(await readFile('docs/local-runs/postcard.mp4'))).toBe(true);
  expect(Buffer.from(files['label-0.png']).toString('ascii',1,4)).toBe('PNG');
  expect(strFromU8(files['index.html'])).toContain('label-0.png');
  expect(strFromU8(files['index.html'])).toContain('src="video.mp4"');
  await button(page,'Export titled WebM').click();
  await expect(page.locator('.tr-visuals .mg-result video')).toHaveJSProperty('videoWidth',1280,{timeout:45000});
});
