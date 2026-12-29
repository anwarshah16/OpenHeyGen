// @vitest-environment jsdom
import type { ExportedVideo } from '@openheygen/contracts';
import type { StudioStore } from '@openheygen/studio-core';
import { expect, test } from 'vitest';
import { collectionPage, galleryPage } from './gallery.ts';

test('names cannot become markup on the shared page', () => {
  const html = galleryPage('<script>', [{ title: '"><img onerror=x>', data: 'data:video/mp4;base64,AA==' }]).join('');
  expect(html).not.toMatch(/<script|<img/);
  expect(html).toContain('src="data:video/mp4;base64,AA=="');
});

test('the page holds every video of the collection, and a missing file is named', async () => {
  const blob = new Blob(['film'], { type: 'video/mp4' });
  const store = { assets: { get: async (id: string) => (id === 'film' ? { blob } : undefined) } } as unknown as StudioStore;
  const video = (title: string, assetId: string): ExportedVideo => ({ id: title, projectId: 'p', title, assetId, mimeType: 'video/mp4', durationSec: 1, createdAt: 1 });
  const { signal } = new AbortController();
  const page = await collectionPage(store, 'Launch', [video('First', 'film'), video('Second', 'film')], signal);
  const html = await new Promise<string>((done) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsText(page); });
  expect(page.type).toBe('text/html');
  expect(html.match(/<video /g)).toHaveLength(2);
  expect(html).toContain('<h2>Second</h2>');
  await expect(collectionPage(store, 'Launch', [video('Gone', 'none')], signal)).rejects.toThrow(/"Gone".*no longer/);
});
