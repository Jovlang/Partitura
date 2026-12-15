import {strict as assert} from "node:assert";
import {test} from "node:test";
import {encodePracticeTrack, PracticeClock} from "../src/audio-pitch";

const audio = {
  numberOfChannels: 2, length: 2, sampleRate: 32000,
  getChannelData: (channel: number) => new Float32Array(channel ? [-1, 0] : [1, 0.5]),
} as AudioBuffer;

test("transposition changes the WAV rate, keeping stereo samples interleaved", async () => {
  const encode = encodePracticeTrack(audio);
  for (const steps of [-12, -1, 0, 4, 12]) {
    const {blob, ratio} = encode(steps);
    const wav = new DataView(await blob.arrayBuffer());
    assert.equal(wav.getUint32(24, true), Math.round(32000 * 2 ** (steps / 12)));
    assert.equal(wav.getUint32(28, true), 32000 * ratio * 4);
    assert.equal(wav.getUint32(40, true), 8);
    assert.deepEqual([44, 46, 48, 50].map(i => wav.getInt16(i, true)), [32767, -32767, 16384, 0]);
  }
  for (const steps of [-13, 13, 1.5, NaN]) assert.throws(() => encode(steps));
  assert.throws(() => encodePracticeTrack({...audio, numberOfChannels: 6} as AudioBuffer));
});

test("marker seeks, loop times and practice tempo stay in original seconds", () => {
  const player = {currentTime: 0, duration: 60} as HTMLAudioElement;
  const clock = new PracticeClock(player);
  const encode = encodePracticeTrack(audio);
  clock.originalDuration = 60;
  for (let step = -12; step <= 12; step++) {
    clock.ratio = encode(step).ratio;
    clock.currentTime = 15;
    assert.equal(clock.duration, 60);
    assert.ok(Math.abs(player.currentTime - 15 / clock.ratio) < 1e-8);
    for (const tempo of [0.5, 0.75, 1, 1.5]) {
      clock.currentTime = 15;
      player.currentTime += clock.rate(tempo) * 10;
      assert.ok(Math.abs(clock.currentTime - (15 + tempo * 10)) < 1e-8);
    }
  }
});
