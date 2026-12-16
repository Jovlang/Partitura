import test from "node:test";
import assert from "node:assert/strict";
import {PracticeClock} from "../src/audio-pitch";
import {Take, slotAt, chronological} from "../src/audio-turns";
import {NavigationController} from "../src/navigation-controller";
import {createAnnotationDocument, parseAnnotationDocument, serializeAnnotationDocument} from "../src/model";

test("record viewport and command turns on the practice clock, including repeats and tempo changes", () => {
  const media = {currentTime: 0} as HTMLAudioElement;
  const clock = new PracticeClock(media);
  const take = new Take();
  const order = [1, 3, 4];
  const nav = new NavigationController(3, change =>
    take.record(clock.currentTime, order[change.state.currentPage - 1]!));
  take.record(clock.currentTime, 1);
  media.currentTime += 10 * clock.rate(0.5);
  nav.goToPage(2);
  nav.setSpreadOffset(1);
  media.currentTime += 2 * clock.rate(1.5);
  nav.syncViewportPage(1);
  media.currentTime = 12;
  nav.goToPage(2);
  const turns = take.finish();
  assert.deepEqual(turns, [{seconds: 0, page: 1}, {seconds: 5, page: 3},
    {seconds: 8, page: 1}, {seconds: 12, page: 3}]);
  for (const [time, slot] of [[15, 2], [8, 1], [7.99, 2], [0, 1], [5, 2]] as const)
    assert.equal(slotAt(turns, time, order), slot);
});

test("removed targets are skipped, restored and reordered by original page, never clamped", () => {
  const turns = chronological([{seconds: 5, page: 2}, {seconds: 2, page: 1}]);
  assert.equal(slotAt(turns, 1, [1, 2]), undefined);
  assert.equal(slotAt(turns, 6, [1, 3]), 1);
  assert.equal(slotAt(turns, 6, [3]), undefined);
  assert.equal(slotAt(turns, 6, [1, 2, 3]), 2);
  assert.equal(slotAt(turns, 6, [2, 3, 1]), 1);
});

test("track sequences survive score serialization and reject malformed turns", () => {
  const source = {path: "Score.pdf", fingerprint: "abc", size: 100};
  const doc = createAnnotationDocument(source);
  const legacy = serializeAnnotationDocument(doc);
  assert.equal(JSON.parse(legacy).version, 6);
  assert.equal(parseAnnotationDocument(legacy, source).audioTurns, undefined);
  doc.audioTurns = [
    {path: "a.mp3", turns: [{seconds: 0, page: 1}]},
    {path: "../b.mp3", turns: [{seconds: 0, page: 2}]}
  ];
  const raw = serializeAnnotationDocument(doc);
  assert.equal(JSON.parse(raw).version, 10);
  const loaded = parseAnnotationDocument(raw, source);
  assert.deepEqual(loaded.audioTurns, doc.audioTurns);
  assert.deepEqual(loaded.audioTurns?.map(t => slotAt(t.turns, 3, [1, 2])), [1, 2]);
  assert.throws(() => parseAnnotationDocument(raw.replace('"seconds":0', '"seconds":-1'), source));
  assert.throws(() => parseAnnotationDocument(raw.replace("../b.mp3", "a.mp3"), source));
});
