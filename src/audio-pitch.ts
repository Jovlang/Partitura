// Keep all transport consumers (including A/B and markers) in original seconds.
// Playing the same PCM at a different sample rate transposes it. The browser's
// pitch-preserving playbackRate then compensates for the changed duration.
export class PracticeClock {
  ratio = 1;
  originalDuration: number | null = null;
  constructor(private readonly player: HTMLAudioElement) {}
  get currentTime(): number { return this.player.currentTime * this.ratio; }
  set currentTime(seconds: number) { this.player.currentTime = seconds / this.ratio; }
  get duration(): number { return this.originalDuration ?? this.player.duration * this.ratio; }
  get paused(): boolean { return this.player.paused; }
  get ended(): boolean { return this.player.ended; }
  get seeking(): boolean { return this.player.seeking; }
  play(): Promise<void> { return this.player.play(); }
  pause(): void { this.player.pause(); }
  rate(tempo: number): number { return tempo / this.ratio; }
}

export function encodePracticeTrack(audio: AudioBuffer): (steps: number) => {blob: Blob; ratio: number} {
  const channels = audio.numberOfChannels;
  if (channels !== 1 && channels !== 2) throw new Error("Expected mono or stereo audio");
  const samples = new DataView(new ArrayBuffer(audio.length * channels * 2));
  for (let c = 0; c < channels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const sample = Math.max(-1, Math.min(1, data[i]!));
      samples.setInt16((i * channels + c) * 2, Math.round(sample * 32767), true);
    }
  }
  const pcm = new Blob([samples]);
  const sampleRate = audio.sampleRate;
  return steps => {
    if (!Number.isInteger(steps) || Math.abs(steps) > 12) throw new Error("Invalid transposition");
    const rate = Math.round(sampleRate * 2 ** (steps / 12));
    const header = new DataView(new ArrayBuffer(44));
    header.setUint32(0, 0x52494646); // RIFF
    header.setUint32(4, pcm.size + 36, true);
    header.setUint32(8, 0x57415645); // WAVE
    header.setUint32(12, 0x666d7420); // fmt
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, channels, true);
    header.setUint32(24, rate, true);
    header.setUint32(28, rate * channels * 2, true);
    header.setUint16(32, channels * 2, true);
    header.setUint16(34, 16, true);
    header.setUint32(36, 0x64617461); // data
    header.setUint32(40, pcm.size, true);
    return {blob: new Blob([header, pcm], {type: "audio/wav"}), ratio: rate / sampleRate};
  };
}
