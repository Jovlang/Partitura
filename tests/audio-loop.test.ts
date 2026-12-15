import {strict as assert} from "node:assert";
import {test} from "node:test";
import {AudioLoopSession} from "../src/audio-loop";

const bass = "Audio/Bass.mp3";
const piano = "Audio/Piano.mp3";

function session(): AudioLoopSession {
  const loop = new AudioLoopSession();
  loop.select(bass);
  return loop;
}

test("requires a selected track and known duration to set A or B", () => {
  assert.equal(new AudioLoopSession().setA(0, 10), "unavailable");
  assert.equal(new AudioLoopSession().setB(1, 10), "unavailable");
  const loop = session();
  for (const duration of [NaN, Infinity, 0, -1]) {
    assert.equal(loop.setA(0, duration), "unavailable");
    assert.equal(loop.setB(1, duration), "unavailable");
  }
  for (const point of [NaN, Infinity, -1, 11]) {
    assert.equal(loop.setA(point, 10), "invalid-position");
  }
  assert.deepEqual(loop.state, {kind: "empty"});
});

test("setting B first defaults A to zero and activates a valid loop", () => {
  const loop = session();
  assert.equal(loop.setB(0, 10), "end-before-start");
  assert.equal(loop.setB(0.49, 10), "too-short");
  assert.equal(loop.setB(11, 10), "invalid-position");
  assert.deepEqual(loop.state, {kind: "empty"});
  assert.equal(loop.setB(0.5, 10), null);
  assert.deepEqual(loop.state, {kind: "range", a: 0, b: 0.5, enabled: true});
  assert.equal(loop.startOutsideRange(0.5), 0);
});

test("A defaults B to track end and preserves an existing B", () => {
  const loop = session();
  assert.equal(loop.setA(9.9, 10), "too-short");
  assert.deepEqual(loop.state, {kind: "empty"});
  loop.setA(2, 10);
  assert.deepEqual(loop.state, {kind: "range", a: 2, b: 10, enabled: true});
  loop.setB(6, 10);
  assert.equal(loop.setA(4, 10), null);
  assert.equal(loop.setA(6, 10), "end-before-start");
  assert.deepEqual(loop.state, {kind: "range", a: 4, b: 6, enabled: true});
});

test("invalid B preserves A; accepts the minimum length and B at end of file", () => {
  const loop = session();
  assert.equal(loop.setA(9.5, 10), null);
  for (const point of [NaN, Infinity, -1, 11]) {
    assert.equal(loop.setB(point, 10), "invalid-position");
  }
  assert.equal(loop.setB(9, 10), "end-before-start");
  assert.equal(loop.setB(9.5, 10), "end-before-start");
  assert.equal(loop.setB(9.999, 10), "too-short");
  assert.deepEqual(loop.state, {kind: "range", a: 9.5, b: 10, enabled: true});
  assert.equal(loop.setB(10, 10), null);
  assert.deepEqual(loop.state, {kind: "range", a: 9.5, b: 10, enabled: true});
  assert.equal(loop.setA(0, 10), null);
  assert.deepEqual(loop.state, {kind: "range", a: 0, b: 10, enabled: true});
  assert.equal(loop.enable(10), true);
  loop.clear();
  assert.deepEqual(loop.state, {kind: "empty"});
});

test("uses [A, B) for manual seeks and activation targets", () => {
  const loop = session();
  loop.setA(0, 10);
  loop.setB(2, 10);
  assert.equal(loop.startOutsideRange(2), 0);
  assert.equal(loop.startOutsideRange(0), null);
  loop.setA(1, 10);
  loop.setB(2, 10);
  assert.equal(loop.startOutsideRange(0.99), 1);
  for (const point of [1, 1.99]) {
    assert.equal(loop.startOutsideRange(point), null);
    loop.manualSeek(point);
    assert.deepEqual(loop.state, {kind: "range", a: 1, b: 2, enabled: true});
  }
  for (const point of [0.99, 2]) {
    assert.equal(loop.enable(10), true);
    loop.manualSeek(point);
    assert.deepEqual(loop.state, {kind: "range", a: 1, b: 2, enabled: false});
    assert.equal(loop.startOutsideRange(point), null);
  }
});

test("retains points for a track, but disarms on track changes and forgets unlinked tracks", () => {
  const loop = session();
  loop.setA(1, 10);
  loop.setB(2, 10);
  loop.select(bass);
  assert.deepEqual(loop.state, {kind: "range", a: 1, b: 2, enabled: true});
  loop.select(piano);
  assert.deepEqual(loop.state, {kind: "empty"});
  loop.setA(3, 10);
  loop.select(bass);
  assert.deepEqual(loop.state, {kind: "range", a: 1, b: 2, enabled: false});
  loop.forgetUnlinked(new Set([piano]));
  loop.select(bass);
  assert.deepEqual(loop.state, {kind: "empty"});
  loop.select(piano);
  assert.deepEqual(loop.state, {kind: "range", a: 3, b: 10, enabled: false});
  loop.dispose();
  loop.select(piano);
  assert.deepEqual(loop.state, {kind: "empty"});
});

test("revalidates against a known duration without erasing points during a media reset", () => {
  const loop = session();
  loop.setA(4, 10);
  loop.setB(9, 10);
  loop.revalidate(NaN);
  assert.deepEqual(loop.state, {kind: "range", a: 4, b: 9, enabled: true});
  assert.equal(loop.enable(8), false);
  assert.deepEqual(loop.state, {kind: "start", a: 4});
  loop.revalidate(3);
  assert.deepEqual(loop.state, {kind: "empty"});
});
