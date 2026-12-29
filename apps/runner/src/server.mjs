import { createReadStream } from 'node:fs';
import { stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { tokenMatches } from './config.mjs';
import { RunnerError } from './errors.mjs';
import { Jobs } from './jobs.mjs';
import { identify } from './media.mjs';
import { podcastRoutes } from './podcast/index.mjs';
import { runPlugin } from './run.mjs';
import { serveStatic } from './static.mjs';

const MB = 1024 * 1024;
export const LIMITS = { json: 256 * 1024, photo: 20 * MB, upload: 120 * MB, prompt: 2000 };
/** Same policy as the static build (apps/web/vite.config.ts), plus rules that only work as headers. */
export const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self' blob: data:",
  "img-src 'self' blob: data:", "media-src 'self' blob: data: https:",
  "connect-src 'self' blob: data: https: wss://api.simli.ai http://127.0.0.1:* http://localhost:*",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');
const SECURITY_HEADERS = {
  'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin', 'cross-origin-resource-policy': 'same-origin',
};
const bad = (message, status = 400, code = 'invalid-input') => new RunnerError(status, code, message);

async function readBody(req, limit) {
  const tooBig = () => bad(`That is too large. The limit is ${limit >= MB ? `${limit / MB} MB` : `${limit / 1024} KB`}.`, 413, 'too-large');
  if (Number(req.headers['content-length']) > limit) throw tooBig();
  const chunks = []; let size = 0;
  for await (const c of req.iterator({ destroyOnReturn: false })) { if ((size += c.length) > limit) throw tooBig(); chunks.push(c); }
  return Buffer.concat(chunks, size);
}
// Forms send each line break as CR LF. Count and pass it on as one character.
const clean = (s) => s.replace(/\r\n/g, '\n').replace(/[\0-\x08\x0b-\x1f\x7f]/g, ' ').trim();

/** Combines all voice plugins into one list. The page sends the combined id back. */
function voiceTable(plugins) {
  const table = new Map();
  for (const plugin of plugins) for (const v of plugin.voices) table.set(`${plugin.id}:${v.id}`, { plugin, voice: v });
  return table;
}

export function createRunner({ token, version, webRoot, home, allowOrigins = [], plugins = [], talkingPhoto = null, keepMs }) {
  const jobs = new Jobs({ keepMs });
  const voicePlugins = plugins.filter((p) => p.stage === 'voice');
  const photoPlugin = plugins.find((p) => p.stage === 'talking-photo' && (!talkingPhoto || p.id === talkingPhoto)) ?? null;
  const voices = voiceTable(voicePlugins);
  let port = 0;
  // Each upload is held in memory, up to LIMITS.upload, until its form has been read.
  let uploads = 0;
  const MAX_UPLOADS = 2;

  const json = (res, status, body) => { const b = Buffer.from(JSON.stringify(body)); res.writeHead(status, { 'content-type': 'application/json', 'content-length': b.length }); res.end(b); };
  async function sendFile(res, { path, mime }) {
    res.writeHead(200, { 'content-type': mime, 'content-length': (await stat(path)).size });
    await pipeline(createReadStream(path), res);
  }

  /** Reads the whole form, checks it and queues the job. */
  async function acceptPhoto(req, res, type) {
    let form; const raw = await readBody(req, LIMITS.upload);
    try { form = await new Response(raw, { headers: { 'content-type': type } }).formData(); } catch { throw bad('The upload could not be read. Try again.'); }
    const permitted = form.get('permitted') === 'true';
    const durationSec = Number(form.get('durationSec'));
    if (photoPlugin.requiresPermission) {
      if (!permitted) throw bad('Confirm permission for the portrait and recording first.');
      const { minSeconds, maxSeconds } = photoPlugin.limits;
      if (!Number.isFinite(durationSec) || durationSec < minSeconds || durationSec > maxSeconds)
        throw bad(`Send a recording between ${minSeconds} and ${maxSeconds} seconds long.`);
    }
    const read = async (name, kind) => {
      const f = form.get(name);
      if (!(f instanceof Blob) || !f.size) throw bad(`The ${name} is missing.`);
      const bytes = Buffer.from(await f.arrayBuffer()); const known = identify(bytes, kind);
      if (!known) throw bad(kind === 'image' ? 'The photo must be a PNG, JPEG or WebP file.' : 'The audio must be a WAV, MP3, M4A, AAC, FLAC, Ogg or WebM file.', 415);
      return { bytes, name: `${name}.${known.ext}` };
    };
    const photo = await read('photo', 'image'); const audio = await read('audio', 'audio');
    if (photo.bytes.length > LIMITS.photo) throw bad(`The photo is too large. The limit is ${LIMITS.photo / MB} MB.`, 413, 'too-large');
    const resolution = form.get('resolution') ?? '720p'; const prompt = form.get('prompt') ?? '';
    if (!['480p', '720p'].includes(resolution)) throw bad('Resolution must be 480p or 720p.');
    const motion = typeof prompt === 'string' ? clean(prompt) : null;
    if (motion === null || motion.length > LIMITS.prompt) throw bad(`The motion prompt can have up to ${LIMITS.prompt} characters.`);
    const id = jobs.start(photoPlugin, async ({ dir, signal }) => {
      const paths = { photo: join(dir, photo.name), audio: join(dir, audio.name) };
      await writeFile(paths.photo, photo.bytes, { mode: 0o600 }); await writeFile(paths.audio, audio.bytes, { mode: 0o600 });
      const progress = note => { if (!signal.aborted) jobs.get(id).note = note; };
      return runPlugin(photoPlugin, { ...paths, resolution, prompt: motion, permitted, durationSec }, { dir, signal, progress });
    });
    json(res, 202, { id });
  }

  const routes = {
    ...podcastRoutes({ home, jobs, json, readBody }),
    'GET /v1/health': (req, res) => json(res, 200, { ok: true, version }),
    'GET /v1/capabilities': (req, res) => {
      const activeVoicePlugins = voicePlugins.filter((p) => p.voices.length > 0);
      const notice = (list) => list.filter((p) => p.license.commercialUse !== true).map((p) => `${p.name}: ${p.license.notice ?? 'commercial use is not confirmed.'}`).join(' ') || undefined;
      json(res, 200, {
        voice: { available: activeVoicePlugins.length > 0, maxChars: activeVoicePlugins.length ? Math.min(...activeVoicePlugins.map((p) => p.limits.maxChars)) : 0, notice: notice(activeVoicePlugins) },
        talkingPhoto: { available: photoPlugin !== null, minSeconds: photoPlugin?.limits.minSeconds ?? 0, maxSeconds: photoPlugin?.limits.maxSeconds ?? 0,
          ...(photoPlugin?.requiresPermission ? { requiresPermission: true } : {}), notice: notice(photoPlugin ? [photoPlugin] : []) },
      });
    },
    'GET /v1/voices': (req, res) => json(res, 200, { voices: [...voices].map(([id, { voice: v }]) => ({ id, name: v.name, language: v.language, gender: v.gender, age: v.age, style: v.style, use: v.use })) }),

    'POST /v1/voice': async (req, res) => {
      if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw bad('Send JSON.', 415);
      let body; const raw = await readBody(req, LIMITS.json);
      try { body = JSON.parse(raw); } catch { throw bad('The request is not valid JSON.'); }
      const text = typeof body?.text === 'string' ? clean(body.text) : '';
      const found = voices.get(body?.voiceId); const speed = body?.speed ?? 1;
      if (!voices.size) throw bad('No voice plugin is installed in the local runner.', 501, 'unsupported');
      if (!text) throw bad('There is no text to speak.');
      if (!found) throw bad('This voice is not installed. Pick another voice.');
      if (typeof speed !== 'number' || !(speed >= 0.5 && speed <= 2)) throw bad('Speed must be from 0.5 to 2.');
      if (text.length > found.plugin.limits.maxChars) throw bad(`This voice reads up to ${found.plugin.limits.maxChars} characters at a time. Shorten the text.`);
      const gone = new AbortController();
      res.on('close', () => { if (!res.writableFinished) gone.abort(); });
      await jobs.now(found.plugin, (at) => runPlugin(found.plugin, { text, voice: found.voice.id, speed }, at), gone.signal, (out) => sendFile(res, out));
    },

    'POST /v1/talking-photo': async (req, res) => {
      if (!photoPlugin) throw bad('No talking-photo plugin is installed in the local runner.', 501, 'unsupported');
      if (jobs.isFull(photoPlugin)) throw bad('Too many jobs are waiting. Try again when some have finished.', 429, 'busy');
      const type = req.headers['content-type'] ?? '';
      if (!/^multipart\/form-data\b/i.test(type)) throw bad('Send a form with a photo and an audio file.', 415);
      if (uploads >= MAX_UPLOADS) throw bad('Too many uploads are running at once. Try again in a moment.', 429, 'busy');
      uploads++;
      try { await acceptPhoto(req, res, type); } finally { uploads--; }
    },
  };

  async function jobRoute(req, res, id, wantsResult) {
    const job = jobs.get(id);
    if (req.method === 'DELETE' && !wantsResult) { await jobs.remove(id); res.writeHead(204); return void res.end(); }
    if (req.method !== 'GET') throw bad('This address does not accept that kind of request.', 405, 'method');
    if (!wantsResult) return json(res, 200, { status: job.status, error: job.error, progress: job.progress, note: job.status === 'running' ? job.note : undefined });
    if (job.status !== 'done') throw bad(job.error ?? 'The result is not ready yet.', 409, 'not-ready');
    const release = jobs.hold(job);
    try { await sendFile(res, job.result); } finally { release(); }
  }

  async function handle(req, res) {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    // A hostile site can point its own name at 127.0.0.1. Its name still shows in Host.
    const own = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!own.includes(req.headers.host)) throw bad('This address is not allowed.', 403, 'host');
    // Split by hand: URL parsing would quietly tidy "..", hiding it from the static file check.
    const path = req.url.split(/[?#]/)[0];

    if (!path.startsWith('/v1/')) {
      if (!['GET', 'HEAD'].includes(req.method)) throw bad('This address does not accept that kind of request.', 405, 'method');
      return serveStatic(webRoot, path, req, res);
    }
    res.setHeader('cache-control', 'no-store'); res.setHeader('vary', 'Origin');
    const { origin } = req.headers;
    if (origin !== undefined) {
      if (![...own.map((h) => `http://${h}`), ...allowOrigins].includes(origin)) throw bad('This web address may not use the runner. Start the runner with --allow-origin and the address of the page.', 403, 'origin');
      res.setHeader('access-control-allow-origin', origin);
    }
    if (req.method === 'OPTIONS') {
      const headers = { 'access-control-allow-methods': 'GET, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' };
      // Current browsers ask the user instead. Older Chromium versions looked for this reply.
      if (req.headers['access-control-request-private-network'] === 'true') headers['access-control-allow-private-network'] = 'true';
      if (origin === undefined) throw bad('This address does not accept that kind of request.', 405, 'method');
      res.writeHead(204, headers); return void res.end();
    }
    if (!tokenMatches(token, req.headers.authorization)) throw bad('The access token is missing or wrong. Copy it from the window where the runner started.', 401, 'auth');
    const job = /^\/v1\/jobs\/([0-9a-f-]{36})(\/result)?$/.exec(path);
    if (job) return jobRoute(req, res, job[1], Boolean(job[2]));
    const route = Object.hasOwn(routes, `${req.method} ${path}`) && routes[`${req.method} ${path}`];
    if (!route) throw bad('There is nothing at this address.', 404, 'not-found');
    await route(req, res);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (res.headersSent || res.destroyed) return void res.destroy();
      const known = e instanceof RunnerError;
      if (!req.complete) { res.setHeader('connection', 'close'); req.resume(); }
      json(res, known ? e.status : 500, { error: { code: known ? e.code : 'unknown', message: known ? e.message : 'Something went wrong in the local runner.' } });
    });
  });

  return {
    server, jobs, photoPlugin,
    async listen(wanted) {
      await jobs.open();
      try {
        await new Promise((done, fail) => { server.once('error', fail); server.listen(wanted, '127.0.0.1', () => { server.off('error', fail); done(); }); });
      } catch (e) { await jobs.close(); throw e; }
      port = server.address().port;
      return port;
    },
    async close() { server.close(); await jobs.close(); server.closeAllConnections(); },
  };
}
