import type {Aspect, Progress, Stage} from '@openheygen/contracts';
import {STILL_PHOTO_ID} from '@openheygen/providers';
import type {AppServices} from '../../../services.tsx';
import type {Client,Job} from './client.ts';
import type {DubCue} from '../../translate/dubbing.ts';
import {draftProject} from '../../common/projects.ts';
import {confirmNewCharge, approveImage} from '../../common/sources.tsx';

type Voice = {model:string; voiceId:string; speed:number};
type Operation =
  | {kind:'agent';model:string;instruction:string;previous?:string;targetSeconds?:number}
  | {kind:'composition';title:string;aspect:Aspect;html:string;script?:string}
  | {kind:'voices';model:string}
  | (Voice & {kind:'speech';text:string;language?:string})
  | {kind:'translate';model:string;texts:string[];sourceLanguage?:string;targetLanguage:string}
  | (Voice & {kind:'dub';assetId:string;captions:boolean;cues:DubCue[]})
  | {kind:'clip';assetId:string;start:number;end:number;aspect:Aspect}
  | {kind:'talking-photo';model:string;photoId:string;audioId:string;resolution:'480p'|'720p';motionPrompt?:string}
  | {kind:'image';model:string;aspect:Aspect;prompt:string};
export type Review = Job & {request:Operation;requester:string};
const stages:Partial<Record<Operation['kind'],Stage>> = {
  agent:'script',voices:'voice',speech:'voice',translate:'translate',dub:'voice',image:'image','talking-photo':'talking-photo',
};
export function modelChoices(app: AppServices) {
  return app.providers.flatMap(({manifest:{id,name,location,stages},voice,talkingPhoto}) => stages
    .filter(stage => stage !== 'talking-photo' || (talkingPhoto && id!==STILL_PHOTO_ID))
    .map(stage => ({
      id,name,stage,location,selected:app.bound(stage)?.adapter.manifest.id === id,
      ...(stage==='voice' && voice && {maxChars:voice.maxChars,speed:voice.speed}),
      ...(stage==='talking-photo' && {resolutions:talkingPhoto?.resolutions}),
    })));
}
export function describe(app:AppServices, op:Operation) {
  const stage=stages[op.kind];
  const source=stage && app.bound(stage);
  if (!stage) return {note:op.kind==='clip'?'Trim on this device.':'Save an editable copy to Projects and return its project file.',ready:true};
  if (!source || !('model' in op) || source.adapter.manifest.id!==op.model || op.model===STILL_PHOTO_ID)
    return {note:'Select the exact source requested before approving this job.',ready:false,stage};
  const {adapter}=source;
  const {name,location,dataSent}=adapter.manifest;
  if(op.kind==='speech'||op.kind==='dub'){
    const voice=adapter.voice;
    if(!voice || voice.lab?.isRevoked?.(op.voiceId))
      return {note:'This voice is unavailable. Request a current voice from the list.',ready:false,stage};
    if(voice.speed && (op.speed<voice.speed.min || op.speed>voice.speed.max))
      return {note:'Ask for a speaking speed between '+voice.speed.min+' and '+voice.speed.max+'.',ready:false};
  }
  if(op.kind==='talking-photo' && op.motionPrompt && adapter.talkingPhoto?.usesMotion?.(source.credentials)===false)
    return {note:'This source ignores motion directions. Remove them from the request or select another animation model.',ready:false,stage};
  const estimates=[];
  if (op.kind==='image' && adapter.image) estimates.push(adapter.image.estimate());
  if (op.kind==='speech' && adapter.voice) estimates.push(adapter.voice.estimate(op,source.credentials));
  if (op.kind==='dub' && adapter.voice) for (const cue of op.cues)
    estimates.push(adapter.voice.estimate({text:cue.text,voiceId:op.voiceId,speed:op.speed},source.credentials));
  const cost=estimates.length && estimates.every(e=>e.usd!==null)
    ? 'Estimated charge $'+estimates.reduce((n,e)=>n+(e.usd??0),0).toFixed(4)+'.'
    : location==='remote'?'This may charge your account. The price is unknown.':'';
  const detail=op.kind==='talking-photo'?'Review both uploads in Files. Confirm permission and cost after the recording is measured.':
    op.kind==='agent' && op.previous?'The previous storyboard will also go to this source.':'';
  return {note:[name,dataSent,cost,detail].filter(Boolean).join(' '),ready:true,stage,source};
}
const asJson = (value:unknown) => new Blob([JSON.stringify(value)],{type:'application/json'});

async function execute(app:AppServices, api:Client, job:Review,signal:AbortSignal,report:(progress:Progress)=>void) {
  const op=job.request;
  const tick=(fraction:number)=>report({phase:'running',fraction});
  const plan=describe(app,op);
  if(!plan.ready)throw Error(plan.note);
  if(op.kind==='composition') {
    const {parseComposition}=await import('../../../editor/composition.ts');
    const {exportProject}=await import('../project-file.ts');
    const project=draftProject({title:op.title,aspect:op.aspect,scripts:[op.script??'']});
    const scene=project.scenes[0]!,compositionId=crypto.randomUUID();
    scene.elements=parseComposition(op.html).map(p=>({...p,id:crypto.randomUUID(),compositionId}));
    scene.compositions=[{id:compositionId,name:op.title,html:op.html}];
    const backup=await exportProject(app.store,project);
    signal.throwIfAborted();
    await app.store.projects.put(project);
    return backup;
  }
  if(op.kind==='clip' || op.kind==='dub'){
    const [{inspect},{convert}]=await Promise.all([import('../../../modules/common/files.tsx'),import('../../../modules/common/convert.ts')]);
    const media=await inspect(await api.file('assets/'+op.assetId+'/file',signal),'Approved video');
    signal.throwIfAborted();
    if(op.kind==='clip'){
      const {FRAME_SIZE}=await import('@openheygen/contracts');
      return convert(media,{...FRAME_SIZE[op.aspect],start:op.start,end:op.end},signal,tick);
    }
    if(media.seconds>600 || op.cues.some(c=>c.end>media.seconds+.001))throw Error('Use cues inside a video of ten minutes or less.');
    const source=plan.source;
    const stage=source?.adapter.voice;
    if(!source||!stage)throw Error('Choose a voice source before dubbing.');
    const ctx={signal,credentials:source.credentials,onProgress:({phase,note}:Progress)=>report({phase,note})};
    await source.adapter.prepare?.(ctx);
    if(op.cues.some(c=>c.text.length>stage.maxChars))throw Error('Shorten long lines for this voice source.');
    const [{mixDub},{dub}]=await Promise.all([import('../../translate/dubbing.ts'),import('../../translate/timed.ts')]);
    const clips=[];
    for(const cue of op.cues){
      signal.throwIfAborted();
      if(stage.lab?.isRevoked?.(op.voiceId))throw Error('Permission to use this voice was withdrawn.');
      const result=await stage.speak({text:cue.text,voiceId:op.voiceId,speed:op.speed},ctx);
      clips.push(result.audio);
      tick(.5*clips.length/op.cues.length);
    }
    return dub(media,op.cues,await mixDub(media.seconds,op.cues,clips,signal),signal,tick,op.captions);
  }
  if(!plan.source)throw Error('Select the requested source first.');
  const {adapter,credentials}=plan.source;
  const ctx={credentials,signal,onProgress:report};
  await adapter.prepare?.(ctx);
  signal.throwIfAborted();
  if(op.kind==='talking-photo' && adapter.talkingPhoto){
    const stage=adapter.talkingPhoto;
    const [{inspect,images},{decodeAudio}]=await Promise.all([
      import('../../../modules/common/files.tsx'),import('@openheygen/studio-core'),
    ]);
    const photo=await api.file('assets/'+op.photoId+'/file',signal);
    await inspect(photo,'Approved portrait',images);
    const audio=await api.file('assets/'+op.audioId+'/file',signal);
    const {durationSec}=await decodeAudio(audio).catch(()=>{throw Error('Choose a readable voice recording, such as WAV or MP3.');});
    if(!Number.isFinite(durationSec)||durationSec<=0||durationSec<stage.minSeconds||durationSec>stage.maxSeconds)
      throw Error('Choose a recording between '+stage.minSeconds+' and '+stage.maxSeconds+' seconds for this source.');
    const {resolution,motionPrompt}=op;
    if(!stage.resolutions.includes(resolution))throw Error('Choose a supported resolution for this source.');
    const {usd,note}=stage.estimate({durationSec,resolution});
    const price=usd===null?'The charge is unknown.':'Estimated charge $'+usd.toFixed(4)+'.';
    signal.throwIfAborted();
    if(!confirm('I have permission to animate this portrait with this recording and share the result with the requesting app.\n\n'
      +adapter.manifest.name+' · '+durationSec.toFixed(1)+' seconds · '+resolution+'\n'+price+' '+note+'\n'+adapter.manifest.dataSent))
      throw Error('Permission was not confirmed. No animation was requested.');
    // The owner may have taken time to decide. Recheck immediately before sending any media.
    const state=await api.json<Job>('review/'+job.id,'PATCH',{},signal);
    if(state.status!=='running')throw Error('The request is no longer active.');
    signal.throwIfAborted();
    return (await stage.animate({photo,audio,durationSec,resolution,motionPrompt},ctx)).video;
  }
  if(op.kind==='agent' && adapter.script){
    const prior=op.previous ? await api.json<{scenes:string[]}>('jobs/'+op.previous+'/result','GET',undefined,signal):undefined;
    const instruction=prior?'Revise this storyboard:\n'+prior.scenes.join('\n\n')+'\n\nRequested changes:\n'+op.instruction:op.instruction;
    const {scenes}=await adapter.script.write({instruction,targetSeconds:op.targetSeconds},ctx);
    if(!scenes.length || scenes.length>1000 || scenes.some(s=>!s.trim()||s.length>200000))throw Error('The writer produced unusable scenes. Try a shorter, clearer brief.');
    signal.throwIfAborted();
    const project=draftProject({title:op.instruction.slice(0,80),scripts:scenes});
    await app.store.projects.put(project);
    return asJson({scenes,projectId:project.id});
  }
  if(op.kind==='voices' && adapter.voice){
    const voices=await adapter.voice.listVoices(ctx);
    return asJson({voices:voices.map(({id,name,language,gender})=>({id,name,language,gender}))});
  }
  if(op.kind==='speech' && adapter.voice) {
    if(op.text.length>adapter.voice.maxChars)throw Error('Shorten the script to fit this voice source.');
    const {text,language,voiceId,speed}=op;
    return (await adapter.voice.speak({text,language,voiceId,speed},ctx)).audio;
  }
  if(op.kind==='translate' && adapter.translate){
    const {texts,sourceLanguage,targetLanguage}=op;
    const output=await adapter.translate.translate({texts,sourceLanguage,targetLanguage},ctx);
    if(output.texts.length!==op.texts.length || output.texts.some(s=>!s.trim()))throw Error('The translation was incomplete. Try a shorter request.');
    return asJson({texts:output.texts});
  }
  if(op.kind==='image' && adapter.image) {
    const approved=approveImage(plan.source);
    if (!approved) throw Error('Permission was declined. No picture was requested.');
    return (await adapter.image.create({prompt:op.prompt,aspect:op.aspect,approved,confirmNewCharge},ctx)).image;
  }
  throw Error('That operation is unavailable for this source. Check AI Sources.');
}

/** Only the tab holding the claim may run the request. Never resend on a connection failure. */
export async function approve(app:AppServices,api:Client,job:Review,signal:AbortSignal,report:(progress:Progress)=>void) {
  const path='review/'+job.id;
  await api.json(path+'/claim','POST',undefined,signal);
  const watcher=new AbortController();
  const combined=AbortSignal.any([signal,watcher.signal]);
  let checking=false, fraction:number|undefined;
  const timer=setInterval(async()=>{
    if(checking)return;
    checking=true;
    try {
      // A pending provider may go quiet for minutes. Keep the claim alive without inventing progress.
      const state=await api.json<Job>(path,'PATCH',{fraction},combined);
      if(state.status!=='running')watcher.abort();
    }catch{watcher.abort();}
    finally{checking=false;}
  },1000);
  try{
    const result=await execute(app,api,job,combined,p=>{
      report(p);
      if(p.fraction!==undefined)fraction=p.fraction;
    });
    combined.throwIfAborted();
    clearInterval(timer);
    report({phase:'uploading',note:'Saving the result'});
    await api.json(path+'/result','PUT',result,signal);
  }catch(error){
    if(signal.aborted)await api.json('jobs/'+job.id,'DELETE').catch(()=>{});
    else await api.json(path,'PATCH',{failed:true}).catch(()=>{});
    if(watcher.signal.aborted)throw Error('The request was cancelled or Studio lost contact. Check the job and any charge before trying again.');
    throw error;
  }finally{clearInterval(timer);}
}
