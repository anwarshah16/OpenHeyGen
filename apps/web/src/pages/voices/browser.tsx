import { hasConsent, voiceSpeedRange } from '@openheygen/studio-core';
import { AvatarVoices } from './assign.tsx';
import { useCollection } from '../../services.tsx';
import type { Voice, VoiceChoice } from '@openheygen/contracts';
import { Button, EmptyState, Notice } from '@openheygen/ui-theme';
import { AudioLines, Cable, Check, ChevronDown, Clapperboard, Copy, Heart, Mic, Pause, Play, Plus, RefreshCw, SlidersHorizontal, UserRound, WandSparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useApp, useProjects } from '../../services.tsx';
import { VoiceLabDialog,type LabMode } from './lab.tsx';
import { localPreview, localVoiceId } from '../../lib/voice/local.ts';
import { watchVoiceWithdrawals } from '../../lib/voice/withdrawal.ts';
import { ModuleSetup } from '../../lib/local-module.tsx';
import { Pop } from '../avatars/pop.tsx';
import { PillTabs } from '../avatars/sheet.tsx';
import { CardMenu } from '../common/card-menu.tsx';
import { money, plural } from '../common/format.ts';
import { draftProject, openNew } from '../common/projects.ts';
import { DataNote, SetupNotice, useVoices, voiceChoice } from '../common/sources.tsx';
import { Loading, SearchBox } from '../common/ui.tsx';
import { messageOf } from '../common/use-task.ts';
import { rankVoices } from './match.ts';
import { usePreview } from './preview.ts';
import { loadLiked, saveLiked, speech, tag, TAGS, unique, type Tag } from './tags.ts';
import './voices.css';

const PAGE = 60; const RECENT = 3; const SAMPLE = 'Hello. This is how I sound when I read your script.';
type Tab = 'avatar' | 'mine' | 'library';
/** Voices of the chosen source. With onMark a row can be selected, without it a row starts a new video. */
export function VoiceBrowser({ marked, onMark }: { marked?: VoiceChoice | null; onMark?: (v: VoiceChoice) => void }) {
  const { store, toast, settings, updateSettings, bound, setLocalVoiceReady } = useApp(); const [lab,setLab]=useState<LabMode|null>(null); const projects = useProjects();
  // A saved sample can still be played or withdrawn without a paired computer.
  const { source, voices, loading, error, reload: refreshList } = useVoices(true);
  const offline = settings.sources.voice === localVoiceId && !bound('voice');
  const range = voiceSpeedRange(source);
  const preview = usePreview();
  const reload = () => { preview.clear(); refreshList(); };
  const [tab, setTab] = useState<Tab>('library'); const [query, setQuery] = useState(''); const [language, setLanguage] = useState(''); const [accent, setAccent] = useState('');
  const [genders, setGenders] = useState<string[]>([]); const [freeOnly, setFreeOnly] = useState(false); const [limit, setLimit] = useState(PAGE); const [liked, setLiked] = useState(loadLiked);
  const [match,setMatch]=useState('');
  const [tags,setTags]=useState<Partial<Record<Tag,string>>>({});
  useEffect(() => setLimit(PAGE), [tab, query, language, accent, genders, tags, freeOnly, match]);
  const avatars = useCollection('avatars')?.filter(hasConsent) ?? [];
  const [collection,setCollection]=useState('all');
  const id = source?.adapter.manifest.id ?? ''; const stage = source?.adapter.voice; const text = query.trim().toLowerCase();
  useEffect(() => {
    const refresh = () => setLiked(loadLiked());
    window.addEventListener('storage', refresh);
    window.addEventListener('voice-favorites', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('voice-favorites', refresh);
    };
  }, []);
  useEffect(() => { preview.clear(); }, [preview.clear, id]);
  useEffect(() => {
    if (!stage?.lab?.isRevoked) return;
    return watchVoiceWithdrawals(id, () => {
      preview.clear();
      refreshList();
    });
  }, [id, stage, preview.clear, refreshList]);
  const cost = (v: Voice) => stage?.estimate({ text: SAMPLE, voiceId: v.id, speed: 1 }, source?.credentials) ?? { usd: null, note: 'not known' };
  const free = (v: Voice) => Boolean(v.previewUrl) || cost(v).usd === 0;
  const all = voices ?? []; const key = (v: Voice) => `${id}:${v.id}`;
  const matches = (v: Voice) => { const s = speech(v); return TAGS.every(([k])=>!tags[k]||tag(v,k)===tags[k])&&(!language || s.language === language) && (!accent || s.accent === accent) && (!genders.length || genders.includes(v.gender ?? '')) && (!freeOnly || free(v)) && (!text || [v.name, v.description, v.language, v.gender, v.age, v.style, v.use, ...TAGS.map(([k]) => tag(v, k)), s.language, s.accent].some((x) => x?.toLowerCase().includes(text))); };
  const matched=tab === 'library' ? avatars.find(a=>a.id===match) : undefined;
  const ranked = useMemo(() => rankVoices(all, matched?.voiceDescription ?? ''), [matched?.voiceDescription, voices]);
  const inCollection = (v:Voice) => {
    const favorite = liked.includes(key(v));
    if (collection === 'favorites') return favorite;
    if (collection === 'owned') return v.owned;
    if (collection === 'saved') return v.saved;
    return favorite || v.owned || v.saved;
  };
  const shown = ranked.filter(({ voice: v }) => matches(v) && (tab !== 'mine' || inCollection(v)));
  const recent = useMemo(() => {
    const used = [...projects ?? []].sort((a, b) => b.updatedAt - a.updatedAt).flatMap((p) => p.scenes.flatMap((s) => (s.voice?.providerId === id ? [s.voice.voiceId] : [])));
    return [...new Set(used)].flatMap((v) => voices?.find((x) => x.id === v) ?? []).slice(0, RECENT);
  }, [projects, voices, id]);
  const recentMatches = recent.filter(matches);
  const needsSpeech = id !== localVoiceId && all.some(v => !v.previewUrl);
  const filters = Object.values(tags).filter(Boolean).length + genders.length + (freeOnly ? 1 : 0);
  const play = (v: Voice) => void preview.toggle(key(v), async (ctx) => {
    if (stage?.lab?.isRevoked?.(v.id)) throw Error('This voice was withdrawn. Choose another voice.');
    if (id === localVoiceId) return localPreview(v.id);
    if (v.previewUrl) return v.previewUrl;
    if (!source || !stage) throw new Error('Choose a voice source first.');
    const estimate = cost(v);
    if ((estimate.usd !== 0 || source.adapter.manifest.location === 'remote') &&
      !window.confirm(`Send the sample text to ${source.adapter.manifest.name} for speech? Estimated cost is ${money(estimate)}`)) throw new Error('Sample cancelled.');
    return (await stage.speak({ text: SAMPLE, voiceId: v.id, speed: 1 }, { credentials: source.credentials, ...ctx })).audio;
  });
  const use = (v: Voice) => void openNew(store, draftProject({ voice: voiceChoice(id, v) })).catch((e: unknown) => toast(messageOf(e)));
  const like = (v: Voice) => { const next = liked.includes(key(v)) ? liked.filter((k) => k !== key(v)) : [...liked, key(v)]; try { saveLiked(next); } catch { toast('Cannot update favorites. Check browser storage.'); } };
  const row = (v: Voice, where: string, terms: string[] = []) => { const s = speech(v); const on = marked?.providerId === id && marked.voiceId === v.id; const playing = preview.playing === key(v); const busy = preview.loading === key(v); const kept = liked.includes(key(v)); const details = [terms.length ? `Matches ${terms.join(' and ')}` : '', v.owned ? 'Owned' : v.saved ? 'Saved with provider' : '', v.description, s.language, v.gender, tag(v, 'style'), tag(v, 'use')].filter(Boolean).join(', ') || 'No details given';
    const name = <><span className="vo-name"><b>{v.name}</b>{s.accent ? <em>{s.accent}</em> : null}</span><small title={details}>{details}</small></>;
    return <li key={`${where}:${v.id}`} className={on ? 'vo-on' : undefined}>
      <button type="button" className="vo-play" aria-label={busy ? `Cancel sample of ${v.name}` : playing ? `Stop ${v.name}` : free(v) ? `Play ${v.name}` : `Create and play a sample of ${v.name}`} aria-busy={busy} onClick={() => play(v)}>{playing ? <Pause size={14} fill="currentColor" aria-hidden="true" /> : busy ? <i className="pg-spin" /> : <Play size={14} fill="currentColor" aria-hidden="true" />}</button>
      {onMark && !offline ? <button type="button" className="vo-text" aria-pressed={on} onClick={() => onMark({ ...voiceChoice(id, v), ...(marked ? { speed: Math.max(range.min, Math.min(range.max, marked.speed)), volume: marked.volume, pitch: marked.pitch, pauseSec: marked.pauseSec, tuning: id === marked.providerId && source && stage?.tuning?.(source.credentials) ? marked.tuning : undefined } : {}) })}>{name}</button> : <div className="vo-text">{name}</div>}
      {on ? <Check size={16} className="vo-tick" aria-hidden="true" /> : null}
      <span className={`vo-cost ${free(v) ? 'vo-free' : ''}`} title={v.previewUrl ? 'A ready-made sample' : money(cost(v))}>{free(v) ? 'Free sample' : cost(v).usd === null ? 'Cost unknown' : 'Paid sample'}</span>
      {onMark || offline ? null : <button type="button" className="ppl-pill vo-use" aria-label={`Use ${v.name} in a new video`} onClick={() => use(v)}>Use</button>}
      <button type="button" className="vo-like" aria-pressed={kept} aria-label={kept ? `Remove ${v.name} from my voices` : `Keep ${v.name} in my voices`} title={kept ? 'Remove from my voices' : 'Keep in my voices'} onClick={() => like(v)}><Heart size={16} fill={kept ? 'currentColor' : 'none'} aria-hidden="true" /></button>
      <CardMenu name={v.name} className="vo-more" actions={[
        ...(onMark || offline ? [] : [{ label: 'New video', icon: Clapperboard, onSelect: () => use(v) }]),
        { label: stage?.lab ? 'Voice tools' : 'Set up voice tools', icon: Mic, onSelect: () => { preview.stop(); setLab(v); } },
      ]} />
    </li>; };

  return <div className="vo">
    <div className="ppl-bar"><PillTabs label="Voices" value={tab} onChange={(next) => { setTab(next); setCollection('all'); setQuery(''); setLanguage(''); setAccent(''); setTags({}); setGenders([]); setFreeOnly(false); preview.stop(); }} options={[{ value: 'avatar', label: 'Avatar Voices' }, { value: 'mine', label: 'My Voices' }, { value: 'library', label: 'Library' }]} />
      <SearchBox label={tab === 'avatar' ? 'Search avatars and assigned voices' : 'Search voices'} value={query} onChange={setQuery} />
      <Pop label="New voice" className="ppl-pill" trigger={<><Plus size={16} aria-hidden="true" />New voice</>}>{(close) => <div className="ppl-menu">
        <button type="button" onClick={()=>{preview.stop();close();setLab('local')}}><Mic size={18} aria-hidden="true" />Clone on this computer</button>
        {id !== localVoiceId && <button type="button" onClick={()=>{
          close(); setTab('mine'); setCollection('owned'); setQuery('');
          setLanguage(''); setAccent(''); setTags({}); setGenders([]); setFreeOnly(false);
          updateSettings({sources:{...settings.sources,voice:localVoiceId}});
        }}><AudioLines size={18} aria-hidden="true" />Switch to my local voices</button>}
        {id !== localVoiceId && stage?.lab && <><button type="button" onClick={()=>{preview.stop();close();setLab('clone')}}><Copy size={18} aria-hidden="true" />Clone a voice</button><button type="button" onClick={()=>{preview.stop();close();setLab('design')}}><WandSparkles size={18} aria-hidden="true" />Design a voice</button></>}
        <a href="#/settings?stage=voice"><Cable size={18} aria-hidden="true" />{
          id !== localVoiceId && stage?.lab ? 'Connect a source' : 'Connect a provider for voice design or training'
        }</a></div>}</Pop></div>
     {lab&&<VoiceLabDialog mode={lab} close={()=>setLab(null)} reload={reload}/>}
    {!lab && id === localVoiceId && all.length > 0 && <ModuleSetup id={localVoiceId} onReady={setLocalVoiceReady}/>}
    {offline ? <p className="vo-note">You can play and withdraw saved voices here. Connect your computer and finish setup to generate speech.</p>
      : <SetupNotice stage="voice" purpose="Listing voices" />}
    {error ? <Notice tone="danger">{error} <a href="#/settings?stage=voice">Check AI sources</a></Notice> : null}
    {preview.error ? <Notice tone="danger">{preview.error}</Notice> : null}
    {tab === 'avatar' ? <AvatarVoices query={query} voices={offline ? [] : all} provider={id} onMark={onMark}/>
      : !source ? <EmptyState icon={<AudioLines />} title="No voices to show yet" action={<a className="btn btn-primary" href="#/settings?stage=voice">Set up a voice source</a>}>Voices come from a program on your computer or from a service where you have an account. Pick one, test the connection, then come back.</EmptyState>
      : loading ? <Loading label="Getting the voice list" /> : !voices ? <div><Button onClick={reload}><RefreshCw size={16} />Try again</Button></div>
      : !all.length && id === localVoiceId ? <EmptyState icon={<Mic />} title="Create your first local voice" action={<Button variant="primary" onClick={()=>setLab('local')}>Clone on this computer</Button>}>Use a clear 5–15 second recording to read scripts or convert your speech. Set up the free voice model first.</EmptyState>
      : !all.length ? <EmptyState icon={<AudioLines />} title="This source has no voices" action={<Button onClick={reload}><RefreshCw size={16} />Refresh list</Button>}>Add a voice at {source.adapter.manifest.name}, then refresh the list.</EmptyState> : <>
        {tab === 'library' ? <section className="vo-top"><header><div><h2>{matched?.voiceDescription ? 'Voice matches' : !matched && recentMatches.length ? 'Used before' : 'Voice library'}</h2><p>{!matched && recentMatches.length ? 'Voices from your projects, newest first.' : avatars.length ? 'Choose an avatar to sort by its voice preferences.' : 'Pick a voice to hear a sample.'}</p></div>
          {!!avatars.length && <select style={{maxWidth:'45%'}} aria-label="Match an avatar" className="input" value={match} onChange={e=>setMatch(e.target.value)}><option value="">Match an avatar</option>{avatars.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>}<button type="button" className="vo-link" onClick={reload}><RefreshCw size={14} aria-hidden="true" />Refresh</button></header>
          {matched?<p>{matched.voiceDescription ? 'Ranked by your preferences · ' + matched.voiceDescription : 'Add a description in Avatar Voices to rank voices.'}</p>:null}
          {!matched && recentMatches.length ? <ul className="vo-list">{recentMatches.map((v) => row(v, 'recent'))}</ul> : null}</section> : null}
        {tab === 'mine' && <select aria-label="My voice collection" className="input" value={collection} onChange={e => setCollection(e.target.value)}>
          <option value="all">All my voices</option><option value="favorites">Favorites on this device</option>
          {all.some(v=>v.owned) && <option value="owned">Owned by me</option>}
          {all.some(v=>v.saved) && <option value="saved">Saved with provider</option>}
        </select>}
        {preview.loading && <p className="vo-note" role="status">{preview.progress?.note || 'Preparing a sample…'} Press the sample again to cancel.</p>}
        {(needsSpeech || id === localVoiceId || source.adapter.manifest.location === 'browser') && <div className="vo-note">
          {needsSpeech && <p>Playing a voice without a preview creates a short sample. You can check any charge before sending the text.</p>}
          <DataNote stage="voice" />
        </div>}
        <div className="vo-filters"><span aria-live="polite">{plural(shown.length, 'voice')}</span>
          <Choices label="Language" all="All languages" value={language} options={unique(all.map((v) => speech(v).language))} onChange={(v) => { setLanguage(v); setAccent(''); }} />
          <Choices label="Accent" all="All accents" value={accent} options={unique(all.filter((v) => !language || speech(v).language === language).map((v) => speech(v).accent))} onChange={setAccent} />
          <Pop label={`Filters, ${filters} on`} className="ppl-pill" width={300} trigger={<><b className="vo-count">{filters}</b>Filters<SlidersHorizontal size={14} aria-hidden="true" /></>}>{() => <div className="vo-filter"><h3>Filters</h3>
            {unique(all.map((v) => v.gender)).length ? <fieldset><legend>Voice type</legend>{unique(all.map((v) => v.gender)).map((g) => <label key={g}><input type="checkbox" checked={genders.includes(g)} onChange={(e) => setGenders(e.target.checked ? [...genders, g] : genders.filter((x) => x !== g))} />{g[0]!.toUpperCase() + g.slice(1)}</label>)}</fieldset> : null}
            <fieldset><legend>Samples</legend><label><input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} />Free sample only</label></fieldset>
            {all.some(v=>v.age||v.style||v.use) && <fieldset><legend>Age, style and use</legend>{TAGS.map(([k,label])=>{
              const options=unique(all.map(v=>tag(v,k)));
              return !options.length ? null : <label key={k}>{label}<select aria-label={label} value={tags[k]||''} onChange={e=>setTags({...tags,[k]:e.target.value})}><option value="">All</option>{options.map(x=><option key={x}>{x}</option>)}</select></label>
            })}</fieldset>}</div>}</Pop></div>
        {shown.length ? <ul className="vo-list">{shown.slice(0, limit).map(({ voice, terms }) => row(voice, 'all', terms))}</ul>
          : tab === 'mine' && !all.some(inCollection) ? <EmptyState icon={<Heart />} title="No voices kept yet">Press the heart beside a voice in the library to keep it here.</EmptyState> : <EmptyState icon={<AudioLines />} title="No voices match">Change the search or filters.</EmptyState>}
        {shown.length > limit ? <Button className="vo-all" onClick={() => setLimit((l) => l + PAGE)}>Show more</Button> : null}</>}
  </div>;
}
function Choices({ label, all, value, options, onChange }: { label: string; all: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return <Pop label={`${label}: ${value || all}`} className="ppl-pill" width={220} trigger={<><span>{value || all}</span><ChevronDown size={14} aria-hidden="true" /></>}>{(close) => <Search label={label} all={all} value={value} options={options} onPick={(v) => { onChange(v); close(); }} />}</Pop>;
}
function Search({ label, all, value, options, onPick }: { label: string; all: string; value: string; options: string[]; onPick: (v: string) => void }) {
  const [query, setQuery] = useState(''); const found = options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="vo-search"><input type="search" className="input" aria-label={`Search: ${label}`} placeholder="Type to search" value={query} onChange={(e) => setQuery(e.target.value)} />
    <div className="ppl-menu">{['', ...found].map((o) => <button key={o} type="button" aria-pressed={o === value} onClick={() => onPick(o)}>{o || all}{o === value ? <Check size={14} aria-hidden="true" /> : null}</button>)}</div>
    {found.length ? null : <p>{options.length ? 'Nothing found.' : `This source does not say the ${label.toLowerCase()}.`}</p>}</div>;
}
