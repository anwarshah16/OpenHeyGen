import { readFile } from 'node:fs/promises';
import { zipSync, strToU8 } from 'fflate';
import { button, expect, test } from './fixtures.mjs';

test('PowerPoint edits, selected page and picture survive a reload and reach the movie and Studio', async ({page}) => {
  await page.setViewportSize({width:1440,height:960});
  await page.goto('./#/tool/powerpoint-to-video');
  const red = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const context = canvas.getContext('2d');
    context.fillStyle = '#dd2020'; context.fillRect(0,0,64,64);
    return canvas.toDataURL().split(',')[1];
  });
  const deck = zipSync({
    'ppt/presentation.xml':strToU8('<list xmlns:r="rel"><sldId r:id="a"/><sldId r:id="b"/></list>'),
    'ppt/_rels/presentation.xml.rels':strToU8('<links><Relationship Id="a" Target="slides/a.xml"/><Relationship Id="b" Target="slides/b.xml"/></links>'),
    'ppt/slides/a.xml':strToU8('<p><t>Omitted page</t></p>'),
    'ppt/slides/b.xml':strToU8('<slide xmlns:r="rel"><p><t>Original</t></p><blip r:embed="image"/><chart/></slide>'),
    'ppt/slides/_rels/b.xml.rels':strToU8('<links><Relationship Id="image" Target="../media/image.png"/></links>'),
    'ppt/media/image.png': Buffer.from(red,'base64'),
  });
  await page.getByLabel('Choose presentation').setInputFiles({
    name:'Workshop.pptx',mimeType:'application/octet-stream',buffer:Buffer.from(deck),
  });
  await expect(page.getByText('Slide 2 · charts')).toBeVisible();
  await page.getByLabel('Include this slide in the video').uncheck();
  await button(page,'Review slide 2').click();
  const heading = page.getByLabel('Heading',{exact:true});
  await heading.fill('New title');
  await page.getByRole('textbox',{name:'Narration',exact:true}).fill('Red on the left.');
  await page.getByLabel('Slide length').selectOption('2');
  const placement = page.getByLabel('Picture position');
  await placement.selectOption('left');
  await button(page,'Undo').click();
  await expect(placement).toHaveValue('right');
  await button(page,'Redo').click();
  await expect(placement).toHaveValue('left');
  await button(page,'Save slides').click();
  await expect(page.getByText('Saved in this browser.',{exact:true})).toBeVisible();
  await page.reload();
  await expect(button(page,'Review slide 2')).toHaveAttribute('aria-current','step');
  await expect(heading).toHaveValue('New title');
  await expect(placement).toHaveValue('left');
  await expect(page.getByLabel('Slide length')).toHaveValue('2');
  await button(page,'Export WebM').click();
  const movie = page.locator('.mg-result video');
  await expect.poll(()=>movie.evaluate(video=>video.readyState),{timeout:20000}).toBeGreaterThanOrEqual(2);
  expect(await movie.evaluate(video=>video.duration)).toBeCloseTo(2,1);
  const redChannel = await movie.evaluate(async video=>{
    // The movie is below the screen, so ask for a frame before reading its pixels.
    await new Promise(resolve=>{video.addEventListener('seeked',resolve,{once:true});video.currentTime=1;});
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    ctx.drawImage(video,0,0,300,150);
    const [r,g]=ctx.getImageData(60,58,1,1).data;
    return r-g;
  });
  expect(redChannel).toBeGreaterThan(100);
  const event = page.waitForEvent('download');
  await page.locator('.mg-result').getByRole('link',{name:'Download'}).click();
  const bytes=await readFile(await (await event).path());
  expect(bytes.toString('hex',0,4)).toBe('1a45dfa3');
  await button(page,'Open 1 slide in Studio').click();
  await expect(page.locator('.ed-text')).toHaveCount(1);
  await expect(page.locator('.ed-text')).toHaveValue('Red on the left.');
  await expect(button(page,'Text: New title')).toBeAttached();
});
