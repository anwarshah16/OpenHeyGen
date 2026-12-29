/** Each turn becomes a separate Studio scene for the assigned speaker. */
import { ArrowRightLeft, AudioLines, Check, ChevronDown, Globe, Download, Search, WandSparkles } from 'lucide-react';
import { useMemo, useState, useRef } from 'react';
import type { Scene } from '@openheygen/contracts';
import { LANGUAGES } from '../../pages/common/languages.ts';
import { CloudUp, Flag } from '../../shell/icons.tsx';
import { createScene, estimateScene, generateScene, hasConsent, usesMotion } from '@openheygen/studio-core';
import { DataNote, SetupNotice, voiceChoice } from '../../pages/common/sources.tsx';
import { Button } from '@openheygen/ui-theme';
import { voiceSourceFor } from '../../editor/context.tsx';
import { draftArchive } from '../../pages/agent/authoring.ts';
import { Invitations } from './invitations.tsx';
import { usePodcastWriter } from './podcastfy.tsx';
import { useRoute } from '../../router.ts';
import { clock, download, fileName, money, plural } from '../../pages/common/format.ts';
import { saveIllustration } from '../../pages/avatars/illustration.ts';
import { DraftBar } from '../common/media-draft.tsx';
import { useUrl } from '../common/files.tsx';
import { useToolDraft } from '../../pages/common/tool-draft.ts';
import { useApp, useAssetState, useAssetUrl, useCollection } from '../../services.tsx';
import { ChooseAvatar, AvatarPhoto } from '../../pages/batch/choose.tsx';
import { VoiceDialog } from '../../pages/voices/dialog.tsx';
import { VoiceSample } from '../../editor/voice.tsx';
import { openNew } from '../../pages/common/projects.ts';
import { writeDraft, writeSceneList, readDocument } from '../../pages/common/draft-text.ts';
import { cleanPicture } from '../../pages/common/photo.ts';
import { messageOf, progressText, useTask } from '../../pages/common/use-task.ts';
import { episodeProject, episodeReview, exampleScript, readDialogue, trial, updateEpisode, writerDialogue, type Speaker, type Episode } from './episode.ts';
import { Float, Drop } from '../common/float.tsx';
import { Pic, Switch, Toggle } from '../common/parts.tsx';
import { BackToApps, useTitle } from '../frame.tsx';
import '../../editor/editor.css';
import './podcast.css';

const FIRST: Speaker = { name: 'Presenter 1', language:'English', pic: 'presenter', at: '49% 30%' };
const SECOND: Speaker = { name: 'Presenter 2', language:'English', pic: 'maker', at: '49% 30%' };
function Face({of}: {of: Speaker}) {
  const avatar = useCollection('avatars')?.find(a => a.id === of.id);
  return of.id ? <AvatarPhoto assetId={avatar && hasConsent(avatar) ? avatar.photoAssetId : undefined}/>
    : <Pic of={of.pic} at={of.at} zoom={1.25}/>;
}

function Language({ role,value,setValue }: { role: string;value:string;setValue:(s:string)=>void }) {
  const [find, setFind] = useState('');
  const list = LANGUAGES.filter((l) => l.toLowerCase().includes(find.trim().toLowerCase()));
  return <div className="pod-lang"><span aria-hidden="true">{role} Language</span><Float label={`${role} Language: ${value}`} name={`${role} Language`} gap={4} className="pod-field" panel="pod-langs" trigger={<>{value === 'English' ? <Flag /> : <Globe size={15} aria-hidden="true" />}<span>{value}</span><ChevronDown size={16} aria-hidden="true" /></>}>{(close) => <>
    <div className="pod-find"><Search size={16} aria-hidden="true" /><input type="text" aria-label="Search language" placeholder="Search language.." value={find} onChange={(e) => setFind(e.target.value)} /></div>
    <div className="pod-list" role="listbox" aria-label={`${role} Language`}>{list.map((l) => <button key={l} type="button" role="option" aria-selected={l === value} onClick={() => { setValue(l); setFind(''); close(); }}><Globe size={14} aria-hidden="true" /><span>{l}</span>{l === value ? <Check size={14} aria-hidden="true" /> : null}</button>)}{list.length ? null : <p>No language with that name</p>}</div>
  </>}</Float></div>;
}
function Person({role, of, sample, update}: {
  role: string; of: Speaker; sample?: Scene; update: (s: Speaker) => void;
}) {
  const [picker, setPicker] = useState('');
  const [empty] = useState(() => createScene());
  const avatars = useCollection('avatars') ?? [];
  const {store, toast, bound} = useApp();
  const source = bound('voice');
  const choice = of.voice && source?.adapter.manifest.id === of.voice.providerId &&
    !source.adapter.voice?.lab?.isRevoked?.(of.voice.voiceId) ? of.voice : null;
  const close = () => setPicker('');
  const select = async (id: string) => {
    const a = await store.avatars.get(id).catch(() => undefined);
    if (a && hasConsent(a)) update({...of, id, name: a.name, voice: choice ?? a.voice});
    else toast('This presenter is unavailable. Choose another or review portrait permissions.');
    close();
  };
  return <section className="pod-person" aria-label={role}>
    <h2>{role}</h2>
    <div className="pod-pill">
      <button type="button" className="pod-change" aria-label={`Change ${role}`} onClick={() => setPicker('avatar')}/>
      <i>{of.id ? <Face of={of}/> : <AvatarPhoto assetId={undefined}/>}</i><b>{of.id ? of.name : 'Choose Avatar'}</b>
      <div>
        {source
          ? <button type="button" className="pod-voice" aria-label={`Pick a voice for ${role}`} onClick={() => setPicker('voice')}>
            <AudioLines size={14}/><span>{choice?.name ?? 'Pick a voice'}</span>
          </button>
          : <a className="pod-voice" href="#/settings?stage=voice">Set up voices</a>}
        {choice && (source?.adapter.manifest.id !== 'browser-voice' || of.language === 'English') &&
          <VoiceSample scene={sample ? {...sample, id: empty.id} : empty} voice={choice} source={source} className="pod-play"/>}
      </div>
    </div>
    <Language role={role} value={of.language} setValue={language => update({...of, language})}/>
    {of.id && <button type="button" className="pod-remove" aria-label={`Remove ${role} portrait`}
      onClick={() => update({...of, id: undefined, name: role})}>Remove portrait</button>}
    {of.voice && !choice && <small>{of.voice.name} is unavailable. Pick another voice or <a href="#/settings?stage=voice">change sources</a>.</small>}
    {picker === 'avatar' && <ChooseAvatar open initialPublic={!avatars.length} avatars={avatars} used={[]}
      onPick={select} onClose={close}/>}
    {picker === 'voice' && <VoiceDialog open value={choice} onPick={voice => {update({...of, voice}); close();}} onClose={close}/>}
  </section>;
}

function TurnAudio({id}:{id:string}) {
  const url=useAssetUrl(id);
  return url?<audio aria-label="Play saved take" controls src={url}/>:<small>Reload or regenerate if the recording is missing.</small>;
}

export default function PodcastScreen() {
  useTitle('Video Podcast');
  const app = useApp(), task = useTask();
  const voice = useMemo(() => app.bound('voice'), [app]);
  const face = useMemo(() => app.bound('talking-photo'), [app]);
  const writer = app.bound('script');
  const documentWriter = usePodcastWriter(task);
  const invitation = useRoute().query.get('guest');
  const resolutions = face && face.adapter.manifest.location !== 'browser'
    ? face.adapter.talkingPhoto?.resolutions : undefined;
  const empty: Episode = {
    cast: [FIRST, SECOND], own: !writer, topic: '', script: '', writer: writer ? 'studio' : 'document',
    quality: app.settings.resolution, layout: '16:9 Wide', length: '1 min', scene: '', shots: 'Centered', takes: {},
  };
  const draft = useToolDraft<Episode>('podcast', empty);
  const patch = (change: Partial<Episode>) => draft.set(previous => updateEpisode(previous, change));
  const { cast, own, topic, script, layout, scene, photo, shots = 'Centered', takes = {} } = draft.value;
  const fromDocument = draft.value.writer === 'document';
  const [saved, showSaved] = useState<{id: string; title: string}[]>([]);
  const saveEpisode = async (value: Episode, signal: AbortSignal) => {
    const id = value.archiveId ?? 'podcast:' + crypto.randomUUID();
    const title = value.title?.trim() || (value.own ? value.script : value.topic).trim().slice(0, 65) || 'Podcast';
    const content = value.archiveId ? value : { ...value, archiveId: id };
    await app.store.storyboards.put({ id, title, createdAt: Date.now(), content });
    signal.throwIfAborted();
    showSaved([]);
    return (content === draft.value && draft.saved) || await draft.save(content);
  };
  const mix = useAssetState(draft.value.audioAssetId);
  const hasPortraits = cast.some(s => s.id);
  const quality = resolutions?.length && !resolutions.includes(draft.value.quality) ? resolutions[0]! : draft.value.quality;
  const localWriter = !fromDocument && writer?.adapter.manifest.id === 'browser-writer';
  const length = localWriter ? '1 min' : draft.value.length;
  const needsLanguages = cast.some(s => s.language !== 'English');
  const imageUrl = useUrl(photo);
  const {review, problem} = useMemo(() => {
    if (!draft.value.own || !draft.value.script.trim()) return {};
    try { return {review: episodeReview({...draft.value, quality}, voice, face)}; }
    catch (error) { return {problem: messageOf(error)}; }
  }, [draft.value, quality, voice, face]);
  const locked = !draft.ready || draft.saving || task.busy;
  const audioReady = voice?.adapter.voice && review && review.samples.every(s =>
    !s || (s.voice?.providerId === voice.adapter.manifest.id && !voice.adapter.voice?.lab?.isRevoked?.(s.voice.voiceId)));
  const record = (index: number) => task.run(async ({signal, onProgress}) => {
    const episode = updateEpisode(draft.value, {quality});
    const project = await episodeProject(app.store, episode, signal);
    const turn = project.scenes[index]!;
    const source = voiceSourceFor(app, turn);
    if (!source || !face || !turn.avatarId || !turn.voice)
      throw Error('Choose a portrait and an available voice for this turn.');
    const estimate = estimateScene(turn, source, face, quality);
    const providers = [source.adapter.manifest, face.adapter.manifest].map(m => m.name + ' · ' + m.dataSent).join('\n');
    if (!confirm('Generate only turn ' + (index + 1) + '? Estimate ' + money(estimate) + '.\n' + providers +
        '\nContinue only with permission to use and send this portrait and voice. Submitted work may incur charges.')) return;
    signal.throwIfAborted();
    const take = await generateScene({store: app.store, scene: turn, voice: source, talkingPhoto: face, resolution: quality,
      fresh: !!turn.take, signal, onProgress: p => onProgress({...p, note: 'Turn ' + (index + 1) + ' · ' + (p.note || p.step)})});
    signal.throwIfAborted();
    const result = { ...episode, takes: { ...episode.takes, [index]: take } };
    draft.set(result);
    await saveEpisode(result, signal);
    app.toast('Saved the new recording and episode.');
  });
  const makeAudio = () => task.run(async ({signal, onProgress}) => {
    if (!voice || !audioReady) return;
    const { exportAudio } = await import('./audio.ts');
    signal.throwIfAborted();
    const asset = await exportAudio(app.store, draft.value, voice, signal,
      note => onProgress({phase: 'running', note}));
    if (asset && !signal.aborted) {
      await draft.save({...draft.value, audioAssetId: asset.id});
      app.toast('Saved the episode audio in Media.');
    }
  });
  const leave = async (href: string) => {
    const route = location.hash;
    const saved = draft.saved || await draft.save();
    if (location.hash !== route) return;
    if (saved || confirm('The podcast draft could not be saved. Leave and lose your unsaved edits?')) location.hash = href;
  };
  const doc = useRef<HTMLInputElement>(null), reference = useRef<HTMLInputElement>(null);
  const example = () => task.run(async ({signal, onProgress}) => {
    onProgress({phase: 'running', note: 'Saving the illustrated presenters…'});
    const voices = voice?.adapter.manifest.id === 'browser-voice' && voice.adapter.voice
      ? await voice.adapter.voice.listVoices({signal, credentials: voice.credentials}) : [];
    const presenter = async (speaker: Speaker, name: string, gender: string) => {
      const id = await saveIllustration(app.store, name, signal, true);
      signal.throwIfAborted();
      const choice = voices.find(v => v.gender === gender);
      return { ...speaker, name, id, voice: choice ? voiceChoice('browser-voice', choice) : null };
    };
    const host = await presenter(FIRST, 'Sage', 'female');
    const guest = await presenter(SECOND, 'Leon', 'male');
    patch({cast: [host, guest], archiveId: undefined, title: 'On foot', script: exampleScript, own: true, scene: '', photo: undefined});
  });
  const importFile = (file: File) => task.run(async ({signal, onProgress}) => {
    const reading = (note: string) => onProgress({phase: 'running', note});
    reading(own ? 'Reading your script…' : 'Reading your notes…');
    const document = !own && /\.(pdf|docx|pptx)$/i.test(file.name);
    const text = own ? await readDialogue(file) : document
      ? await (await import('../../pages/slides/read.ts')).documentNotes(file, signal, reading)
      : await readDocument(file);
    signal.throwIfAborted();
    patch(own ? {script: text} : {topic: text, writer: document ? 'document' : draft.value.writer});
  });
  const background = (file: File) => task.run(async ({signal}) => {
    const image = await cleanPicture(file);
    signal.throwIfAborted();
    patch({photo: new File([image], file.name, {type: image.type})});
  });
  const suggest = () => task.run(async ({signal, onProgress}) => {
    const idea = await writeDraft(app, 'Suggest one specific podcast topic in a sentence. ' + topic, signal, 10, onProgress);
    if (idea) patch({topic: idea});
  });
  const create = (downloadFile = false) => task.run(async ({signal, onProgress}) => {
    if (!own) {
      let dialogue: string | undefined;
      if (fromDocument) dialogue = await documentWriter.draft(draft.value, {signal, onProgress});
      else {
        const prompt = localWriter
          ? 'Write a short podcast interview. Alternate a question and an answer, one per line, starting with a question. Topic: ' + topic
          : 'Write a ' + length + ' conversation. Prefix every line with Host: (speak ' +
            cast[0].language + ') or Guest: (speak ' + cast[1].language + '). No directions or headings. Topic: ' + topic;
        const lines = await writeSceneList(app, prompt, signal, {format: 'podcast', targetSeconds: parseInt(length) * 60}, onProgress);
        if (lines.length) dialogue = writerDialogue(lines);
      }
      if (dialogue) {
        const next = updateEpisode(draft.value, {script: dialogue, own: true});
        draft.set(next);
        await saveEpisode(next, signal);
      }
      return;
    }
    if (!downloadFile) {
      onProgress({phase: 'running', note: 'Saving your podcast draft…'});
      const saved = await saveEpisode(draft.value, signal);
      signal.throwIfAborted();
      if (!saved && !confirm('The episode is saved, but the current draft could not be updated. Continue to Studio?')) return;
    }
    onProgress({phase: 'running', note: 'Preparing a scene for each turn…'});
    const project = await episodeProject(app.store, {...draft.value, quality}, signal);
    let assetId: string | undefined;
    let kept = false;
    try {
      if (photo) {
        assetId = (await app.store.addAsset({kind: 'image', name: photo.name, blob: photo})).id;
        for (const s of project.scenes) s.background = {kind: 'image', assetId};
      }
      signal.throwIfAborted();
      if (downloadFile) {
        onProgress({phase: 'running', note: 'Packing the scenes and pictures…'});
        const { exportProject } = await import('../../pages/projects/project-file.ts');
        signal.throwIfAborted();
        const file = await exportProject(app.store, project);
        signal.throwIfAborted();
        download(file, fileName(project.title, 'json'));
        return;
      }
      await openNew(app.store, project);
      kept = true;
    } finally {
      if (assetId && !kept) await app.store.assets.remove(assetId);
    }
    if (hasPortraits && resolutions?.length && app.settings.resolution !== quality) app.updateSettings({resolution: quality});
  });
  return <div className="af md pod" onClick={event => {
    if (event.defaultPrevented || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#/"]');
    if (!link || link.target || link.hasAttribute('download')) return;
    event.preventDefault();
    if (!locked) void leave(link.hash);
  }}>
    <input ref={doc} hidden type="file" accept={own ? '.txt,.md,.markdown,.srt,.vtt' : '.txt,.md,.markdown,.srt,.vtt,.docx,.pdf,.pptx'} onChange={e => {
      const file = e.target.files?.[0];
      if (file) void importFile(file);
      e.target.value = '';
    }}/>
    <input ref={reference} hidden type="file" accept="image/jpeg,image/webp,image/png" onChange={e => {
      const file = e.target.files?.[0];
      if (file) void background(file);
      e.target.value = '';
    }}/>
    <BackToApps/>
    <div className="pod-card">
      <header>
        <div className="pod-blur" aria-hidden="true">{cast.map(s => <span key={s.pic}><Pic of={s.pic}/></span>)}</div>
        <h1>New Podcast</h1>
        <div className="pod-faces" aria-hidden="true">{cast.map(s => <i key={s.pic}><Face of={s}/></i>)}</div>
      </header>
      <div className="pod-body">
        <p>Turn a topic, notes or a script into a two-person podcast, then download the audio or make a video in Studio.</p>
        <div className="pod-example">
          <button className="md-btn md-small" disabled={locked} onClick={() => void example()}>Try an example episode</button>
          <small>Saves two illustrated presenters here. Avataaars by Pablo Stanley via DiceBear.</small>
        </div>
        <DraftBar draft={draft} locked={locked} closeTo="#/apps?return=1"/>
        <div inert={locked}>
          <div className="pod-actions">
            <Button onClick={() => {
              if (!draft.saved && (topic || script || photo || hasPortraits || draft.canUndo) &&
                  !confirm('Start another episode? Undo brings your edits back until you leave this page.')) return;
              draft.set(empty);
              showSaved([]);
            }}>New episode</Button>
            <Button onClick={() => patch({own: true, script: trial})}>Try a sample conversation</Button>
            <Button onClick={() => void task.run(async ({signal}) => {
              await saveEpisode(draft.value, signal);
              app.toast('Episode saved in this browser.');
            })}>Save episode</Button>
            <Button onClick={() => void task.run(async ({signal}) => {
              const entries = (await app.store.storyboards.list()).filter(item => item.id.startsWith('podcast:'));
              signal.throwIfAborted();
              showSaved(entries.map(({id, title}) => ({id, title})));
              if (!entries.length) app.toast('No saved episodes yet.');
            })}>Saved episodes</Button>
            {saved.length > 0 && <select className="input" aria-label="Open episode" value="" onChange={event => {
              const id = event.target.value;
              if (id) void task.run(async ({signal}) => {
                const entry = await app.store.storyboards.get(id);
                signal.throwIfAborted();
                if (!entry) throw Error('That episode is no longer available. Refresh the list.');
                draft.set({ ...entry.content as Episode, archiveId: id });
                showSaved([]);
              });
            }}>
              <option value="">Choose an episode</option>
              {saved.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>}
            {review && <Button onClick={() => void task.run(async ({signal}) => {
              const archive = await draftArchive(draft.value, script, signal);
              download(archive, 'podcast-script.zip');
            })}>Download script and settings</Button>}
          </div>
          <label className="md-label" htmlFor="pod-title">Episode title</label>
          <div className="md-box pod-title"><input id="pod-title" type="text" maxLength={160} value={draft.value.title ?? ''}
            onChange={event => patch({title: event.target.value})} placeholder="Use the opening line"/></div>
          <div className="pod-cast">
            <Person role="Host" of={cast[0]} sample={review?.samples[0]} update={s => patch({cast: [s, cast[1]]})}/>
            <button type="button" className="md-btn md-round pod-swap" aria-label="Swap speakers" title="Swap speakers"
              onClick={() => patch({cast: [cast[1], cast[0]]})}><ArrowRightLeft size={16} aria-hidden="true"/></button>
            <Person role="Guest" of={cast[1]} sample={review?.samples[1]} update={s => patch({cast: [cast[0], s]})}/>
          </div>
          <Invitations key={invitation}
            onPick={avatar => patch({cast: [cast[0], {...cast[1], name: avatar.name, id: avatar.id}]})}
            onRemove={id => patch({cast: [
              cast[0].id === id ? {...cast[0], id: undefined} : cast[0],
              cast[1].id === id ? {...cast[1], id: undefined} : cast[1],
            ]})}/>
          <div className="pod-notes">
            <SetupNotice stage="voice" purpose="Voice samples and narration">You can also record in Studio.</SetupNotice>
            <DataNote stage="voice"/>
            {voice?.adapter.manifest.id === 'browser-voice' && needsLanguages &&
              <p>English voices will be left off non-English lines. <a href="#/settings?stage=voice">Choose a voice source for your languages</a> or record those lines in Studio.</p>}
            {hasPortraits && <>
              <SetupNotice stage="talking-photo" purpose="Generating scenes with presenters"/>
              <DataNote stage="talking-photo"/>
            </>}
          </div>
          <label className="md-label pod-text-label" htmlFor="pod-text">{own ? 'Your Script' : 'Podcast Content'}</label>
          <div className="md-box pod-text">
            <textarea id="pod-text" dir="auto" value={own ? script : topic}
              onChange={e => patch(own ? {script: e.target.value} : {topic: e.target.value})}
              placeholder={own ? 'Start each turn on a new line with “Host:” or “Guest:”, or with the names of your two speakers.'
                : 'Describe your topic or attach notes for the conversation.'}/>
            <div>
              <button onClick={() => doc.current?.click()} className="md-btn md-round" aria-label="Attach a document"
                aria-describedby="pod-formats" title={own ? 'Import a script' : 'Import notes'}>
                <CloudUp size={16} aria-hidden="true"/>
              </button>
              {own && script.trim() && <button onClick={() => download(new Blob([script], {type: 'text/plain'}), 'podcast.txt')}
                className="md-btn md-round" aria-label="Download script" title="Download script"><Download size={16}/></button>}
              {!own && !fromDocument && writer && !(localWriter && needsLanguages) && <button onClick={() => void suggest()} className="md-btn md-round" aria-label="Suggest a topic" title="Suggest a topic">
                <WandSparkles size={16} aria-hidden="true"/></button>}
              <i aria-hidden="true"/>
              <Toggle label="Use my own script" checked={own} onChange={own => patch({own})}/>
            </div>
          </div>
          <small id="pod-formats">Import text, Markdown or subtitles up to 1 MB.
            {own ? ' You can also import a Podcastfy transcript. Turn off “Use my own script” to start from a topic or notes.'
              : ' PDF, PowerPoint (.pptx) and Word (.docx) notes can be up to 50 MB. Use up to 80 pages or slides.'}</small>
          {review && <div className="pod-review">
            <p><strong>{plural(review.count, 'turn')}</strong> · About {clock(review.seconds)} of speech · Estimated Studio cost {review.cost}</p>
            {review.names.some(Boolean) && <p>{review.names[0] || 'The host'} speaks as the host and {review.names[1] || 'the guest'} as the guest.</p>}
            {(!review.samples[0] || !review.samples[1]) && <p>Only the {review.samples[0] ? 'host' : 'guest'} speaks.
              {' '}Start a new line with “{review.samples[0] ? 'Guest' : 'Host'}:” to include the other speaker.</p>}
            <div className="pod-files">
              <button type="button" className="md-btn md-small" onClick={() => void create(true)}>Download Studio file</button>
              {audioReady && review.seconds <= 600 && !mix.url &&
                <button type="button" className="md-btn md-small" onClick={() => void makeAudio()}>Make episode audio</button>}
              {mix.url && <a className="md-btn md-small" download={fileName(draft.value.title || 'Podcast','wav')} href={mix.url}>Download WAV</a>}
            </div>
            {mix.url && <audio aria-label="Episode audio" controls src={mix.url}/>}
            {mix.error && <p role="alert">The saved audio is unavailable. Make the episode audio again.</p>}
            {!mix.url && (review.seconds > 600 ? <p>For episodes longer than ten minutes, export in Studio.</p> :
              !audioReady ? <p>Choose a voice for every speaking role to make an audio file.</p> :
                <p>Audio uses the selected voices and saves a WAV in Media along with your draft in this browser. The Studio file contains editable scenes and pictures for video generation.</p>)}
          </div>}
          {review && <details className="pod-turns" open>
            <summary>Review {review.count} turns</summary>
            <p>Edit the script to change a turn. Choose a voice and portrait to record it.</p>
            {review.lines.map((line, i) => {
              const sample = review.samples[line.speaker], take = takes[i];
              const ready = face && sample?.avatarId && sample.voice && voice?.adapter.voice &&
                sample.voice.providerId === voice.adapter.manifest.id && !voice.adapter.voice.lab?.isRevoked?.(sample.voice.voiceId);
              return <article key={i}>
                <strong>{i + 1} · {line.speaker ? 'Guest' : 'Host'}</strong><p>{line.text}</p>
                {ready && <Button aria-label={(take ? 'Regenerate' : 'Generate') + ' turn ' + (i + 1)}
                  onClick={() => void record(i)}>{take ? 'Regenerate this turn' : 'Generate this turn'}</Button>}
                {take?.segments.map((seg, j) => <TurnAudio key={j} id={seg.audioAssetId}/>)}
              </article>;
            })}
          </details>}
          {!own && <Switch<'document' | 'studio'> label="Draft with" value={fromDocument ? 'document' : 'studio'}
            onChange={writer => patch({writer})}
            options={[{value: 'document', text: 'Document writer'}, {value: 'studio', text: 'Studio writer'}]}/>}
          {!own && fromDocument && documentWriter.panel}
          {!own && !fromDocument && <div className="pod-notes">
            <SetupNotice stage="script" purpose="Writing a script">Your draft will be saved before you leave.</SetupNotice>
            <DataNote stage="script"/>
            {localWriter && (needsLanguages
              ? <p>This writer drafts in English. <a href="#/settings?stage=script">Choose another writer</a> or switch both speakers to English.</p>
              : <p>This writer aims for a one-minute interview in English.</p>)}
          </div>}
          {hasPortraits && resolutions && resolutions.length > 1 && <>
            <h2>Animation quality for Studio</h2>
            <Switch label="Quality" className="pod-quality" value={quality} onChange={quality => patch({quality})}
              options={resolutions.map(value => ({value, text: value}))}/>
          </>}
          <div className="pod-two">
            <div><h2>Video Layout</h2><Drop label="Video Layout" value={layout} options={['16:9 Wide', '9:16 Tall']}
              onChange={layout => patch({layout})}/></div>
            <div><h2>Camera</h2><Drop label="Camera" value={shots} options={['Centered', 'Close-ups', 'Alternating sides']}
              onChange={shots => patch({shots})}/></div>
            {!own && !localWriter && <div><h2>Target length</h2><Drop label="Length" value={length}
              options={['1 min', '2 min', '3 min']} onChange={length => patch({length})}/></div>}
          </div>
          {hasPortraits && face && usesMotion(face) && <>
            <label className="md-label pod-scene-label" htmlFor="pod-scene">Presenter movement <small>(optional)</small></label>
            <div className="md-box pod-scene"><textarea id="pod-scene" maxLength={10000} value={scene}
              onChange={e => patch({scene: e.target.value})} placeholder="Describe how the presenters should move."/></div>
          </>}
          <div className="pod-background">
            {imageUrl && <img src={imageUrl} alt="Episode background" style={{aspectRatio: layout.startsWith('9') ? '9/16' : '16/9'}}/>}
            <button onClick={() => photo ? patch({photo: undefined}) : reference.current?.click()} className="md-btn md-small">
              <CloudUp size={16} aria-hidden="true"/>{photo ? 'Remove background' : 'Background image'}
            </button>
            {photo ? <small>{photo.name}</small> : <small>Applies to all scenes</small>}
          </div>
        </div>
      </div>
      <footer>
        <div>
          {task.error || task.warning ? <p role="alert">{task.error ?? task.warning}</p> :
            task.busy ? <p role="status">{progressText(task.progress, 'Preparing your episode…')}</p> :
            problem ? <p role="alert">{problem}</p> :
            own ? <p>Begin each turn with “Host:” or “Guest:”. Other lines continue the same speaker. Add any missing voices or presenters in Studio.</p> :
              <p>Review and edit the dialogue before making a video.</p>}
        </div>
        {task.busy ? <button className="md-dark" onClick={task.cancel}>Cancel</button> :
          <button className="md-dark" disabled={locked || (own ? !review : !topic.trim() ||
            (fromDocument ? !documentWriter.ready : !writer || (localWriter && needsLanguages)))}
            onClick={() => void create()}>{own ? 'Open in Studio' : 'Write script'}</button>}
      </footer>
    </div>
  </div>;
}
