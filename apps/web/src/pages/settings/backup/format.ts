/**
 * The backup container: a short header, a JSON description, then the raw bytes of every file.
 * Media is never turned into base64 or one long string, so a large library stays within the browser's limits.
 */
const MAGIC = 'OHGBAK1\n';
export const MAX_MANIFEST_BYTES = 64 * 1024 * 1024;
const HEADER = MAGIC.length + 4;

const notBackup = () => new Error('This is not a backup file. Choose a .ohgbackup file saved from the settings page.');
export const damagedBackup = () => new Error('This backup file is damaged or incomplete. Save a new one from the original browser.');

export function pack(manifest: unknown, files: readonly Blob[]): Blob {
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  if (json.length > MAX_MANIFEST_BYTES) throw new Error('This workspace has too many items for one backup file.');
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, json.length, true);
  return new Blob([MAGIC, length, json, ...files], { type: 'application/octet-stream' });
}

export interface Unpacked {
  manifest: unknown;
  /** Hands out the next file in the order it was packed. */
  take(size: unknown, type: unknown): Blob;
  /** Throws unless every byte was used. */
  finish(): void;
}

export async function unpack(file: Blob): Promise<Unpacked> {
  const head = new Uint8Array(await file.slice(0, HEADER).arrayBuffer());
  if (head.length < HEADER || new TextDecoder().decode(head.subarray(0, MAGIC.length)) !== MAGIC) throw notBackup();
  const length = new DataView(head.buffer).getUint32(MAGIC.length, true);
  if (length > MAX_MANIFEST_BYTES || HEADER + length > file.size) throw damagedBackup();
  let manifest: unknown;
  try { manifest = JSON.parse(await file.slice(HEADER, HEADER + length).text()); } catch { throw damagedBackup(); }
  let offset = HEADER + length;
  return {
    manifest,
    take(size, type) {
      if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 || offset + size > file.size) throw damagedBackup();
      const part = file.slice(offset, offset + size, typeof type === 'string' ? type : '');
      offset += size;
      return part;
    },
    finish() { if (offset !== file.size) throw damagedBackup(); },
  };
}
