// @vitest-environment jsdom
// .mts because the boundary check treats every .ts file here as page code, which may not import vitest.
import 'fake-indexeddb/auto';
import { openStore, type StudioStore } from '@openheygen/studio-core';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EditorState, openProject } from '../../editor/state.ts';
import { AppProvider } from '../../services.tsx';
import { setUpBrowser } from '../../test/browser.ts';
import { draftProject } from '../common/projects.ts';
import Projects from '../projects.tsx';

// Two stores on one database stand for two browser tabs.
let here: StudioStore; let there: StudioStore; let root: Root | undefined; let n = 0;
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === label);
const click = async (label: string) => {
  await vi.waitFor(() => expect(button(label)?.disabled).toBe(false));
  await act(async () => { button(label)!.click(); });
};
const project = () => ({ ...draftProject({ title: 'Launch', scripts: ['first draft'] }), id: 'p' });
const showProjects = async () => {
  document.body.innerHTML = '<div></div>';
  root = createRoot(document.body.firstElementChild!);
  await act(async () => { root!.render(createElement(AppProvider, { store: here, children: createElement(Projects) })); });
};
const editThere = async (script: string) => {
  const editor = (await openProject(there, 'p'))!;
  editor.updateScene(editor.getSnapshot().sceneId, { script });
  await act(async () => { await editor.flush(); });
};

beforeEach(async () => {
  setUpBrowser();
  const name = `two-tabs-${n++}`;
  here = await openStore(name); there = await openStore(name);
  await here.projects.put(project());
});
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; });

it('keeps another tab\'s edits when a project is renamed from the list', async () => {
  await showProjects();
  await vi.waitFor(() => expect(button('More for Launch')).toBeDefined());
  await editThere('second draft');
  await new Promise((done) => setTimeout(done, 50));
  await click('More for Launch');
  await click('Rename');
  await click('Save name');
  await vi.waitFor(async () => expect((await there.projects.get('p'))!.scenes[0]!.script).toBe('second draft'));
});

it('copies what another tab saved, not the version the list was opened with', async () => {
  await showProjects();
  await vi.waitFor(() => expect(button('More for Launch')).toBeDefined());
  await editThere('second draft');
  await new Promise((done) => setTimeout(done, 50));
  await click('More for Launch');
  await click('Duplicate');
  await vi.waitFor(async () => expect((await there.projects.list()).find((p) => p.title === 'Copy of Launch')?.scenes[0]!.script).toBe('second draft'));
});

it('tells an open editor at once that another tab saved', async () => {
  const editor: EditorState = (await openProject(here, 'p'))!;
  const detach = editor.attach();
  await editThere('second draft');
  await vi.waitFor(() => expect(editor.getSnapshot().conflict).toBe('newer'));
  detach();
});
