// Vault.readBinary reads the whole file. Check the MP3 cap before calling it.
export const maxMp3ArtworkFileBytes = 8 * 1024 * 1024;
export const maxArtworkBytes = 512 * 1024;
export const maxArtworkDimension = 1024;
const maxId3Bytes = 2 * 1024 * 1024;

interface Mp3Artwork {
  mime: "image/jpeg" | "image/png";
  bytes: Uint8Array<ArrayBuffer>;
}

function tagSize(bytes: Uint8Array, offset: number, synchsafe: boolean): number {
  if (offset + 4 > bytes.length) return -1;
  let size = 0;
  for (let i = offset; i < offset + 4; i++) {
    const byte = bytes[i]!;
    if (synchsafe && byte > 127) return -1;
    size = size * (synchsafe ? 128 : 256) + byte;
  }
  return size;
}

function deunsync(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(bytes.length);
  let length = 0;
  for (let i = 0; i < bytes.length; i++) {
    result[length++] = bytes[i]!;
    if (bytes[i] === 0xff && bytes[i + 1] === 0) i++;
  }
  return result.subarray(0, length);
}

function allowedDimensions(width: number, height: number): boolean {
  return width > 0 && height > 0 && width <= maxArtworkDimension && height <= maxArtworkDimension;
}

const pngPrefix = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
function safeImageSize(mime: Mp3Artwork["mime"], bytes: Uint8Array): boolean {
  if (mime === "image/png") {
    // Skip animated PNG. Even small compressed files can expand into many frames.
    if (bytes.length < 33 || !pngPrefix.every((byte, i) => bytes[i] === byte)
      || !allowedDimensions(tagSize(bytes, 16, false), tagSize(bytes, 20, false))) return false;
    for (let i = 8; i + 12 <= bytes.length;) {
      const size = tagSize(bytes, i, false);
      if (i + 12 + size > bytes.length) return false;
      const type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
      if (type === "acTL") return false;
      if (type === "IEND") return size === 0;
      i += 12 + size;
    }
    return false;
  }

  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Read dimensions from a JPEG Start of Frame marker before asking WebKit to decode.
  for (let i = 2; i < bytes.length && bytes[i++] === 0xff;) {
    while (bytes[i] === 0xff) i++;
    const marker = bytes[i++];
    if (marker === undefined || marker === 0xda || marker === 0xd9 || i + 2 > bytes.length) return false;
    const length = view.getUint16(i);
    if (length < 2 || i + length > bytes.length) return false;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return length >= 8 && allowedDimensions(view.getUint16(i + 5), view.getUint16(i + 3));
    }
    i += length;
  }
  return false;
}

function readPicture(frame: Uint8Array<ArrayBuffer>): (Mp3Artwork & {front: boolean}) | null {
  const encoding = frame[0];
  if (encoding === undefined || encoding > 3) return null;
  const mimeEnd = frame.indexOf(0, 1);
  if (mimeEnd < 1 || mimeEnd > 16 || mimeEnd + 2 >= frame.length) return null;
  const mime = String.fromCharCode(...frame.subarray(1, mimeEnd)).toLowerCase();
  if (mime !== "image/jpeg" && mime !== "image/png") return null;

  // UTF-16 description terminators are aligned to the start of the description.
  const step = encoding === 1 || encoding === 2 ? 2 : 1;
  for (let i = mimeEnd + 2; i + step <= frame.length; i += step) {
    if (frame[i] !== 0 || (step === 2 && frame[i + 1] !== 0)) continue;
    const bytes = frame.subarray(i + step);
    if (bytes.length > maxArtworkBytes || !safeImageSize(mime, bytes)) return null;
    return {mime, bytes, front: frame[mimeEnd + 1] === 3};
  }
  return null;
}

/** Read a leading ID3v2.3/2.4 tag, never the audio frames or external image URLs. */
export function readMp3Artwork(buffer: ArrayBuffer): Mp3Artwork | null {
  const bytes = new Uint8Array(buffer);
  const version = bytes[3];
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33 || (version !== 3 && version !== 4)) return null;
  const flags = bytes[5] ?? 0;
  const size = tagSize(bytes, 6, true);
  if (size < 0 || size > maxId3Bytes || 10 + size > bytes.length) return null;
  const unsync = (flags & 0x80) !== 0;
  let tag = bytes.subarray(10, 10 + size);
  if (version === 3 && unsync) tag = deunsync(tag);

  let offset = 0;
  if (flags & 0x40) {
    const extendedSize = tagSize(tag, 0, version === 4);
    if (extendedSize < 6) return null;
    offset = extendedSize + (version === 3 ? 4 : 0);
  }

  let fallback: Mp3Artwork | null = null;
  while (offset + 10 <= tag.length && tag[offset] !== 0) {
    const frameLength = tagSize(tag, offset + 4, version === 4);
    const end = offset + 10 + frameLength;
    if (frameLength <= 0 || end > tag.length) break;
    const id = String.fromCharCode(...tag.subarray(offset, offset + 4));
    const format = tag[offset + 9]!;
    // Skip compressed, encrypted and grouped frames. v2.4 may add a length indicator.
    if (id === "APIC" && frameLength <= maxArtworkBytes * 2 + 4096
      && !(format & (version === 3 ? 0xe0 : 0x4c))) {
      let frame = tag.subarray(offset + 10, end);
      if (version === 4) {
        if (unsync || (format & 2)) frame = deunsync(frame);
        if (format & 1) frame = frame.subarray(4);
      }
      const picture = readPicture(frame);
      if (picture?.front) return picture;
      fallback ??= picture;
    }
    offset = end;
  }
  return fallback;
}
