/** A title or short form, an initial or dotted letters. Their full stop does not end the sentence. */
const ABBREVIATION = /(?<![\p{L}\p{M}\p{N}])(?:Dr|Mr|Mrs|Ms|Prof|St|vs|\p{Lu}|(?:\p{L}\.)+\p{L})\.[^\S\r\n]*$/u;
/** "No." can be a whole answer, so it only counts before a number. */
const NUMBER_SIGN = /(?<![\p{L}\p{M}\p{N}])No\.[^\S\r\n]*$/u;

export function splitSentences(script: string): string[] {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });
  const sentences: string[] = [];
  let open = '';
  for (const { segment } of segmenter.segment(script)) {
    if (NUMBER_SIGN.test(open) && !/^\p{N}/u.test(segment)) {
      sentences.push(open);
      open = '';
    }
    open += segment;
    if (ABBREVIATION.test(open) || NUMBER_SIGN.test(open)) continue;
    sentences.push(open);
    open = '';
  }
  return [...sentences, open].map((s) => s.trim()).filter(Boolean);
}

/** The first sentence is the title and up to four more are the points. Null when there is only a title. */
export function slideText(script: string): { title: string; points: string[] } | null {
  const [first = '', ...rest] = splitSentences(script);
  const title = first.replace(/[\p{Sentence_Terminal}…]+$/u, '');
  return title && title.length <= 100 && rest.length ? { title, points: rest.slice(0, 4) } : null;
}
