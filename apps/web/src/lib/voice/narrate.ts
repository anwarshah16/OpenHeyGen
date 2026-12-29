import type { Estimate, RunContext, VoiceChoice, VoiceStage } from '@openheygen/contracts';
import { decodeAudio, voicePhrases, voiceRequest, voiceSpeedRange, type BoundProvider, type DecodedAudio } from '@openheygen/studio-core';

/** A change of model or local server must not replay a sample from the previous source. */
export function voiceSourceKey(source: BoundProvider | null) {
  if (!source) return null;
  const { id, credentials } = source.adapter.manifest;
  return [id, ...credentials.filter(field => !field.secret).map(field => [field.key, source.credentials[field.key] || field.defaultValue])];
}

export function directionIssue(source: BoundProvider, voice: VoiceChoice) {
  const stage = source.adapter.voice;
  if (!stage || source.adapter.manifest.id !== voice.providerId) return 'Choose a voice from the active source first.';
  if (stage.lab?.isRevoked?.(voice.voiceId)) return 'This voice was withdrawn. Choose another voice.';
  if (voice.tuning && !stage.tuning?.(source.credentials)) return 'Turn off speaker controls in Voice Settings or choose a compatible model.';
  if (!Number.isFinite(voice.volume) || voice.volume < 0 || voice.volume > 1) return 'Choose a volume between 0% and 100%.';
  const pitch = voice.pitch ?? 0;
  if (!Number.isFinite(pitch) || Math.abs(pitch) > 6) return 'Choose a pitch within six semitones.';
  const pause = voice.pauseSec ?? 0;
  if (!Number.isFinite(pause) || (pause !== 0 && (pause < .1 || pause > 3))) return 'Choose Auto or a pause from 0.1 to 3 seconds.';
  const { min, max } = voiceSpeedRange(source);
  if (!Number.isFinite(voice.speed) || voice.speed < min || voice.speed > max) return min === max
    ? 'This model speaks at its natural speed. Reset the speed in Voice Settings.'
    : `Choose a speed between ${min}× and ${max}× in Voice Settings.`;
}

/** Keep only the last script's source audio in memory, including parts completed before a failed fit. */
export interface NarrationCache { key: string; parts: Blob[] }

/** A sample and the final recording use the same speaker, pace and pause boundaries. */
export function narration(stage: VoiceStage, voice: VoiceChoice, text: string, cache?: NarrationCache, language?: string, credentials?: RunContext['credentials']) {
  const lines = voicePhrases(text, voice.pauseSec, {
    maxChars: stage.maxChars, maxSeconds: Infinity, speed: voice.speed,
  }).map(({ text, after }) => ({ request: { ...voiceRequest(voice, text), ...(language && {language}) }, after }));
  const key = JSON.stringify([voice.providerId, lines.map(line => line.request)]);
  const saved = cache?.key === key ? cache.parts : [];
  const estimates = lines.slice(saved.length).map(({ request }) => stage.estimate(request, credentials));
  const estimate: Estimate = {
    usd: estimates.some(e => e.usd === null) ? null : estimates.reduce((sum, e) => sum + (e.usd ?? 0), 0),
    note: [...new Set(estimates.map(e => e.note).filter(Boolean))].join(' '),
  };
  const pauses = lines.reduce((seconds, line) => seconds + line.after, 0);
  const make = async (ctx: RunContext, { wav = false, target = 0, enhance = false, volume = 1 } = {}) => {
    if (!lines.length) throw Error('Enter words before adding a pause.');
    if (!Number.isFinite(target) || target < 0) throw Error('Choose a clip with a valid duration.');
    if (target && target <= pauses) throw Error('Shorten the pauses to fit the clip.');
    const stillAllowed = () => {
      ctx.signal.throwIfAborted();
      if (stage.lab?.isRevoked?.(voice.voiceId)) throw Error('This voice was withdrawn. Choose another voice.');
    };
    const pitch = voice.pitch ?? 0;
    if ((target || pitch) && (typeof OfflineAudioContext === 'undefined' || !('audioWorklet' in OfflineAudioContext.prototype)))
      throw Error('Open the studio on localhost or HTTPS to adjust pitch or match a clip.');
    if (cache) { cache.key = key; cache.parts = saved; }
    const parts: DecodedAudio[] = [];
    for (const { request } of lines) {
      stillAllowed();
      const part = parts.length + 1;
      const progress = (note: string) => lines.length === 1 ? note : `Part ${part} of ${lines.length} · ${note}`;
      let audio = saved[part - 1];
      if (!audio) {
        ctx.onProgress?.({ phase: 'running', note: progress('Reading your script…') });
        audio = (await stage.speak(request, {
          ...ctx, onProgress: p => ctx.onProgress?.({ ...p, note: progress(p.note || 'Reading your script…') }),
        })).audio;
      }
      stillAllowed();
      if (!cache && !wav && !target && !pitch && !enhance && volume === 1 && lines.length === 1 && !pauses) return audio;
      parts.push(await decodeAudio(audio));
      stillAllowed();
      if (cache) saved[part - 1] = audio;
    }
    ctx.signal.throwIfAborted();
    const { directSpeech, stretchSpeech } = await import('./direction.ts');
    // Reserve the pauses first so fitting the speech to a clip cannot stretch the silence.
    const rate = parts[0]!.sampleRate;
    const spoken = parts.reduce((n, audio) => n + audio.samples.length, 0);
    const gaps = lines.map(({ after }) => Math.round(after * rate));
    const quiet = gaps.reduce((sum, frames) => sum + frames, 0);
    const count = target ? Math.round(target * rate) : spoken + quiet;
    if (target && (count - quiet < spoken / 2 || count - quiet > spoken * 2))
      throw Error('Adjust the script or pace. After pauses, the clip must be between half and twice the spoken length.');
    const samples = new Float32Array(count);
    let at = 0, elapsed = 0;
    ctx.onProgress?.({ phase: 'running', note: 'Applying voice settings…' });
    for (const [i, audio] of parts.entries()) {
      const end = elapsed + audio.samples.length;
      const frames = Math.round(end * (count - quiet) / spoken) - Math.round(elapsed * (count - quiet) / spoken);
      // At half speed or double speed an odd frame count can round one frame outside the allowed range.
      const seconds = Math.max(audio.durationSec / 2, Math.min(audio.durationSec * 2, frames / rate));
      const shaped = await stretchSpeech(audio, pitch, ctx.signal, seconds);
      samples.set(shaped.samples.subarray(0, frames), at);
      at += frames + gaps[i]!;
      elapsed = end;
    }
    const output = await directSpeech({ samples, sampleRate: rate, durationSec: count / rate }, { volume, enhance, pitch: 0 }, 0, ctx.signal);
    stillAllowed();
    return output;
  };
  return { estimate, make, count: estimates.length };
}
