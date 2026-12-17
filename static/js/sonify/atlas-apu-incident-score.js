/**
 * Atlas APU incident score.
 *
 * Arc III, "the ten minutes": hear any sealed Blackbox incident, not only
 * the one hand-written July replay. This module turns one incident detail
 * (GET /blackbox/incidents/:id) into a fixed, public-safe score:
 *
 * - Time runs at the replay deck's 30x, so ten recorded minutes last
 *   about twenty seconds and sound stays locked to the picture.
 * - Every event becomes a cue at its exact recorded second, in a closed
 *   class list. Raw titles and messages never reach the score; each cue
 *   carries a fixed caption so the sound can also be read.
 * - A frame from a machine that was not reporting is unknown. Its
 *   repeated last-good numbers are never treated as quiet.
 * - When the failure began before the recording, the score says so at
 *   its first cue instead of implying the window shows the start.
 *
 * Pure: no fetch, no clock, no randomness. The same incident always
 * yields the same score. The approved recorded-replay/v1 contract for
 * inc-20260705-234935 is untouched; this is a separate schema.
 */

import { buildAtlasApuScorePlan } from "./atlas-apu-score-plan.js?v=20260726-atlas-apu-score-plan-v3";

export const INCIDENT_SCORE_SCHEMA = "atlas-system-symphony/incident-score/v1";
export const INCIDENT_SCORE_EVIDENCE_MODE = "recorded-incident";
export const INCIDENT_SCORE_RATE = 30; /* matches the Blackbox replay deck */

export const INCIDENT_SCORE_KINDS = Object.freeze([
  "drill",
  "deploy-blocked",
  "machine-silent",
  "failure",
]);

/* Closed cue vocabulary: score state, APU role and the only caption the
   public page may show for that class. */
export const INCIDENT_CUE_CLASSES = Object.freeze({
  "onset-before-recording": Object.freeze({
    scoreState: "unknown",
    apuRole: "record-marker",
    caption: "This failure began before the recording started. These minutes show the alarm, not the start.",
  }),
  "onset-in-recording": Object.freeze({
    scoreState: "unknown",
    apuRole: "record-marker",
    caption: "The last report before the machine went quiet.",
  }),
  "repository-activity": Object.freeze({
    scoreState: null, /* context only: the underlying state carries on */
    apuRole: "context-cue",
    caption: "Repository activity was recorded. Its link to the failure is not established.",
  }),
  "deploy-published": Object.freeze({
    scoreState: "healthy",
    apuRole: "deploy-marker",
    caption: "A deploy was published.",
  }),
  "deploy-blocked": Object.freeze({
    scoreState: "warning",
    apuRole: "gate-refusal",
    caption: "The publish gate held a deploy. Nothing was published.",
  }),
  "deploy-failed": Object.freeze({
    scoreState: "critical",
    apuRole: "failure-vocabulary",
    caption: "A deploy passed its checks and then failed to publish.",
  }),
  "machine-silent-reported": Object.freeze({
    scoreState: "unknown",
    apuRole: "trigger",
    caption: "The health monitor reported that the home machine stopped reporting.",
  }),
  "drill-trigger": Object.freeze({
    scoreState: "critical",
    apuRole: "trigger",
    caption: "Drill: a synthetic failure, sent on purpose to test the recorder.",
  }),
  "failure-reported": Object.freeze({
    scoreState: "critical",
    apuRole: "failure-vocabulary",
    caption: "A failure was reported.",
  }),
  "warning-reported": Object.freeze({
    scoreState: "warning",
    apuRole: "context-cue",
    caption: "A warning was reported.",
  }),
  "notice-reported": Object.freeze({
    scoreState: null,
    apuRole: "context-cue",
    caption: "An estate notice was recorded.",
  }),
});

/* Kept in step with atlas-blackbox src/window.js classifyTrigger. */
export function classifyIncidentTrigger(trigger) {
  if (!trigger || typeof trigger !== "object") return "failure";
  const dialect = String(trigger.dialect || "");
  const event = String(trigger.event || "");
  const title = String(trigger.title || "");
  if (dialect === "drill") return "drill";
  if (/^Blocked: /.test(title)) return "deploy-blocked";
  if (event === "infra_health" && /sentinel silent/i.test(title)) return "machine-silent";
  return "failure";
}

export function classifyIncidentEvent(event) {
  if (!event || typeof event !== "object") return "notice-reported";
  const dialect = String(event.dialect || "");
  const name = String(event.event || "");
  const title = String(event.title || "");
  const level = String(event.level || "info");
  if (dialect === "drill") return "drill-trigger";
  if (/^Deployed: /.test(title)) return "deploy-published";
  if (/^Blocked: /.test(title)) return "deploy-blocked";
  if (/^Deploy failed: /.test(title)) return "deploy-failed";
  if (name === "infra_health" && /sentinel silent/i.test(title)) return "machine-silent-reported";
  if (dialect === "github") return "repository-activity";
  if (level === "failure") return "failure-reported";
  if (level === "warning") return "warning-reported";
  return "notice-reported";
}

/* The public text rule shared with the recorded replay contract. */
const FORBIDDEN_PUBLIC_TERMS = Object.freeze([
  /gpu/i, /cpu/i, /vram/i, /ollama/i, /localhost/i, /127\.0\.0\.1/i,
  /private endpoint/i, /secret/i, /token/i, /password/i, /request count/i,
  /error rate/i, /latency/i, /traffic/i, /blast radius/i, /severity/i,
  /ip address/i, /windows path/i, /wsl/i, /specular-core/i, /runtime/i,
  /model/i, /sha(?:256)?/i, /hash/i, /\\/,
]);

export function publicTextProblems(value, path = "score") {
  const problems = [];
  const visit = (entry, at) => {
    if (typeof entry === "string") {
      if (FORBIDDEN_PUBLIC_TERMS.some((pattern) => pattern.test(entry))) {
        problems.push(`${at} contains a forbidden private or telemetry term`);
      }
      return;
    }
    if (Array.isArray(entry)) {
      entry.forEach((item, index) => visit(item, `${at}[${index}]`));
      return;
    }
    if (entry && typeof entry === "object") {
      Object.entries(entry).forEach(([key, item]) => visit(item, `${at}.${key}`));
    }
  };
  visit(value, path);
  return problems;
}

function parseTs(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (typeof value === "string") return Date.parse(value);
  return NaN;
}

function iso(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function frameIsOffline(frame) {
  const t = frame && frame.telemetry;
  if (!t || t.fetched_ok === false) return true;
  return t.online === false;
}

function freezeDeep(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(freezeDeep);
  return Object.freeze(value);
}

function validIncidentId(id) {
  return typeof id === "string" && /^inc-\d{8}-\d{6}$/.test(id);
}

/**
 * Build the score for one incident detail. Throws only when the input
 * cannot be an incident at all (no valid id, no timed frames).
 */
export function buildIncidentScore(detail) {
  if (!detail || typeof detail !== "object" || !validIncidentId(detail.id)) {
    throw new Error("Incident score needs an incident detail with a valid id");
  }
  const frames = (Array.isArray(detail.frames) ? detail.frames : [])
    .filter((frame) => frame && Number.isFinite(parseTs(frame.ts)))
    .sort((a, b) => parseTs(a.ts) - parseTs(b.ts));
  if (!frames.length) throw new Error("Incident score needs at least one recorded frame");

  const triggers = Array.isArray(detail.triggers) ? detail.triggers : [];
  const trigger = triggers[0] || null;
  const windowKind = detail.window && INCIDENT_SCORE_KINDS.includes(detail.window.kind)
    ? detail.window.kind
    : null;
  const kind = windowKind || classifyIncidentTrigger(trigger);

  const startMs = parseTs(frames[0].ts);
  const endMs = parseTs(frames[frames.length - 1].ts);
  const toScoreMs = (ms) => Math.max(0, Math.round((ms - startMs) / INCIDENT_SCORE_RATE));

  /* Bed: one segment per frame. Offline is unknown, never quiet. */
  const bed = frames.map((frame) => ({
    atMs: toScoreMs(parseTs(frame.ts)),
    historicalTimestamp: iso(parseTs(frame.ts)),
    scoreState: frameIsOffline(frame) ? "unknown" : "healthy",
    measured: !frameIsOffline(frame),
  }));

  const cues = [];
  const addCue = (cueClass, historicalMs) => {
    const spec = INCIDENT_CUE_CLASSES[cueClass];
    cues.push({
      atMs: toScoreMs(historicalMs),
      historicalTimestamp: iso(historicalMs),
      class: cueClass,
      scoreState: spec.scoreState,
      apuRole: spec.apuRole,
      caption: spec.caption,
    });
  };

  /* Onset: only from evidence the record carries. */
  let onsetMs = NaN;
  if (kind === "machine-silent") {
    const fromWindow = detail.window && detail.window.onset ? parseTs(detail.window.onset.at) : NaN;
    if (Number.isFinite(fromWindow)) {
      onsetMs = fromWindow;
    } else {
      for (const frame of frames) {
        if (!frameIsOffline(frame)) continue;
        const seen = parseTs(frame.telemetry && frame.telemetry.last_seen);
        if (Number.isFinite(seen) && (!Number.isFinite(onsetMs) || seen < onsetMs)) onsetMs = seen;
      }
    }
  }
  const onsetInside = Number.isFinite(onsetMs) ? onsetMs >= startMs : null;
  if (onsetInside === false) addCue("onset-before-recording", startMs);
  if (onsetInside === true) addCue("onset-in-recording", onsetMs);

  const triggerMs = parseTs(trigger && trigger.ts);
  for (const frame of frames) {
    for (const event of Array.isArray(frame.events) ? frame.events : []) {
      const at = parseTs(event && event.ts);
      if (!Number.isFinite(at)) continue;
      addCue(classifyIncidentEvent(event), Math.max(at, startMs));
    }
  }
  /* The trigger itself. The recorder keeps it in `triggers`, and it is not
     always repeated in a frame's events (a drill is not), so add it here
     unless a frame event already carries the same second and class. */
  for (const entry of triggers) {
    const at = parseTs(entry && entry.ts);
    if (!Number.isFinite(at)) continue;
    const cueClass = classifyIncidentEvent(entry);
    const atMs = toScoreMs(Math.max(at, startMs));
    if (cues.some((cue) => cue.class === cueClass && cue.atMs === atMs)) continue;
    addCue(cueClass, Math.max(at, startMs));
  }
  /* Stable order: by time, then by class name, so equal timestamps never
     depend on input order. */
  cues.sort((a, b) => (a.atMs - b.atMs) || a.class.localeCompare(b.class));

  const score = {
    schema: INCIDENT_SCORE_SCHEMA,
    evidenceMode: INCIDENT_SCORE_EVIDENCE_MODE,
    incidentId: detail.id,
    kind,
    seed: `incident-${detail.id}`,
    rate: INCIDENT_SCORE_RATE,
    durationMs: toScoreMs(endMs),
    window: {
      start: iso(startMs),
      end: iso(endMs),
      triggerAt: iso(triggerMs),
      onsetAt: iso(onsetMs),
      onsetInsideRecording: onsetInside,
      unmeasuredFrames: bed.filter((segment) => !segment.measured).length,
    },
    bed,
    cues,
    claims: {
      rootCause: "unknown-not-observed",
      causalLinks: "not-established",
    },
    audioIsInterpretation: true,
  };

  const problems = publicTextProblems(score);
  if (problems.length) throw new Error(`Incident score is not public-safe: ${problems.join("; ")}`);
  return freezeDeep(score);
}

/** Score state at a point in score time: the latest stateful cue wins
    over the bed, and unknown bed segments always stay unknown. */
export function incidentScoreStateAt(score, atMs) {
  let segment = score.bed[0];
  for (const entry of score.bed) {
    if (entry.atMs <= atMs) segment = entry;
  }
  let cueState = null;
  for (const cue of score.cues) {
    if (cue.atMs > atMs) break;
    if (cue.scoreState) cueState = cue.scoreState;
  }
  if (segment.scoreState === "unknown") return "unknown";
  return cueState || segment.scoreState;
}

function vectorForState(state) {
  return Object.freeze({
    healthy: state === "healthy" ? 1 : 0,
    warning: state === "warning" ? 1 : 0,
    critical: state === "critical" ? 1 : 0,
    unknown: state === "unknown" ? 1 : 0,
  });
}

/** APU score plan for one cue, using the same planner as live play and
    the July replay. Makes no live health claim. */
export function buildIncidentCuePlan(score, index) {
  const cue = score.cues[index];
  if (!cue) throw new RangeError("Incident cue index is out of range");
  const state = incidentScoreStateAt(score, cue.atMs);
  const previous = index > 0 ? incidentScoreStateAt(score, score.cues[index - 1].atMs) : "unknown";
  return buildAtlasApuScorePlan({
    timestamp: cue.historicalTimestamp,
    evidenceMode: INCIDENT_SCORE_EVIDENCE_MODE,
    replay: true,
    scoreState: state,
    previousScoreState: previous,
    stateVector: vectorForState(state),
    totalComponents: 0,
    measuredComponents: 0,
    warningCount: 0,
    failureCount: 0,
    unknownCount: 0,
    unmeasuredCount: 0,
    activeIncidents: 0,
    stale: false,
    dominantStateReason: "Recorded incident interpretation; no live health claim is made.",
  }, { sourceMode: INCIDENT_SCORE_EVIDENCE_MODE, previousState: previous });
}
