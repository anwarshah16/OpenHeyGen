/** The Voice tab: what is said, who says it, and two parts that open inside the card. */
import {
  AudioLines,
  Check,
  ChevronDown,
  Info,
  Megaphone,
  Mic,
  Settings,
  TriangleAlert,
  Video,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { VoiceChoice } from '@openheygen/contracts'
import { voiceSpeedRange } from '@openheygen/studio-core'
import { insertPause } from '../../editor/words.ts'
import { localLanguages, localVoiceId } from '../../lib/voice/local.ts'
import { directionIssue, narration, voiceSourceKey, type NarrationCache } from '../../lib/voice/narrate.ts'
import { watchVoiceWithdrawals } from '../../lib/voice/withdrawal.ts'
import { EditBar, OpenEdit } from '../../modules/common/edits.tsx'
import useUndo from '../../modules/common/vendor/use-undo.ts'
import { pronunciations } from '../glossary/apply.ts'
import { termStore } from '../glossary/terms.ts'
import { useApp } from '../../services.tsx'
import { VoiceDialog } from '../voices/dialog.tsx'
import { PlayVoice } from '../voices/sample.tsx'
import { SpeakerControls } from '../voices/tuning.tsx'
import { money } from '../common/format.ts'
import { readDocument, writeDraft } from '../common/draft-text.ts'
import { DataNote, SetupNotice, voiceChoice } from '../common/sources.tsx'
import { progressText, useTask } from '../common/use-task.ts'
import { CloudUp, Slant } from '../../shell/icons.tsx'

import { Drop, Switch } from './drop.tsx'
import { Kept, useKept } from './kept.ts'

const USUAL = { speed: 1, volume: 1, enhance: false, delivery: 0, pitch: 0, pauseSec: 0 }
const DRAFT = 'creative-voice'
const languageNames = new Intl.DisplayNames('en', { type: 'language' })
type Controls = {
  voice: VoiceChoice | null
  levels: typeof USUAL
  target: number
  language: string
  scriptLanguage?: string
  compare: VoiceChoice[] | null
  takes: number
}
type Result = { key: string; blob: Blob }
type Panel = 'settings' | 'compare' | null
type SettingsPage = 'Settings' | 'Delivery'
type Draft = { inputs: Controls & { text: string }; result: Result | null; part: Panel; page: SettingsPage }
function initial() {
  try {
    const v = JSON.parse(localStorage.getItem('voice-defaults-v1') || 'null')
    if (
      v &&
      Number.isFinite(v.speed) &&
      v.speed >= 0.5 &&
      v.speed <= 2 &&
      (v.pitch === undefined || (Number.isFinite(v.pitch) && Math.abs(v.pitch) <= 6)) &&
      (v.pauseSec === undefined || v.pauseSec === 0 || (Number.isFinite(v.pauseSec) && v.pauseSec >= .1 && v.pauseSec <= 3)) &&
      typeof v.enhance === 'boolean' &&
      Number.isFinite(v.volume) &&
      v.volume >= 0 &&
      v.volume <= 1 &&
      [0, 1, 2].includes(v.delivery)
    )
      return { ...USUAL, ...v } as typeof USUAL
  } catch { return USUAL }
  return USUAL
}
async function videoLength(file: File, signal: AbortSignal) {
  signal.throwIfAborted()
  const el = document.createElement('video')
  el.preload = 'metadata'
  const src = URL.createObjectURL(file)
  let abort: () => void
  const ready = new Promise<void>((ok, no) => {
    abort = () => no(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    el.onloadedmetadata = () => ok()
    el.onerror = () => no(Error('Cannot read the clip length.'))
    el.src = src
  })
  try {
    await ready
    if (!Number.isFinite(el.duration) || el.duration < 0.25 || el.duration > 600)
      throw Error('Choose a clip from 0.25 seconds to 10 minutes.')
    return el.duration
  } finally {
    signal.removeEventListener('abort', abort!)
    el.removeAttribute('src')
    el.load()
    URL.revokeObjectURL(src)
  }
}

export function VoiceCard({ id, text, onText }: { id: string; text: string; onText: (t: string) => void }) {
  const app = useApp(),
    task = useTask(),
    file = useRef<HTMLInputElement>(null)
  const source = app.bound('voice')
  const current = source?.adapter
  const sourceKey = JSON.stringify(voiceSourceKey(source))
  const cache = useMemo<NarrationCache>(() => ({ key: '', parts: [] }), [sourceKey])
  const initialVoice = current?.manifest.location === 'browser' ? current.voice?.defaultVoice : undefined
  // A page can hand over a voice, such as one that was just cloned.
  const picked = useContext(Kept).get('voice.picked') as VoiceChoice | undefined
  const [kept, keep] = useKept<Controls>('voice.controls', {
    voice: picked ?? (initialVoice && current ? voiceChoice(current.manifest.id, initialVoice) : null),
    levels: initial(), target: 0, language: '', compare: null, takes: 1,
  })
  const [{ past, present, future }, history] = useUndo({ ...kept, text })
  const { voice, levels, target, language, scriptLanguage, compare, takes } = present
  const spokenLanguage = current?.manifest.id === localVoiceId ? scriptLanguage : undefined
  // The page also writes the script when someone clicks an example or clears the tab.
  useEffect(() => {
    if (present.text !== text) history.set({ ...present, text })
  }, [present, text, history.set])
  useEffect(() => { keep({ voice, levels, target, language, scriptLanguage, compare, takes }) }, [voice, levels, target, language, scriptLanguage, compare, takes, keep])
  const edits = {
    ...history,
    undo: () => { if (past.length) onText(past.at(-1)!.text); history.undo() },
    redo: () => { if (future.length) onText(future[0]!.text); history.redo() },
  }
  const patch = (fields: Partial<Controls>) => history.set({ ...present, text, ...fields })
  const setVoice = (voice: VoiceChoice) => patch({ voice })
  const adapt = (target: number) => patch({ target })
  const [choosing, choose] = useState(false)
  const [result, save] = useKept<Result | null>('voice.result', null)
  const [previewBusy, setPreviewBusy] = useState(false)
  useEffect(() => {
    if (!current?.voice?.lab?.isRevoked) return
    const provider = current.manifest.id
    return watchVoiceWithdrawals(provider, removed => {
      const matches = (v: VoiceChoice | null) => v?.providerId === provider && v.voiceId === removed
      const selected = matches(present.voice)
      if (!selected && !present.compare?.some(matches)) return
      if (selected) {
        task.cancel()
        cache.key = ''
        cache.parts = []
        save(null)
        app.toast('This voice was withdrawn. Choose a new speaker.')
      }
      history.set({ ...present, voice: selected ? null : present.voice, compare: present.compare?.filter(v => !matches(v)) ?? null })
    })
  }, [current, present, cache, save, task.cancel, history.set, app.toast])
  const [url, show] = useState('')
  const clip = useRef<HTMLInputElement>(null)
  const script = useRef<HTMLTextAreaElement>(null)
  const addPause = () => {
    const next = insertPause(text, script.current?.selectionStart || text.length)
    onText(next.script)
    requestAnimationFrame(() => {
      script.current?.focus()
      script.current?.setSelectionRange(next.cursor, next.cursor)
    })
  }
  const range = voiceSpeedRange(source)
  const clamp = (v: number) => Math.min(range.max, Math.max(range.min, v))
  const speed = clamp(clamp(levels.speed) * ([1, .88, 1.12][levels.delivery] ?? 1))
  const withdrawn = voice && voice.providerId === current?.manifest.id && current.voice?.lab?.isRevoked?.(voice.voiceId)
  const directed = voice && !withdrawn && voice.providerId === current?.manifest.id ? {
    ...voice, speed, volume: levels.volume, pitch: levels.pitch, pauseSec: levels.pauseSec,
  } : null
  const issue = directed && source ? directionIssue(source, directed) : null
  const terms = termStore.use()
  const languages = useMemo(() => [...new Set(terms.flatMap(term => term.say.map(entry => entry.language)).filter(Boolean))].sort(), [terms])
  const pronounce = useMemo(() => pronunciations(terms, language), [terms, language])
  const words = pronounce(text)
  const key = JSON.stringify([sourceKey, words, directed, levels.enhance, target, ...(spokenLanguage ? [spokenLanguage] : [])])
  const blob = result?.key === key ? result.blob : null
  // A full preview can supply the very same paid take for the export, even after a local pitch or timing edit.
  const previewText = words.trim().slice(0, 175)
  const fullPreview = !!previewText && previewText === words.trim()
  useEffect(() => () => task.cancel(), [key, task.cancel])
  useEffect(() => {
    if (!blob) return
    const src = URL.createObjectURL(blob)
    show(src)
    return () => URL.revokeObjectURL(src)
  }, [blob])
  const generate = () =>
    task.run(async (ctx) => {
      const stage = source?.adapter.voice
      if (!source || !stage) throw Error('Set up a voice source first.')
      if (!directed || directed.providerId !== source.adapter.manifest.id) {
        choose(true)
        return
      }
      if (issue) throw Error(issue)
      await source.adapter.prepare?.({ credentials: source.credentials, ...ctx })
      ctx.signal.throwIfAborted()
      // A deliberate second take requests new speech. Reuse the last recording for local adjustments.
      const next = blob ? { key: '', parts: [] } : cache
      const { count, estimate, make } = narration(stage, directed, words, next, spokenLanguage, source.credentials)
      if (!count && !next.parts.length) throw Error('Enter words before adding a pause.')
      if (
        count &&
        (source.adapter.manifest.location === 'remote' || estimate.usd !== 0) &&
        !confirm(`Send this text to ${source.adapter.manifest.name} in ${count} ${count === 1 ? 'part' : 'parts'}? Estimated cost is ${money(estimate)}`)
      ) return
      const wav = await make({ credentials: source.credentials, ...ctx }, { wav: true, target, enhance: levels.enhance, volume: levels.volume })
      ctx.signal.throwIfAborted()
      if (next !== cache) Object.assign(cache, next)
      save({ blob: wav, key })
      await app.store.addAsset({ kind: 'audio', name: 'Voice · ' + text.slice(0, 50), blob: wav, creative:{kind:'voice'} })
      app.toast('Saved voice to Media')
    })
  const [part, setPart] = useKept<Panel>('voice.part', null)
  const [page, setPage] = useKept<SettingsPage>('voice.page', 'Settings')
  const flip = (p: 'settings' | 'compare') => setPart((now) => (now === p ? null : p))
  return (
    <div className={`cr-card cr-voice ${part ? 'cr-open' : ''}`}>
      <p>Turn your script into a voiceover you can download or use in a video.</p>
      <SetupNotice stage="voice" purpose="Making a voiceover" />
      {app.settings.sources.voice === localVoiceId && <a href="#/voices">Set up or manage local voices</a>}
      <div className="cr-adds">
        <div className="cr-who">
          <PlayVoice label="Preview voice" voice={directed} text={previewText || undefined} enhance={levels.enhance} onChoose={() => choose(true)}
            language={spokenLanguage} rendered={blob} target={fullPreview ? target : 0} cache={fullPreview ? cache : undefined}
            disabled={task.busy} onBusy={setPreviewBusy} />
          <button type="button" onClick={() => choose(true)}>
            <b>{directed?.name ?? 'Pick a voice'}</b>
          </button>
        </div>
        <input
          hidden
          ref={file}
          type="file"
          accept=".txt,.md,.srt,.vtt"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void task.run(async ({ signal }) => {
              const script = await readDocument(f)
              signal.throwIfAborted()
              onText(script)
            })
            e.target.value = ''
          }}
        />
        <button className="cr-add cr-up" disabled={task.busy} onClick={() => file.current?.click()}>
          <i>
            <CloudUp size={20} />
          </i>
          <span>
            <b>Upload script</b>
          </span>
        </button>
        {choosing ? (
          <VoiceDialog
            open
            value={directed}
            onClose={() => choose(false)}
            onPick={(v) => {
              setVoice(v)
              choose(false)
            }}
          />
        ) : null}
      </div>
      <textarea
        id={id}
        ref={script}
        aria-label="Script"
        placeholder="Type or paste the words you want to hear, or let Script Writer start them for you..."
        value={text}
        onChange={(e) => onText(e.target.value)}
      />
      <div className="pg-row">
        <EditBar id={DRAFT} edits={edits} disabled={task.busy} data={{ inputs: { ...present, text }, result: blob ? result : null, part, page }} />
        <OpenEdit<Draft> id={DRAFT} disabled={task.busy} load={({ inputs, result, part, page }) => {
          setPart(part)
          setPage(page)
          history.reset(inputs)
          onText(inputs.text)
          save(result)
        }} />
      </div>
      {current?.manifest.id === localVoiceId && <label className="pg-row">
        Script language
        <select className="input" value={spokenLanguage ?? ''} onChange={e => patch({scriptLanguage:e.target.value})}>
          <option value="">Use the saved voice language</option>
          {localLanguages.map(code => <option key={code} value={code}>{languageNames.of(code)}</option>)}
        </select>
      </label>}
      {languages.length > 0 && <label className="pg-row">
        Pronunciation rules
        <select className="input" value={language} onChange={e => patch({ language: e.target.value })}>
          <option value="">All-language rules only</option>
          {languages.map(language => <option key={language}>{language}</option>)}
        </select>
      </label>}
      <div className="cr-tools">
        <button type="button" className="cr-tool" disabled={!text.trim()} onClick={addPause}>Add pause</button>
        <a className="cr-tool" href="#/glossary/terms">Pronunciations</a>
        <Drop
          label="Script Writer"
          className="cr-tool"
          align="start"
          gap={4}
          above
          box
          width={362}
          panel="cr-writer"
          trigger={
            <>
              <WandSparkles size={14} aria-hidden="true" />
              Script Writer
            </>
          }
        >
          {(close) => <Writer onText={onText} close={close} />}
        </Drop>
        <button
          type="button"
          className="cr-tool"
          aria-expanded={part === 'settings'}
          onClick={() => flip('settings')}
        >
          <Settings size={14} aria-hidden="true" />
          Voice Settings
        </button>
        <button
          type="button"
          className="cr-tool"
          aria-expanded={part === 'compare'}
          onClick={() => flip('compare')}
        >
          <Slant size={14} aria-hidden="true" />
          Compare
        </button>
        <input
          type="file"
          hidden
          ref={clip}
          accept="video/*"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void task.run(async ({ signal }) => {
              const length = await videoLength(f, signal)
              signal.throwIfAborted()
              adapt(length)
            })
          }}
        />
        <button
          type="button"
          className="cr-tool"
          role="switch"
          aria-checked={!!target}
          disabled={task.busy}
          title="Fit to the duration of your clip while keeping the selected pitch."
          onClick={() => (target ? adapt(0) : clip.current?.click())}
        >
          <Video size={14} aria-hidden="true" />
          Video-adaptive {target ? target.toFixed(1) + 's' : ''}
          <i aria-hidden="true" />
        </button>
        <button
          className="cr-go"
          disabled={(!text.trim() || !current?.voice || !!issue || previewBusy) && !task.busy}
          onClick={task.busy ? task.cancel : () => void generate()}
        >
          {task.busy ? 'Cancel' : directed ? blob ? 'Generate again' : 'Generate' : 'Pick a voice'}
        </button>
      </div>
      <DataNote stage="voice" />
      {withdrawn && <p role="alert">This voice was withdrawn. Choose another voice.</p>}
      {issue && <p role="alert">{issue}</p>}
      {voice && !withdrawn && !directed && <p role="status">Choose a voice from this source or <a href="#/settings?stage=voice">reconnect {voice.name}</a>.</p>}
      {target > 0 && <p className="small muted">The clip can be half to twice the spoken length after pauses. Pitch stays as selected.</p>}
      {target > 0 && !fullPreview && !blob && <p className="small muted">The preview plays an excerpt. Generate the full script to hear it fit the clip.</p>}
      {words !== text && <details><summary>How the script will sound</summary>{words}</details>}
      {task.warning && <p role="alert">{task.warning}</p>}
      {task.busy && <p role="status">{task.progress?.note || 'Preparing narration…'}</p>}
      {task.error ? <p role="alert">{task.error}</p> : null}
      {url && blob ? (
        <div className="pg-row">
          <span>Last recording</span>
          <audio controls src={url} />
          <a download="voice.wav" href={url}>
            Download WAV
          </a>
        </div>
      ) : null}
      {part === 'settings' ? (
        <>
          <VoiceSettings part={page} setPart={setPage} range={range} speed={speed} set={{ ...levels, speed: clamp(levels.speed) }} change={levels => patch({ levels })} />
          {voice && directed && <SpeakerControls source={source} value={voice.tuning} change={tuning => setVoice({ ...voice, tuning })} />}
        </>
      ) : part === 'compare' ? (
        <Compare text={words} voice={directed} levels={levels} compare={compare} takes={takes} patch={patch} language={spokenLanguage} />
      ) : null}
    </div>
  )
}
function Writer({ onText, close }: { onText: (s: string) => void; close: () => void }) {
  const app = useApp(),
    task = useTask()
  const [idea, setIdea] = useKept('voice.idea', '')
  const source = app.bound('script')
  if (!source?.adapter.script) return <p>Writing a draft needs a script writer. <a href="#/settings?stage=script">Set up the writer</a></p>
  return (
    <>
      <h2>
        <WandSparkles size={14} aria-hidden="true" />
        Script Writer
      </h2>
      <p>Say what it is about. You get a first draft that you can change.</p>
      <p>{source.adapter.manifest.name} · {source.adapter.manifest.dataSent}</p>
      <textarea
        aria-label="What the script is about"
        placeholder="e.g., Thirty friendly seconds about our new opening hours"
        value={idea}
        disabled={task.busy}
        onChange={(e) => setIdea(e.target.value)}
      />
      {task.busy ? <>
        <p role="status">{progressText(task.progress, 'Writing your script…')}</p>
        <button type="button" className="cr-write" onClick={task.cancel}>Cancel writing</button>
      </> : <button
        type="button"
        className="cr-write"
        disabled={!idea.trim() || task.busy}
        onClick={() =>
          void task.run(async ({ signal, onProgress }) => {
            const draft = await writeDraft(app, idea, signal, undefined, onProgress)
            if (draft) {
              onText(draft)
              close()
            }
          })
        }
      >
        Write script
      </button>}
      {task.error ? <p role="alert">{task.error}</p> : null}
      {task.warning && <p role="alert">{task.warning}</p>}
    </>
  )
}
function Level({
  name,
  about,
  value,
  max,
  min,
  shown,
  step = .05,
  onChange,
}: {
  name: string
  about: string
  value: number
  min: number
  max: number
  shown: string
  step?: number
  onChange: (v: number) => void
}) {
  return (
    <label className="cr-level">
      <span>
        {name}
        <Info size={14} aria-hidden="true">
          <title>{about}</title>
        </Info>
        <output>{shown}</output>
      </span>
      <input
        type="range"
        aria-label={name}
        aria-valuetext={shown}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--part': (value - min) / (max - min) } as object}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
const WAYS: Array<{ name: string; text: string; icon: LucideIcon; warn?: string }> = [
  { name: 'Natural', text: 'Says your words as they stand, in the way the voice speaks.', icon: AudioLines },
  { name: 'Measured', text: 'Slow the delivery by 12% within the source limits.', icon: Mic },
  { name: 'Brisk', text: 'Increase pace by 12% within the source limits.', icon: Megaphone },
]
function VoiceSettings({ set, change, range, speed, part, setPart }: {
  set: typeof USUAL; change: (x: typeof USUAL) => void; range: { min: number; max: number }; speed: number
  part: SettingsPage; setPart: (part: SettingsPage) => void
}) {
  const fixed = range.min === range.max
  const app = useApp(),
    way = set.delivery,
    setWay = (delivery: number) => change({ ...set, delivery })
  const same = set.speed === 1 && set.volume === 1 && !set.pitch && !set.pauseSec
  return (
    <div className="cr-more">
      {fixed ? <p className="small muted">This model speaks at its natural speed.</p> : <Switch
        label="Part"
        value={part}
        onChange={setPart}
        options={[
          { value: 'Settings', label: 'Settings' },
          { value: 'Delivery', label: 'Delivery' },
        ]}
      />}
      {fixed || part === 'Settings' ? (
        <div className="cr-levels">
          {!fixed && <Level
            name="Speed"
            about="How fast the voice speaks"
            min={range.min}
            max={range.max}
            value={set.speed}
            shown={`${set.speed.toFixed((set.speed * 10) % 1 ? 2 : 1)}x`}
            onChange={(speed) => change({ ...set, speed })}
          />}
          <Level
            name="Volume"
            about="How loud the voice is"
            min={0}
            max={1}
            value={set.volume}
            shown={`${Math.round(set.volume * 100)}%`}
            onChange={(volume) => change({ ...set, volume })}
          />
          <Level
            name="Pitch"
            about="Raise or lower the voice without changing speed"
            min={-6}
            max={6}
            step={.5}
            value={set.pitch}
            shown={set.pitch ? `${set.pitch > 0 ? '+' : ''}${set.pitch} semitones` : 'Natural'}
            onChange={(pitch) => change({ ...set, pitch })}
          />
          <Level
            name="Added pause"
            about="Extra silence after each … in the script"
            min={0}
            max={3}
            step={.1}
            value={set.pauseSec}
            shown={set.pauseSec ? set.pauseSec.toFixed(1) + 's' : 'Auto'}
            onChange={(pauseSec) => change({ ...set, pauseSec })}
          />
        </div>
      ) : (
        <>
          <p className="cr-hint">Choose the way your words are brought across</p>
          <div className="cr-ways" role="group" aria-label="Delivery">
            {WAYS.map(({ name, text, icon: Icon, warn }, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={i === way}
                disabled={Boolean(warn)}
                onClick={() => setWay(i)}
              >
                <i>
                  <Icon size={16} aria-hidden="true" />
                </i>
                <span>
                  <b>{name}</b>
                  <small>{text}</small>
                  {warn ? (
                    <em>
                      <TriangleAlert size={12} aria-hidden="true" />
                      {warn}
                    </em>
                  ) : null}
                </span>
                <u>{i === way ? <Check size={10} strokeWidth={3} aria-hidden="true" /> : null}</u>
              </button>
            ))}
          </div>
        </>
      )}
      <p className="small muted">Final speed {speed.toFixed(2)}×. Use Add pause to insert … after a word. Auto leaves pauses to the speaker.</p>
      <div className="cr-end">
        <a className="cr-advanced" href="#/settings?stage=voice">
          <b>Advanced</b>
          <span>{app.bound('voice')?.adapter.manifest.name ?? 'Choose a source'}</span>
          <ChevronDown size={12} />
        </a>
        <button
          className="cr-word"
          aria-pressed={set.enhance}
          title="Balance the volume before applying your volume setting"
          onClick={() => change({ ...set, enhance: !set.enhance })}
        >
          Improve voice {set.enhance ? '✓' : ''}
        </button>
        <button
          type="button"
          className="cr-word"
          disabled={same && !set.enhance && !way}
          onClick={() => change(USUAL)}
        >
          Reset delivery
        </button>
        <button
          className="cr-word cr-blue"
          onClick={() => {
            try {
              localStorage.setItem('voice-defaults-v1', JSON.stringify(set))
              app.toast('Default settings saved on this device')
            } catch {
              app.toast('Browser storage unavailable')
            }
          }}
        >
          Update default settings
        </button>
      </div>
    </div>
  )
}
function Compare({
  levels,
  language,
  voice,
  compare,
  takes,
  patch,
  text,
}: {
  levels: typeof USUAL
  language?: string
  voice: VoiceChoice | null
  compare: VoiceChoice[] | null
  takes: number
  patch: (fields: Partial<Controls>) => void
  text: string
}) {
  const source = useApp().bound('voice')
  const { min, max } = voiceSpeedRange(source)
  const speeds = [1, .9, 1.1].filter(speed => speed >= min && speed <= max)
  const list = (compare ?? (voice ? [voice] : [])).filter(v =>
    v.providerId === source?.adapter.manifest.id && !source.adapter.voice?.lab?.isRevoked?.(v.voiceId)
  )
  const [choosing, choose] = useState(false)
  const excerpt = text.trim().slice(0, 175) || 'Here is a short sample of my voice.'
  return (
    <div className="cr-more cr-compare">
      <h2>
        <Slant size={14} />
        Compare takes
      </h2>
      <p>Choose up to three voices from your active source. {speeds.length > 1 && 'Preview each pace separately.'}</p>
      {speeds.length > 1 && <Switch
        label="Takes per voice"
        value={Math.min(speeds.length, takes)}
        onChange={takes => patch({ takes })}
        options={speeds.map((_, i) => ({ value: i + 1, label: String(i + 1) }))}
      />}
      {list.map((v) => (
        <div className="pg-row" key={v.providerId + v.voiceId}>
          <button className="cr-tool" onClick={() => patch({ voice: { ...v, tuning: voice?.tuning } })}>
            {v.name}
            {voice?.voiceId === v.voiceId ? ' ✓' : ''}
          </button>
          {speeds.slice(0, takes).map((speed) => (
            <span key={speed}>
              <PlayVoice
                label={'Preview ' + v.name + ' at ' + speed + 'x'}
                text={excerpt}
                language={language}
                voice={{ ...v, tuning: voice?.tuning, speed, volume: levels.volume, pitch: levels.pitch, pauseSec: levels.pauseSec }}
                enhance={levels.enhance}
              />
              <button type="button" className="cr-tool" aria-label={`Use ${v.name} at ${speed}×`} onClick={() => patch({
                voice: { ...v, tuning: voice?.tuning }, levels: { ...levels, speed, delivery: 0 },
              })}>Use {speed}×</button>
            </span>
          ))}
          <button onClick={() => patch({ compare: list.filter((x) => x !== v) })}>Remove</button>
        </div>
      ))}
      <button className="cr-tool" disabled={list.length >= 3 || !source} onClick={() => choose(true)}>
        ＋ Add voice
      </button>
      {choosing ? (
        <VoiceDialog
          open
          value={null}
          onClose={() => choose(false)}
          onPick={(v) => {
            if (!list.some((x) => x.providerId === v.providerId && x.voiceId === v.voiceId)) patch({ compare: [...list, v] })
            choose(false)
          }}
        />
      ) : null}
    </div>
  )
}
