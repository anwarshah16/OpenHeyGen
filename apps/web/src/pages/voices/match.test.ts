import { expect, test } from 'vitest';
import { preferences, rankVoices } from './match.ts';

test('ranks by distinct matching words, preserving the order of ties and leaving the source list intact', () => {
  const voices = [
    { id: 'a', name: 'A', description: 'Warm warm warm' },
    { id: 'b', name: 'B', description: 'Calm' },
    { id: 'c', name: 'C', description: 'Calm, warm' },
    { id: 'd', name: 'D' }, { id: 'e', name: 'E' },
  ];
  const ranked = rankVoices(voices, 'A CALM and warm voice, warm!');
  expect(ranked[0]).toEqual({ voice: voices[2], terms: ['calm', 'warm'] });
  expect(ranked.slice(1, 3)).toEqual(expect.arrayContaining([{ voice: voices[0], terms: ['warm'] }, { voice: voices[1], terms: ['calm'] }]));
  expect(ranked.slice(3)).toEqual([{ voice: voices[3], terms: [] }, { voice: voices[4], terms: [] }]);
  expect(voices.map((v) => v.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
});

test('matches language names, accents, type and descriptions without guessing from a name', () => {
  const voice = { id: 'a', name: 'Sam', language: 'pt-BR', gender: 'neutral', age: 'middle_aged' };
  expect(rankVoices([voice], 'Portuguese Brazil neutral middle')[0]?.terms).toEqual(['portuguese', 'brazil', 'neutral', 'middle']);
  expect(rankVoices([{ id: 'b', name: 'Warm' }, { id: 'c', name: 'C', description: 'warmth' }], 'warm').map((v) => v.terms)).toEqual([[], []]);
  expect(rankVoices([{ id: 'b', name: 'Warm' }, { id: 'c', name: 'C', description: 'Warm' }], 'warm')[0]!.voice.id).toBe('c');
});

test('a name or a near spelling still comes before voices that do not match at all', () => {
  expect(rankVoices([{ id: 'x', name: 'Bea' }, { id: 'y', name: 'Adam' }], 'Adam').map((v) => v.voice.id)).toEqual(['y', 'x']);
});

test('normalizes equivalent spellings and keeps combining marks in words', () => {
  const voice = { id: 'a', name: 'A', description: 'Café, हिन्दी' };
  expect(rankVoices([voice], 'CAFE\u0301 हिन्दी')[0]?.terms).toEqual(['café', 'हिन्दी']);
});

test('empty descriptions and filler alone keep the order of the source', () => {
  expect(preferences(' A voice with the ... ')).toEqual([]);
  expect(rankVoices([{ id: 'a', name: 'A' }, { id: 'b', name: 'B', description: 'Voice for the stage' }], 'a voice')).toEqual([
    { voice: { id: 'a', name: 'A' }, terms: [] }, { voice: { id: 'b', name: 'B', description: 'Voice for the stage' }, terms: [] }]);
});
