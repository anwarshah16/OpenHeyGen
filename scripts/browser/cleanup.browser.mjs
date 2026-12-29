import { button, createVideo, expect, test } from './fixtures.mjs';

// Two deterministic sound bursts with a one-second pause.
function source() {
  const rate = 16000, size = rate * 3 * 2;
  const buf = Buffer.alloc(44 + size);
  buf.write('RIFF'); buf.writeUInt32LE(36+size,4); buf.write('WAVEfmt ',8); buf.writeUInt32LE(16,16);
  buf.writeUInt16LE(1,20); buf.writeUInt16LE(1,22); buf.writeUInt32LE(rate,24); buf.writeUInt32LE(rate*2,28);
  buf.writeUInt16LE(2,32); buf.writeUInt16LE(16,34); buf.write('data',36); buf.writeUInt32LE(size,40);
  for (let i=0;i<rate*3;i++) if (i<rate || i>=rate*2) buf.writeInt16LE(7000*Math.sin(i*.075)*(1+Math.cos(i*.002)),44+i*2);
  return {name:'Voice.wav',mimeType:'audio/wav',buffer:buf};
}
async function run(page) {
  await expect(page.getByText(/After cleanup/)).toContainText('2.20s');
  await button(page,'Clean speech').click();
  await expect(page.getByLabel('Cleaned audio')).toBeVisible();
}
test('phone speech cleanup finds pauses, imports timed fillers and exports real filtered WAV',async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('./#/apps/ai-speech-cleanup');
  await page.getByLabel('Audio or video').setInputFiles(source());
  await expect(page.getByRole('checkbox',{name:'Pause',exact:true})).toBeChecked();
  await expect(page.getByRole('checkbox',{name:'Pause',exact:true})).toHaveCSS('width','16px');
  await button(page,'Keep all').click();
  await expect(page.getByText(/After cleanup/)).toContainText('3.00s');
  await button(page,'Select all').click();
  await page.locator('summary').filter({hasText:'Find filler words'}).click();
  await page.getByLabel('Timed subtitles').setInputFiles({name:'words.srt',mimeType:'application/x-subrip',buffer:Buffer.from('1\n00:00:00,100 --> 00:00:00,300\nUm.\n')});
  await expect(page.getByText(/After cleanup/)).toContainText('2.00s');
  await page.getByRole('checkbox',{name:/Filler/}).uncheck();
  await run(page);
  const wav=await page.getByLabel('Cleaned audio').evaluate(async audio=>{
    const data=await (await fetch(audio.src)).arrayBuffer();
    const values=new Int16Array(data,44);
    return [new DataView(data).getUint32(24,true), values.length, values.some(v=>Math.abs(v)>200)];
  });
  expect(wav).toEqual([48000,105600,true]);
  await button(page,'Save to Media').click();
  await expect(button(page,'Saved to Media')).toBeDisabled();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.getByLabel('End (s)').fill('0.45');
  await button(page,'Add cut').click();
  await expect(page.getByLabel('Cleaned audio')).toHaveCount(0);
  await expect(page.getByText(/After cleanup/)).toContainText('1.75s');
});
test('Studio can apply an enhanced recording, undo it, and retain the permission and original',async({page})=>{
  await page.goto('./');
  await createVideo(page,'A short introduction.');
  const scene = page.getByRole('listitem',{name:'Scene 1',exact:true});
  await scene.getByLabel('Upload audio').setInputFiles(source());
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio',{name:/AI-generated/}).check();
  await dialog.getByRole('checkbox').check();
  await button(dialog,'Use this recording').click();
  await button(scene,'Clean up recording').click();
  await run(page);
  await button(dialog,'Use cleaned recording').click();
  await expect(scene).toContainText('Voice cleaned.wav');
  await expect(button(scene,'Confirm whose voice this is')).toHaveCount(0);
  await button(page,'Undo').click();
  await expect(scene).toContainText('Voice.wav');
  await button(page,'Redo').click();
  await button(page,/Save now/).click();
  await expect(button(page,'Saved in this browser. Save now')).toBeVisible();
  await page.reload();
  await expect(scene).toContainText('Voice cleaned.wav');
});
test('a real browser-created video keeps its audio and cuts the pause on export',async({page})=>{
  test.setTimeout(60000);
  await page.goto('./#/tool/audio-to-video-converter');
  await page.getByLabel('Voice recording').setInputFiles(source());
  await page.getByRole('radio',{name:/AI-generated/}).check();
  await page.getByRole('checkbox',{name:/I confirm/}).check();
  await button(page,'Export WebM').click();
  const input = page.locator('.mg-result video');
  const data = await input.evaluate(async el=>Array.from(new Uint8Array(await (await fetch(el.src)).arrayBuffer())));
  await page.goto('./#/apps/ai-speech-cleanup');
  await page.getByLabel('Audio or video').setInputFiles({name:'scene.webm',mimeType:'video/webm',buffer:Buffer.from(data)});
  await expect(page.getByRole('checkbox',{name:'Pause',exact:true})).toBeChecked();
  await button(page,'Clean speech').click();
  await button(page,'Export WebM').click();
  const output=page.locator('.sc-editor .mg-result video');
  await expect(output).toBeVisible({timeout:20000});
  await expect.poll(()=>output.evaluate(el=>el.readyState)).toBeGreaterThanOrEqual(2);
  const [seconds,audio,w,h]=await output.evaluate(async el=>{
    const buffer=await new OfflineAudioContext(1,1,48000).decodeAudioData(await (await fetch(el.src)).arrayBuffer());
    return [el.duration,buffer.duration,el.videoWidth,el.videoHeight];
  });
  expect(seconds).toBeGreaterThan(2.1);
  expect(seconds).toBeLessThan(2.31);
  expect(Math.abs(seconds-audio)).toBeLessThan(.06);
  expect([w,h]).toEqual([1280,720]);
});

test('two real Kokoro takes can be auditioned, trimmed at the subtitle boundary and restored', async ({page})=>{
  const {readFileSync} = await import('node:fs');
  const take = readFileSync('docs/local-runs/speech.wav');
  const joined = Buffer.concat([take, take.subarray(44)]);
  joined.writeUInt32LE(joined.length-8,4);
  joined.writeUInt32LE(joined.length-44,40);
  await page.goto('./#/apps/ai-speech-cleanup');
  await page.getByLabel('Audio or video').setInputFiles({name:'Takes.wav',mimeType:'audio/wav',buffer:joined});
  await page.getByLabel('Shorten long pauses').uncheck();
  await page.locator('summary').filter({hasText:'Find filler words'}).click();
  const phrase = JSON.parse(readFileSync('docs/local-runs/speech.json','utf8')).text;
  await page.getByLabel('Timed subtitles').setInputFiles({name:'takes.srt',mimeType:'application/x-subrip',
    buffer:Buffer.from(`1\n00:00:00,000 --> 00:00:05,485\n${phrase}\n\n2\n00:00:05,485 --> 00:00:10,970\n${phrase}\n`)});
  const earlier = page.getByRole('checkbox',{name:/Earlier take/});
  await expect(earlier).not.toBeChecked();
  await earlier.check();
  await button(page,'Clean speech').click();
  const result = page.getByLabel('Cleaned audio');
  await expect(result).toBeVisible();
  const duration = await result.evaluate(async el=>{
    const bytes=await (await fetch(el.src)).arrayBuffer();
    const audio=await new OfflineAudioContext(1,1,48000).decodeAudioData(bytes);
    return audio.getChannelData(0).some(s=>Math.abs(s)>.05) ? audio.duration : 0;
  });
  expect(duration).toBeCloseTo(5.485,3);
  await earlier.uncheck();
  await expect(result).toHaveCount(0);
  await expect(page.getByText(/After cleanup/)).toContainText('10.97s');
});

test('save and reopen a cleanup draft with its source and selected cuts', async ({page})=>{
  await page.goto('./#/apps/ai-speech-cleanup');
  await page.getByLabel('Audio or video').setInputFiles(source());
  const pause=page.getByRole('checkbox',{name:'Pause',exact:true});
  await pause.uncheck();
  await button(page,'Undo').click();
  await expect(pause).toBeChecked();
  await button(page,'Redo').click();
  await expect(pause).not.toBeChecked();
  await button(page,'Save draft').click();
  await expect(page.getByText('Draft saved in this browser.')).toBeVisible();
  await page.reload();
  await button(page,'Open saved draft').click();
  await expect(pause).not.toBeChecked();
  await expect(page.getByText(/After cleanup/)).toContainText('3.00s');
  await pause.check();
  await run(page);
});
