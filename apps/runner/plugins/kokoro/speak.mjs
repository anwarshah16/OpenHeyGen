/** Speaks a text file to a WAV with Kokoro, on the processor of this computer. Uses no network. */
import { existsSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { floats, unzip } from './archives.mjs';
import { loadGuesser } from './guess.mjs';
import { parts, Reader } from './sounds.mjs';
import { Unreadable } from './words.mjs';

const RATE = 24000;
const [SENTENCE_PAUSE, PARAGRAPH_PAUSE] = [0.3, 0.7];     // seconds
const STYLE = 256;                                       // numbers that describe a voice, for each length of text
/** The number of each sound is its place in this list. A dot is a number that is not used. */
const ALPHABET = [..."·;:,.!?··—…\"()“” \u0303ʣʥʦʨᵝꭧAI·····O·Q·ST··W·Yᵊabcdef·hijklmnopqrstuvwxyzɑɐɒæ··βɔɕç·ɖðʤə·ɚɛɜ··ɟ·ɡ······ɥ·ɨɪʝ······ɯɰŋɳɲɴø·ɸθœ··ɹ·ɾɻ·ʁɽʂʃʈʧ·ʊʋ·ʌɣɤ·χʎ···ʒʔ·······ˈˌː···ʰ·ʲ····↓·→↗↘···ᵻ"];
const NUMBER = new Map(ALPHABET.flatMap((c, i) => c === '·' ? [] : [[c, i]]));

/** The exit code picks a message from plugin.json. The runner never shows what a program prints, because that can hold private text. */
export const CODES = { unset: 2, damaged: 3, unreadable: 4, silent: 5, engine: 6, partial: 7, choice: 8 };
class Problem extends Error {
  constructor(kind, message, options) { super(message, options); this.kind = kind; }
}

/** Setup writes this file last. It lists every other file with its size and checksum. */
export const READY = 'ready.json';
const REPAIR = 'Stop the runner, run "npm run voices" to repair them, then start it again.';
const RUNTIME = process.platform === 'win32'
  ? `The speech engine could not start. It needs the Microsoft Visual C++ runtime: install it from https://aka.ms/vs/17/release/vc_redist.${process.arch}.exe, then try again. If you have it already, run "npm run voices".`
  : 'The speech engine could not start. A system library that it needs is missing or too old.';

/** Quick: names and sizes only. "npm run voices" compares the contents too. */
function checkFiles(folder) {
  if (!existsSync(join(folder, READY))) throw new Problem('unset', 'The offline voices are not set up here. Run "npm run voices" first.');
  try {
    for (const [name, { size }] of Object.entries(JSON.parse(readFileSync(join(folder, READY), 'utf8')).files)) if (statSync(join(folder, name)).size !== size) throw new Error(name);
  } catch { throw new Problem('damaged', `Some files of the offline voices are missing or damaged. ${REPAIR}`); }
}

/** One 16-bit mono WAV. If the voice goes past full scale, all of it is made softer rather than clipped. */
export function wav(pieces) {
  const length = pieces.reduce((n, p) => n + p.length, 0); const out = Buffer.alloc(44 + length * 2);
  let loudest = 0; for (const p of pieces) for (const v of p) loudest = Math.max(loudest, Math.abs(v));
  const gain = Math.min(1, 0.98 / loudest) * 32767;
  out.write('RIFF', 0); out.writeUInt32LE(36 + length * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(length * 2, 40);
  let at = 44; for (const p of pieces) for (const v of p) at = out.writeInt16LE(Math.round(v * gain), at);
  return out;
}

/** The sound without the silence around it, or null when there is none. */
export function trim(sound, count, speed) {
  let first = 0; let last = sound.length - 1; let loudest = 0;
  for (const v of sound) { if (!Number.isFinite(v)) return null; loudest = Math.max(loudest, Math.abs(v)); }
  // Every sound of speech takes time, so far too little of it means that words are missing.
  if (loudest < 0.02 || sound.length / RATE < 0.02 * count / speed) return null;
  while (Math.abs(sound[first]) < 0.003) first++;
  while (Math.abs(sound[last]) < 0.003) last--;
  return sound.subarray(Math.max(0, first - RATE / 20), last + RATE / 20);
}

function loadEngine(files) {
  try { return createRequire(join(files, READY))('onnxruntime-node'); } catch (e) { throw e.code === 'ERR_DLOPEN_FAILED' ? new Problem('engine', RUNTIME, { cause: e }) : e; }
}

export async function speak({ voice, speed, text, files = join(import.meta.dirname, 'files') }) {
  if (!(speed >= 0.5 && speed <= 2)) throw new Problem('choice', 'Speed must be from 0.5 to 2.');
  checkFiles(files);
  const read = (name) => readFileSync(join(files, name)); const json = (name) => JSON.parse(read(name));
  const name = `${voice}.npy`; const styles = /^[ab][fm]_[a-z]+$/.test(voice) && unzip(read('voices.bin'), (n) => n === name)[name];
  if (!styles) throw new Problem('choice', `There is no offline voice called "${voice}".`);
  const british = voice[0] === 'b'; const country = british ? 'gb' : 'us';
  const { default: tagger } = await import(pathToFileURL(join(files, 'compromise.mjs')).href);
  const reader = new Reader({ gold: json(`${country}_gold.json`), silver: json(`${country}_silver.json`), british, tagger, guess: loadGuesser(read('guess.npz')) });
  const paragraphs = reader.read(text).map(parts);
  if (!paragraphs.length) throw new Problem('silent', 'There are no words in this text.');

  // 1.27.0 has no part that sends usage data. Newer versions do, and this turns it off if someone installs one.
  process.env.ORT_DISABLE_TELEMETRY = '1';
  const { InferenceSession, Tensor } = loadEngine(files);
  const network = await InferenceSession.create(join(files, 'model.onnx'), { logSeverityLevel: 3 });
  const style = floats(styles); const pieces = [];
  for (const [p, paragraph] of paragraphs.entries()) for (const [i, sounds] of paragraph.entries()) {
    const numbers = [...sounds].map((c) => { const n = NUMBER.get(c); if (n === undefined) throw new Error(`no number for the sound ${c}`); return n; });
    const { waveform, audio = waveform } = await network.run({
      tokens: new Tensor('int64', BigInt64Array.from([0, ...numbers, 0], BigInt), [1, numbers.length + 2]),
      style: new Tensor('float32', style.slice((numbers.length - 1) * STYLE, numbers.length * STYLE), [1, STYLE]),
      speed: new Tensor('float32', [speed], [1]),
    });
    const sound = trim(audio.data, numbers.length, speed);
    if (!sound) throw new Problem('partial', 'The voice left out a part of this text. Change its wording a little, or pick another voice.');
    if (pieces.length) pieces.push(new Float32Array(RATE * (i || !p ? SENTENCE_PAUSE : PARAGRAPH_PAUSE)));
    pieces.push(sound);
  }
  return wav(pieces);
}

// realpath, because the project folder may be reached through a link.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [voice, speed, textFile, output] = process.argv.slice(2); const checking = voice === '--check';
  try {
    // The runner asks this each time it starts.
    if (voice === 'check') { checkFiles(join(import.meta.dirname, 'files')); console.log('ready'); }
    // Setup asks for this, to be sure that the voices work here before it says so.
    else if (checking) await speak({ voice: 'af_heart', speed: 1, text: 'This is a test.', files: speed });
    else {
      const sound = await speak({ voice, speed: Number(speed), text: readFileSync(textFile, 'utf8') });
      writeFileSync(`${output}.part`, sound, { mode: 0o600 }); renameSync(`${output}.part`, output);
    }
  } catch (e) {
    // Setup shows the line that starts with "problem:", and so does a terminal when this is run by hand.
    console.error(e.cause ?? e);
    if (e instanceof Problem || e instanceof Unreadable) console.error(`problem: ${e.message}`);
    else if (!checking) console.error(`problem: The offline voices stopped because of a fault. ${REPAIR}`);
    process.exitCode = e instanceof Unreadable ? CODES.unreadable : CODES[e.kind] ?? 1;
  }
}
