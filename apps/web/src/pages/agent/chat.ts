/** Chat planning over the script stage: what to ask first, what the writer is told, and what is answered. */
import { plural } from '../common/format.ts';

/** Messages take turns: the user's words, then the agent's answer. */
const MAX_PROMPT_HISTORY = 12;
const MAX_HISTORY_CHARS = 8_000;
export const REFINE_PROMPTS = ['Make each scene shorter and punchier.', 'Start with a stronger opening hook.', 'Add a clear closing call to action.'];

/** Local, deterministic check for missing details before spending a turn of the writer. */
export function clarifyingQuestions(brief: string): string[] {
  const text = brief.trim(); const questions: string[] = [];
  if (!/\b(for|audience|team|customers?|students?|users?|beginners?|developers?|founders?|clients?|viewers?|new hires?|members?|people)\b/i.test(text)) questions.push('Who will watch this?');
  if (!/\b(cta|call to action|sign up|try|visit|download|learn|buy|join|subscribe|contact|book|start|remember|ask|question|steps?|points?)\b/i.test(text)) questions.push('What should they do or remember at the end?');
  if (text.split(/\s+/).filter(Boolean).length < 15) questions.push('Are there points, facts or steps to include?');
  return questions;
}
export const formatQuestionsReply = (questions: readonly string[]): string =>
  `Before drafting:\n${questions.map((q, i) => `${i + 1}. ${q}`).join('\n')}\nReply with any details or say “go ahead”.`;

/** The first message says what the video is about, so it always goes along. Of the rest, only the latest that fit. */
export function chatHistory(messages: readonly string[]): string {
  const lines = messages.map((text, i) => `${i % 2 ? 'Agent' : 'User'}: ${text.trim()}`);
  const recent: string[] = []; let used = 0;
  for (const line of lines.slice(1).reverse().slice(0, MAX_PROMPT_HISTORY)) {
    if (used + line.length > MAX_HISTORY_CHARS) break;
    recent.unshift(line); used += line.length;
  }
  return [...lines.slice(0, 1), ...recent].join('\n');
}

export interface ChatPrompt { messages: readonly string[]; documents: string; scenes: readonly string[]; message: string }
export function chatRequest({ messages, documents, scenes, message }: ChatPrompt): string {
  return [
    'Return the full revised narration, one scene per paragraph.',
    messages.length ? 'Earlier messages:\n' + chatHistory(messages) : '',
    documents && 'Documents:\n' + documents,
    scenes.length ? 'Current storyboard:\n' + scenes.map((text, i) => `${i + 1}. ${text}`).join('\n') + '\nKeep scenes that need no change word for word, without their numbers.' : '',
    'Latest request:\n' + (message || 'Write the scenes from the documents.'),
  ].filter(Boolean).join('\n\n');
}

/** Says what really happened, also when the writer changed nothing. */
export function chatReply(before: readonly string[], after: readonly string[]): string {
  if (!before.length) return `Drafted ${plural(after.length, 'scene')}. Ask for changes here or edit any scene below.`;
  const same = before.length === after.length && before.every((text, i) => text.trim() === after[i]!.trim());
  return same ? `The writer kept the same ${plural(after.length, 'scene')}. Ask for a more specific change or edit them below.`
    : `Updated the storyboard to ${plural(after.length, 'scene')}. You can ask for more changes or undo.`;
}
