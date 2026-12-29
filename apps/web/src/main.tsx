import '@openheygen/ui-theme/theme.css';
import { pronunciations } from './pages/glossary/apply.ts';
import { termStore } from './pages/glossary/terms.ts';
import { openStore, setPronouncer, setPitchProcessor, setSpeakerSource } from '@openheygen/studio-core';
import { BRAND } from '@openheygen/ui-theme';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setBrowserSpeechEngine, setBrowserWriter } from '@openheygen/providers';
import { launched } from './lib/device.ts';
import { withGuestPortraits } from './modules/podcast/grants.ts';
import { Root } from './root.tsx';
import { AppProvider } from './services.tsx';

setBrowserWriter(async request => {
  const { writeLocal } = await import('./lib/writer/client.js');
  return writeLocal({ ...request, localFiles:Boolean(launched()) });
});
setBrowserSpeechEngine(async request => {
  const { speak } = await import('./lib/voice/client.ts');
  const render = (text:string) => speak({ ...request, text, localFiles:Boolean(launched()) });
  if (!request.text.includes('⟦rec')) return render(request.text);
  const { withRecordings } = await import('./pages/glossary/recorded-speech.ts');
  return withRecordings(request.text, request.signal, render);
});
setPitchProcessor(async (...args) => (await import('./lib/voice/direction.ts')).stretchSpeech(...args));
setSpeakerSource(async avatar => (await import('./pages/avatars/illustration.ts')).loadIllustration(avatar));
setPronouncer((text,language,provider)=>pronunciations(termStore.get(),language,provider)(text));
document.title = `${BRAND.name}: ${BRAND.tagline}`;
const renderMode=location.origin==='http://127.0.0.1' && location.hash==='#/render' &&
  (window as Window & { studioRenderMode?: string }).studioRenderMode;
if (renderMode && ['plan','webm','mp4'].includes(renderMode)) {
  void import('./editor/render-host.ts').then(({openRenderer})=>openRenderer(renderMode));
} else {
  const root = createRoot(document.getElementById('root')!);
  openStore().then(withGuestPortraits).then(
    (store) => root.render(<StrictMode><AppProvider store={store}><Root /></AppProvider></StrictMode>),
    () => root.render(<div className="empty"><h3>This browser is blocking storage</h3><p>Projects are saved in your browser. Turn off private mode or allow site data, then reload.</p></div>),
  );
}
