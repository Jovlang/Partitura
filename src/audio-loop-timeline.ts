import type {AudioLoopState} from "./audio-loop";

/** Positions expressed as percentages of the seek rail, not of the visible passage. */
export function projectLoopTimeline(state: AudioLoopState, duration: number): {a: number | null; b: number | null; enabled: boolean} {
  if (!Number.isFinite(duration) || duration <= 0 || state.kind === "empty" || state.a > duration) {
    return {a: null, b: null, enabled: false};
  }
  const a = state.a / duration * 100;
  if (state.kind === "start" || state.b > duration) return {a, b: null, enabled: false};
  return {a, b: state.b / duration * 100, enabled: state.enabled};
}
