import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {button,expect,test} from './fixtures.mjs';
import {open,speech} from './recorded-project.mjs';

async function provision(page,mode){
  const face=mode==='long'||mode==='runner'||mode==='batch' ? (await readFile('node_modules/@fontsource-variable/albert-sans/files/albert-sans-latin-wght-normal.woff2')).toString('base64') : '';
  return page.evaluate(({mode,face})=>new Promise((resolve,reject)=>{
    const q=indexedDB.open('ov-studio');
    q.onerror=()=>reject(q.error);
    q.onsuccess=()=>{
      let result;
      const db=q.result,tx=db.transaction(['projects','assets','exports','brandKits'],'readwrite');
      tx.oncomplete=()=>{db.close();resolve(result);};
      tx.onerror=()=>reject(tx.error);
      const projects=tx.objectStore('projects'), assets=tx.objectStore('assets'),exports=tx.objectStore('exports');
      const req=projects.get(location.hash.split('/').pop());
      req.onsuccess=()=>{
        const project=req.result;
        const s=project.scenes[0];
        if(mode==='edit'){
          s.script='Different words for the next version.';
          project.updatedAt++;
          const all=exports.getAll();
          all.onsuccess=()=>{result=all.result.at(-1)?.id;};
        }else{
          project.captions={enabled:true,styleId:'marker',burnIn:true,y:.8,margin:.08};
          project.aiLabel=true;
          // A fixed nonmusical measurement tone on the second track separates mix from narration.
          const rate=16000, wav=new ArrayBuffer(44+rate*2),d=new DataView(wav);
          const ascii=(at,s)=>[...s].forEach((c,i)=>d.setUint8(at+i,c.charCodeAt(0)));
          ascii(0,'RIFF');ascii(8,'WAVEfmt ');ascii(36,'data');
          for(const [at,n] of [[4,wav.byteLength-8],[16,16],[24,rate],[28,rate*2],[40,wav.byteLength-44]])d.setUint32(at,n,true);
          for(const [at,n] of [[20,1],[22,1],[32,2],[34,16]])d.setUint16(at,n,true);
          for(let i=0;i<rate;i++)d.setInt16(44+i*2,Math.round(3700*Math.sin(2*Math.PI*1211*i/rate)),true);
          assets.put({id:'meter',kind:'audio',name:'Meter',blob:new Blob([wav],{type:'audio/wav'}),createdAt:Date.now()});
          project.music={assetId:mode==='missing'?'absent':'meter',volume:.8,name:'Meter'};
          s.elements.push({id:'signal',name:'Marker',type:'shape',shape:'rect',x:.1,y:.34,w:.12,h:.12,color:'#fa1f20',from:.38,to:.63});
        }
        if (face) {
          const file=new Blob([Uint8Array.from(atob(face),c=>c.charCodeAt(0))],{type:'font/woff2'});
          tx.objectStore('brandKits').put({id:'kit',name:'Test font',createdAt:0,colors:['#191919'],logoAssetId:null,
            fonts:{Title:{id:'runner-test',name:'Test face',file}}});
          project.brandKitId='kit';
          s.elements.push({id:'words-layer',type:'text',text:'Field notes',font:'Title',name:'Title',size:45,
            weight:600,align:'center',x:.69,y:.33,w:.25,h:.18,from:0,to:1,color:'#f1f5fb'});
        }
        if (mode==='long'||mode==='batch') {
          project.scenes=Array.from({length:mode==='long'?12:2},(_,i)=>({...structuredClone(s),id:'scene-'+i}));
        }
        projects.put(project);
      };
    };
  }),{mode,face});
}

async function download(page,target){
  const event=page.waitForEvent('download');
  await target.click();
  const file=await event;
  return {name:file.suggestedFilename(),bytes:await readFile(await file.path())};
}
async function screen(page,step,width){
  if(process.env.RECORD_WORKSPACE!=='yes')return;
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:'docs/screens/studio-export-'+step+'-'+width+'.jpg',type:'jpeg',quality:87,animations:'disabled'});
}

async function inspect(page,file,offset=0){
  return page.evaluate(async({data,type,offset})=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const audio=new AudioContext();
    const decoded=await audio.decodeAudioData(bytes.buffer.slice(0));
    await audio.close();
    const track=decoded.getChannelData(0),rate=decoded.sampleRate;
    const samples=track.slice(Math.floor((offset+.4)*rate),Math.floor((offset+4.8)*rate));
    let sin=0,cos=0,power=0;
    samples.forEach((n,i)=>{
      const phase=i*2*Math.PI*1211/rate;
      sin+=n*Math.sin(phase);cos+=n*Math.cos(phase);power+=n*n;
    });
    const meter=2*Math.hypot(sin,cos)/samples.length;
    const voice=Math.sqrt(Math.max(0,power/samples.length-meter*meter/2));
    const video=document.createElement('video');
    const url=URL.createObjectURL(new Blob([bytes],{type}));
    const ready=new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(Error('Video decode failed'));});
    video.muted=true;video.src=url;await ready;
    const canvas=document.createElement('canvas');
    const width=canvas.width=video.videoWidth,height=canvas.height=video.videoHeight;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const frames=[];
    const count=(x,y,w,h,is)=>{
      const pixels=ctx.getImageData(x,y,w,h).data;
      let matches=0;
      for(let i=0;i<pixels.length;i+=4)if(is(pixels[i],pixels[i+1],pixels[i+2]))matches++;
      return matches;
    };
    for(const t of [.4,2.74,4.68]){
      await new Promise(resolve=>{video.onseeked=resolve;video.currentTime=t+offset;});
      ctx.drawImage(video,0,0);
      const label=count(0,0,200,80,(r,g,b)=>r>174&&g>174&&b>174);
      const caption=count(0,.67*height,width,.3*height,(r,g,b)=>r>227&&g>205&&b>145&&b<230);
      const red=count(.14*width,.38*height,20,20,(r,g,b)=>r>204&&g<80&&b<80)>300;
      frames.push({label,caption,red});
    }
    URL.revokeObjectURL(url);
    return {width,height,meter,voice,duration:decoded.duration,frames};
  },{offset,data:file.bytes.toString('base64'),type:file.name.endsWith('.mp4')?'video/mp4':'video/webm'});
}

const cases=[
  [1440,'Landscape 16:9',1280,720,'WebM'],
  [390,'Portrait 9:16',720,1280,'MP4'],
  [1440,'Square 1:1',960,960,'MP4'],
];

for(const [width,shape,w,h,requested] of cases)test('decode a saved '+shape+' export with synchronized layers and stable captions',async({page})=>{
  test.setTimeout(95000);
  await open(page,width);
  await provision(page,'mix');
  await page.reload();
  await button(page,shape).click();
  await button(page,/Save now/).click();
  await expect(button(page,'Saved in this browser. Save now')).toBeVisible();
  const dialog=page.getByRole('dialog');
  await button(page,'Generate').click();
  await button(dialog,'Generate 1 scene').click();
  await expect(button(dialog,'Export video')).toBeVisible();
  await expect(dialog.getByText(w+' × '+h+' px')).toBeVisible();
  const available=await dialog.getByRole('group',{name:'Video file type'}).count();
  let ext=requested.toLowerCase();
  if(available)await button(dialog,requested).click();
  else ext=await dialog.getByText('WebM',{exact:true}).count()?'webm':'mp4';
  if(shape!=='Square 1:1')await screen(page,'format',width);
  await button(dialog,'Export video').click();
  await expect(button(dialog,'Download')).toBeVisible({timeout:30000});
  const file=await download(page,button(dialog,'Download'));
  expect(file.name.endsWith('.'+ext)).toBe(true);
  const result=await inspect(page,file);
  expect([result.width,result.height]).toEqual([w,h]);
  expect(Math.abs(result.duration-speech.duration)).toBeLessThan(.4);
  expect(result.voice).toBeGreaterThan(.012);
  expect(result.meter).toBeGreaterThan(.012);
  expect(result.frames.map(f=>f.red)).toEqual([false,true,false]);
  for(const f of result.frames){
    expect(f.label).toBeGreaterThan(90);
    expect(f.caption).toBeGreaterThan(300);
  }
  await button(dialog,'Close').click();
  const exportID=await provision(page,'edit');
  expect(exportID).toBeTruthy();
  await page.goto('./#/watch/'+exportID);
  await page.reload();
  const player=page.locator('.wa-player video');
  await expect(player).toHaveJSProperty('videoWidth',w);
  await expect.poll(()=>player.evaluate(v=>v.clientWidth/v.clientHeight)).toBeCloseTo(w/h,2);
  await button(page,'Captions in the video').click();
  await expect.poll(()=>player.evaluate(v=>v.textTracks[0]?.cues?.[0]?.text)).toContain('This is our English voice.');
  if(shape!=='Square 1:1')await screen(page,'watch',width);
  const srt=await download(page,button(page,'Captions'));
  expect(srt.bytes.toString()).toContain('This is our English voice.');
  expect(srt.bytes.toString()).not.toContain('Different words');
  await button(page,/More for /).click();
  const vtt=await download(page,page.getByText('Download WebVTT',{exact:true}));
  expect(vtt.bytes.toString()).toContain('WEBVTT');
  expect(vtt.bytes.toString()).toContain('00:00:05.485');
  const second=await download(page,button(page,'Download'));
  expect(second.bytes.equals(file.bytes)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
});

test('missing mix audio stops export with recovery guidance',async({page})=>{
  await open(page,1440);
  await provision(page,'missing');
  await page.reload();
  await button(page,'Generate').click();
  const dialog=page.getByRole('dialog');
  await button(dialog,'Generate 1 scene').click();
  await button(dialog,'Export video').click();
  await expect(dialog.getByRole('alert')).toContainText(/missing or damaged.*Choose another track/);
  await expect(button(dialog,'Download')).toHaveCount(0);
});

const run=promisify(execFile);
for (const width of [1440,390]) test('local render runner matches Studio at '+width,async({page},testInfo)=>{
  const long=process.env.RECORD_LONG==='yes' && width===1440;
  test.setTimeout(long?270000:240000);
  await open(page,width);
  await provision(page,long?'long':'runner');
  await page.reload();
  const count=long?12:1;
  const dialog=page.getByRole('dialog');
  await button(page,'Generate').click();
  await button(dialog,'Generate '+count+' scene'+(long?'s':'')).click();
  await expect(button(dialog,'Export video')).toBeVisible({timeout:23000});
  const ext=width===1440?'webm':'mp4';
  if (await dialog.getByRole('group',{name:'Video file type'}).count())
    await button(dialog,ext==='webm'?'WebM':'MP4').click();
  await dialog.locator('summary').filter({hasText:'local runner'}).click();
  await button(dialog,'Save render file').scrollIntoViewIfNeeded();
  if(process.env.RECORD_RUNNER==='yes')await page.screenshot({path:'docs/screens/studio-runner-'+width+'.jpg',quality:90,animations:'disabled'});
  const promise=page.waitForEvent('download',{timeout:13000});
  await button(dialog,'Save render file').click();
  const saved=await promise;
  const input=testInfo.outputPath('video.render.json'),output=testInfo.outputPath('film.'+ext);
  await saved.saveAs(input);
  const data=await readFile(input,'utf8');
  expect(data).not.toMatch(/"token"|"apiKey"|"password"|"attestationNote"/i);
  const job=JSON.parse(data);
  expect(job.render.plan.format).toBe(ext);
  expect(job.render.plan.sceneStarts).toHaveLength(count);
  expect(job.render.plan.backgroundAudio).toBe(true);
  expect(job.render.plan.backgroundVolume).toBe(.8);
  expect(job.render.plan.layers).toHaveLength(count*2);
  expect(job.render.plan.layers[0].start).toBeCloseTo(speech.duration*.38,3);
  expect(job.render.plan.layers.at(-1).end).toBeCloseTo(speech.duration*count,3);
  expect(job.render.permissions.map(record=>record.kind).sort()).toEqual(['avatar','recording']);
  const command=(...args)=>run(process.execPath,['scripts/render-studio.mjs',...args],{timeout:long?130000:90000});
  await expect(command(input,testInfo.outputPath('bad.avi'))).rejects.toThrow(/Choose an MP4 or WebM/);
  const other=testInfo.outputPath('unconfirmed.render.json');
  await writeFile(other,JSON.stringify({...job,render:{...job.render,permissions:[]}}));
  await expect(command(other,'--plan')).rejects.toThrow(/permission record is missing/);
  const changed=testInfo.outputPath('mismatched.render.json');
  const metrics=job.render.plan.metrics.map(f=>({...f,width:f.width+1}));
  await writeFile(changed,JSON.stringify({...job,render:{...job.render,plan:{...job.render.plan,metrics}}}));
  await expect(command(changed,'--plan')).rejects.toThrow(/scene timing or fonts differ/);
  const plan=JSON.parse((await command(input,'--plan')).stdout);
  expect(plan).toEqual(job.render.plan);
  expect(plan.metrics[0].width).toBeGreaterThan(10);
  expect(plan.metrics.some(entry=>entry.family.includes('OHGrunnertest'))).toBe(true);
  const printed=await command(input,output);
  expect(JSON.parse(printed.stdout)).toEqual(plan);
  await expect(command(input,output)).rejects.toThrow(/already exists/);
  const fromRunner={name:output,bytes:await readFile(output)};
  const runner=await inspect(page,fromRunner);
  await button(dialog,'Export video').click();
  await expect(button(dialog,'Download')).toBeVisible({timeout:long?110000:27000});
  const local=await download(page,button(dialog,'Download'));
  const browser=await inspect(page,local);
  const tail=long ? [await inspect(page,fromRunner,plan.sceneStarts.at(-1)),await inspect(page,local,plan.sceneStarts.at(-1))]:[];
  for (const result of [runner,browser,...tail]){
    expect([result.width,result.height]).toEqual([1280,720]);
    expect(Math.abs(result.duration-plan.duration)).toBeLessThan(.45);
    expect(result.voice).toBeGreaterThan(.012);
    expect(result.meter).toBeGreaterThan(.012);
    expect(result.frames.map(f=>f.red)).toEqual([false,true,false]);
    for(const f of result.frames){
      expect(f.label).toBeGreaterThan(90);
      expect(f.caption).toBeGreaterThan(300);
    }
  }
  expect(Math.abs(runner.duration-browser.duration)).toBeLessThan(.4);
  if(long)await writeFile('docs/local-runs/runner.json',JSON.stringify({plan,runner,browser,tail},null,2)+'\n');
});

test('unattended local batch reports partial success and resumes two-scene jobs',async({page},testInfo)=>{
  test.setTimeout(115000);
  await open(page,1440);
  await provision(page,'batch');
  await page.reload();
  const dialog=page.getByRole('dialog');
  await button(page,'Generate').click();
  await button(dialog,'Generate 2 scenes').click();
  await expect(button(dialog,'Export video')).toBeVisible({timeout:23000});
  const source=testInfo.outputPath('inputs'),target=testInfo.outputPath('outputs');
  await mkdir(source);
  await dialog.locator('summary').filter({hasText:'local runner'}).click();
  const types=dialog.getByRole('group',{name:'Video file type'});
  if(await types.count())await button(dialog,'WebM').click();
  const input=await download(page,button(dialog,'Save render file'));
  expect(JSON.parse(input.bytes).render.plan.sceneStarts.length).toBe(2);
  await writeFile(source+'/1.render.json','broken');
  await writeFile(source+'/2.render.json',input.bytes);
  const command=(...args)=>run(process.execPath,['scripts/render-batch.mjs',...args],{timeout:50000});
  const status=async()=>JSON.parse((await command('--status',target)).stdout);
  const first=command(source,target).catch(e=>e);
  await expect.poll(async()=>status().then(s=>s.active&&s.jobs[1].state).catch(()=>false),{timeout:10000}).toBe('running');
  await expect(command(source,target)).rejects.toThrow('Another batch is using');
  expect((await first).code).toBe(2);
  const partial=await status();
  expect(partial.active).toBe(false);
  expect(partial.jobs.map(j=>j.state)).toEqual(['failed','done']);
  expect(partial.saved).toBe(1);
  const original=await readFile(target+'/'+partial.jobs[1].output);
  await writeFile(source+'/1.render.json',input.bytes);
  const finished=JSON.parse((await command(source,target)).stdout);
  expect(finished.jobs[1]).toEqual(partial.jobs[1]);
  expect(finished.jobs.map(j=>j.state)).toEqual(['done','done']);
  expect(finished.saved).toBe(2);
  expect(original.equals(await readFile(target+'/'+finished.jobs[1].output))).toBe(true);
  const last=[];
  for(const job of finished.jobs){
    expect(job.scenes).toBe(2);
    expect(job.progress).toBe(100);
    const result=await inspect(page,{name:job.output,bytes:await readFile(target+'/'+job.output)},speech.duration);
    last.push(result);
    expect(result.frames.map(f=>f.red)).toEqual([false,true,false]);
    expect(result.voice).toBeGreaterThan(.012);
    expect(Math.abs(result.duration-2*speech.duration)).toBeLessThan(.45);
  }
  if(process.env.RECORD_RUNNER_BATCH==='yes')
    await writeFile('docs/local-runs/runner-batch.json',JSON.stringify({partial,finished,last},null,2)+'\n');
});
