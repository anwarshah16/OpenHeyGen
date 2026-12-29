// @vitest-environment jsdom
import { strToU8, zipSync } from 'fflate';
import { expect, test, vi } from 'vitest';
import { selectedSlides, uploaded } from '../slides/outline.ts';
import { readPptx } from '../slides/read.ts';

vi.mock('../common/photo.ts', () => ({ cleanPicture: async (picture: Blob) => picture }));

const rels = (...r: Array<[string, string, string]>) => `<Relationships>${r.map(([id, type, target]) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const shape = (type: string, ...lines: string[]) => `<p:sp><p:nvSpPr><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr><p:txBody>${lines.map((l) => `<a:p><a:r><a:t>${l}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp>`;
const page = (body: string, more = '') => `<p:sld xmlns:p="urn:p" xmlns:a="urn:a" xmlns:r="urn:r" ${more}>${body}</p:sld>`;
const picture = (id: string) => `<p:pic><p:blipFill><a:blip r:embed="${id}"/></p:blipFill></p:pic>`;
const deck = zipSync({
  'ppt/presentation.xml': strToU8('<p:presentation xmlns:p="urn:p" xmlns:r="urn:r"><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/><p:sldId id="258" r:id="rId3"/></p:sldIdLst></p:presentation>'),
  'ppt/_rels/presentation.xml.rels': strToU8(rels(['rId1', 'slide', 'slides/slide1.xml'], ['rId2', 'slide', 'slides/slide2.xml'], ['rId3', 'slide', 'slides/slide3.xml'])),
  'ppt/slides/slide1.xml': strToU8(page(shape('body', 'Fast', 'Free &amp; open') + shape('sldNum', '7') + picture('rId4') + picture('rId5'))),
  'ppt/slides/_rels/slide1.xml.rels': strToU8(rels(['rId4', 'image', '../media/logo.png'], ['rId5', 'image', '../media/photo.jpg'])),
  'ppt/media/logo.png': strToU8('logo'), 'ppt/media/photo.jpg': strToU8('a much larger photo'),
  'ppt/slides/slide2.xml': strToU8(page(shape('ctrTitle', 'Welcome'))),
  'ppt/slides/_rels/slide2.xml.rels': strToU8(rels(['rId1', 'notesSlide', '../notesSlides/notesSlide1.xml'])),
  'ppt/notesSlides/notesSlide1.xml': strToU8(page(shape('sldNum', '1') + shape('body', 'Hello everyone.'))),
  'ppt/slides/slide3.xml': strToU8(page(shape('title', 'Hidden'), 'show="0"')),
});

test('a slide that is hidden in PowerPoint is read, but left out until it is selected', async () => {
  const slides = await readPptx(deck, new AbortController().signal);
  expect(slides.map((s) => [s.text, s.script, s.hidden])).toEqual([['Welcome', 'Hello everyone.', undefined], ['Fast\nFree & open', 'Fast\nFree & open', undefined], ['Hidden', 'Hidden', true]]);
  const review = uploaded(slides, 'Talk.pptx');
  expect(review.slides.map((card) => Boolean(card.excluded))).toEqual([false, false, true]);
  expect(selectedSlides(review.slides).map((s) => s.text)).toEqual(['Welcome', 'Fast\nFree & open']);
  expect(review.slides.some((card) => 'hidden' in card)).toBe(false);
});

test('of several pictures on a slide the largest is used, and the rest is reported', async () => {
  const [, slide] = await readPptx(deck, new AbortController().signal);
  expect(slide!.picture).toMatchObject({ type: 'image/jpeg', size: 'a much larger photo'.length });
  expect(slide!.omissions).toEqual(['1 extra or unsupported picture']);
});
