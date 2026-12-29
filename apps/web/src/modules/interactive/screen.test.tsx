// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { openStore } from '@openheygen/studio-core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, test } from 'vitest';
import { clearToolDrafts } from '../../pages/common/tool-draft.ts';
import { AppProvider } from '../../services.tsx';
import { setUpBrowser } from '../../test/browser.ts';
import InteractiveScreen from './screen.tsx';

async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  expect(check()).toBe(true);
}

test('a branch video gets buttons to more videos, and they go when nothing leads to it', async () => {
  setUpBrowser();
  localStorage.clear();
  await clearToolDrafts();
  document.body.innerHTML = '<div id="root"></div>';
  const store = await openStore('viewer-choices-' + crypto.randomUUID());
  for (const id of ['tour', 'kitchen'])
    await store.assets.put({ id, kind: 'video', name: id + '.webm', blob: new Blob([id], { type: 'video/webm' }), createdAt: 1 });
  let root = createRoot(document.getElementById('root')!);
  const show = async () => {
    await act(async () => root.render(<AppProvider store={store}><InteractiveScreen/></AppProvider>));
    await until(() => Boolean(named('Question')) && Boolean(document.querySelector('.iv-set')));
  };
  const named = (name: string) => [...document.querySelectorAll<HTMLElement>('button,input,select,section')].find(e =>
    (e.getAttribute('aria-label') ?? (e.id ? document.querySelector(`label[for="${e.id}"]`)?.textContent : null) ?? e.textContent)?.trim() === name)!;
  const press = async (name: string) => { await act(async () => named(name).click()); };
  const pick = (name: string, value: string) => act(async () => {
    const select = named(name) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  try {
    await show();
    expect(document.body.textContent).not.toContain('When a branch video ends');
    await press('Button 1 leads to: Next part');
    await press('Another video');
    await until(() => named('Next video')?.querySelectorAll('option').length === 3);
    await pick('Next video', 'tour');
    await press('Add a button after tour.webm');
    await pick('Video of button 1 after tour.webm', 'kitchen');
    expect(named('After kitchen.webm')).toBeTruthy();
    // A loop is allowed, and does not list a video twice.
    await press('Add a button after kitchen.webm');
    await pick('Video of button 1 after kitchen.webm', 'tour');
    expect(document.querySelectorAll('.iv-next section')).toHaveLength(2);
    await press('Save draft');
    await until(() => document.body.textContent!.includes('Saved in this browser'));
    await act(async () => root.unmount());
    root = createRoot(document.getElementById('root')!);
    await show();
    await until(() => (named('Video of button 1 after kitchen.webm') as HTMLSelectElement | undefined)?.value === 'tour');
    await press('Remove button 1 after tour.webm');
    expect(named('After kitchen.webm')).toBeUndefined();
    await press('Undo');
    expect(named('Video of button 1 after kitchen.webm')).toBeTruthy();
    await press('Remove button 1');
    expect(document.body.textContent).not.toContain('When a branch video ends');
  } finally {
    await act(async () => root.unmount());
  }
});
