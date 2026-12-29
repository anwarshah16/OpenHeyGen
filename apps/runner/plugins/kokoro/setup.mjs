#!/usr/bin/env node
/**
 * Downloads what the offline voices need into the `files` folder beside this script: npm run voices
 * Run again, it checks every file and repairs what is missing or damaged.
 * Every download is fixed to one version and checked. Nothing is downloaded when a voice speaks.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, realpathSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm, rmdir, stat, statfs, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { unzip, untar } from './archives.mjs';
import { READY } from './speak.mjs';

const MB = 1024 * 1024;
const SPACE = 700 * MB;
const SOUNDS = 'https://raw.githubusercontent.com/hexgrad/misaki/fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data';
const MODEL = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0';
const NPM = 'https://registry.npmjs.org';

/**
 * `take` turns a download into the files to keep. Without it, the download is the file.
 * onnxruntime stays at 1.27.0 on purpose: later ready-made builds contain a part that sends usage data to
 * Microsoft, and this runner promises that work stays on the computer. On Windows, 1.27.0 still gives
 * technical events to Windows itself, which follows the person's diagnostics setting.
 */
export const downloads = (platform = process.platform, arch = process.arch) => [
  { to: 'model.onnx', url: `${MODEL}/kokoro-v1.0.fp16.onnx`, size: 177464787, sha256: 'c1610a859f3bdea01107e73e50100685af38fff88f5cd8e5c56df109ec880204' },
  { to: 'voices.bin', url: `${MODEL}/voices-v1.0.bin`, size: 28214398, sha256: 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d' },
  { to: 'us_gold.json', url: `${SOUNDS}/us_gold.json`, size: 3000469, sha256: 'dc414872a49a28ae6c141463d502fd945f3b2fde040484fdc47d00cc4612686f' },
  { to: 'us_silver.json', url: `${SOUNDS}/us_silver.json`, size: 3099517, sha256: 'de8f67be911bb6c659187b4a65fd966b6a30e56350e0f790d763210b053ac475' },
  { to: 'gb_gold.json', url: `${SOUNDS}/gb_gold.json`, size: 2838552, sha256: '29e62f4b60261c88f7f3c2c7811ca3825978948090b72d2b27d565b729282f71' },
  { to: 'gb_silver.json', url: `${SOUNDS}/gb_silver.json`, size: 3663898, sha256: '48131e2d92ccc41655f4543e87e0f938e71463eb5a54be7f0693bb712ebb6bce' },
  {
    to: 'g2p.whl', url: 'https://files.pythonhosted.org/packages/d7/d9/b77dc634a7a0c0c97716ba97dd0a28cbfa6267c96f359c4f27ed71cbd284/g2p_en-2.1.0-py3-none-any.whl',
    size: 3117464, sha256: '2a7aabf1fc7f270fcc3349881407988c9245173c2413debbe5432f4a4f31319f',
    take: (b) => ({ 'guess.npz': unzip(b, (n) => n === 'g2p_en/checkpoint20.npz')['g2p_en/checkpoint20.npz'] }),
  },
  {
    to: 'compromise.tgz', url: `${NPM}/compromise/-/compromise-14.22.0.tgz`, size: 1223639, sha256: 'a716fb4ec1ed3161df28889c2923aa0aeafb8832b6bc9ea72e32a85c063e9c8b',
    take: (b) => inside('', untar(b, (n) => n === 'builds/two/compromise-two.mjs'), () => 'compromise.mjs'),
  },
  {
    to: 'onnxruntime-common.tgz', url: `${NPM}/onnxruntime-common/-/onnxruntime-common-1.27.0.tgz`, size: 66082, sha256: '37faaa5883b7f317b0f357ae8b2f4f8c8d97d177638be12cbcdf8239d75bbd7b',
    take: (b) => inside('node_modules/onnxruntime-common/', untar(b, (n) => n === 'package.json' || /^dist\/cjs\/.*\.js(on)?$/.test(n))),
  },
  {
    to: 'onnxruntime-node.tgz', url: `${NPM}/onnxruntime-node/-/onnxruntime-node-1.27.0.tgz`, size: 100893124, sha256: 'c3779c01c59832f8c03e2c392ac3af10bf08579f1822e8b1c63cc451edb302a2',
    take: (b) => inside('node_modules/onnxruntime-node/', untar(b, (n) => n === 'package.json' || /^dist\/.*\.js$/.test(n) || n.startsWith(`bin/napi-v6/${platform}/${arch}/`))),
  },
];
const inside = (folder, files, rename = (n) => n) => Object.fromEntries(Object.entries(files).map(([n, b]) => [folder + rename(n), b]));
const SUPPORTED = ['win32 x64', 'win32 arm64', 'linux x64', 'linux arm64', 'darwin arm64'];

async function sha256(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

async function download({ to, url, size, sha256: wanted }, folder, { fetch, say }) {
  const file = join(folder, to);
  // A finished download from a run that was interrupted is used again.
  if (existsSync(file) && await sha256(file) === wanted) return file;
  say(`  ${to}, ${size < MB ? 'under 1' : Math.round(size / MB)} MB`);
  const host = new URL(url).host;
  try {
    const reply = await fetch(url);
    if (!reply.ok) throw new Error(`it answered with error ${reply.status}`);
    let got = 0;
    const cap = new Transform({ transform(chunk, _, next) { got += chunk.length; next(got > size ? new Error('it sent more than expected') : null, chunk); } });
    await pipeline(reply.body, cap, createWriteStream(file));
  } catch (e) { throw new Error(`Could not download ${to} from ${host} (${e.cause?.code ?? e.message}). Check your connection, then run this again. Finished downloads are kept.`); }
  if (await sha256(file) !== wanted) {
    await rm(file, { force: true });
    throw new Error(`${to} from ${host} is not the file we expected, so it was deleted. Try again. If it happens twice, please report it.`);
  }
  return file;
}

/** What setup put in a folder, as [name, {size, sha256, from}], and which of it is still exactly the same. Reads every byte. */
async function inspect(folder) {
  let files = [];
  try { files = Object.entries(JSON.parse(await readFile(join(folder, READY), 'utf8')).files); } catch { /* without the list, nothing can be trusted */ }
  const good = [];
  for (const entry of files) {
    const [name, { size, sha256: wanted }] = entry; const path = join(folder, name);
    try { if ((await stat(path)).size === size && await sha256(path) === wanted) good.push(entry); } catch { /* missing */ }
  }
  return { files, good };
}

/** Speaks a few words with the new files, in a program of its own so that no file stays open here. */
function speaks(folder) {
  const { status, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, 'speak.mjs'), '--check', folder], { encoding: 'utf8', windowsHide: true, timeout: 300_000 });
  if (status === 0) return;
  const said = /^problem: (.+)$/m.exec(stderr ?? '')?.[1];
  throw new Error(said ?? `The files are complete, but the voices do not work on this computer:\n${(stderr ?? '').trim().slice(-600) || 'the test did not finish'}`);
}

/** Two setups at once would write over each other. */
async function lock(file) {
  for (let tries = 0; tries < 2; tries++) {
    try { await writeFile(file, String(process.pid), { flag: 'wx' }); return; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const pid = Number(await readFile(file, 'utf8').catch(() => ''));
    let gone = false; if (pid) try { process.kill(pid, 0); } catch (e) { gone = e.code === 'ESRCH'; }
    if (!gone) break;
    await rm(file, { force: true });
  }
  throw new Error(`The offline voices are already being set up in another window. Wait for it to finish. If there is none, delete ${file} and try again.`);
}

/** Checks the voices, and downloads or repairs them if needed. A half-finished setup is never used. */
export async function setup({ pluginDir = import.meta.dirname, platform = process.platform, arch = process.arch, list = downloads(platform, arch), space = SPACE, fetch = globalThis.fetch, say = console.log, check = speaks, remove = (folder) => rm(folder, { recursive: true, force: true }) } = {}) {
  if (!SUPPORTED.includes(`${platform} ${arch}`)) throw new Error(`These voices do not run on this kind of computer (${platform} ${arch}). They need Windows, Linux or a Mac with Apple silicon, 64-bit.`);
  const done = join(pluginDir, 'files'); const partial = join(pluginDir, 'files.partial');
  const held = join(partial, 'setup.lock');
  // Windows cannot delete files that a voice still uses. Those stay for now, and a later run removes them.
  const tidy = async () => {
    for (const name of (await readdir(partial)).sort()) await remove(join(partial, name)).catch(() => {});
    await rmdir(partial).catch(() => {});
  };
  if (existsSync(done)) say('Checking the offline voices. This can take a minute.');
  const { files: before, good } = await inspect(done);
  if (existsSync(done)) {
    if (before.length && good.length === before.length) {
      await check(done);
      if (existsSync(partial)) { await lock(held); await tidy(); }
      say('The offline voices are already set up, and every file is in order.'); return;
    }
    say('Some files of the offline voices are missing or damaged. Setting them up again.');
  }
  await mkdir(join(partial, 'downloads'), { recursive: true });
  await lock(held);
  try {
    const { bavail, bsize } = await statfs(partial);
    if (bavail * bsize < space) throw new Error(`Setting up needs about ${space / MB} MB of free disk space, and this disk has ${Math.floor(bavail * bsize / MB)} MB.`);
    // The parts that are in order are copied, so a repair downloads only the others.
    const from = (item, entries) => entries.filter(([, f]) => f.from === item.sha256);
    const kept = new Set(list.filter((item) => from(item, before).length && from(item, before).length === from(item, good).length));
    say(`Downloading about ${Math.max(1, Math.round(list.reduce((n, d) => n + (kept.has(d) ? 0 : d.size), 0) / MB))} MB for the offline voices.`);
    const unpacked = join(partial, 'files'); const old = join(partial, `old-${Date.now()}`);
    await remove(unpacked);
    await mkdir(unpacked); const files = {};
    for (const item of list) {
      if (kept.has(item)) {
        for (const [name, facts] of from(item, good)) { await mkdir(dirname(join(unpacked, name)), { recursive: true }); await copyFile(join(done, name), join(unpacked, name)); files[name] = facts; }
        continue;
      }
      const file = await download(item, join(partial, 'downloads'), { fetch, say });
      const bytes = await readFile(file);
      for (const [name, body] of Object.entries(item.take ? item.take(bytes) : { [item.to]: bytes })) {
        const path = join(unpacked, name);
        await mkdir(dirname(path), { recursive: true }); await writeFile(path, body);
        files[name] = { size: body.length, sha256: createHash('sha256').update(body).digest('hex'), from: item.sha256 };
      }
    }
    await writeFile(join(unpacked, READY), JSON.stringify({ files }, null, 2));
    say('Trying the voices.');
    await check(unpacked);
    let savedOld = false;
    try {
      if (existsSync(done)) {
        await rename(done, old);
        savedOld = true;
      }
      await rename(unpacked, done);
    } catch (e) {
      if (savedOld) {
        try {
          await rename(old, done);
        } catch (restoreError) {
          throw new AggregateError([e, restoreError], 'Could not activate the new voices or restore the previous files. The previous files are kept at ' + old + '.');
        }
      }
      if (!['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(e.code)) throw e;
      throw new Error('The old files are in use. Stop the runner, then run this again. Finished downloads are kept.', { cause: e });
    }
  } catch (e) { await rm(held, { force: true }); throw e; }
  say('Ready. Start the runner with npm run local, and the voices appear under Local runner.');
  await tidy();
}

// realpath, because the project folder may be reached through a link.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await setup().catch((e) => { console.error(e.message); process.exitCode = 1; });
