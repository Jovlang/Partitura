import {strict as assert} from "node:assert";
import {test} from "node:test";
import {maxArtworkBytes, readMp3Artwork} from "../src/mp3-artwork";

const le = (text: string) => Array.from(text, char => char.charCodeAt(0));
const size = (value: number, shift: 7 | 8) =>
  [3, 2, 1, 0].map(i => (value >>> (shift * i)) & ((1 << shift) - 1));
const frame = (body: number[], version: 3 | 4, flags = 0, id = "APIC") =>
  [...le(id), ...size(body.length, version === 3 ? 8 : 7), 0, flags, ...body];
const mp3 = (body: number[], version: 3 | 4, flags = 0) =>
  Uint8Array.from([...le("ID3"), version, 0, flags, ...size(body.length, 7), ...body, 0xff, 0xfb]);
const apic = (image: number[], type = 3, mime = "image/png", encoding = 0, description = [0]) =>
  [encoding, ...le(mime), 0, type, ...description, ...image];

// Minimal structural fixtures; the browser remains responsible for decoding images.
const png = (width = 100, extraChunks: number[] = []) => [
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, ...le("IHDR"), ...size(width, 8), ...size(100, 8), 8, 2, 0, 0, 0, 0, 0, 0, 0,
  ...extraChunks, 0, 0, 0, 0, ...le("IEND"), 0, 0, 0, 0,
];
const jpeg = (height = 32) => [
  0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, 0, 32, 1, 1, 0x11, 0, 0xff, 0xd9,
];
const unsync = (bytes: number[]) => bytes.flatMap((byte, i) =>
  byte === 0xff && (bytes[i + 1] === 0 || (bytes[i + 1] ?? 255) >= 224) ? [byte, 0] : [byte]);

test("prefers front-cover JPEG to an earlier PNG in a v2.3 tag", () => {
  const audio = mp3([
    ...frame(apic(png(), 4), 3),
    ...frame(apic(jpeg(), 3, "image/jpeg"), 3),
  ], 3);
  const picture = readMp3Artwork(audio.buffer);
  assert.equal(picture?.mime, "image/jpeg");
  assert.deepEqual(Array.from(picture!.bytes), jpeg());
});

test("uses a PNG fallback in v2.4 with synchsafe frame sizes and an extended header", () => {
  const body = frame(apic(png(), 4, "image/png", 1, [0xff, 0xfe, 65, 0, 0, 0]), 4);
  const audio = mp3([0, 0, 0, 6, 1, 0, ...frame(Array<number>(130).fill(65), 4, 0, "TIT2"), ...body], 4, 0x40);
  assert.deepEqual(Array.from(readMp3Artwork(audio.buffer)!.bytes), png());
});

test("handles tag-level v2.3 and frame-level v2.4 unsynchronisation", () => {
  const art = apic(jpeg(), 3, "image/jpeg");
  const v23 = mp3(unsync(frame(art, 3)), 3, 0x80);
  const v24 = mp3(frame(unsync([...size(art.length, 7), ...art]), 4, 3), 4);
  for (const audio of [v23, v24]) {
    assert.deepEqual(Array.from(readMp3Artwork(audio.buffer)!.bytes), jpeg());
  }
});

test("rejects missing, malformed, remote or unsupported artwork", () => {
  for (const audio of [
    Uint8Array.of(0xff, 0xfb),
    mp3(frame([0, 65], 3), 3),
    mp3(frame(apic(le("https://example.com/cover.png"), 3, "-->"), 3), 3),
    mp3(frame(apic(png(), 3, "image/svg+xml"), 3), 3),
    mp3(frame(apic(jpeg()), 3), 3),
    mp3(frame(apic(png()), 3, 0x80), 3),
    mp3(frame(apic(png()), 3), 3).slice(0, -9),
  ]) assert.equal(readMp3Artwork(audio.buffer), null);
});

test("enforces the image byte and dimension limits and skips animated PNG", () => {
  for (const art of [
    apic([...png(), ...Array<number>(maxArtworkBytes).fill(0)]),
    apic(png(1025)),
    apic(jpeg(1025), 3, "image/jpeg"),
    apic(png(100, [0, 0, 0, 8, ...le("acTL"), ...Array<number>(12).fill(0)])),
  ]) assert.equal(readMp3Artwork(mp3(frame(art, 4), 4).buffer), null);
});
