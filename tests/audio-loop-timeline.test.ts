import {strict as assert} from "node:assert";
import {test} from "node:test";
import {projectLoopTimeline} from "../src/audio-loop-timeline";

test("projects both endpoints relative to total duration and retains inactive bounds", () => {
  assert.deepEqual(projectLoopTimeline({kind: "range", a: 0, b: 20, enabled: true}, 20),
    {a: 0, b: 100, enabled: true});
  assert.deepEqual(projectLoopTimeline({kind: "range", a: 5, b: 8, enabled: false}, 20),
    {a: 25, b: 40, enabled: false});
});

test("projects A on its own and omits bounds with unavailable or outdated metadata", () => {
  const range = {kind: "range", a: 2, b: 8, enabled: true} as const;
  const empty = {a: null, b: null, enabled: false};
  assert.deepEqual(projectLoopTimeline({kind: "empty"}, 10), empty);
  for (const duration of [NaN, Infinity, 0, 1]) assert.deepEqual(projectLoopTimeline(range, duration), empty);
  assert.deepEqual(projectLoopTimeline(range, 4), {a: 50, b: null, enabled: false});
  assert.deepEqual(projectLoopTimeline({kind: "start", a: 2}, 20), {a: 10, b: null, enabled: false});
});
