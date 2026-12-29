import { Button, Notice } from '@openheygen/ui-theme';
import { Archive } from 'lucide-react';
import { useRef, useState } from 'react';
import { useApp } from '../../../services.tsx';
import { download } from '../../common/format.ts';
import { useTask } from '../../common/use-task.ts';
import { StageCard } from '../stage-section.tsx';
import { createBackup } from './create.ts';
import { restoreBackup, type Restored } from './restore.ts';

export function BackupCard() {
  const { store } = useApp();
  const task = useTask();
  const input = useRef<HTMLInputElement>(null);
  const [done, setDone] = useState<Restored | null>(null);
  const save = () => task.run(async () => {
    setDone(null);
    download(await createBackup(store), `openheygen-${new Date().toISOString().slice(0, 10)}.ohgbackup`);
  });
  const restore = (file: File) => task.run(async () => {
    setDone(null);
    setDone(await restoreBackup(store, file));
  });
  return <StageCard slim id="backup" icon={Archive} title="Back up and restore" about="One file with your projects, avatars, videos, brand kits, folders and glossary. Keys and settings are left out. The file holds your pictures and recordings, so keep it private.">
    <div className="pg-row">
      <Button disabled={task.busy} onClick={() => void save()}>Back up everything</Button>
      <Button disabled={task.busy} onClick={() => input.current?.click()}>Restore from a file</Button>
      <input ref={input} type="file" accept=".ohgbackup" hidden aria-label="Backup file" onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void restore(file);
      }} />
    </div>
    {task.busy ? <p role="status">Working. Keep this tab open.</p> : null}
    {done ? <Notice tone={done.skipped ? 'warn' : 'info'}>Items added: {done.added}. Already here and left unchanged: {done.kept}.{done.skipped ? ` Could not be read and left out: ${done.skipped}.` : ''} Confirm permission for restored avatars and recordings before you animate them.</Notice> : null}
    {task.error ? <Notice tone="danger">{task.error}</Notice> : null}
  </StageCard>;
}
