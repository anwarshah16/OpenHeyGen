/** Reads the archives the voice files come in, so that nothing has to be installed to unpack them. */
import { gunzipSync, inflateRawSync } from 'node:zlib';

/** Every file in a .zip, .whl or .npz as {name: bytes}, or only those that `wanted` accepts. */
export function unzip(b, wanted = () => true) {
  const files = {};
  // The list at the end is the reliable one: a file's own header may leave out its size.
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  let at = b.readUInt32LE(end + 16);
  for (let left = b.readUInt16LE(end + 10); left > 0; left--) {
    if (b.readUInt32LE(at) !== 0x02014b50) throw new Error('damaged zip file');
    const method = b.readUInt16LE(at + 10); const size = b.readUInt32LE(at + 20); const start = b.readUInt32LE(at + 42);
    const nameLength = b.readUInt16LE(at + 28); const name = b.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    if (!wanted(name)) continue;
    const from = start + 30 + b.readUInt16LE(start + 26) + b.readUInt16LE(start + 28);
    const body = b.subarray(from, from + size);
    if (method !== 0 && method !== 8) throw new Error(`cannot unpack ${name}`);
    files[name] = method === 8 ? inflateRawSync(body) : body;
  }
  return files;
}

/** Every plain file in an npm .tgz as {name: bytes}, without the "package/" in front. */
export function untar(packed, wanted = () => true) {
  const b = gunzipSync(packed); const files = {};
  for (let at = 0; at + 512 <= b.length && b[at] !== 0;) {
    const text = (from, to) => b.toString('utf8', at + from, at + to).split('\0')[0];
    const size = parseInt(text(124, 136), 8); const type = text(156, 157);
    if (!Number.isInteger(size)) throw new Error('damaged tar file');
    const name = [text(345, 500), text(0, 100)].filter(Boolean).join('/').replace(/^[^/]+\//, '');
    if ((type === '0' || type === '') && wanted(name)) files[name] = b.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** The numbers in a NumPy .npy file of 32-bit floats. */
export function floats(npy) {
  if (npy.toString('latin1', 1, 6) !== 'NUMPY') throw new Error('not a NumPy file');
  const length = npy.readUInt16LE(8);
  const header = npy.toString('latin1', 10, 10 + length);
  if (npy[6] !== 1 || !header.includes("'<f4'") || !header.includes("'fortran_order': False")) throw new Error('unexpected kind of numbers');
  return new Float32Array(new Uint8Array(npy.subarray(10 + length)).buffer);
}
