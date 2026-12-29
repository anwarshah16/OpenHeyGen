import { addWebmDuration } from '@openheygen/studio-core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTask } from '../pages/common/use-task.ts';

type Kind = 'microphone' | 'screen';
export interface Captured {blob:Blob; seconds:number; microphone:boolean}

function captureError(kind: Kind, error:unknown) {
  const name = error instanceof DOMException ? error.name : '';
  const mic = kind === 'microphone';
  if (name === 'NotAllowedError' || name === 'AbortError') return new Error(mic
    ? 'The microphone is blocked. Allow it in your browser settings for this site, then try again.'
    : 'Screen sharing was cancelled or blocked. Choose a tab or window to share, or import a video.');
  if (name === 'NotFoundError') return new Error(mic ? 'No microphone was found. Connect one, then try again.' : 'No screen is available to share.');
  if (name === 'NotReadableError') return new Error(mic
    ? 'Another app is using the microphone. Close it, then try again.'
    : 'Check that your browser can record the screen in system settings, then try again.');
  return error;
}

const second = (signal:AbortSignal) => new Promise<void>((resolve,reject)=>{
  const stop=()=>{clearTimeout(timer);reject(signal.reason);};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},1000);
  signal.addEventListener('abort',stop,{once:true});
});

/** One recorder per request. A track granted after cancellation is released before it can start. */
export function useCapture(kind:Kind) {
  const {run,cancel,busy,error,fail} = useTask();
  const current = useRef<MediaRecorder | undefined>(undefined);
  const [since,startClock] = useState<number>();
  const [seconds,show] = useState(0);
  const [paused,mark] = useState(false);
  const [count,setCount] = useState(0);
  const pause = useRef<{ at?:number; skipped:number }>({skipped:0});
  const elapsed = (start:number) => ((pause.current.at ?? performance.now()) - start - pause.current.skipped) / 1000;
  const toggle = () => {
    const capture=current.current;
    if(capture?.state==='recording') {
      capture.pause(); pause.current.at=performance.now(); mark(true);
    } else if(capture?.state==='paused') {
      capture.resume();
      pause.current.skipped+=performance.now()-(pause.current.at ?? performance.now());
      pause.current.at=undefined; mark(false);
    }
  };
  const discard = useCallback(()=>{cancel();startClock(undefined);show(0);setCount(0);},[cancel]);
  const finish = useCallback(()=>{
    const capture=current.current;
    if(capture && capture.state!=='inactive') capture.stop();
  },[]);
  useEffect(()=>{
    if(!busy)return;
    const hide=()=>{ discard(); fail('Recording cancelled because Studio was hidden. Return to this tab and try again.'); };
    const watch=()=>{ if(document.hidden) hide(); };
    document.addEventListener('visibilitychange',watch);
    window.addEventListener('pagehide',hide);
    return ()=>{document.removeEventListener('visibilitychange',watch);window.removeEventListener('pagehide',hide);};
  },[discard,busy,fail]);
  useEffect(()=>{
    if(since===undefined)return;
    const timer=setInterval(()=>show(Math.floor(elapsed(since))),200);
    return ()=>clearInterval(timer);
  },[since]);
  /** countFrom waits that many seconds after permission is given. Nothing is recorded until it ends. */
  const record = (microphone=kind==='microphone',countFrom=0)=>run(async({signal}):Promise<Captured>=>{
    if(!navigator.mediaDevices || typeof MediaRecorder==='undefined') throw new Error('This browser cannot record. Upload a file instead.');
    const tracks: MediaStreamTrack[]=[];
    let recorder:MediaRecorder|undefined;
    const release=()=>{
      if(recorder && recorder.state!=='inactive') recorder.stop();
      for(const track of tracks) track.stop();
    };
    const request = async (source:Kind)=>{
      let stream:MediaStream;
      try {
        stream=source==='screen' ? await navigator.mediaDevices.getDisplayMedia({video:true,audio:false})
          : await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      } catch(e) { throw captureError(source,e); }
      tracks.push(...stream.getTracks());
      signal.throwIfAborted();
      if(document.hidden) throw new Error('Return to the Studio tab to record.');
      const track=source==='screen' ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
      if(!track || track.readyState==='ended') throw new Error('The recording source stopped. Choose it again.');
      return track;
    };
    signal.addEventListener('abort',release,{once:true});
    try {
      const selected:MediaStreamTrack[]=[];
      if(kind==='screen') selected.push(await request('screen'));
      if(microphone) selected.push(await request('microphone'));
      for(let left=countFrom;left>0;left--) { setCount(left); await second(signal); }
      setCount(0);
      if(selected.some(t=>t.readyState==='ended')) throw new Error(kind==='screen'
        ? 'Sharing ended before recording began. Choose the source again.'
        : 'The microphone stopped before recording began. Check it, then try again.');
      const media=new MediaStream(selected);
      const capture = recorder = new MediaRecorder(media);
      current.current=capture;
      const parts:Blob[]=[];
      const started=performance.now();
      await new Promise<void>((resolve,reject)=>{
        capture.ondataavailable=e=>{ if(e.data.size) parts.push(e.data); };
        capture.onerror=()=>reject(new Error('Recording stopped unexpectedly. Check your device and try again.'));
        capture.onstop=()=>resolve();
        for(const track of selected)track.onended=()=>{if(capture.state!=='inactive')capture.stop();};
        pause.current={skipped:0}; mark(false);
        capture.start(1000);
        show(0);startClock(started);
      });
      const duration=elapsed(started);
      signal.throwIfAborted();
      const blob = new Blob(parts,{type:capture.mimeType.split(';')[0]});
      if(!blob.size) throw new Error('Nothing was recorded. Record a little longer, then try again.');
      return {seconds:duration, microphone, blob:blob.type==='video/webm'?await addWebmDuration(blob,duration):blob};
    } finally {
      signal.removeEventListener('abort',release);
      release();
      if(current.current===recorder) current.current=undefined;
      if(!signal.aborted)startClock(undefined);
    }
  });
  return {record,discard,finish,toggle,paused,active:since!==undefined,busy,seconds,count,error};
}
