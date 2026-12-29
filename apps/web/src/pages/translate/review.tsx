import type { Project, VoiceChoice } from '@openheygen/contracts';
import { Button, Field, Notice } from '@openheygen/ui-theme';
import { useState, type Ref } from 'react';
import { go } from '../../router.ts';
import { useApp } from '../../services.tsx';
import { openNew } from '../common/projects.ts';
import { SetupNotice, useVoices, voiceChoice } from '../common/sources.tsx';
import { Loading } from '../common/ui.tsx';
import type { useTask } from '../common/use-task.ts';
import { reviewedCopy, type TranslationLine } from './copy.ts';

export interface Result {
  language: string;
  texts: string[];
  voiceId?: string;
  providerId?: string;
}

interface ReviewProps {
  ref: Ref<HTMLElement>;
  project: Project;
  speed?: number;
  lines: TranslationLine[];
  results: Result[];
  /** The project changed since these lines were read. No copy can be made from them. */
  onStale?: () => void;
  onEdit: (result: Result) => void;
  onSaved: (languages: string[]) => void;
  task: ReturnType<typeof useTask>;
}

/** Review each language separately, then create independent projects with their original scene links. */
export function Review({ ref, project, speed, lines, results, onStale, onEdit, onSaved, task }: ReviewProps) {
  const { store, toast } = useApp();
  const { voices, source, loading, error } = useVoices();
  const [open, setOpen] = useState(results[0]!.language);
  const now = results.find((r) => r.language === open) ?? results[0]!;
  const voiceId = now.providerId === source?.adapter.manifest.id ? now.voiceId ?? '' : '';
  const incomplete = results.filter((r) => r.texts.some((s) => !s.trim()));
  const voiceFor = (language: string): VoiceChoice | null => {
    const choice = results.find(r=>r.language===language);
    const voice = voices?.find((v) => v.id === choice?.voiceId && source?.adapter.manifest.id === choice.providerId);
    if (choice?.voiceId && !voice) throw Error('Select an available voice for ' + language + ' and try again.');
    return voice && source ? voiceChoice(source.adapter.manifest.id, voice) : null;
  };
  const create = () =>
    task.run(async ({ signal }) => {
      const current = await store.projects.get(project.id);
      if (!current || current.trashedAt || current.updatedAt !== project.updatedAt) {
        throw new Error('The original project changed. Reload this page to check it before creating a copy.');
      }
      const copies = results.map((r) => reviewedCopy(project, r.language, lines, r.texts, voiceFor(r.language), speed));
      if (signal.aborted) return;
      if (copies.length === 1) {
        await openNew(store, copies[0]!);
        onSaved([results[0]!.language]);
        return;
      }
      const saved: string[] = [];
      try {
        for (const [index, copy] of copies.entries()) {
          if (signal.aborted) return;
          await store.projects.put(copy);
          saved.push(results[index]!.language);
        }
      } finally {
        // Retrying a partial save must not create a second copy of the languages already saved.
        if (saved.length) onSaved(saved);
      }
      toast(`Made ${copies.length} translated copies`);
      go(project.folderId ? `projects/${encodeURIComponent(project.folderId)}` : 'projects');
    });
  return (
    <section
      inert={task.busy}
      ref={ref}
      className="tr-review pg-stack"
      tabIndex={-1}
      aria-label="Check the translation"
    >
      <h2>Check the translation</h2>
      {results.length > 1 ? (
        <div className="tr-pills" role="group" aria-label="Language to check">
          {results.map((r) => (
            <button key={r.language} type="button" aria-pressed={r === now} onClick={() => setOpen(r.language)}>
              {r.language}
            </button>
          ))}
        </div>
      ) : null}
      <ol className="pg-proof">
        {lines.map((line, i) => {
          const label = `Scene ${line.scene + 1}` + (line.layer === undefined ? '' : `, ${line.name}`);
          return (
            <li key={i} className="card">
              <div>
                <h3>{label}, original</h3>
                <p dir="auto">{line.text}</p>
              </div>
              <Field label={`${label}, ${now.language}`}>
                <textarea
                  id={`translation-line-${i}`}
                  className="input"
                  dir="auto"
                  value={now.texts[i]}
                  onChange={(e) => onEdit({ ...now, texts: now.texts.with(i, e.target.value) })}
                />
              </Field>
            </li>
          );
        })}
      </ol>
      <div className="card pg-panel">
        <Field
          label={`Voice for the ${now.language} project`}
          help={`Pick a voice that speaks ${now.language}. You can change it later in the studio.`}
        >
          <select
            id="translation-voice"
            className="input"
            value={voiceId}
            onChange={(e) => onEdit({...now,voiceId:e.target.value,providerId:source?.adapter.manifest.id})}
          >
            <option value="">Keep the current voices</option>
            {voices?.map((v) => (
              <option key={v.id} value={v.id}>
                {[v.name, v.language].filter(Boolean).join(', ')}
              </option>
            ))}
          </select>
        </Field>
        {now.voiceId && !loading && !voices?.some(v=>v.id===voiceId) && <Notice tone="warn">
          This voice is unavailable. <Button onClick={()=>onEdit({...now,voiceId:undefined,providerId:undefined})}>Keep original voices</Button>
        </Notice>}
        {loading ? <Loading label="Getting the voice list" /> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <SetupNotice stage="voice" purpose="Choosing a new voice" />
        <p className="small muted">
          The copy keeps the layout. Add a new recording or generate the voice and animation again.
        </p>
        {incomplete.length ? (
          <p className="small" role="status">
            Finish the text for {incomplete.map((r) => r.language).join(', ')} to create a copy.
          </p>
        ) : null}
        <div className="pg-row">
          <Button variant="primary" disabled={task.busy || !!incomplete.length} onClick={() => (onStale ? onStale() : void create())}>
            {results.length > 1 ? `Create ${results.length} translated copies` : 'Create translated copy'}
          </Button>
        </div>
      </div>
    </section>
  );
}
