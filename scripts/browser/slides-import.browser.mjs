import { readFile } from 'node:fs/promises';
import { zipSync, strToU8 } from 'fflate';
import { button, expect, test } from './fixtures.mjs';

const picture = await readFile(new URL('../../docs/local-runs/pixel.png',import.meta.url));
function presentation(count) {
  const ids = Array.from({length:count},(_,i)=>i+1);
  const files = {
    'ppt/presentation.xml':strToU8('<list xmlns:r="rel">'+ids.map(i=>`<sldId r:id="p${i}"/>`).join('')+'</list>'),
    'ppt/_rels/presentation.xml.rels':strToU8('<links>'+ids.map(i=>`<Relationship Id="p${i}" Target="slides/${i}.xml"/>`).join('')+'</links>'),
    'ppt/slides/_rels/1.xml.rels':strToU8('<links><Relationship Id="n" Target="../notesSlides/1.xml"/><Relationship Id="image" Target="../media/1.png"/><Relationship Id="bad" TargetMode="External" Target="https://example.org/external.png"/></links>'),
    'ppt/notesSlides/1.xml':strToU8('<notes xmlns:p="shape"><p:sp><ph type="sldNum"/><p><t>99</t></p></p:sp><p:sp><p><t>Keep this narration.</t></p></p:sp></notes>'),
    'ppt/media/1.png':picture,
    'ppt/theme/theme1.xml':strToU8('<theme><dk1><sysClr lastClr="111111"/></dk1><lt1><srgbClr val="ffeecc"/></lt1><accent1><srgbClr val="229933"/></accent1><fontScheme><latin typeface="Custom Mobile"/></fontScheme></theme>'),
  };
  for (const i of ids) files['ppt/slides/'+i+'.xml']=strToU8(`<slide xmlns:r="rel"><p><t>Page ${i}</t></p>${i===1?'<chart/><blip r:embed="image"/><blip r:link="bad"/>':''}</slide>`);
  return {name:'Harvest.pptx',mimeType:'application/octet-stream',buffer:Buffer.from(zipSync(files))};
}
// Draw a different colored square on each page of this small, valid PDF.
function artwork(count) {
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Kids [${Array.from({length:count},(_,i)=>3+i*2+' 0 R').join(' ')}] /Count ${count} >>`];
  for (let i=0;i<count;i++) {
    const stream=`${i%2} 0 1 rg 10 10 20 20 re f\n`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 160 90] /Resources << >> /Contents ${4+i*2} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  }
  let content='%PDF-1.4\n',table='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n';
  for (const [i,obj] of objects.entries()) {
    table+=String(content.length).padStart(10,'0')+' 00000 n \n';
    content+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
  }
  const buffer=Buffer.from(content+table+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+content.length+'\n%%EOF\n');
  return {name:'Artwork.pdf',mimeType:'application/pdf',buffer};
}
async function saved(page,store,id) {
  return page.evaluate(({store,id})=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('ov-studio');
    open.onsuccess=()=>{
      const db=open.result, req=db.transaction(store).objectStore(store).get(id);
      req.onsuccess=()=>{resolve(req.result);db.close();};
      req.onerror=()=>reject(req.error);
    };
    open.onerror=()=>reject(open.error);
  }),{store,id});
}
for (const width of [1440,390]) test('review all 51 slides, omissions, theme and presenter notes at '+width,async({page})=>{
  await page.setViewportSize({width,height:880});
  await page.goto('./#/slides');
  await page.getByLabel('Choose presentation').setInputFiles(presentation(51));
  await expect(button(page,'Open 51 slides in Studio')).toBeEnabled();
  await expect(page.getByRole('textbox',{name:'Narration',exact:true})).toHaveValue('Keep this narration.');
  await expect(page.getByText(/charts, 1 extra or unsupported picture/)).toBeVisible();
  await expect(page.getByText(/Custom Mobile/)).toBeVisible();
  await expect(page.getByAltText('Imported slide')).toBeVisible();
  await page.getByLabel('Use one font').selectOption('Georgia');
  await button(page,'Save and apply brand').click();
  await expect(button(page,'Detach Harvest brand')).toBeVisible();
  await page.getByRole('combobox',{name:'Layout',exact:true}).selectOption('right');
  await button(page,'Use slide text').click();
  await expect(page.getByRole('textbox',{name:'Narration',exact:true})).toHaveValue('Page 1');
  await button(page,'Restore narration').click();
  await page.getByLabel('All slides',{exact:true}).uncheck();
  await expect(button(page,'Open 0 slides in Studio')).toBeDisabled();
  await page.getByLabel('Include slide 1',{exact:true}).check();
  await page.getByLabel('Include slide 51').check();
  await button(page,'Review slide 51').click();
  await expect(page.getByLabel('Heading',{exact:true})).toHaveValue('Page 51');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  await button(page,'Open 2 slides in Studio').click();
  await expect(page.locator('.ed-text')).toHaveCount(2);
  const project = await saved(page,'projects',page.url().split('/').at(-1));
  expect(project.scenes.map(scene=>scene.script)).toEqual(['Keep this narration.','Page 51']);
  expect(project.scenes[0].elements).toEqual(expect.arrayContaining([expect.objectContaining({type:'image'}),expect.objectContaining({type:'text',align:'right',text:'Page 1'})]));
  expect(project.scenes[0].background.color).toBe('#ffeecc');
  expect(await saved(page,'brandKits',project.brandKitId)).toMatchObject({colors:['#ffeecc','#111111','#229933'],fonts:{Title:{name:'Georgia'}}});
});
test('complex deck PDF fallback keeps reordered narration, rejects page mismatches and enforces size limit',async({page})=>{
  await page.goto('./#/slides');
  await page.getByLabel('Choose presentation').setInputFiles(presentation(81));
  await expect(page.getByText(/1 to 80 pages/)).toBeVisible();
  await page.getByLabel('Choose presentation').setInputFiles(presentation(2));
  await button(page,'Move slide later').click();
  await page.getByLabel('Use PDF artwork').setInputFiles(artwork(1));
  await expect(page.getByText(/all 2 pages in original order/)).toBeVisible();
  await page.getByLabel('Use PDF artwork').setInputFiles(artwork(2));
  await expect(page.getByText(/PDF artwork stays fixed/)).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Narration',exact:true})).toHaveValue('Keep this narration.');
  await button(page,'Open 2 slides in Studio').click();
  await expect(page.locator('.ed-text')).toHaveCount(2);
  const project = await saved(page,'projects',page.url().split('/').at(-1));
  expect(project.scenes.map(scene=>scene.script)).toEqual(['Page 2','Keep this narration.']);
  expect(project.scenes.map(scene=>scene.elements.map(e=>e.type))).toEqual([['image'],['image']]);
});

test('picture and layout edits survive undo, redo, reopening and project download',async ({page})=>{
  await page.goto('./#/slides');
  await button(page,'Try a two-slide example').click();
  await button(page,'Review slide 2').click();
  await page.getByLabel('Add picture').setInputFiles({name:'fruit.png',mimeType:'image/png',buffer:picture});
  await expect(page.getByAltText('Imported slide')).toBeVisible();
  await page.getByRole('combobox',{name:'Layout',exact:true}).selectOption('right');
  await button(page,'Undo').click();
  await expect(page.getByRole('combobox',{name:'Layout',exact:true})).toHaveValue('left');
  await button(page,'Redo').click();
  await page.getByLabel('Include slide 1',{exact:true}).uncheck();
  await button(page,'Save review').click();
  await expect(page.getByText('Saved a copy of the slides and narration in this browser.')).toBeVisible();
  await page.reload();
  await button(page,'Saved reviews').click();
  await button(page,'Open Morning light').click();
  await expect(page.getByRole('combobox',{name:'Layout',exact:true})).toHaveValue('right');
  await expect(page.getByAltText('Imported slide')).toBeVisible();
  await expect(button(page,'Open 1 slide in Studio')).toBeEnabled();
  const download = page.waitForEvent('download');
  await button(page,'Download Studio file').click();
  const file = JSON.parse(await readFile(await (await download).path(),'utf8'));
  expect(file.project.scenes).toHaveLength(1);
  expect(file.project.scenes[0]).toMatchObject({script:'Let the soil absorb each splash before adding more.'});
  expect(file.project.scenes[0].elements).toEqual(expect.arrayContaining([expect.objectContaining({text:'Water slowly',align:'right'})]));
  expect(file.assets[0].data.length).toBeGreaterThan(40);
});
