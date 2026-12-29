import { expect, test } from 'vitest';
import { buildEpisode, writerDialogue, type Episode } from './episode.ts';
import { namedDialogue, turns } from './script.ts';

test('turns follow the names, and a line without one goes on', () => {
  const script = 'Host: Welcome.\nMore of it.\n\n**Dr. Lee:** Thanks. Here is the thing: it works.\nhost：Great.\nSee https://example.com now, or call at 10:30.';
  expect(namedDialogue(script).names).toEqual(['Host', 'Dr. Lee']);
  expect(turns(script)).toEqual([
    { speaker: 0, text: 'Welcome. More of it.' }, { speaker: 1, text: 'Thanks. Here is the thing: it works.' },
    { speaker: 0, text: 'Great. See https://example.com now, or call at 10:30.' },
  ]);
});

test('two names become the host and the guest, in the order they speak', () => {
  expect(turns('Ada: Hi.\nSam: Hello.\nada: Bye.')).toEqual([{ speaker: 0, text: 'Hi.' }, { speaker: 1, text: 'Hello.' }, { speaker: 0, text: 'Bye.' }]);
  expect(turns('Guest: Hi.\nSam: Hello.')).toEqual([{ speaker: 1, text: 'Hi.' }, { speaker: 0, text: 'Hello.' }]);
  expect(turns('Sam: Hello.\nHost: Hi.')).toEqual([{ speaker: 1, text: 'Hello.' }, { speaker: 0, text: 'Hi.' }]);
  expect(writerDialogue(['Alex: Hi.', 'Sam: Hello.'])).toBe('Host: Hi.\nGuest: Hello.');
});

test('scripts with host and guest, with one voice or without labels stay as they are', () => {
  for (const script of ['Host: Hi.\nGuest: Hello.\nTip: drink water.', 'Ada: Only me.', 'No labels here.\nJust words.', 'Monday: Run.\nTuesday: Swim.\nFriday: Rest.'])
    expect(namedDialogue(script)).toEqual({ text: script, names: [] });
  expect(turns('Host: Hi.\nGuest: Hello.\nTip: drink water.')).toHaveLength(2);
});

test('says when a script has more than two speakers', () => {
  expect(() => turns('A: one\nB: two\nC: three\nA: four')).toThrow(/more than two speakers: A, B, C/);
});

test('the names of the script are on the scenes, and the roles are not', () => {
  const cast = { pic: 'maker', at: '', language: 'English' } as const;
  const episode: Episode = { cast: [{ ...cast, name: 'Sage', id: 'x' }, { ...cast, name: 'Presenter 2' }], own: true, topic: '', script: 'Ada: Hi.\nSam: Hello.\nAda: Bye.', quality: '720p', layout: '16:9 Wide', length: '1 min', scene: '' };
  const tags = (script: string) => buildEpisode({ ...episode, script }).scenes.map((s) => s.elements.find((e) => e.type === 'text')?.text);
  expect(tags(episode.script)).toEqual(['Ada', 'Sam', 'Ada']);
  expect(tags('Host: Hi.\nDr. Lee: Hello.')).toEqual(['Sage', 'Dr. Lee']);
  expect(tags('Host: Hi.\nGuest: Hello.')).toEqual(['Sage', 'Guest']);
});
