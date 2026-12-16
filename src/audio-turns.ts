import {isAudioPath} from "./score-audio-model";

export interface Turn { seconds: number; page: number }
export interface Sequence { path: string; turns: Turn[] }

export interface TurnHost {
  current(): number;
  order(): number[];
  jump(slot: number): void;
  writable(): boolean;
  read(path: string): Turn[];
  save(path: string, turns: Turn[]): void;
}

function isList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseSequences(value: unknown): Sequence[] {
  if (!isList(value)) throw new Error("Invalid page-turn sequences");
  const paths = new Set<string>();
  const sequences: Sequence[] = [];
  for (const sequence of value) {
    if (!isObject(sequence) || typeof sequence.path !== "string" || !isAudioPath(sequence.path) ||
        paths.has(sequence.path) || !isList(sequence.turns)) throw new Error("Invalid page-turn track");
    paths.add(sequence.path);
    const turns: Turn[] = [];
    let previous = 0;
    for (const turn of sequence.turns) {
      if (!isObject(turn) || typeof turn.seconds !== "number" || !Number.isFinite(turn.seconds) ||
          turn.seconds < previous || typeof turn.page !== "number" ||
          !Number.isSafeInteger(turn.page) || turn.page < 1) throw new Error("Invalid audio page turn");
      turns.push({seconds: turn.seconds, page: turn.page});
      previous = turn.seconds;
    }
    sequences.push({path: sequence.path, turns});
  }
  return sequences;
}

export function chronological(turns: Turn[]): Turn[] {
  return [...turns].sort((a, b) => a.seconds - b.seconds);
}

export class Take {
  private events: Turn[] = [];

  record(seconds: number, page: number): void {
    if (Number.isFinite(seconds) && seconds >= 0 && page !== this.events.at(-1)?.page)
      this.events.push({seconds, page});
  }

  finish(): Turn[] { return chronological(this.events); }
}

// Resolve from media time, not elapsed wall time or direction of travel.
// Never clamp missing original PDF pages into the visible slot range.
export function slotAt(turns: Turn[], seconds: number, order: number[]): number | undefined {
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i]!;
    if (turn.seconds > seconds) continue;
    const index = order.indexOf(turn.page);
    if (index >= 0) return index + 1;
  }
}
