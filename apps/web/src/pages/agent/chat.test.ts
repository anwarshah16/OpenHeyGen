import { describe, expect, it } from 'vitest';
import { chatHistory, chatReply, chatRequest, clarifyingQuestions, formatQuestionsReply } from './chat.ts';

describe('clarifying questions', () => {
  it('asks targeted questions when details are missing and stays quiet when the brief is specific', () => {
    expect(clarifyingQuestions('')).toHaveLength(3);
    const short = clarifyingQuestions('Coffee app');
    expect(short.length).toBeGreaterThanOrEqual(2);
    expect(formatQuestionsReply(short)).toContain('1. Who will watch this?');
    expect(clarifyingQuestions('Create a product walkthrough for new customers showing three setup steps so they sign up and try the calendar today.')).toEqual([]);
  });
});

describe('what the writer is told', () => {
  const messages = Array.from({ length: 20 }, (_, i) => `Message ${i}.`);
  it('always keeps the first message, and only the latest of the rest', () => {
    const history = chatHistory(messages);
    expect(history.split('\n')).toHaveLength(13);
    expect(history).toMatch(/^User: Message 0\.\n/);
    expect(history).not.toContain('Message 7.');
    expect(history).toMatch(/Agent: Message 19\.$/);
    expect(chatHistory(['Tea.', 'x'.repeat(9_000), 'Shorter.'])).toBe('User: Tea.\nUser: Shorter.');
  });
  it('includes documents, numbered current scenes and the latest request', () => {
    const request = chatRequest({ messages: ['Launch our calendar app.', 'Drafted 2 scenes.'], documents: 'Free until June.', scenes: ['Scene one.', 'Scene two.'], message: 'Make scene two punchier.' });
    expect(request).toContain('User: Launch our calendar app.\nAgent: Drafted 2 scenes.');
    expect(request).toContain('Documents:\nFree until June.');
    expect(request).toContain('1. Scene one.\n2. Scene two.');
    expect(request).toMatch(/Latest request:\nMake scene two punchier\.$/);
    expect(chatRequest({ messages: [], documents: '', scenes: [], message: 'Go.' })).not.toMatch(/Earlier|Documents|storyboard/);
  });
});

it('answers honestly, also when the writer returned unchanged scenes', () => {
  expect(chatReply([], ['Hello.', 'Goodbye.'])).toContain('Drafted 2 scenes');
  expect(chatReply(['Hello.', 'Goodbye.'], ['Hello.', 'Goodbye.'])).toContain('kept the same 2 scenes');
  expect(chatReply(['Hello.'], ['Hello.', 'Bye.', 'Try it.'])).toContain('Updated the storyboard to 3 scenes');
});
