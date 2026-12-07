import {strict as assert} from "node:assert";
import {test} from "node:test";
import {AudioLoopSession} from "../src/audio-loop";
import {AudioLoopPlayback} from "../src/audio-loop-playback";

class FakeMedia {
  position = 0;
  duration = 10;
  playbackRate = 0.75;
  paused = true;
  ended = false;
  seeking = false;
  seeks: number[] = [];
  playCalls = 0;
  nextPlay: Promise<void> | null = null;

  get currentTime(): number { return this.position; }
  set currentTime(value: number) {
    this.position = value;
    this.seeking = true;
    this.ended = false;
    this.seeks.push(value);
  }

  play(): Promise<void> {
    this.playCalls++;
    this.paused = false;
    return this.nextPlay ?? Promise.resolve();
  }

  pause(): void { this.paused = true; }
}

function setup(b = 4) {
  const media = new FakeMedia();
  const loop = new AudioLoopSession();
  loop.select("Bass.mp3");
  loop.setA(2, media.duration);
  loop.setB(b, media.duration);
  const frames = new Map<number, () => void>();
  let serial = 0;
  let failures = 0;
  let visible = true;
  let available = true;
  const playback = new AudioLoopPlayback(media, loop, {
    available: () => available,
    visible: () => visible,
    requestFrame: callback => {
      const id = ++serial;
      frames.set(id, () => { frames.delete(id); callback(); });
      return id;
    },
    cancelFrame: id => { frames.delete(id); },
    playFailed: () => failures++,
  });
  return {
    media, loop, playback, frames,
    get failures() { return failures; },
    setVisible(value: boolean) { visible = value; playback.refreshFrame(); },
    finishSeek() { media.seeking = false; playback.seeked(); },
    end() {
      media.position = media.duration;
      media.paused = true;
      media.ended = true;
      playback.ended();
    },
    reset(next: string | null) {
      playback.resetSource();
      loop.select(next);
      available = next !== null;
      media.paused = true;
      media.seeking = false;
      media.ended = false;
    },
  };
}

test("activation while playing jumps immediately from before A or at/after B", () => {
  for (const position of [1, 4, 6]) {
    const {media, loop, playback} = setup();
    loop.disable();
    media.position = position;
    playback.start();
    loop.enable(media.duration);
    playback.loopChanged(true);
    assert.deepEqual(media.seeks, [2]);
  }
  const {media, playback} = setup();
  media.position = 3;
  playback.start();
  playback.loopChanged(true);
  assert.deepEqual(media.seeks, []);
});

test("activation while paused leaves position unchanged and Play starts at A", () => {
  const {media, playback} = setup();
  media.position = 7;
  playback.loopChanged(true);
  assert.equal(media.currentTime, 7);
  assert.equal(media.playCalls, 0);
  playback.start();
  assert.deepEqual(media.seeks, [2]);
  assert.equal(media.playCalls, 1);
});

test("frame and timeupdate repeat at B without duplicate seeks or changing speed", () => {
  const {media, playback, frames, finishSeek, setVisible} = setup();
  media.position = 2;
  playback.start();
  playback.refreshFrame();
  assert.equal(frames.size, 1);
  media.position = 4.01;
  frames.values().next().value!();
  // A media engine may still report the old position before seeking has finished.
  media.position = 4.01;
  playback.checkBoundary();
  assert.deepEqual(media.seeks, [2]);
  media.position = 2;
  finishSeek();
  setVisible(false);
  assert.equal(frames.size, 0);
  media.position = 4;
  playback.checkBoundary(); // timeupdate fallback
  assert.deepEqual(media.seeks, [2, 2]);
  assert.equal(media.playbackRate, 0.75);
  assert.equal(media.playCalls, 1);
});

test("manual seeks keep the loop inside [A, B) and disarm it outside", () => {
  const {media, loop, playback, frames, finishSeek} = setup();
  media.position = 3;
  playback.start();
  playback.refreshFrame();
  playback.manualSeek(2);
  finishSeek();
  assert.deepEqual(loop.state, {kind: "range", a: 2, b: 4, enabled: true});
  playback.manualSeek(4);
  finishSeek();
  playback.checkBoundary();
  assert.deepEqual(media.seeks, [2, 4]);
  assert.deepEqual(loop.state, {kind: "range", a: 2, b: 4, enabled: false});
  assert.equal(frames.size, 0);
});

test("a natural end at B restarts exactly once after the seek", () => {
  const {media, playback, end, finishSeek} = setup(10);
  media.position = 3;
  playback.start();
  end();
  assert.equal(playback.playing, true);
  assert.deepEqual(media.seeks, [2]);
  assert.equal(media.playCalls, 1);
  finishSeek();
  playback.seeked();
  assert.equal(media.playCalls, 2);
});

test("pausing during a normal wrap or an EOF seek never resumes playback", () => {
  for (const b of [4, 10]) {
    const {media, playback, frames, end, finishSeek} = setup(b);
    media.position = 3;
    playback.start();
    if (b === 10) end();
    else {
      media.position = b;
      playback.checkBoundary();
    }
    playback.pause();
    finishSeek();
    playback.ended();
    assert.deepEqual(media.seeks, [2]);
    assert.equal(media.playCalls, 1);
    assert.equal(media.paused, true);
    assert.equal(frames.size, 0);
  }
});

test("disabling the range or switching sources during an EOF seek cancels its restart", () => {
  for (const next of ["Piano.mp3", "Bass.mp3", null, "disable"] as const) {
    const {media, playback, loop, end, reset, finishSeek} = setup(10);
    media.position = 3;
    playback.start();
    end();
    if (next === "disable") {
      loop.disable();
      playback.loopChanged();
    } else reset(next);
    finishSeek();
    assert.equal(media.playCalls, 1);
  }
});

test("stale frames and rejected play requests cannot affect a reloaded source", async () => {
  const rig = setup();
  const {media, playback, frames, reset} = rig;
  let rejectOld!: (error: Error) => void;
  media.nextPlay = new Promise((_, reject) => { rejectOld = reject; });
  media.position = 3;
  playback.start();
  playback.refreshFrame();
  const staleFrame = frames.values().next().value!;
  const generation = playback.sourceGeneration;
  reset("Bass.mp3");
  assert.notEqual(playback.sourceGeneration, generation);
  media.nextPlay = null;
  playback.start();
  playback.refreshFrame();
  media.position = 4;
  staleFrame();
  rejectOld(new Error("late failure"));
  await Promise.resolve();
  assert.deepEqual(media.seeks, []);
  assert.equal(rig.failures, 0);
  assert.equal(media.paused, false);
  assert.equal(frames.size, 1);
  frames.values().next().value!();
  assert.deepEqual(media.seeks, [2]);
});

test("a current play failure cancels the frame and reports the error", async () => {
  const rig = setup();
  const {media, playback, frames} = rig;
  media.position = 3;
  media.nextPlay = Promise.reject(new Error("current failure"));
  playback.start();
  playback.refreshFrame();
  assert.equal(frames.size, 1);
  await Promise.resolve();
  assert.equal(rig.failures, 1);
  assert.equal(frames.size, 0);
});
