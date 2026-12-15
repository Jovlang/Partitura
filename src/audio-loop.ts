export const minAudioLoopSeconds = 0.5;

export type AudioLoopState =
  | {readonly kind: "empty"}
  | {readonly kind: "start"; readonly a: number}
  | {readonly kind: "range"; readonly a: number; readonly b: number; readonly enabled: boolean};

type LoopError = "unavailable" | "invalid-position" | "end-before-start" | "too-short";
const emptyLoop: AudioLoopState = {kind: "empty"};

function hasDuration(duration: number): boolean {
  return Number.isFinite(duration) && duration > 0;
}

function validPosition(position: number, duration: number): boolean {
  return Number.isFinite(position) && position >= 0 && position <= duration;
}

/** In-memory state for a single open score, keyed by resolved vault audio path. */
export class AudioLoopSession {
  private readonly tracks = new Map<string, AudioLoopState>();
  private path: string | null = null;

  get state(): AudioLoopState {
    return (this.path === null ? undefined : this.tracks.get(this.path)) ?? emptyLoop;
  }

  select(path: string | null): void {
    if (path === this.path) return;
    this.disable();
    this.path = path;
  }

  forgetUnlinked(paths: ReadonlySet<string>): void {
    for (const path of this.tracks.keys()) {
      if (!paths.has(path)) this.tracks.delete(path);
    }
    if (this.path !== null && !paths.has(this.path)) this.path = null;
  }

  dispose(): void {
    this.tracks.clear();
    this.path = null;
  }

  setA(position: number, duration: number): LoopError | null {
    if (this.path === null || !hasDuration(duration)) return "unavailable";
    if (!validPosition(position, duration)) return "invalid-position";
    const state = this.state;
    const b = state.kind === "range" ? state.b : duration;
    return this.setRange(position, b, duration);
  }

  setB(position: number, duration: number): LoopError | null {
    if (this.path === null || !hasDuration(duration)) return "unavailable";
    const state = this.state;
    const a = state.kind === "empty" ? 0 : state.a;
    return this.setRange(a, position, duration);
  }

  private setRange(a: number, b: number, duration: number): LoopError | null {
    if (!validPosition(b, duration) || !validPosition(a, duration)) return "invalid-position";
    if (b <= a) return "end-before-start";
    if (b < a + minAudioLoopSeconds) return "too-short";
    this.write({kind: "range", a, b, enabled: true});
    return null;
  }

  enable(duration: number): boolean {
    if (!hasDuration(duration)) return false;
    this.revalidate(duration);
    const state = this.state;
    if (state.kind !== "range") return false;
    this.write({...state, enabled: true});
    return true;
  }

  disable(): void {
    const state = this.state;
    if (state.kind === "range" && state.enabled) this.write({...state, enabled: false});
  }

  clear(): void {
    if (this.path !== null) this.tracks.delete(this.path);
  }

  revalidate(duration: number): void {
    // A reset can briefly leave duration unknown. Do not erase saved points then.
    if (!hasDuration(duration)) return;
    const state = this.state;
    if (state.kind === "empty") return;
    if (!validPosition(state.a, duration)) this.clear();
    else if (state.kind === "range" && !validPosition(state.b, duration)) this.write({kind: "start", a: state.a});
  }

  manualSeek(position: number): void {
    if (this.startOutsideRange(position) !== null) this.disable();
  }

  /** Target for activation or Play when the current position is outside an active range. */
  startOutsideRange(position: number): number | null {
    const state = this.state;
    return state.kind === "range" && state.enabled && !(position >= state.a && position < state.b) ? state.a : null;
  }

  private write(state: AudioLoopState): void {
    if (this.path !== null) this.tracks.set(this.path, state);
  }
}
