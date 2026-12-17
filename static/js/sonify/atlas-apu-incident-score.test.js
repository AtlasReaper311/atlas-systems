import assert from "node:assert/strict";
import test from "node:test";

import {
  INCIDENT_CUE_CLASSES,
  INCIDENT_SCORE_EVIDENCE_MODE,
  INCIDENT_SCORE_RATE,
  INCIDENT_SCORE_SCHEMA,
  buildIncidentCuePlan,
  buildIncidentScore,
  classifyIncidentEvent,
  classifyIncidentTrigger,
  incidentScoreStateAt,
  publicTextProblems,
} from "./atlas-apu-incident-score.js";

/* inc-20261217-002137, from the public Blackbox detail read on
   17 December 2026 at about 00:35 UTC. Frame times, telemetry and
   events are the recorded values. */
const SILENT_FRAME_TIMES = [
  1797466237866, 1797466297867, 1797466357868, 1797466417868, 1797466477869,
  1797466537869, 1797466597869, 1797466657869, 1797466717870, 1797466777871,
  1797466837871, 1797466897871, 1797466957871, 1797467017871,
];

function staleOfflineTelemetry() {
  return {
    fetched_ok: true,
    online: false,
    sampled_at: "2026-12-17T00:00:25.958569Z",
    last_seen: "2026-12-17T00:00:37.165Z",
    gpu: { name: "", utilisation_pct: null, temperature_c: null, vram_used_mb: null, vram_total_mb: null },
    cpu_pct: 0.8,
    ram: { pct: 24, used_gb: 7.5, total_gb: 31.3 },
    ollama: { reachable: false, loaded: [] },
  };
}

const SILENT_TRIGGER = Object.freeze({
  ts: "2026-12-17T00:20:54.848Z",
  level: "failure",
  dialect: "envelope",
  event: "infra_health",
  title: "Infra health: sentinel silent",
  message: "no report from SPECULAR-CORE for 21 minutes; machine asleep, tunnel down, or the sentinel itself died",
});

function silentCoreIncident() {
  const events = {
    2: [
      { ts: "2026-12-17T00:12:18.096Z", level: "info", dialect: "github", event: "github:push", title: "Push to AtlasReaper311/site-pulse", message: "chore(deps-dev): bump the npm-minor-patch group with 2 updates (#43)" },
      { ts: "2026-12-17T00:12:19.469Z", level: "warning", dialect: "github", event: "github:push", title: "Branch deleted on AtlasReaper311/site-pulse", message: "`dependabot/npm_and_yarn/main/npm-minor-patch-a6aedf81be`" },
      { ts: "2026-12-17T00:12:26.734Z", level: "success", dialect: "github", event: "github:dependabot_alert", title: "Dependabot alert fixed: AtlasReaper311/site-pulse", message: "ws: Memory exhaustion DoS via unbounded automatic pong responses" },
    ],
    4: [
      { ts: "2026-12-17T00:13:56.074Z", level: "info", dialect: "github", event: "github:push", title: "Push to AtlasReaper311/atlas-kit-python-rag", message: "build(deps): raise pypdf floor to 6.21.4 (#39)" },
      { ts: "2026-12-17T00:13:57.179Z", level: "warning", dialect: "github", event: "github:push", title: "Branch deleted on AtlasReaper311/atlas-kit-python-rag", message: "`feat/pypdf-floor`" },
    ],
    11: [{ ...SILENT_TRIGGER }],
  };
  return {
    ok: true,
    id: "inc-20261217-002137",
    sealed: true,
    triggers: [{ ...SILENT_TRIGGER }],
    frame_count: SILENT_FRAME_TIMES.length,
    frames: SILENT_FRAME_TIMES.map((ts, index) => ({
      ts,
      telemetry: staleOfflineTelemetry(),
      events: events[index] || [],
    })),
  };
}

function drillIncident() {
  const base = Date.parse("2026-12-14T23:09:34.637Z");
  const trigger = {
    ts: "2026-12-14T23:19:34.637Z",
    level: "failure",
    dialect: "drill",
    event: "test-incident",
    title: "ground test",
    message: "Synthetic trigger via POST /blackbox/test-incident.",
  };
  const frames = Array.from({ length: 13 }, (_, index) => ({
    ts: base + index * 60_000,
    telemetry: { fetched_ok: true, online: true, cpu_pct: 3, ram: { pct: 30 } },
    events: index === 10 ? [trigger] : [],
  }));
  return { id: "inc-20261214-231934", triggers: [trigger], frames };
}

test("the silent-core incident becomes a machine-silent score at the deck's 30x", () => {
  const score = buildIncidentScore(silentCoreIncident());
  assert.equal(score.schema, INCIDENT_SCORE_SCHEMA);
  assert.equal(score.evidenceMode, INCIDENT_SCORE_EVIDENCE_MODE);
  assert.equal(score.kind, "machine-silent");
  assert.equal(score.rate, INCIDENT_SCORE_RATE);
  assert.equal(score.seed, "incident-inc-20261217-002137");
  /* 13 recorded minutes at 30x is 26 seconds. */
  assert.equal(score.durationMs, Math.round((1797467017871 - 1797466237866) / 30));
  assert.equal(score.audioIsInterpretation, true);
});

test("the score says the failure began before the recording", () => {
  const score = buildIncidentScore(silentCoreIncident());
  assert.equal(score.window.onsetAt, "2026-12-17T00:00:37.165Z");
  assert.equal(score.window.onsetInsideRecording, false);
  assert.equal(score.cues[0].class, "onset-before-recording");
  assert.equal(score.cues[0].atMs, 0);
  assert.match(score.cues[0].caption, /began before the recording/);
});

test("offline frames are unknown for the whole piece, whatever numbers they repeat", () => {
  const score = buildIncidentScore(silentCoreIncident());
  assert.equal(score.window.unmeasuredFrames, 14);
  assert.ok(score.bed.every((segment) => segment.scoreState === "unknown" && segment.measured === false));
  for (let at = 0; at <= score.durationMs; at += 500) {
    assert.equal(incidentScoreStateAt(score, at), "unknown");
  }
});

test("each event lands at its exact recorded second, scaled to score time", () => {
  const score = buildIncidentScore(silentCoreIncident());
  const start = SILENT_FRAME_TIMES[0];
  const trigger = score.cues.find((cue) => cue.class === "machine-silent-reported");
  assert.equal(trigger.historicalTimestamp, SILENT_TRIGGER.ts);
  assert.equal(trigger.atMs, Math.round((Date.parse(SILENT_TRIGGER.ts) - start) / 30));
  assert.equal(trigger.apuRole, "trigger");
  const activity = score.cues.filter((cue) => cue.class === "repository-activity");
  assert.equal(activity.length, 5);
  assert.ok(activity.every((cue) => cue.scoreState === null));
  const times = score.cues.map((cue) => cue.atMs);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test("raw titles and messages never reach the score", () => {
  const score = buildIncidentScore(silentCoreIncident());
  const text = JSON.stringify(score);
  assert.ok(!/SPECULAR-CORE/i.test(text));
  assert.ok(!/site-pulse|pypdf|dependabot|sentinel/i.test(text));
  assert.deepEqual(publicTextProblems(score), []);
  for (const cue of score.cues) {
    assert.equal(cue.caption, INCIDENT_CUE_CLASSES[cue.class].caption);
  }
});

test("every caption in the closed vocabulary passes the public text rule", () => {
  assert.deepEqual(publicTextProblems(INCIDENT_CUE_CLASSES, "classes"), []);
});

test("a drill is heard as a drill, with no onset claim", () => {
  const score = buildIncidentScore(drillIncident());
  assert.equal(score.kind, "drill");
  assert.equal(score.window.onsetAt, null);
  assert.equal(score.window.onsetInsideRecording, null);
  assert.equal(score.window.unmeasuredFrames, 0);
  const trigger = score.cues.find((cue) => cue.apuRole === "trigger");
  assert.equal(trigger.class, "drill-trigger");
  assert.match(trigger.caption, /^Drill:/);
  assert.equal(incidentScoreStateAt(score, 0), "healthy");
  assert.equal(incidentScoreStateAt(score, trigger.atMs), "critical");
});

test("the Blackbox window kind is used when present and valid", () => {
  const detail = { ...drillIncident(), window: { kind: "deploy-blocked" } };
  assert.equal(buildIncidentScore(detail).kind, "deploy-blocked");
  const bogus = { ...drillIncident(), window: { kind: "made-up" } };
  assert.equal(buildIncidentScore(bogus).kind, "drill");
});

test("deploy outcomes map to their own classes", () => {
  assert.equal(classifyIncidentEvent({ title: "Deployed: status", level: "success" }), "deploy-published");
  assert.equal(classifyIncidentEvent({ title: "Blocked: status", level: "failure" }), "deploy-blocked");
  assert.equal(classifyIncidentEvent({ title: "Deploy failed: status", level: "failure" }), "deploy-failed");
  assert.equal(classifyIncidentEvent({ title: "Something else", level: "failure" }), "failure-reported");
  assert.equal(classifyIncidentEvent({ title: "Heads up", level: "warning" }), "warning-reported");
  assert.equal(classifyIncidentEvent(null), "notice-reported");
  assert.equal(classifyIncidentTrigger({ title: "Blocked: atlas-systems.uk" }), "deploy-blocked");
});

test("the same incident always gives the same score", () => {
  const a = buildIncidentScore(silentCoreIncident());
  const shuffled = silentCoreIncident();
  shuffled.frames.reverse();
  const b = buildIncidentScore(shuffled);
  assert.deepEqual(a, b);
  assert.ok(Object.isFrozen(a));
  assert.ok(Object.isFrozen(a.cues[0]));
});

test("inputs that cannot be an incident are refused", () => {
  assert.throws(() => buildIncidentScore(null), /valid id/);
  assert.throws(() => buildIncidentScore({ id: "../etc", frames: [] }), /valid id/);
  assert.throws(() => buildIncidentScore({ id: "inc-20261217-002137", frames: [] }), /at least one/);
});

test("each cue yields an APU plan that makes no live claim", () => {
  const score = buildIncidentScore(drillIncident());
  const index = score.cues.findIndex((cue) => cue.apuRole === "trigger");
  const plan = buildIncidentCuePlan(score, index);
  assert.ok(plan && typeof plan === "object");
  assert.throws(() => buildIncidentCuePlan(score, 99), RangeError);
});
