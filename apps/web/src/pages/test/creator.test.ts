import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import type { Avatar, VoiceChoice } from '@openheygen/contracts';
import { createProject, createScene, openStore } from '@openheygen/studio-core';
import { branches, interactivePage } from '../../editor/interactive.ts';
import { colorGrade, crop, frame, identity, neutral, saveLook } from '../avatars/appearance.ts';
import { exportProject, importProject, parseProjectFile } from '../projects/project-file.ts';
import { translatedCopy } from '../translate/copy.ts';
import { canDivide, combine, divide, dubPlan, type DubCue } from '../translate/dubbing.ts';

describe('appearance', () => {
  it('preserves RGBA when neutral and grades only RGB for changes', () => {
    const pixels = new Uint8ClampedArray([0, 120, 255, 17, 90, 90, 90, 0]);
    const original = pixels.slice();
    colorGrade(pixels, { ...neutral, ...frame });
    expect(pixels).toEqual(original);
    colorGrade(pixels, { ...neutral, ...frame, warmth: 20, brightness: 5 });
    expect([...pixels]).toEqual([16, 125, 249, 17, 106, 95, 84, 0]);
  });
  it('anchors a zoomed portrait within its source rectangle', () => {
    expect(crop(500, 750, { ...frame, ...neutral, zoom: 200, x: 100, y: 0 })).toEqual({ x: 250, y: 0, w: 250, h: 375 });
  });
  const base: Avatar = { id: 'p', photoAssetId: 'photo', name: 'Ada', createdAt: 1, consent: { basis: 'synthetic', attestedAt: 2 } };
  it('retains the same identity across edits without replacing the source', async () => {
    const store = await openStore('looks');
    await store.avatars.put(base);
    const first = await saveLook(store, base, 'First', new Blob(['one']));
    const next = await saveLook(store, first, 'New', new Blob(['two']));
    expect(identity(next)).toBe(base.id);
    expect((await store.avatars.get(base.id))).toEqual(base);
    expect(first.photoAssetId).not.toEqual(next.photoAssetId);
    expect(await store.assets.list()).toHaveLength(2);
  });
  it('checks current consent before writing and rolls an asset back after failed storage', async () => {
    const store = await openStore('looks-failed');
    await store.avatars.put({ ...base, consent: { ...base.consent, attestedAt: 0 } });
    await expect(saveLook(store, base, 'New', new Blob())).rejects.toThrow(/permission/);
    await store.avatars.put(base);
    vi.spyOn(store.avatars, 'put').mockRejectedValueOnce(Error('Quota'));
    await expect(saveLook(store, base, 'Next', new Blob())).rejects.toThrow('Quota');
    expect(await store.assets.list()).toHaveLength(0);
  });
});

describe('interactive Studio projects', () => {
  const quiz = { question: 'Select both', answers: [{ label: 'A', correct: true }, { label: 'B', correct: true }], explanation: 'Good' };
  it('round trips answers, links and wait behavior through a project backup', async () => {
    const store = await openStore('quizzes');
    const p = createProject();
    const s = p.scenes[0]!;
    s.quiz = quiz;
    s.waitForClick = false;
    s.interactions = [{ target: s.id, label: 'Read', url: 'https://example.org' }];
    const text = await (await exportProject(store, p)).text();
    const { project } = await importProject(store, text);
    expect(branches(project)[0]).toMatchObject({ wait: false, quiz, actions: [{ url: 'https://example.org/' }] });
    const file = JSON.parse(text);
    file.project.scenes[0].quiz.answers[0].correct = 'false';
    expect(() => parseProjectFile(JSON.stringify(file))).toThrow(/damaged/);
  });
  it('retains scene jumps when translating and rewires a duplicated replay', () => {
    const project = createProject();
    const s = project.scenes[0]!;
    const end = createScene();
    project.scenes.push(end);
    s.waitForClick = false;
    s.interactions = [{ label: 'Replay', target: s.id }, { label: 'Finish', target: end.id }];
    const copy = createScene(s);
    expect(copy.interactions!.map(a => a.target)).toEqual([copy.id, end.id]);
    const translated = translatedCopy(project, 'French', { [s.id]: 'Oui.' }, null);
    expect(branches(translated)[0]).toMatchObject({ wait: true, actions: [{ destination: 0 }, { destination: 1 }] });
  });
  it.each(['javascript:alert(1)', 'http://example.org', 'https://user:pw@example.org', '', 'data:text/html,Hi'])('blocks invalid URL %j', url => {
    const p = createProject();
    p.scenes[0]!.interactions = [{ target: p.scenes[0]!.id, label: 'Click', url }];
    expect(() => branches(p)).toThrow(/HTTPS/);
  });
  it('rejects incomplete quizzes and escapes authored feedback in standalone HTML', () => {
    const p = createProject();
    const s = p.scenes[0]!;
    s.quiz = { ...quiz, question: '' };
    expect(() => branches(p)).toThrow(/question/);
    s.quiz = { ...quiz, answers: quiz.answers.map(a => ({ ...a, correct: false })) };
    expect(() => branches(p)).toThrow(/correct answer/);
    s.quiz = { ...quiz, explanation: '</script><img src=x>' };
    expect(interactivePage(p, 'data:video/webm;base64,AAAA')).not.toContain('<img');
  });
});

describe('review and dub', () => {
  const host: VoiceChoice = { name: 'Host', providerId: 'v', voiceId: 'host', speed: 1, volume: 1 };
  const guest = { ...host, voiceId: 'guest' };
  const row: DubCue = { start: 0, end: 3.25, text: 'Hello guest', voice: guest };
  const clip = new File(['audio'], 'fixture.wav');
  it('splits and rejoins cue timing, words and speaker', () => {
    const split = divide([row], 0);
    expect(split[0]).toEqual({ ...row, text: 'Hello', end: 1.625 });
    expect(split[1]).toEqual({ ...row, text: 'guest', start: 1.625 });
    expect(combine(split, 0)).toEqual([row]);
  });
  it('splits and rejoins a cue written without spaces', () => {
    const chinese = { ...row, text: '今天天气很好，我们去公园。' };
    expect(canDivide(chinese.text)).toBe(true);
    const split = divide([chinese], 0);
    expect(split).toHaveLength(2);
    expect(split.map((cue) => cue.text).join('')).toBe(chinese.text);
    expect(combine(split, 0)).toEqual([chinese]);
    expect(canDivide('Hello')).toBe(false);
  });
  it('never discards a recording during structural edits', () => {
    const list = [row, { ...row, start: 4, end: 5, recording: clip }];
    expect(divide(list, 1)).toBe(list);
    expect(combine(list, 0)).toBe(list);
  });
  it('routes the right voices and excludes recordings from synthesis', () => {
    const say = vi.fn((text: string) => text.toUpperCase());
    const plan = dubPlan([row, { ...row, voice: undefined }, { ...row, recording: clip }], host, 'v', say);
    expect(plan).toEqual([{ request: { voiceId: 'guest', speed: 1, text: 'HELLO GUEST' } },
      { request: { voiceId: 'host', speed: 1, text: 'HELLO GUEST' } }, { clip }]);
    expect(say).toHaveBeenCalledTimes(2);
  });
  it('allows all-local dubbing but rejects a stale provider for a spoken cue', () => {
    expect(dubPlan([{ ...row, recording: clip }], null, undefined, s => s)).toEqual([{ clip }]);
    expect(() => dubPlan([row], null, 'other', s => s)).toThrow(/cue 1/);
  });
});
