/**
 * From English words to the sounds the Kokoro voices were trained on.
 * The dictionaries and most of the rules come from misaki 0.9.4 (hexgrad, Apache-2.0), rewritten from its Python.
 * misaki hands unknown words to espeak-ng, which is GPL. Here guess.mjs does that instead.
 */
import { fromArpabet } from './guess.mjs';
import { SPELL, Unreadable, write } from './words.mjs';

const VOWELS = 'AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ';
const CONSONANTS = 'bdfhjklmnpstvwzðŋɡɹɾʃʒʤʧθ';
const FLAPS = 'AIOWYiuæɑəɛɪɹʊʌ';     // an American t between one of these and an ending turns soft: "waiting"
const MARKS = ';:,.!?—…"“”()';
const TOKEN = new RegExp(`${SPELL}?[\\p{L}\\p{M}]+(?:'\\p{L}+)*|'\\p{L}+(?:'\\p{L}+)*|[${MARKS}]`, 'gu');

/** Moves the strength of a word up or down: -1 weaker, 0.5 at least some, 2 strong. */
export function stressed(sounds, amount) {
  if (amount === undefined) return sounds;
  if (amount < 0) return sounds.replaceAll('ˌ', '').replaceAll('ˈ', 'ˌ');
  if (/[ˈˌ]/.test(sounds)) return amount >= 1 && !sounds.includes('ˈ') ? sounds.replaceAll('ˌ', 'ˈ') : sounds;
  return sounds.replace(new RegExp(`[${VOWELS}]`), (v) => (amount > 1 ? 'ˈ' : 'ˌ') + v);
}

/** What a word is in its sentence, in the names the dictionaries use. Order matters: the first that fits is used. */
function kinds(tags) {
  const is = (t) => tags.includes(t);
  if (is('Verb')) return is('Participle') ? ['VBN', 'VERB'] : is('PastTense') ? ['VBD', 'VERB'] : is('Gerund') ? ['VERB'] : ['VERB'];
  return is('Adjective') ? ['ADJ'] : is('Adverb') ? ['ADV'] : is('Noun') ? ['NOUN'] : [];
}
const SUBJECT = /^(i|we|you|they|who|to|people|that|not|can|could|will|would|may|might|must|should|don't|didn't|doesn't|can't|won't|i'll|we'll|you'll|they'll|i'd|we'd|you'd|they'd|and|let's)$/;
const HAVE = /^(have|has|had|having|i've|we've|you've|they've|he's|she's|be|is|are|was|were|been|being|get|got|gets|already|never|ever|just)$/;
const PAST = /\b(yesterday|ago|last (?:night|week|month|year|time|summer|winter)|earlier|once|then|did|was|were|had|said|went|came|took|wrote|told|gave|found)\b/i;

/** Grammar the tagger gets wrong, for words that are common in scripts. */
function better(word, found, before, after, sentence) {
  if (word === 'read') {
    if (HAVE.test(before)) return ['VBN'];
    if (/^(he|she|it)$/.test(before)) return ['VBD'];
    return found[0]?.startsWith('VB') || PAST.test(sentence) && !SUBJECT.test(before.replace(/^(i|we|you|they|who|and)$/, '')) ? ['VBD'] : [];
  }
  if (word === 'live') return SUBJECT.test(before) || found[0] === 'VERB' && /^(in|with|near|at|by|here|there|for|under|alone|together|longer|happily|far|a)$/.test(after) && !HAVE.test(before) && !/^(go|going|goes|went|it|this|broadcast|streaming|stream)$/.test(before) ? ['VERB'] : ['ADJ'];
  if (word === 'use' || word === 'uses') return /^(by|in|of|for|no|the|a|its|their|our|your|his|her|my|this|that|any|some|general|personal|daily|everyday|common|good)$/.test(before) || after === 'of' ? ['NOUN'] : found;
  if (word === 'present' && (HAVE.test(before) || before.endsWith('ly'))) return ['ADJ'];
  if (word === 'wound' && found[0] === 'VERB') return /^(up|down|around|through|the clock)$/.test(after) ? ['VBD'] : [];
  return found;
}

const grow = (dictionary) => {
  const all = new Map(Object.entries(dictionary));
  for (const [word, sounds] of Object.entries(dictionary)) {
    if (word.length < 2) continue;
    const lower = word.toLowerCase(); const capital = lower[0].toUpperCase() + lower.slice(1);
    if (word === lower && !all.has(capital)) all.set(capital, sounds); else if (word === capital && !all.has(lower)) all.set(lower, sounds);
  }
  return all;
};

export class Reader {
  /** `tagger` is compromise, `guess` comes from loadGuesser, `gold` and `silver` are the dictionaries. */
  constructor({ gold, silver, british, tagger, guess }) {
    Object.assign(this, { gold: grow(gold), silver: grow(silver), british, tagger, guess });
  }

  /** The sounds of every paragraph of a script. */
  read(script) { return write(script).map((paragraph) => this.paragraph(paragraph)).filter((s) => new RegExp(`[${VOWELS}${CONSONANTS}]`).test(s)); }

  paragraph(text) {
    const tokens = [...text.matchAll(TOKEN)].map((m) => ({ text: m[0], at: m.index, end: m.index + m[0].length }));
    const tags = new Map();
    for (const { terms } of this.tagger(text.replaceAll(SPELL, ' ')).json({ offset: true, terms: { tags: true } })) for (const t of terms) tags.set(t.offset.start, t.tags);
    const lower = (i) => tokens[i]?.text.toLowerCase() ?? '';
    // Right to left, because small words depend on the sound that comes next: "the end", "the start".
    let next; let out = ''; let open = (text.match(/"/g) ?? []).length % 2 === 1;
    for (let i = tokens.length - 1; i >= 0; i--) {
      const { text: word, at, end } = tokens[i]; let sounds;
      if (word === '"') { sounds = open ? '“' : '”'; open = !open; }
      else if (MARKS.includes(word)) { sounds = word; next = undefined; }
      else {
        const found = better(lower(i), kinds(tags.get(at) ?? []), lower(i - 1), lower(i + 1), text);
        sounds = this.word(word, { kinds: found, next, before: lower(i - 1), beforeTo: lower(i + 1) === 'to', first: i === 0 || '.!?…"“:'.includes(tokens[i - 1].text) });
        if (!sounds) throw new Unreadable(word);
        const sound = [...sounds].find((c) => (VOWELS + CONSONANTS).includes(c));
        next = sounds[0] === 'ɐ' || sound && VOWELS.includes(sound);
      }
      out = sounds + (i + 1 < tokens.length && text.slice(end, tokens[i + 1].at).includes(' ') ? ' ' : '') + out;
    }
    // This release of the voices writes the soft American t as T.
    out = out.replaceAll('ɾ', 'T').replaceAll('ʔ', 't');
    // Without an end, the voices cut the last word short.
    return /[.,;:!?…—”)]$/.test(out) ? out : `${out}.`;
  }

  /** `next`: does the next word begin with a vowel? undefined before a stop. */
  word(token, { kinds = [], next, before = '', beforeTo = false, first = false } = {}) {
    if (token[0] === SPELL) return this.letters(token.slice(1));
    const word = token.normalize('NFC'); const lower = word.toLowerCase();
    if (next !== undefined && (word === 'a' || word === 'A' && first)) return 'ɐ';
    if (word.length === 1) return word === 'I' ? 'ˌI' : this.letters(word);
    switch (lower) {
      case 'an': return 'ɐn';
      // The radio, not the verb, unless a whole sentence is in capitals.
      case 'am': if (word === 'AM' && before !== 'i') return this.letters(word); return next === undefined ? this.gold.get('am') : 'ɐm';
      case 'to': return next === undefined ? this.gold.get('to') : next ? 'tʊ' : 'tə';
      case 'in': return next === undefined ? 'ˈɪn' : 'ɪn';
      case 'the': return next ? 'ði' : 'ðə';
      case 'used': return this.gold.get('used')[beforeTo && kinds[0] !== 'VBN' ? 'VBD' : 'DEFAULT'];
      default:
    }
    const shouted = word === word.toUpperCase();
    const strength = word === lower ? undefined : shouted ? 2 : 0.5;
    return this.known(word, kinds, next, strength) ?? this.unknown(word, lower, shouted, kinds, next, strength);
  }

  unknown(word, lower, shouted, kinds, next, strength) {
    // A name written in one, such as OpenHeyGen. The parts are read as words of their own.
    const parts = word.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?[\p{Ll}\p{M}']+/gu) ?? [];
    if (!shouted && parts.length > 1 && parts.join('') === word) return parts.map((p, i) => stressed(this.word(p, { kinds: ['NOUN'], next: false }) ?? '', i % 2 ? -1 : undefined)).join('');
    // Short capitals are letters, unless they can be said as a word that someone shouts.
    if (shouted && (word.length < 5 || !/[AEIOUY]/.test(word))) return this.letters(word);
    const plain = lower.normalize('NFD').replace(/\p{M}/gu, '').replace(/[æœøłßđðþı]/g, (c) => ({ æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', ß: 'ss', đ: 'd', ð: 'd', þ: 'th', ı: 'i' })[c]);
    if (plain !== lower) { const sounds = this.known(plain, kinds, next, strength); if (sounds) return sounds; }
    const owner = /^(.+)'s?$/.exec(plain);
    if (owner) { const sounds = this.word(owner[1], { kinds, next }); return plain.endsWith('s') && !/[szʃʒʧʤ]$/.test(sounds) || plain.endsWith("'s") ? this.withS(sounds) : sounds; }
    // Two words written as one, such as voiceover. Long parts only, or names fall apart by accident.
    for (let cut = plain.length - 4; cut >= 4; cut--) {
      const [a, b] = [plain.slice(0, cut), plain.slice(cut)];
      if (this.gold.has(b) && (this.gold.has(a) || this.known(a, ['NOUN'], false))) return this.known(a, ['NOUN'], false) + stressed(this.known(b, ['NOUN'], next), -1);
    }
    const letters = plain.replaceAll("'", '');
    if (!/^[a-z]+$/.test(letters)) return undefined;
    if (!/[aeiouy]/.test(letters)) return this.letters(letters);
    // The network reads up to twenty sounds, so a very long word is read in pieces.
    return (letters.match(/.{1,14}(?![^]{1,3}$)|.+/g) ?? []).map((piece) => fromArpabet(this.guess(piece), this.british)).join('') || undefined;
  }

  letters(word) {
    const all = [...word.normalize('NFD').toUpperCase().replace(/[^A-Z]/g, '')].map((c) => this.gold.get(c));
    if (!all.length || all.includes(undefined)) return undefined;
    // The last letter is the strong one: "U S A".
    return all.map((s, i) => i === all.length - 1 ? s.replace('ˌ', 'ˈ') : s.replaceAll('ˈ', 'ˌ')).join('');
  }

  has(word) { return this.gold.has(word) || this.silver.has(word); }

  lookup(word, kinds, next, strength) {
    let key = word;
    if (!this.has(key)) { key = word.toLowerCase(); if (!this.has(key)) return undefined; }
    let sounds = this.gold.get(key) ?? this.silver.get(key);
    if (typeof sounds === 'object') {
      const kind = next === undefined && 'None' in sounds ? 'None' : kinds.find((k) => k in sounds);
      sounds = kind ? sounds[kind] : sounds.DEFAULT;
      if (sounds === null) return this.letters(word);       // such as US, the country
    }
    return stressed(sounds, strength);
  }

  /** A word from the dictionaries, or one with -s, -ed or -ing on it. */
  known(word, kinds, next, strength) {
    const sounds = this.lookup(word, kinds, next, strength);
    if (sounds) return sounds;
    const stem = (cut, add = '') => word.length - cut > 1 ? this.lookup(word.slice(0, -cut) + add, kinds, next, strength) : undefined;
    if (/s'$/.test(word)) return this.known(word.slice(0, -1), kinds, next, strength);
    if (/[^s]s$/i.test(word)) { const s = /'s$/i.test(word) ? stem(2) : stem(1) ?? (/ies$/i.test(word) ? stem(3, 'y') : /es$/i.test(word) ? stem(2) : undefined); if (s) return this.withS(s); }
    if (/[^d]d$/i.test(word)) { const s = stem(1) ?? (/[^e]ed$/i.test(word) ? stem(2) ?? (/([bdgklmnprtvz])\1ed$/i.test(word) ? stem(3) : undefined) : undefined); if (s && /ed$/i.test(word)) return this.withEd(s); }
    if (/..ing$/i.test(word)) { const s = stem(3) ?? stem(3, 'e') ?? (/([bdgklmnprtvz])\1ing$/i.test(word) ? stem(4) : undefined); if (s) return this.withIng(s); }
    return undefined;
  }
  get weak() { return this.british ? 'ɪ' : 'ᵻ'; }
  withS(s) { return s + (/[ptkfθ]$/.test(s) ? 's' : /[szʃʒʧʤ]$/.test(s) ? `${this.weak}z` : 'z'); }
  withEd(s) {
    if (/[pkfθʃsʧ]$/.test(s)) return `${s}t`;
    if (s.endsWith('d')) return `${s}${this.weak}d`;
    if (!s.endsWith('t')) return `${s}d`;
    return !this.british && FLAPS.includes(s.at(-2)) ? `${s.slice(0, -1)}ɾᵻd` : `${s}${this.weak}d`;
  }
  withIng(s) {
    if (this.british && /[əː]$/.test(s)) return `${s}ɹɪŋ`;
    return !this.british && s.endsWith('t') && FLAPS.includes(s.at(-2)) ? `${s.slice(0, -1)}ɾɪŋ` : `${s}ɪŋ`;
  }
}

const LONGEST = 460;    // the network takes 510 sounds at once
const BEST = 250;       // shorter parts are read more evenly

/** Cuts sounds into parts the network can take: at the end of a sentence, else at a comma, else at a space. */
export function parts(sounds) {
  const done = [''];
  for (let sentence of sounds.match(/[^.!?…]*(?:[.!?…]+[”")]*\s*|$)/g)) {
    while (sentence.length) {
      let cut = sentence.length;
      if (cut > LONGEST) {
        const room = sentence.slice(0, LONGEST);
        cut = Math.max(...[...',;:—'].map((c) => room.lastIndexOf(`${c} `))) + 1;
        if (cut < BEST / 2) cut = room.lastIndexOf(' ') + 1 || LONGEST;
      }
      const piece = sentence.slice(0, cut);
      // A very short sentence alone sounds rushed, so it may stay with the one before.
      if (done.at(-1) && done.at(-1).length + piece.length > BEST + (piece.length > 30 ? 0 : 60)) done.push('');
      done[done.length - 1] += piece; sentence = sentence.slice(cut);
    }
  }
  return done.map((s) => s.trim()).filter((s) => new RegExp(`[${VOWELS}${CONSONANTS}]`).test(s));
}
