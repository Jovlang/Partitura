import type {AudioLoopSession, AudioLoopState} from "./audio-loop";

type LoopRange = Extract<AudioLoopState, {kind: "range"}>;
type Media = Pick<HTMLAudioElement, "currentTime" | "duration" | "paused" | "ended" | "seeking" | "play" | "pause">;

interface PlaybackHost {
  available(): boolean;
  visible(): boolean;
  requestFrame(callback: () => void): number;
  cancelFrame(id: number): void;
  playFailed(): void;
}

/** Wraps one media element. Source resets must invalidate work before changing src. */
export class AudioLoopPlayback {
  private generation = 0;
  private playAttempt = 0;
  private wantsPlay = false;
  private internalSeek = false;
  private restartAfterSeek: LoopRange | null = null;
  private frame: {id: number} | null = null;

  constructor(private readonly media: Media, private readonly loop: AudioLoopSession, private readonly host: PlaybackHost) {}

  get sourceGeneration(): number { return this.generation; }

  get playing(): boolean {
    return this.host.available() && ((!this.media.paused && !this.media.ended) ||
      this.restartAfterSeek !== null || this.rangeAtEnd() !== null);
  }

  start(): void {
    if (!this.host.available()) return;
    this.wantsPlay = true;
    const target = this.loop.startOutsideRange(this.media.currentTime);
    if (target !== null) this.jump(target);
    this.restartAfterSeek = null;
    this.playMedia();
  }

  pause(): void {
    this.clearPlayIntent();
    this.media.pause();
  }

  resetSource(): void {
    this.generation++;
    this.clearPlayIntent();
    this.internalSeek = false;
  }

  failSource(): void {
    this.clearPlayIntent();
    this.internalSeek = false;
  }

  manualSeek(position: number): void {
    if (!this.host.available() || !Number.isFinite(position)) return;
    this.restartAfterSeek = null;
    this.internalSeek = false;
    this.loop.manualSeek(position);
    this.media.currentTime = position;
    this.refreshFrame();
  }

  loopChanged(activated = false): void {
    if (this.restartAfterSeek !== this.activeRange()) this.restartAfterSeek = null;
    if (activated && this.host.available() && !this.media.paused && !this.media.ended) {
      const target = this.loop.startOutsideRange(this.media.currentTime);
      if (target !== null) this.jump(target);
    }
    this.refreshFrame();
  }

  checkBoundary(): void {
    const range = this.activeRange();
    if (range && this.canMonitor() && !this.media.seeking && !this.internalSeek && this.media.currentTime >= range.b) {
      this.jump(range.a);
    }
    this.refreshFrame();
  }

  ended(): void {
    // Some media hit EOF before a frame or timeupdate observes B.
    const range = this.rangeAtEnd();
    if (range) this.jump(range.a, range);
    this.refreshFrame();
  }

  seeked(): void {
    if (this.media.seeking) return;
    this.internalSeek = false;
    const restart = this.restartAfterSeek;
    this.restartAfterSeek = null;
    if (restart && this.wantsPlay && this.host.available() && this.activeRange() === restart) {
      this.playMedia();
    }
    this.refreshFrame();
  }

  refreshFrame(): void {
    if (!this.activeRange() || !this.host.visible() || !this.canMonitor()) {
      this.cancelFrame();
      return;
    }
    if (this.frame) return;
    const generation = this.generation;
    const frame = {id: this.host.requestFrame(() => {
      if (this.frame !== frame || generation !== this.generation) return;
      this.frame = null;
      if (this.host.visible()) this.checkBoundary();
    })};
    this.frame = frame;
  }

  private activeRange(): LoopRange | null {
    const state = this.loop.state;
    return state.kind === "range" && state.enabled ? state : null;
  }

  private rangeAtEnd(): LoopRange | null {
    const range = this.activeRange();
    return range && this.wantsPlay && this.host.available() && this.media.ended &&
      !this.media.seeking && !this.internalSeek && this.media.duration >= range.b ? range : null;
  }

  private canMonitor(): boolean {
    return this.wantsPlay && this.host.available() && !this.media.paused && !this.media.ended;
  }

  private jump(target: number, restart: LoopRange | null = null): void {
    this.internalSeek = true;
    this.restartAfterSeek = restart;
    this.media.currentTime = target;
  }

  private playMedia(): void {
    const generation = this.generation;
    const attempt = ++this.playAttempt;
    void this.media.play().catch((error: unknown) => {
      if (generation !== this.generation || attempt !== this.playAttempt || !this.wantsPlay) return;
      this.clearPlayIntent();
      const aborted = error !== null && typeof error === "object" && "name" in error && error.name === "AbortError";
      if (!aborted) this.host.playFailed();
    });
  }

  private clearPlayIntent(): void {
    this.wantsPlay = false;
    this.playAttempt++;
    this.restartAfterSeek = null;
    this.cancelFrame();
  }

  private cancelFrame(): void {
    if (!this.frame) return;
    this.host.cancelFrame(this.frame.id);
    this.frame = null;
  }
}
