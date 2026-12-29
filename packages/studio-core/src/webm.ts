/**
 * Browsers record WebM without a length, so players show no duration and cannot seek.
 * This adds the Duration field to the Info block and leaves everything else alone.
 */
const SEGMENT = 0x18538067; const INFO = 0x1549a966; const TIMESTAMP_SCALE = 0x2ad7b1; const DURATION = 0x4489; const CLUSTER = 0x1f43b675;
const EBML = 0x1a45dfa3;
interface Element { id: number; idAt: number; dataAt: number; size: number; unknown: boolean }

export function readWebmElement(b: Uint8Array, at: number): Element | null {
  const first = b[at];
  if (!first) return null;
  const idLength = Math.clz32(first) - 23;
  const lead = b[at + idLength];
  if (idLength > 4 || !lead) return null;
  let id = 0; for (let i = 0; i < idLength; i++) id = id * 256 + b[at + i]!;
  const sizeLength = Math.clz32(lead) - 23;
  if (at+idLength+sizeLength>b.length) return null;
  let size = lead & (0xff >> sizeLength); let ones = size === (0xff >> sizeLength);
  for (let i = 1; i < sizeLength; i++) { const v = b[at + idLength + i] ?? 0; size = size * 256 + v; ones &&= v === 0xff; }
  return { id, idAt: at, dataAt: at + idLength + sizeLength, size, unknown: ones };
}

export async function addWebmDuration(blob: Blob, seconds: number, replaceIndexed = false): Promise<Blob> {
  const b = new Uint8Array(await blob.slice(0, 65_536).arrayBuffer());
  const header = readWebmElement(b, 0);
  const segment = header?.id === EBML ? readWebmElement(b, header.dataAt + header.size) : null;
  // A segment with a fixed length would need its size and index rewritten too. Recorders write an open one.
  if (segment?.id !== SEGMENT || (!segment.unknown && !replaceIndexed)) return blob;
  let info = readWebmElement(b, segment.dataAt);
  while (info && info.id !== INFO) info = info.id === CLUSTER || info.unknown ? null : readWebmElement(b, info.dataAt + info.size);
  if (!info || info.dataAt + info.size > b.length || info.unknown) return blob;
  let scale = 1_000_000;
  let existing: Element | undefined;
  const kept: Uint8Array[] = [];
  for (let at = info.dataAt; at < info.dataAt + info.size;) {
    const e = readWebmElement(b, at);
    if (!e) return blob;
    const end = e.dataAt + e.size;
    if (e.unknown || end>info.dataAt+info.size) return blob;
    if (e.id === DURATION) existing=e;
    if (e.id === TIMESTAMP_SCALE) scale = b.slice(e.dataAt, end).reduce((n, v) => n * 256 + v, 0);
    if (e.id !== DURATION) kept.push(b.slice(at, end));
    at = end;
  }
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(seconds) || seconds<=0) return blob;
  if (replaceIndexed) {
    // The muxer records the start of the last packet. Include its actual duration without shifting seek offsets.
    if (existing?.size !== 8) return blob;
    const time = new DataView(new ArrayBuffer(8));
    time.setFloat64(0, (seconds * 1e9) / scale);
    return new Blob([blob.slice(0,existing.dataAt),time.buffer,blob.slice(existing.dataAt+8)],{type:blob.type});
  }
  const size = kept.reduce((n, k) => n + k.length, 0) + 11;
  const field = new DataView(new ArrayBuffer(11 + 8));
  field.setUint32(0, INFO); field.setUint32(4, 0x10000000 + size); // a 4-byte size field
  field.setUint16(8, DURATION); field.setUint8(10, 0x88); field.setFloat64(11, (seconds * 1e9) / scale);
  return new Blob([blob.slice(0, info.idAt), field.buffer, ...kept.map((k) => k.slice().buffer), blob.slice(info.dataAt + info.size)], { type: blob.type });
}
