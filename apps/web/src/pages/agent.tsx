/** Plan, revise and illustrate a storyboard before creating an independent Studio copy. */
import { hasConsent } from '@openheygen/studio-core';
import { Button, Notice } from '@openheygen/ui-theme';
import { ArrowRight, Expand, Plus, Shrink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppPage } from '../modules/frame.tsx';
import { useApp, useCollection } from '../services.tsx';
import { PHONE, useMedia } from '../shell/use-media.ts';
import { Glow } from '../shell/glow.tsx';
import { fromBrief, openBoard, placePictures, sceneLengths, sceneSeconds, type Row, type Storyboard } from './agent/board.ts';
import { LENGTHS, lengthName, planScenes } from './agent/brief.ts';
import { chatReply, chatRequest, clarifyingQuestions, formatQuestionsReply, REFINE_PROMPTS } from './agent/chat.ts';
import { useBoardDraft } from './agent/draft.ts';
import { BoardHistory } from './agent/history.tsx';
import { Look } from './agent/look.tsx';
import { AvatarPart, BriefOptions, FilmSwitch, ModePart, MorePart, ShapePart, VoicePart, WriterPart } from './agent/parts.tsx';
import { BoardPreview } from './agent/preview.tsx';
import { readLink } from './agent/reference.ts';
import { revisePanels } from './agent/revision.ts';
import { Rows } from './agent/rows.tsx';
import { Scenes } from './agent/scenes.tsx';
import { inspectClip } from './agent/style.ts';
import { money, plural } from './common/format.ts';
import { cleanPicture } from './common/photo.ts';
import { titleFrom } from './common/script-text.ts';
import { DataNote, confirmNewCharge } from './common/sources.tsx';
import { panel } from './common/storyboard.ts';
import { progressText, useTask } from './common/use-task.ts';
import { exampleRows, showcase, SHOWCASE } from './landing/showcase.ts';
import './agent/agent.css';

export default function VideoAgent() {
  const app = useApp();
  const { store } = app;
  const task = useTask();
  const draft = useBoardDraft(task.busy, task.fail);
  const { board, files, edits } = draft;
  const { text, title, instructions, chat, messages, avatarId, voice, kitId, aspect, localOnly, look, choices, film, rows } = board;
  const avatars = useCollection('avatars')?.filter(hasConsent) ?? [];
  const kits = useCollection('brandKits') ?? [];
  const avatar = avatars.find(a => a.id === avatarId);
  const kit = kits.find(k => k.id === kitId);
  const narration = voice ?? avatar?.voice ?? null;
  const configured = app.bound('script');
  const source = localOnly ? null : configured;
  const writes = !!source?.adapter.script;
  const pictures = app.bound('image');
  const busy = files.busy;
  const phone = useMedia(PHONE);
  const [wide, setWide] = useState(phone);
  const [preview, showPreview] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const next = useRef(draft.arrivedWithScenes ? 'ag-plan' : '');
  const status = useRef<HTMLDivElement>(null);
  const sample = showcase(rows.find(row => row.example)?.example);
  const documents = board.files.flatMap(f => 'scripts' in f ? f.scripts : []).join('\n\n');
  const brief = [text, documents].join('\n\n').trim();
  const picturesOnly = !brief && !chat && !rows.length && board.files.some(file => 'picture' in file);
  const canDraft = !busy && (!!brief || picturesOnly) && (!chat || !messages.length || !!text.trim());
  const missing = rows.filter(r => (r.visual?.trim() || r.text.trim()) && !r.picture && !r.example);
  const lengths = sceneLengths(board, narration);
  const seconds = Math.round(lengths.reduce((sum, length) => sum + length, 0));

  useEffect(() => {
    status.current?.scrollIntoView({ block: 'nearest' });
  }, [busy, task.error, task.warning]);
  useEffect(() => {
    if (busy) return;
    const target = next.current && document.getElementById(next.current);
    next.current = '';
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [board, busy]);

  const set = (patch: Partial<Storyboard>, field?: string) => edits.set({ ...board, ...patch }, field);
  const change = (rows: Row[], focus = '', field?: string) => {
    if (rows.length > 1000) return task.fail('Keep up to 1,000 scenes. Remove a scene before adding another.');
    next.current = focus;
    set({ rows }, field);
  };
  const restore = (saved: Storyboard) => {
    task.cancel();
    edits.reset(saved);
    draft.clearWarning();
    next.current = saved.rows.length ? 'ag-plan' : 'ag-brief';
  };
  const startOver = () => {
    task.cancel();
    edits.set({ ...fromBrief(), chat });
    draft.clearWarning();
    next.current = 'ag-brief';
  };
  const link = () => {
    const address = prompt('Enter an HTTPS link to a public text or Markdown document. Your browser will request this file directly.');
    if (address) void task.run(async ({ signal }) => {
      const file = await readLink(address, signal);
      signal.throwIfAborted();
      await files.add([file]);
    });
  };
  const forWriter = (request: string) => {
    const input = writes && instructions ? request + '\n\nWriting instructions: ' + instructions : request;
    if (input.length > 20_000) throw Error('Shorten the brief, documents or conversation to 20,000 characters.');
    return input;
  };
  const writerPermission = (content: string) => !source || source.adapter.manifest.location === 'browser' ||
    confirm('Send ' + content + ' to ' + source.adapter.manifest.name + '? ' + source.adapter.manifest.dataSent +
      ' The price is unknown. You may be charged.');

  const make = () => task.run(async ctx => {
    if (picturesOnly) {
      next.current = 'ag-plan';
      set({ rows: placePictures([], board.files), title: titleFrom(board.files[0]!.name) });
      return;
    }
    const input = text.trim();
    let request = brief;
    let subject = brief;
    if (chat) {
      const questions = messages.length || rows.length ? [] : clarifyingQuestions(brief);
      if (questions.length) {
        next.current = 'ag-brief';
        set({ text: '', messages: [input, formatQuestionsReply(questions)] });
        return;
      }
      const local = /^scene (\d+)\s*:\s*(.+)$/is.exec(input);
      if (rows.length && local) {
        const index = Number(local[1]) - 1;
        if (!rows[index] || !local[2]?.trim()) throw Error('Choose an existing scene number and enter its new words.');
        next.current = rows[index]!.id;
        set({
          rows: rows.map((r, i) => i === index ? { ...r, text: local[2]!.trim() } : r),
          messages: [...messages, input, 'Scene ' + local[1] + ' updated.'], text: '',
        });
        return;
      }
      if (!writes && rows.length) throw Error('Use “Scene 1: new words” for a local edit or choose a script writer.');
      subject = [messages[0] ?? input, documents].join('\n\n').trim();
      request = writes ? chatRequest({ messages, documents, scenes: rows.map(r => r.text), message: input }) : subject;
    }
    if (!request) throw Error('Enter a script or attach a document first.');
    const example = !writes && !files.attached && request === sample?.prompt ? sample : undefined;
    if (!writerPermission('your brief, instructions, documents and any conversation or storyboard being revised')) return;
    const planned = example ? exampleRows(example)
      : revisePanels(rows, await planScenes({ ...choices, text: forWriter(request) }, source, ctx));
    ctx.signal.throwIfAborted();
    // Redrafting must not restore a picture the user explicitly removed.
    const used = new Set(rows.map(r => r.attachmentId));
    const attached = rows.length ? board.files.filter(file => used.has(file.id)) : board.files;
    const result = placePictures(planned, attached);
    next.current = 'ag-plan';
    set({
      rows: result,
      title: example?.label ?? (chat && rows.length ? title : titleFrom(subject)),
      ...(chat ? { text: '', messages: [...messages, input, writes
        ? chatReply(rows.map(r => r.text), result.map(r => r.text))
        : 'Your original words are now scenes. Use “Scene 1: new words” to edit locally. A writer can adapt the script for your audience.'] } : {}),
    });
  });

  const write = (idea: string) => task.run(async ctx => {
    if (!writerPermission('your idea and writing instructions')) return;
    const scenes = await planScenes({ ...choices, text: forWriter(idea) }, source, ctx);
    ctx.signal.throwIfAborted();
    const result = scenes.join('\n\n');
    if (result.length > 20_000) throw Error('The script is too long. Ask for a shorter draft.');
    next.current = 'ag-brief';
    set({ text: result, localOnly: true, chat: false });
    app.toast('Review the script. Draft scenes will keep these words on this device.');
  });
  const rewrite = (row: Row, request: string) => task.run(async ctx => {
    if (!writerPermission('the selected script, revision request and writing instructions')) return;
    const input = forWriter('Rewrite this one scene. ' + request + '\nOriginal narration: ' + row.text);
    const scenes = await planScenes({ ...choices, text: input, seconds: sceneSeconds(row, narration) }, source, ctx);
    ctx.signal.throwIfAborted();
    change(rows.map(r => r === row ? { ...r, text: scenes.join(' ') } : r), row.id);
  });
  const picture = (row: Row, file: Blob) => task.run(async ({ signal }) => {
    const picture = await cleanPicture(file);
    signal.throwIfAborted();
    change(rows.map(r => r === row ? { ...r, picture, generated: false, example: undefined, attachmentId: undefined } : r), row.id);
  });
  const quote = (count: number) => {
    const estimate = pictures?.adapter.image?.estimate();
    if (estimate?.usd == null) return 'Unknown cost';
    return estimate.usd === 0 ? 'Free' : money({ ...estimate, usd: estimate.usd * count });
  };
  const illustrate = (selected: Row[]) => task.run(async ({ signal, onProgress }) => {
    if (!pictures?.adapter.image) throw Error('Choose an image source in AI sources first.');
    const { image, manifest } = pictures.adapter;
    if (!confirm('Send the selected picture descriptions or scene scripts to ' + manifest.name + ' for ' +
      plural(selected.length, 'picture') + '? ' + manifest.dataSent + ' Estimated total ' + quote(selected.length) +
      '. Finished pictures are saved in drafts.' + (manifest.location === 'remote' ? ' Continue only if you have permission to share the selected text and accept any charges. Requests already sent may incur charges.' : ''))) return;
    const checkpoint = { id: crypto.randomUUID(), title: 'Pictures · ' + (title.trim() || titleFrom(selected[0]!.text)) };
    let current = rows;
    await store.storyboards.put({ ...checkpoint, createdAt: Date.now(), content: board });
    for (const [index, r] of selected.entries()) {
      signal.throwIfAborted();
      const label = 'Picture ' + (index + 1) + ' of ' + selected.length;
      onProgress({ phase: 'running', note: label });
      const prompt = 'Background illustration, no lettering. ' + (film ? 'Cinematic light. ' : '') +
        (look.clip ? 'Palette near ' + look.clip.color + '. ' : '') + (r.visual?.trim() || r.text);
      const result = await image.create({ prompt, aspect: aspect ?? '16:9', approved: true, confirmNewCharge }, {
        credentials: pictures.credentials, signal,
        onProgress: p => onProgress({ ...p, note: label + ' · ' + progressText(p, 'Drawing') }),
      });
      signal.throwIfAborted();
      const picture = await cleanPicture(result.image);
      signal.throwIfAborted();
      current = current.map(item => item.id === r.id ? { ...item, picture, generated: true, example: undefined, attachmentId: undefined } : item);
      set({ rows: current }, 'batch' + checkpoint.id);
      await store.storyboards.put({ ...checkpoint, createdAt: Date.now(), content: { ...board, rows: current } });
    }
  });
  const open = () => task.run(async ({ signal }) => {
    await openBoard(store, board, signal);
    draft.clear();
  });

  const reference = (file?: File) => {
    if (!file) return;
    void task.run(async ({ signal, onProgress }) => {
      onProgress({ phase: 'running', note: 'Reading the reference on this device…' });
      const clip = await inspectClip(file, signal);
      signal.throwIfAborted();
      set({ look: { ...look, clip }, aspect: clip.aspect, choices: { ...choices, seconds: clip.seconds } });
    });
  };
  const filmSwitch = <FilmSwitch on={film} onChange={film => set({ film })} />;
  const onKit = (kitId: string | null) => set({ kitId });
  const inspiration = wide ? null : <Look look={look} patch={patch => set({ look: { ...look, ...patch } })}
    read={reference}
    {...choices} onChange={patch => set({ choices: { ...choices, ...patch } })} writes={writes} kits={kits} kit={kit} onKit={onKit} />;

  return <AppPage title="What will your next video be about?" name="Scene planner" className="ag">
    <Glow area="near" />
    <p className="ag-help">Turn a script, pictures or an idea into an editable storyboard, then generate and export the video in Studio.</p>
    <div className="ag-cards" inert={busy}>
      {!phone && inspiration}
      <section className={`ag-card ${wide ? 'ag-wide' : ''}`} aria-label="Your video">
        <i className="ag-edge" aria-hidden="true" />
        <header>
          <h2>Avatar and References</h2>
          <button type="button" className="ag-expand" aria-pressed={wide} aria-label={wide ? 'Show inspiration' : 'Hide inspiration'}
            title={wide ? 'Show inspiration' : 'Hide inspiration'} onClick={() => setWide(!wide)}>
            {wide ? <Shrink size={16} aria-hidden="true" /> : <Expand size={16} aria-hidden="true" />}
          </button>
          <div className="ag-tray">
            <AvatarPart avatars={avatars} value={avatar} onChange={avatarId => set({ avatarId })} />
            <VoicePart value={voice} onChange={voice => set({ voice })} />
            <ShapePart value={aspect} onChange={aspect => set({ aspect })} />
            {wide && filmSwitch}
          </div>
          <MorePart attach={files.choose} link={link}>{wide ? null : filmSwitch}</MorePart>
        </header>
        <form onSubmit={e => { e.preventDefault(); if (canDraft) void make(); }}>
          {chat && !!messages.length && <p className="ag-reply" role="status">{messages.at(-1)}</p>}
          <textarea ref={field} id="ag-brief" aria-label="Your idea or script" maxLength={20_000}
            placeholder={chat && messages.length ? 'Reply or type “Scene 1: new words”.' : 'Write down your idea or paste a script.'}
            value={text} onChange={e => set({ text: e.target.value }, 'brief')} onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
            }} />
          {!rows.length && !messages.length && !text && !files.attached && <button className="ag-starter" type="button" onClick={() => {
            const example = SHOWCASE[0]!;
            next.current = 'ag-plan';
            set({ text: example.prompt, title: example.label, rows: exampleRows(example), localOnly: true });
          }}>Try an example with three scenes</button>}
          <BriefOptions kits={kits} kit={kit} onKit={onKit} notes={instructions} onNotes={instructions => set({ instructions })}
            attach={() => files.choose()} count={board.files.length} writes={writes} disabled={busy} />
          {writes && <div className="ag-note"><DataNote stage="script" /></div>}
          <footer>
            <WriterPart writes={writes} busy={busy} onWrite={idea => void write(idea)}
              enable={configured && localOnly ? () => set({ localOnly: false }) : undefined} />
            <ModePart chat={chat} choose={chat => set({ chat })} />
            <button type="submit" className="ag-go" title="Makes a storyboard first" disabled={!canDraft}>
              <i className="ag-edge" aria-hidden="true" />{chat ? 'Send message' : 'Draft scenes'}<ArrowRight size={16} aria-hidden="true" />
            </button>
          </footer>
        </form>
      </section>
    </div>
    <div className="ag-below">
      {files.picker}
      {(task.busy || task.error || task.warning) && <div className="ag-busy" ref={status}>
        {task.busy && <>
          <span role="status">{progressText(task.progress, 'Working on it')}</span>
          <Button variant="quiet" onClick={() => { task.cancel(); files.replace(board.files); }}>Cancel</Button>
        </>}
        {task.error && <Notice tone="danger">{task.error}</Notice>}
        {task.warning && <Notice tone="warn">{task.warning}</Notice>}
      </div>}
      {phone && <div inert={busy}>
        <Button onClick={() => setWide(!wide)} aria-expanded={!wide}>{wide ? 'Add inspiration and set the style' : 'Close style options'}</Button>
        {inspiration}
      </div>}
      <BoardHistory board={board} restore={restore} disabled={busy} />
      {chat && <section className="ag-chat" aria-label="Conversation">
        {messages.map((message, i) => <p key={i}><b>{i % 2 ? 'Agent' : 'You'}</b> {message || 'Use the attached document.'}</p>)}
        {!messages.length && <p>Describe your video. I’ll ask about anything that is missing before writing.</p>}
        {writes && !!rows.length && !text && <div className="ag-prompts" role="group" aria-label="Suggested changes">
          {REFINE_PROMPTS.map(prompt => <Button key={prompt} disabled={busy} onClick={() => { set({ text: prompt }); field.current?.focus(); }}>{prompt}</Button>)}
        </div>}
        <Button disabled={busy} onClick={startOver}>New chat</Button>
      </section>}
      {(look.clip || look.intro || look.captions) && <p>
        {[look.intro, look.captions, look.clip?.color].filter(Boolean).join(' · ')}
        <Button disabled={busy} onClick={() => set({ look: {} })}>Clear style</Button>
      </p>}
      {film && !avatar && !rows.some(r => r.picture || r.example || r.heading?.trim()) &&
        <p className="small muted">Add a picture, scene title or presenter to see the cinematic movement.</p>}
      <div className="ag-note">
        {configured && <label className="pg-choice"><input type="checkbox" disabled={busy} checked={localOnly}
          onChange={e => set({ localOnly: e.target.checked })} />Keep my exact words and divide them into scenes locally</label>}
        {writes ? <p className="small muted">{source?.adapter.manifest.location === 'browser'
          ? 'Free on this device. Review the draft for accuracy.' : 'Your writer does not report a price before it runs.'}</p>
          : sample && brief === sample.prompt && !files.attached
            ? <p className="small muted">This example includes editable narration, titles and pictures. Replace the brief to use your own script.</p>
            : <p className="small muted">Your words become the scenes on this device. <a href="#/settings?stage=script">Choose a script source</a></p>}
        {!!rows.length && !chat && <p className="small muted">Drafting again replaces the storyboard. You can undo this change.</p>}
      </div>
      {avatarId && !avatar && <Button disabled={busy} onClick={() => set({ avatarId: null })}>Clear unavailable avatar</Button>}
      {kitId && !kit && <Button disabled={busy} onClick={() => onKit(null)}>Clear unavailable brand</Button>}
      {draft.warning && <Notice tone="warn">Only the text was restored. Open a saved draft or reattach your files before opening Studio.
        <Button disabled={busy} onClick={draft.clearWarning}>Dismiss</Button>
      </Notice>}
      <div className="ag-revisions">
        <Button disabled={!edits.canUndo || busy} onClick={edits.undo}>Undo scene change</Button>
        <Button disabled={!edits.canRedo || busy} onClick={edits.redo}>Redo scene change</Button>
        {!chat && !!(rows.length || text || files.attached) && <Button disabled={busy} onClick={startOver}>New storyboard</Button>}
      </div>
      {!!rows.length && <section className="ag-plan" aria-labelledby="ag-plan" inert={busy}>
        <header><h2 id="ag-plan" tabIndex={-1}>Storyboard</h2>
          <span>{plural(rows.length, 'scene')}, about {plural(seconds, 'second')}</span>
          <Button onClick={() => showPreview(true)}>Preview storyboard</Button>
        </header>
        {preview && <BoardPreview board={board} close={() => showPreview(false)} />}
        {!avatarId && !narration && <label className="field"><span>Silent video length</span>
          <select className="input" value={board.silentSeconds ?? 0}
            onChange={e => set({ silentSeconds: Number(e.target.value) })}>
            <option value={0}>Fit to words and pictures</option>
            {LENGTHS.map(n => <option key={n} value={n}>{lengthName(n)}</option>)}
          </select>
          {!!board.silentSeconds && board.silentSeconds < rows.length &&
            <small>Allowing one second per scene makes this video {seconds} seconds long.</small>}
        </label>}
        <label className="field"><span>Title</span><input className="input" maxLength={120} value={title}
          onChange={e => set({ title: e.target.value }, 'title')} /></label>
        <p className="small muted">{pictures?.adapter.image ?
          <>{pictures.adapter.manifest.name} · {quote(1)} per picture{missing.length > 1 ? ' · ' + quote(missing.length) + ' for ' + missing.length + ' missing pictures' : ''}. Recover completed pictures from Saved drafts.</>
          : <>To illustrate the storyboard, <a href="#/settings?stage=image">choose an image source</a>.</>}</p>
        <Scenes board={board} lengths={lengths} change={change} fail={task.fail} picture={picture}
          illustrate={pictures?.adapter.image ? illustrate : undefined} rewrite={writes ? rewrite : undefined} />
        <p className="small muted">{narration ? 'Check the voice and generate narration in Studio.' : avatarId
          ? 'Choose a voice in Studio to narrate these scenes.' : 'Your Studio copy will have timed, silent scenes. You can add a voice in Studio.'}</p>
        <footer>
          {pictures?.adapter.image && <Button disabled={!missing.length} onClick={() => void illustrate(missing)}>Illustrate missing scenes</Button>}
          <Button onClick={() => { const added = panel(); change([...rows, added], added.id); }}><Plus size={16} />Add a scene</Button>
          <Button variant="primary" onClick={() => void open()}>Open in the studio<ArrowRight size={16} /></Button>
        </footer>
      </section>}
    </div>
    <div inert={busy}><Rows onIdea={idea => {
      set({ text: idea });
      scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      field.current?.focus({ preventScroll: true });
    }} /></div>
  </AppPage>;
}
