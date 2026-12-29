/**
 * Docs, read 2026-12-25: https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps,
 * /docs/api-reference/voices/search, /docs/eleven-api/resources/errors. Prices, read 2026-12-28: https://elevenlabs.io/pricing/api
 */
import { settings } from './voice-sdk/VoiceSettings.ts';
import { checkVoice, isRevoked, voiceTools } from './voice-sdk/professional.ts';
import type { ProviderAdapter, RunContext, Voice, VoiceStage, WordTiming } from '@openheygen/contracts';
import { at, checked, createClient, roundUsd, secretFrom, setting, submit, textAt, type Client } from '../http.ts';

const ID = 'elevenlabs'; const NAME = 'ElevenLabs';
const MODEL = 'eleven_multilingual_v2';
/** The smallest limit among the models a user can pick, so any choice works. */
const MAX_CHARS = 5000;
/** USD per 1,000 characters. Flash, Turbo, v4 Turbo and v3 Conversational cost half of the others. */
export const pricePer1000 = (model: string): number => (/^eleven_(flash|turbo)_|^eleven_v4_turbo$|^eleven_v3_conversational$/.test(model) ? 0.04 : 0.08);

function connect(ctx: RunContext): Client {
  const key = secretFrom(ctx, 'apiKey', ID, NAME);
  return createClient({
    id: ID, name: NAME, ctx, base: 'https://api.elevenlabs.io', headers: { 'xi-api-key': key }, secret: key,
    detail: (b) => textAt(b, 'detail.message') ?? textAt(b, 'detail.0.msg') ?? textAt(b, 'detail'),
    explain: (_status, b) => {
      const code = textAt(b, 'detail.code') ?? textAt(b, 'detail.status') ?? '';
      if (/^(insufficient_credits|quota_exceeded)$/.test(code)) return { code: 'balance', message: `You have run out of ${NAME} credits. Add more, or shorten the script.` };
      if (/permissions$/.test(code)) return { code: 'auth', message: `This key is missing a permission. In ${NAME}, check voice read, write and speech access for this action.` };
      if (code === 'voice_not_found') return { code: 'invalid-input', message: `${NAME} no longer has this voice. Choose another one.` };
      return undefined;
    },
  });
}

/** Scripts written without spaces between words, the same set the captions use. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\u3000-\u303f\uff00-\uffef]/u;

/** A run without spaces can hold a whole sentence, so it is cut into words. Punctuation stays with the word before it. */
function splitRun(run: string, times: Array<{ start: number; end: number }>): WordTiming[] {
  const cuts = UNSPACED.test(run)
    ? Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(run)).filter((s) => s.isWordLike || !s.index).map((s) => s.index)
    : [0];
  return cuts.map((from, i) => {
    const to = cuts[i + 1] ?? run.length;
    return { text: run.slice(from, to), start: times[from]!.start, end: Math.max(...times.slice(from, to).map((t) => t.end)) };
  });
}

/** Joins per-character times into words. Returns undefined if the reply does not line up. */
export function toWords(alignment: unknown): WordTiming[] | undefined {
  const chars = at(alignment, 'characters'); const starts = at(alignment, 'character_start_times_seconds'); const ends = at(alignment, 'character_end_times_seconds');
  if (!Array.isArray(chars) || !Array.isArray(starts) || !Array.isArray(ends) || !chars.length || chars.length !== starts.length || chars.length !== ends.length) return undefined;
  const words: WordTiming[] = [];
  let run = ''; let times: Array<{ start: number; end: number }> = [];
  const flush = () => { if (run) words.push(...splitRun(run, times)); run = ''; times = []; };
  for (let i = 0; i < chars.length; i++) {
    const [ch, start, end] = [chars[i], starts[i], ends[i]] as unknown[];
    if (typeof ch !== 'string' || typeof start !== 'number' || typeof end !== 'number') return undefined;
    if (!ch.trim()) { flush(); continue; }
    run += ch;
    // One entry for each UTF-16 unit, so a place in the text finds its time.
    for (let j = 0; j < ch.length; j++) times.push({ start, end });
  }
  flush();
  return words;
}

function toBlob(base64: string): Blob | undefined {
  try { return new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' }); } catch { return undefined; }
}

function requireOwnRecording(c: Client, file: File, confirmed: boolean) {
  if (confirmed !== true) throw c.fail('invalid-input', 'Confirm that this is your own voice first.');
  if (!file.size || file.size > 25 * 1024 * 1024 || !file.type.startsWith('audio/')) throw c.fail('invalid-input', 'Choose an audio file up to 25 MB.');
}

const voice: VoiceStage = {
  lab: {
    version: 1,
    ...voiceTools(connect, MODEL, requireOwnRecording),
    async design(description, ctx) {
      const c = connect(ctx);
      if (description.trim().length < 20 || description.length > 1000) throw c.fail('invalid-input', 'Use 20 to 1,000 characters.');
      const response = await submit(ctx, ID, NAME, () => c.post('/v1/text-to-voice/design', { voice_description: description, auto_generate_text: true }));
      const rows = at(response, 'previews');
      if (!Array.isArray(rows) || !rows.length) throw c.fail('unknown', 'No voice previews returned.');
      return rows.map((row: unknown) => {
        const audio = toBlob(c.need(row,'audio_base_64'));
        if (!audio?.size) throw c.fail('unknown', 'Invalid voice preview.');
        return { id: c.need(row,'generated_voice_id'), audio };
      });
    },
    async save({name,description,previewId}, ctx) {
      const c = connect(ctx);
      const response = await submit(ctx, ID, NAME, () => c.post('/v1/text-to-voice', { voice_name:name, voice_description:description, generated_voice_id:previewId }));
      return c.need(response, 'voice_id');
    },
    async clone({file,name,confirmedOwnVoice}, ctx) {
      const c = connect(ctx);
      requireOwnRecording(c, file, confirmedOwnVoice);
      if (!name.trim()) throw c.fail('invalid-input', 'Give the voice a name.');
      const form = new FormData();
      form.append('files', file); form.append('name', name);
      const response = await submit(ctx, ID, NAME, () => c.postForm('/v1/voices/add', form));
      return { id:c.need(response,'voice_id'), requiresVerification:at(response,'requires_verification') === true };
    },
    async convert({file,voiceId,confirmedOwnVoice}, ctx) {
      const c = connect(ctx);
      requireOwnRecording(c, file, confirmedOwnVoice);
      const form = new FormData();
      checkVoice(c, voiceId);
      form.append('audio', file); form.append('model_id','eleven_multilingual_sts_v2');
      return submit(ctx, ID, NAME, () => c.postFormForBlob('/v1/voice-changer/' + encodeURIComponent(voiceId) + '?output_format=mp3_44100_128',form,'audio/mpeg'));
    },
  },
  maxChars: MAX_CHARS, speed: { min: 0.7, max: 1.2 },
  fixedSpeed: credentials => /^eleven_v[34]/.test(credentials.model?.trim() ?? ''),
  tuning: credentials => (credentials.model?.trim() || MODEL) === MODEL
    ? { stability: .5, similarityBoost: .75, style: 0, useSpeakerBoost: true } : undefined,
  async listVoices(ctx) {
    const c = connect(ctx); const voices: Voice[] = []; let token = '';
    for (let page = 0; page < 20; page++) {
      const reply = await c.get(`/v2/voices?page_size=100&include_total_count=false${token && `&next_page_token=${encodeURIComponent(token)}`}`);
      const list = at(reply, 'voices');
      if (!Array.isArray(list)) throw c.fail('unknown', `${NAME} sent a voice list this app could not read. Try again.`);
      for (const v of list as unknown[]) {
        const id = textAt(v, 'voice_id');
        if (id && !isRevoked(id)) voices.push({
          id, name: textAt(v, 'name') ?? 'Unnamed voice', language: textAt(v, 'labels.language') ?? textAt(v, 'verified_languages.0.language'),
          owned: at(v, 'is_owner') === true, professional: at(v, 'category') === 'professional',
          saved: at(v, 'is_bookmarked') === true || Boolean(at(v, 'favorited_at_unix')),
          accent: textAt(v, 'labels.accent') ?? textAt(v, 'verified_languages.0.accent'),
          age: textAt(v, 'labels.age'), style: textAt(v, 'labels.descriptive') ?? textAt(v,'labels.description'), use: textAt(v,'labels.use_case'), gender: textAt(v, 'labels.gender'), description: textAt(v, 'description') ?? textAt(v, 'labels.accent'), previewUrl: textAt(v, 'preview_url'),
        });
      }
      token = at(reply, 'has_more') === true ? textAt(reply, 'next_page_token') ?? '' : '';
      if (!token) break;
    }
    return voices;
  },
  async speak({ text, voiceId, speed, language, tuning }, ctx) {
    const c = connect(ctx); const model = setting(ctx, 'model', MODEL);
    checkVoice(c, voiceId);
    if (!text.trim()) throw c.fail('invalid-input', 'Write a script first.');
    if (text.length > MAX_CHARS) throw c.fail('invalid-input', `Shorten the script to ${MAX_CHARS} characters. It has ${text.length}.`);
    // The API would clamp or ignore these, so the user would pay for a speed they did not choose.
    if (tuning) {
      if (!voice.tuning?.(ctx.credentials)) throw c.fail('invalid-input', 'Turn off speaker controls or choose ' + MODEL + ' in AI sources.');
      if (typeof tuning.useSpeakerBoost !== 'boolean' || ![tuning.stability, tuning.similarityBoost, tuning.style].every(x => Number.isFinite(x) && x >= 0 && x <= 1))
        throw c.fail('invalid-input', 'Set speaker controls between 0% and 100%.');
    }
    if (speed !== 1 && voice.fixedSpeed?.(ctx.credentials)) throw c.fail('invalid-input', `The ${model} model cannot change speed. Set the speed to 1, or use ${MODEL}.`);
    if (!Number.isFinite(speed) || speed < 0.7 || speed > 1.2) throw c.fail('invalid-input', `${NAME} speaks at 0.7 to 1.2 times normal speed. Change the speed.`);
    const lang = /^([a-z]{2,3})(-|$)/i.exec(language ?? '')?.[1]?.toLowerCase();
    ctx.onProgress?.({ phase: 'running' });
    const reply = await submit(ctx, ID, NAME, () => c.post(`/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
      text, model_id: model, ...((speed !== 1 || tuning) && { voice_settings: settings(speed, tuning) }),
      // These two models do not take a language code.
      ...(lang && !/^eleven_(multilingual|flash)_v2$/.test(model) && { language_code: lang }),
    }));
    const audio = toBlob(c.need(reply, 'audio_base64'));
    if (!audio?.size) throw c.fail('unknown', `${NAME} sent no usable audio. Try again.`);
    return { audio, words: toWords(at(reply, 'alignment')) };
  },
  estimate: ({ text }, credentials) => {
    const model = credentials?.model?.trim() || MODEL; const price = pricePer1000(model);
    return { usd: roundUsd(text.length * price / 1000), note: `Approximate: $${price.toFixed(2)} per 1,000 characters with ${model}. Your plan may include credits.` };
  },
};

export const elevenlabs: ProviderAdapter = {
  manifest: {
    id: ID, name: NAME, location: 'remote', stages: ['voice'], worksInBrowser: true,
    tagline: 'Natural voices with word timing for captions, including voices you cloned there.',
    credentials: [
      { key: 'apiKey', label: 'API key', secret: true, required: true, help: 'Allow reading voices and text to speech. Professional cloning needs voice write access and an eligible plan. Enable voice creation or conversion only for the tools you use. Set a credit limit.' },
      { key: 'model', label: 'Model', secret: false, required: false, defaultValue: MODEL, placeholder: MODEL, help: 'Version 3 and 4 models cannot change speed.' },
    ],
    dataSent: 'Your script and the chosen voice go to ElevenLabs. Voice tools also send the selected audio or voice description when you confirm. Photos are not sent.',
    keyUrl: 'https://elevenlabs.io/app/settings/api-keys', docsUrl: 'https://elevenlabs.io/docs/api-reference/introduction',
  },
  check: (ctx) => checked(async () => { await connect(ctx).get('/v2/voices?page_size=1&include_total_count=false'); return 'The key works. This does not check your credits.'; }),
  voice,
};
