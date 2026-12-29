/**
 * Guesses how an English word that is in no dictionary is said, such as a new name.
 * Runs the small network of g2p_en 2.1.0 (Kyubyong Park and Jongseok Kim, Apache-2.0), rewritten from its Python.
 */
import { floats, unzip } from './archives.mjs';

const LETTERS = ['', '', '', ...'abcdefghijklmnopqrstuvwxyz'];
const [START, END, MOST] = [2, 3, 20];
const ARPABET = ('<pad> <unk> <s> </s> AA0 AA1 AA2 AE0 AE1 AE2 AH0 AH1 AH2 AO0 AO1 AO2 AW0 AW1 AW2 AY0 AY1 AY2 B CH D DH EH0 EH1 EH2 ER0 ER1 ER2 '
  + 'EY0 EY1 EY2 F G HH IH0 IH1 IH2 IY0 IY1 IY2 JH K L M N NG OW0 OW1 OW2 OY0 OY1 OY2 P R S SH T TH UH0 UH1 UH2 UW UW0 UW1 UW2 V W Y Z ZH').split(' ');
const US = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'W', AY: 'I', EH: 'ɛ', ER: 'ɜɹ', EY: 'A', IH: 'ɪ', IY: 'i', OW: 'O', OY: 'Y', UH: 'ʊ', UW: 'u',
  B: 'b', CH: 'ʧ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'ʤ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', P: 'p', R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};
const GB = { ...US, AA: 'ɒ', AE: 'a', AO: 'ɔː', ER: 'ɜː', IY: 'iː', OW: 'Q', UW: 'uː' };

/** From ARPAbet, with its stress numbers, to the alphabet the voices were trained on. */
export function fromArpabet(sounds, british) {
  const isVowel = (s) => /\d$/.test(s ?? '') || s === 'UW';
  return sounds.map((s, i) => {
    const name = s.replace(/\d$/, ''); const stress = { 1: 'ˈ', 2: 'ˌ' }[s.at(-1)] ?? ''; const next = sounds[i + 1];
    if (name === 'AH' && !stress) return 'ə';
    if (name === 'ER' && !stress) return british && !isVowel(next) ? 'ə' : 'əɹ';
    if (british) {
      if (name === 'R' && !isVowel(next)) return '';
      if (name === 'AA' && next === 'R') return `${stress}ɑː`;
      if (name === 'ER' && isVowel(next)) return `${stress}ɜːɹ`;
      // At the end of a word these are short: "happy", not "happee".
      if (name === 'IY' && !stress) return 'i';
    } else if (name === 'T' && isVowel(sounds[i - 1]) && isVowel(next) && !/[12]$/.test(next)) return 'ɾ';
    return stress + (british ? GB : US)[name];
  }).join('');
}

export function loadGuesser(npz) {
  const w = Object.fromEntries(Object.entries(unzip(npz)).map(([name, bytes]) => [name.replace('.npy', ''), floats(bytes)]));
  const size = w.enc_b_ih.length / 3; const width = w.enc_emb.length / LETTERS.length;

  /** One step of a gated recurrent unit. */
  function step(x, h, side) {
    const [wx, wh, bx, bh] = ['w_ih', 'w_hh', 'b_ih', 'b_hh'].map((n) => w[`${side}_${n}`]);
    const sum = (row, m, v, b) => { let s = b[row]; for (let i = 0; i < v.length; i++) s += m[row * v.length + i] * v[i]; return s; };
    const gate = (row) => 1 / (1 + Math.exp(-sum(row, wx, x, bx) - sum(row, wh, h, bh)));
    return h.map((old, i) => {
      const fresh = Math.tanh(sum(2 * size + i, wx, x, bx) + gate(i) * sum(2 * size + i, wh, h, bh)); const keep = gate(size + i);
      return (1 - keep) * fresh + keep * old;
    });
  }
  const row = (table, i) => table.subarray(i * width, (i + 1) * width);

  /** ARPAbet sounds for one word in plain letters a to z. */
  return (word) => {
    let h = new Float32Array(size);
    for (const letter of word) h = step(row(w.enc_emb, LETTERS.indexOf(letter)), h, 'enc');
    h = step(row(w.enc_emb, 2), h, 'enc');
    const said = [];
    for (let last = START; said.length < MOST;) {
      h = step(row(w.dec_emb, last), h, 'dec');
      let best = -Infinity;
      for (let i = 0; i < ARPABET.length; i++) { let s = w.fc_b[i]; for (let j = 0; j < size; j++) s += w.fc_w[i * size + j] * h[j]; if (s > best) { best = s; last = i; } }
      if (last === END) break;
      if (last > END) said.push(ARPABET[last]); else break;
    }
    return said;
  };
}
