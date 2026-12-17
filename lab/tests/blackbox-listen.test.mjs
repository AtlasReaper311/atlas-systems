import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { buildIncidentScore } from "../../static/js/sonify/atlas-apu-incident-score.js";
import {
  BED_VOICES,
  END_TAIL_SECONDS,
  buildBedRuns,
  ROLE_VOICES,
  describeIncidentForReading,
} from "../blackbox/incident-listen.js";

const FRAME_TIMES = [
  1797466237866, 1797466297867, 1797466357868, 1797466417868, 1797466477869,
  1797466537869, 1797466597869, 1797466657869, 1797466717870, 1797466777871,
  1797466837871, 1797466897871, 1797466957871, 1797467017871,
];
const TRIGGER = {
  ts: "2026-12-17T00:20:54.848Z",
  level: "failure",
  dialect: "envelope",
  event: "infra_health",
  title: "Infra health: sentinel silent",
  message: "no report for 21 minutes",
};

/* inc-20261217-002137 in outline: every frame offline, last report at
   00:00:37 UTC, five repository events, then the sentinel alarm. */
function silentCore(extra = {}) {
  const github = (ts) => ({ ts, level: "info", dialect: "github", event: "github:push", title: "Push", message: "" });
  return {
    id: "inc-20261217-002137",
    hasPostmortem: false,
    triggers: [TRIGGER],
    frames: FRAME_TIMES.map((ts, index) => ({
      ts,
      telemetry: { fetched_ok: true, online: false, last_seen: "2026-12-17T00:00:37.165Z", cpu_pct: 0.8 },
      events: index === 2
        ? [github("2026-12-17T00:12:18.096Z"), github("2026-12-17T00:12:19.469Z"), github("2026-12-17T00:12:26.734Z")]
        : index === 4
          ? [github("2026-12-17T00:13:56.074Z"), github("2026-12-17T00:13:57.179Z")]
          : index === 11 ? [TRIGGER] : [],
    })),
    ...extra,
  };
}

test("the read panel says the start is before the recording, in plain words", () => {
  const detail = silentCore();
  const lines = describeIncidentForReading(detail, buildIncidentScore(detail));
  assert.match(lines[0], /^Kind: machine stopped reporting\./);
  assert.match(lines[1], /^Recorded 00:10:37 UTC to 00:23:37 UTC, 14 frames\.$/);
  assert.ok(lines.some((line) => /last reported at 00:00:37 UTC, 20 minutes before the alarm\. That is before this recording starts/.test(line)));
  assert.ok(lines.some((line) => /No frame in this recording holds current machine data/.test(line)));
  assert.ok(lines.some((line) => /^6 events in the window, 0 from the deploy pipeline\./.test(line)));
  assert.match(lines.at(-1), /No reviewed write-up yet/);
});

test("the recorder's own window summary wins for event counts", () => {
  const detail = silentCore({ window: { kind: "machine-silent", events: { total: 9, deploys: 2 } } });
  const lines = describeIncidentForReading(detail, buildIncidentScore(detail));
  assert.ok(lines.some((line) => /^9 events in the window, 2 from the deploy pipeline\./.test(line)));
});

test("a published write-up is named, and nothing claims a cause", () => {
  const detail = silentCore({ hasPostmortem: true });
  const lines = describeIncidentForReading(detail, buildIncidentScore(detail));
  assert.match(lines.at(-1), /reviewed write-up is published/);
  assert.ok(lines.every((line) => !/caused|root cause is/i.test(line)));
});

test("unknown has its own sound, and every score role has a voice", () => {
  assert.notEqual(BED_VOICES.unknown.frequency, BED_VOICES.healthy.frequency);
  assert.notEqual(BED_VOICES.unknown.type, BED_VOICES.healthy.type);
  for (const role of ["record-marker", "context-cue", "deploy-marker", "gate-refusal", "failure-vocabulary", "trigger"]) {
    assert.ok(ROLE_VOICES[role], role);
    assert.ok(["sine", "square", "triangle", "sawtooth"].includes(ROLE_VOICES[role].type));
  }
});

test("the page wires the panel, loads it before the deck, and never autoplays", () => {
  const page = fs.readFileSync("lab/blackbox/index.html", "utf8");
  const entry = fs.readFileSync("lab/blackbox/blackbox.js", "utf8");
  const listen = fs.readFileSync("lab/blackbox/incident-listen.js", "utf8");
  const deck = fs.readFileSync("lab/blackbox-timeline.js", "utf8");
  assert.match(page, /id="blackbox-listen"/);
  assert.ok(entry.indexOf("incident-listen.js") < entry.indexOf("blackbox-timeline.js"));
  assert.match(listen, /addEventListener\("click", async \(\) => \{/);
  assert.doesNotMatch(listen, /autoplay/i);
  assert.match(deck, /atlas:blackbox:replay-request/);
  assert.match(deck, /emit\("replay"/);
});

test("a stretch of unmeasured frames is one steady run, not a pulse per frame", () => {
  const runs = buildBedRuns(buildIncidentScore(silentCore()));
  assert.equal(runs.length, 1);
  assert.equal(runs[0].state, "unknown");
  assert.equal(runs[0].atMs, 0);
});

test("the bed changes at the failure itself and rings out after the last frame", () => {
  const frame = (ts, online, events = []) => ({
    ts,
    telemetry: { fetched_ok: true, online, last_seen: "2026-12-17T10:00:00.000Z", cpu_pct: 1 },
    events,
  });
  const base = Date.parse("2026-12-17T11:00:00.000Z");
  const failure = { ts: new Date(base + 150_000).toISOString(), level: "failure", dialect: "drill", event: "test-incident", title: "Drill" };
  const detail = {
    id: "inc-20261217-110000",
    triggers: [failure],
    frames: [
      frame(base, false),
      frame(base + 60_000, false),
      frame(base + 120_000, true),
      frame(base + 180_000, true, [failure]),
      frame(base + 240_000, true),
    ],
  };
  const score = buildIncidentScore(detail);
  const runs = buildBedRuns(score);
  assert.deepEqual(runs.map((run) => run.state), ["unknown", "healthy", "critical"]);
  const critical = runs.at(-1);
  assert.equal(critical.atMs, score.cues.find((cue) => cue.scoreState === "critical").atMs);
  assert.ok(critical.atMs < runs.find((run) => run.state === "healthy").endMs + 1);
  assert.equal(critical.endMs, score.durationMs + Math.round(END_TAIL_SECONDS * 1000));
});

test("the unknown tone is a soft sine that laptop speakers can still play", () => {
  assert.equal(BED_VOICES.unknown.type, "sine");
  /* Audible on laptop speakers: sine fundamentals below ~120 Hz vanish. */
  assert.ok(BED_VOICES.unknown.frequency >= 120);
  assert.ok(BED_VOICES.unknown.level >= 0.04);
  assert.ok(BED_VOICES.critical.level >= 0.04);
});

test("a trigger that no frame repeats still gets its own cue, once", () => {
  const base = Date.parse("2026-12-17T11:00:00.000Z");
  const failure = { ts: new Date(base + 90_000).toISOString(), level: "failure", dialect: "drill", event: "test-incident", title: "Drill" };
  const frame = (offset) => ({ ts: base + offset, telemetry: { fetched_ok: true, online: true }, events: [] });
  const detail = { id: "inc-20261217-110000", triggers: [failure], frames: [frame(0), frame(60_000), frame(120_000)] };
  const cues = buildIncidentScore(detail).cues;
  assert.equal(cues.filter((cue) => cue.class === "drill-trigger").length, 1);
  const again = buildIncidentScore({ ...detail, frames: detail.frames.map((f, i) => (i === 1 ? { ...f, events: [failure] } : f)) });
  assert.equal(again.cues.filter((cue) => cue.class === "drill-trigger").length, 1);
});

test("the bed goes unknown for the whole stretch the deck shows offline", () => {
  const base = Date.parse("2026-12-17T11:00:00.000Z");
  const frame = (offset, online) => ({ ts: base + offset, telemetry: { fetched_ok: true, online }, events: [] });
  const detail = {
    id: "inc-20261217-110000",
    triggers: [],
    frames: [frame(0, true), frame(60_000, true), frame(120_000, false), frame(180_000, true), frame(240_000, true)],
  };
  const runs = buildBedRuns(buildIncidentScore(detail));
  assert.deepEqual(runs.map((run) => [run.state, run.atMs]), [["healthy", 0], ["unknown", 2000], ["healthy", 6000]]);
});
