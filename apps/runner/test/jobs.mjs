import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { Jobs } from '../src/jobs.mjs';
import { isAlive, join, MP4, plugin, PNG, sleep, start, tempDir, TOKEN, until, WAV } from '../support/harness.mjs';

const b64 = (b) => `Buffer.from('${b.toString('base64')}','base64')`;
/** Logs when it starts and ends, and where its files are, then writes a video. */
const slow = (log, ms) => `import { appendFileSync, writeFileSync } from 'node:fs';
const [photo, audio, output, prompt] = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, 'start ' + process.pid + ' ' + photo + '\\n');
setTimeout(() => { writeFileSync(output, ${b64(MP4)}); appendFileSync(${JSON.stringify(log)}, 'end ' + process.pid + '\\n'); }, ${ms});`;
const lines = (log) => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];

test('makes a talking photo, one job at a time, in order', async (t) => {
  const root = await tempDir(t); const log = join(root, 'log');
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo' }, slow(log, 250))] });
  assert.deepEqual((await s.call('GET', '/v1/capabilities')).json, { voice: { available: false, maxChars: 0 }, talkingPhoto: { available: true, minSeconds: 1, maxSeconds: 10 } });
  const replies = [await s.animate(), await s.animate(), await s.animate()];
  assert.deepEqual(replies.map((r) => r.status), [202, 202, 202]);
  const ids = replies.map((r) => r.json.id);
  await until(async () => (await s.status(ids[0])).status === 'running');
  assert.equal((await s.status(ids[2])).status, 'queued');
  assert.equal((await s.call('GET', `/v1/jobs/${ids[2]}/result`)).status, 409);
  await until(async () => (await s.status(ids[2])).status === 'done');
  assert.deepEqual(lines(log).map((l) => l.split(' ')[0]), ['start', 'end', 'start', 'end', 'start', 'end']);
  const video = await s.call('GET', `/v1/jobs/${ids[0]}/result`);
  assert.equal(video.headers['content-type'], 'video/mp4'); assert.deepEqual(video.bytes, MP4);
  const folder = join(lines(log)[0].split(' ').slice(2).join(' '), '..');
  assert.ok(existsSync(folder));
  assert.equal((await s.call('DELETE', `/v1/jobs/${ids[0]}`)).status, 204);
  await until(() => !existsSync(folder)); assert.equal((await s.call('GET', `/v1/jobs/${ids[0]}`)).status, 404);
});

test('cancel stops the program and its helpers, removes files and frees the queue', { skip: process.platform === 'win32' }, async (t) => {
  const root = await tempDir(t); const log = join(root, 'log');
  const code = `import { spawn } from 'node:child_process'; import { appendFileSync } from 'node:fs';
process.on('SIGTERM', () => {});
const helper = spawn(process.execPath, ['-e', 'process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'], { stdio: 'ignore' });
appendFileSync(${JSON.stringify(log)}, [process.pid, helper.pid, process.argv[2]].join(' ') + '\\n'); setInterval(() => {}, 1000);`;
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo' }, code)] });
  const [a, b] = [(await s.animate()).json.id, (await s.animate()).json.id];
  await until(() => lines(log).length === 1);
  const [pid, helper, ...photo] = lines(log)[0].split(' '); const folder = join(photo.join(' '), '..');
  assert.ok(isAlive(+pid) && isAlive(+helper) && existsSync(folder));
  await s.call('DELETE', `/v1/jobs/${a}`);
  await until(() => !isAlive(+pid) && !isAlive(+helper) && !existsSync(folder));
  await until(async () => (await s.status(b)).status === 'running');
  await s.call('DELETE', `/v1/jobs/${b}`);
});

test('cancelling a waiting job means it never starts', async (t) => {
  const root = await tempDir(t); const log = join(root, 'log');
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo' }, slow(log, 300))] });
  const ids = []; for (let i = 0; i < 3; i++) ids.push((await s.animate()).json.id);
  await s.call('DELETE', `/v1/jobs/${ids[1]}`);
  await until(async () => (await s.status(ids[2])).status === 'done');
  assert.equal(lines(log).length, 4);
});

test('stops at the time limit and explains why', async (t) => {
  const root = await tempDir(t);
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo', limits: { minSeconds: 1, maxSeconds: 5, timeoutSec: 0.4 } }, 'setInterval(() => {}, 1000)')] });
  const { id } = (await s.animate()).json;
  const job = await until(async () => { const j = await s.status(id); return j.status === 'failed' && j; });
  assert.match(job.error, /0\.4 second limit/);
});

test('reports a crash, a missing file and a wrong file type', async (t) => {
  const cases = { 'process.exit(3)': /exit code 3/, '': /without making a file/, 'import { writeFileSync } from "node:fs"; writeFileSync(process.argv[4], "#EXTM3U nothing else here")': /not return video/ };
  for (const [code, message] of Object.entries(cases)) {
    const s = await start(t, { plugins: [await plugin(await tempDir(t), { id: 'photo', stage: 'talking-photo' }, code)] });
    const { id } = (await s.animate()).json;
    assert.match((await until(async () => { const j = await s.status(id); return j.status === 'failed' && j; })).error, message);
  }
  const s = await start(t, { plugins: [await plugin(await tempDir(t), { id: 'photo', stage: 'talking-photo', run: { type: 'command', command: '/no/such/program', args: [] } }, '')] });
  const { id } = (await s.animate()).json;
  assert.match((await until(async () => { const j = await s.status(id); return j.status === 'failed' && j; })).error, /Could not start/);
});

test('checks uploads by content', async (t) => {
  const s = await start(t, { plugins: [await plugin(await tempDir(t), { id: 'photo', stage: 'talking-photo' }, '')] });
  assert.equal((await s.animate({ photo: null })).status, 400);
  assert.equal((await s.animate({ photo: new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/png' }) })).status, 415);
  assert.equal((await s.animate({ audio: new Blob(['#EXTM3U\nhttp://127.0.0.1/'], { type: 'audio/wav' }) })).status, 415);
  assert.equal((await s.animate({ resolution: '4k' })).status, 400);
  assert.equal((await s.call('POST', '/v1/talking-photo', { headers: { 'content-type': 'multipart/form-data; boundary=x' }, body: 'junk' })).status, 400);
});

test('untrusted text stays one plain argument', async (t) => {
  const root = await tempDir(t); const log = join(root, 'args.json');
  const code = `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env) })); writeFileSync(process.argv[3], ${b64(WAV)});`;
  process.env.OV_TEST_SECRET = 'x'; t.after(() => { delete process.env.OV_TEST_SECRET; });
  const s = await start(t, { plugins: [await plugin(root, { id: 'v', stage: 'voice', limits: { maxChars: 5000 } }, code)] });
  for (const text of [`"; touch ${root}/owned; $(touch ${root}/owned) \`id\` && x`, '{output} {pluginDir} {photo}', 'two\nlines']) {
    const r = await s.speak({ text, voiceId: 'v:one', speed: 1 });
    assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'audio/wav'); assert.deepEqual(r.bytes, WAV);
    const { args, env } = JSON.parse(readFileSync(log)); assert.equal(args.length, 2); assert.equal(args[0], text); assert.ok(!env.includes('OV_TEST_SECRET'));
  }
  assert.ok(!existsSync(join(root, 'owned')));
  await s.speak({ text: '--output=/tmp/x', voiceId: 'v:one', speed: 1 });
  assert.equal(JSON.parse(readFileSync(log)).args[0], ' --output=/tmp/x', 'a leading dash must not read as an option');
});

test('checks voice requests', async (t) => {
  const s = await start(t, { plugins: [await plugin(await tempDir(t), { id: 'v', stage: 'voice' }, '')] });
  for (const body of [{}, { text: ' ', voiceId: 'v:one' }, { text: 'a', voiceId: 'v:two' }, { text: 'a', voiceId: '--help' }, { text: 'a'.repeat(101), voiceId: 'v:one' }, { text: 'a', voiceId: 'v:one', speed: 9 }, { text: 'a', voiceId: 'v:one', speed: '1' }]) assert.equal((await s.speak(body)).status, 400, JSON.stringify(body));
  assert.deepEqual((await s.call('GET', '/v1/voices')).json, { voices: [{ id: 'v:one', name: 'One' }] });
  assert.equal((await s.animate()).status, 501);
});

test('passes on the details a plugin gives about a voice', async (t) => {
  const v = await plugin(await tempDir(t), { id: 'v', stage: 'voice' }, '');
  const s = await start(t, { plugins: [{ ...v, voices: [{ id: 'one', name: 'One', age: 'young', style: 'calm', use: 'news', other: 'x' }] }] });
  assert.deepEqual((await s.call('GET', '/v1/voices')).json, { voices: [{ id: 'v:one', name: 'One', age: 'young', style: 'calm', use: 'news' }] });
});

test('a voice request that is abandoned stops the program', async (t) => {
  const root = await tempDir(t); const log = join(root, 'pid');
  const s = await start(t, { plugins: [await plugin(root, { id: 'v', stage: 'voice' }, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(log)}, String(process.pid)); setInterval(() => {}, 1000)`)] });
  const abort = new AbortController();
  const pending = fetch(`http://127.0.0.1:${s.port}/v1/voice`, { method: 'POST', signal: abort.signal, headers: { authorization: `Bearer ${(await import('../support/harness.mjs')).TOKEN}`, 'content-type': 'application/json' }, body: '{"text":"a","voiceId":"v:one"}' }).catch(() => {});
  const pid = await until(() => existsSync(log) && Number(readFileSync(log, 'utf8')));
  abort.abort(); await pending; await until(() => !isAlive(pid));
});

test('http plugins get filled-in JSON, and failures are explained', async (t) => {
  let seen; let status = 200;
  const model = createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; seen = JSON.parse(b); res.statusCode = status; res.end(WAV); });
  await new Promise((r) => model.listen(0, '127.0.0.1', r)); t.after(() => model.close());
  const run = { type: 'http', url: `http://127.0.0.1:${model.address().port}/v1/audio/speech`, body: { model: 'm', input: '{text}', voice: '{voice}', speed: '{speed}' } };
  const s = await start(t, { plugins: [await plugin(await tempDir(t), { id: 'v', stage: 'voice', run }, '')] });
  assert.equal((await s.speak({ text: 'Hi "{voice}"', voiceId: 'v:one', speed: 1.5 })).status, 200);
  assert.deepEqual(seen, { model: 'm', input: 'Hi "{voice}"', voice: 'one', speed: 1.5 });
  status = 500; const failed = await s.speak({ text: 'Hi', voiceId: 'v:one' });
  assert.equal(failed.status, 502); assert.match(failed.json.error.message, /error 500/);
  model.closeAllConnections(); await new Promise((r) => model.close(r));
  assert.match((await s.speak({ text: 'Hi', voiceId: 'v:one' })).json.error.message, /Nothing answered/);
});

test('http talking-photo plugins get the same form', async (t) => {
  let fields;
  const model = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const form = await new Response(Buffer.concat(chunks), { headers: { 'content-type': req.headers['content-type'] } }).formData();
    fields = { photo: Buffer.from(await form.get('photo').arrayBuffer()), resolution: form.get('resolution') }; res.end(MP4);
  });
  await new Promise((r) => model.listen(0, '127.0.0.1', r)); t.after(() => model.close());
  const s = await start(t, { plugins: [await plugin(await tempDir(t), { id: 'p', stage: 'talking-photo', run: { type: 'http', url: `http://127.0.0.1:${model.address().port}/` } }, '')] });
  const { id } = (await s.animate()).json;
  await until(async () => (await s.status(id)).status === 'done');
  assert.deepEqual(fields, { photo: PNG, resolution: '480p' });
});

test('closing removes every temporary file', async (t) => {
  const root = await tempDir(t);
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo' }, 'setInterval(() => {}, 1000)')] });
  const mine = () => readdirSync(tmpdir()).filter((n) => n.startsWith(`openheygen-runner-${process.pid}-`)).length;
  const before = mine(); const { id } = (await s.animate()).json;
  await until(async () => (await s.status(id)).status === 'running'); await sleep(50);
  await s.runner.close(); assert.equal(mine(), before - 1);
});

// A provider may resolve while an abort is being handled, for example when its last operation finishes
// just after the timeout. The queue must not publish that late result or leave the job running forever.
test('a provider that resolves after its deadline leaves a failed job and removes its files', async (t) => {
  const jobs = new Jobs(); await jobs.open(); t.after(() => jobs.close());
  const plugin = { gpu: false, stage: 'talking-photo', limits: { timeoutSec: 0.05 } };
  let dir;
  const id = jobs.start(plugin, async (at) => {
    dir = at.dir;
    if (!at.signal.aborted) await new Promise((resolve) => at.signal.addEventListener('abort', resolve, { once: true }));
    assert.ok(at.signal.aborted);
    return { path: join(dir, 'late.mp4'), mime: 'video/mp4' };
  });
  const failed = await until(() => jobs.get(id).status === 'failed' && jobs.get(id), 2000);
  assert.match(failed.error, /0\.05 second limit/);
  assert.equal(failed.result, null);
  await until(() => !existsSync(dir));
});

test('a timed-out short job cannot deliver a result even if the provider resolves', async (t) => {
  const jobs = new Jobs(); await jobs.open(); t.after(() => jobs.close());
  const plugin = { gpu: false, stage: 'voice', limits: { timeoutSec: 0.05 } };
  let sent = false; let dir;
  await assert.rejects(jobs.now(plugin, async (at) => {
    dir = at.dir;
    if (!at.signal.aborted) await new Promise((resolve) => at.signal.addEventListener('abort', resolve, { once: true }));
    return { path: join(dir, 'late.wav'), mime: 'audio/wav' };
  }, new AbortController().signal, () => { sent = true; }), /0\.05 second limit/);
  assert.equal(sent, false);
  assert.ok(!existsSync(dir));
});

test('closing the terminal window stops the program and removes its files', { skip: process.platform === 'win32' }, async (t) => {
  const root = await tempDir(t); const log = join(root, 'log'); const plugins = join(root, 'plugins'); const home = join(root, 'home');
  const p = await plugin(plugins, { id: 'photo', stage: 'talking-photo' }, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(log)}, process.pid + ' ' + process.argv[2]); setInterval(() => {}, 1000);`);
  await writeFile(join(p.dir, 'plugin.json'), JSON.stringify(p));
  const spare = createServer(); await new Promise((r) => spare.listen(0, '127.0.0.1', r));
  const { port } = spare.address(); await new Promise((r) => spare.close(r));
  const main = new URL('../src/main.mjs', import.meta.url).pathname.replaceAll('%20', ' ');
  await mkdir(home); await writeFile(join(home, 'runner-token'), TOKEN);
  const runner = spawn(process.execPath, [main, '--port', String(port), '--plugins', plugins], { env: { ...process.env, OPENHEYGEN_HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => runner.kill('SIGKILL'));
  let out = ''; runner.stdout.on('data', (d) => { out += d; });
  await until(() => out.includes('Press Ctrl+C'), 30_000);
  const form = new FormData(); form.set('photo', new Blob([PNG])); form.set('audio', new Blob([WAV]));
  const reply = await fetch(`http://127.0.0.1:${port}/v1/talking-photo`, { method: 'POST', headers: { authorization: `Bearer ${TOKEN}` }, body: form });
  assert.equal(reply.status, 202);
  const [pid, ...photo] = (await until(() => lines(log)[0])).split(' ');
  t.after(() => { try { process.kill(+pid, 'SIGKILL'); } catch { /* already gone */ } });
  runner.kill('SIGHUP');
  await until(() => runner.exitCode !== null || runner.signalCode !== null);
  await until(() => !isAlive(+pid));
  assert.ok(!existsSync(join(photo.join(' '), '..')));
});

test('a line break in the motion prompt counts as one character', async (t) => {
  const root = await tempDir(t); const log = join(root, 'prompt');
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo' }, `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(log)}, process.argv[5]); writeFileSync(process.argv[4], ${b64(MP4)});`)] });
  const prompt = `${'a'.repeat(999)}\n${'b'.repeat(1000)}`;
  const reply = await s.animate({ prompt });
  assert.equal(reply.status, 202);
  await until(async () => (await s.status(reply.json.id)).status === 'done');
  assert.equal(readFileSync(log, 'utf8'), prompt);
  assert.equal((await s.animate({ prompt: `${prompt}c` })).status, 400);
});

test('deleting a finished job waits until active result reads finish', async (t) => {
  const root = await tempDir(t); const log = join(root, 'log');
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo' }, slow(log, 50))] });
  const { id } = (await s.animate()).json;
  await until(async () => (await s.status(id)).status === 'done');
  const job = s.runner.jobs.get(id);
  const release = s.runner.jobs.hold(job);
  assert.equal((await s.call('DELETE', `/v1/jobs/${id}`)).status, 204);
  assert.equal((await s.call('GET', `/v1/jobs/${id}`)).status, 404);
  assert.ok(existsSync(job.dir));
  release();
  await until(() => !existsSync(job.dir));
});

test('capabilities ignores voice plugins with no voices', async (t) => {
  const root = await tempDir(t);
  const empty = await plugin(root, { id: 'empty', name: 'Empty', stage: 'voice', voices: [], limits: { maxChars: 10 }, license: { code: 'Apache-2.0', weights: 'Custom', commercialUse: false, verifiedFrom: 'https://example.test', notice: 'Should not show' } }, '');
  const full = await plugin(root, { id: 'full', name: 'Full', stage: 'voice', limits: { maxChars: 500 } }, '');
  const s = await start(t, { plugins: [empty, full] });
  const { voice } = (await s.call('GET', '/v1/capabilities')).json;
  assert.deepEqual(voice, { available: true, maxChars: 500 });
});

test('caps concurrent talking-photo uploads', async (t) => {
  const root = await tempDir(t);
  const s = await start(t, { plugins: [await plugin(root, { id: 'photo', stage: 'talking-photo' }, slow(join(root, 'log'), 10))] });
  const open = () => new Promise((done) => {
    const req = request(`http://127.0.0.1:${s.port}/v1/talking-photo`, {
      method: 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'multipart/form-data; boundary=x', 'transfer-encoding': 'chunked' },
    });
    req.on('error', () => {});
    req.write('--x\r\n');
    done(req);
  });
  const [a, b] = [await open(), await open()];
  await sleep(30);
  const third = await s.animate();
  assert.equal(third.status, 429);
  assert.equal(third.json.error.code, 'busy');
  a.destroy(); b.destroy();
  await until(async () => (await s.animate()).status === 202);
});
