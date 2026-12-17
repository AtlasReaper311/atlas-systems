/**
 * incident-listen.js :: hear and read the incident on the replay deck.
 *
 * Arc III, "the ten minutes": one incident, watched, heard and read from
 * the same record. The replay deck (blackbox-timeline.js) already loads
 * the incident and announces it as `atlas:blackbox:incident`. This module
 * listens for that announcement and adds two things beside the deck:
 *
 * - Read: plain sentences built by code from the record (no model). They
 *   say when the machine last reported if the alarm came late, which
 *   frames hold no current data, and whether a reviewed write-up exists.
 * - Hear: the incident score from atlas-apu-incident-score.js, played at
 *   the deck's 30x with Web Audio. It starts only on a button press,
 *   starts the deck's replay with it so sound and picture move together,
 *   and shows the caption for every cue as it sounds.
 *
 * Audio is interpretation, not evidence. Nothing here fetches anything
 * the deck did not already fetch.
 */

import {
  buildIncidentScore,
  incidentScoreStateAt,
} from "../../static/js/sonify/atlas-apu-incident-score.js?v=20261217-arc-iii-incident-score-v1";

export const LISTEN_MASTER_GAIN = 0.18;

/* Chip-style voices per APU role: pulse, triangle and saw only. */
export const ROLE_VOICES = Object.freeze({
  "record-marker": Object.freeze({ type: "sine", notes: [220] }),
  "context-cue": Object.freeze({ type: "triangle", notes: [293.66] }),
  "deploy-marker": Object.freeze({ type: "triangle", notes: [329.63, 440] }),
  "gate-refusal": Object.freeze({ type: "square", notes: [196, 196] }),
  "failure-vocabulary": Object.freeze({ type: "sawtooth", notes: [146.83, 73.42] }),
  trigger: Object.freeze({ type: "square", notes: [220, 164.81, 110] }),
});

export const BED_VOICES = Object.freeze({
  healthy: Object.freeze({ type: "triangle", frequency: 110, level: 0.025 }),
  warning: Object.freeze({ type: "triangle", frequency: 116.54, level: 0.03 }),
  critical: Object.freeze({ type: "sawtooth", frequency: 55, level: 0.03 }),
  /* Unknown is heard as unknown: a thin, unsettled low tone, never silence
     and never the healthy tone. */
  unknown: Object.freeze({ type: "square", frequency: 61.74, level: 0.018 }),
});

const KIND_SENTENCES = Object.freeze({
  drill: "Kind: drill. A synthetic failure sent on purpose to test the recorder.",
  "deploy-blocked": "Kind: deploy held. The publish gate refused a deploy, and nothing was published.",
  "machine-silent": "Kind: machine stopped reporting. The health monitor raised it after a period of silence.",
  failure: "Kind: failure.",
});

function utcClock(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC`;
}

function minutesText(seconds) {
  const minutes = Math.round(seconds / 60);
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

/**
 * Plain sentences for the Read panel. Pure. Prefers the recorder's own
 * `window` summary when present; otherwise uses the score's derivation of
 * the same rules.
 */
export function describeIncidentForReading(detail, score) {
  const lines = [];
  const window = detail && detail.window && typeof detail.window === "object" ? detail.window : null;
  lines.push(KIND_SENTENCES[score.kind] || KIND_SENTENCES.failure);

  const start = Date.parse(score.window.start);
  const end = Date.parse(score.window.end);
  const frameCount = score.bed.length;
  lines.push(`Recorded ${utcClock(start)} to ${utcClock(end)}, ${frameCount} ${frameCount === 1 ? "frame" : "frames"}.`);

  const onsetMs = Date.parse(score.window.onsetAt);
  const triggerMs = Date.parse(score.window.triggerAt);
  if (Number.isFinite(onsetMs)) {
    const gap = Number.isFinite(triggerMs) ? Math.round((triggerMs - onsetMs) / 1000) : null;
    const gapText = gap !== null ? `, ${minutesText(gap)} before the alarm` : "";
    if (score.window.onsetInsideRecording === false) {
      lines.push(`The machine last reported at ${utcClock(onsetMs)}${gapText}. That is before this recording starts, so these minutes show the alarm, not the start.`);
    } else {
      lines.push(`The machine last reported at ${utcClock(onsetMs)}${gapText}. The start is inside this recording.`);
    }
  }

  const unmeasured = score.window.unmeasuredFrames;
  if (unmeasured > 0) {
    lines.push(unmeasured === frameCount
      ? "No frame in this recording holds current machine data. Any numbers in them are the last report, repeated."
      : `${unmeasured} of ${frameCount} frames hold no current machine data. Their numbers are the last report, repeated.`);
  }

  const events = window && window.events ? window.events : null;
  const eventTotal = events ? events.total : score.cues.filter((cue) => cue.class !== "onset-before-recording" && cue.class !== "onset-in-recording").length;
  const deploys = events ? events.deploys : score.cues.filter((cue) => /^deploy-/.test(cue.class)).length;
  lines.push(`${eventTotal} ${eventTotal === 1 ? "event" : "events"} in the window, ${deploys} from the deploy pipeline. A nearby event is not shown to be a cause.`);

  lines.push(detail && detail.hasPostmortem
    ? "A reviewed write-up is published for this incident."
    : "No reviewed write-up yet. Drafts stay private until they are reviewed.");
  return Object.freeze(lines);
}

/* ── Browser wiring ─────────────────────────────────────────────────── */

function createPanel(root) {
  root.innerHTML = "";
  const read = document.createElement("div");
  read.className = "bbx-listen-read";
  const readTitle = document.createElement("h3");
  readTitle.textContent = "What the record shows";
  const readList = document.createElement("ul");
  readList.setAttribute("data-listen-facts", "");
  read.append(readTitle, readList);

  const hear = document.createElement("div");
  hear.className = "bbx-listen-hear";
  const hearTitle = document.createElement("h3");
  hearTitle.textContent = "Hear it";
  const note = document.createElement("p");
  note.className = "bbx-listen-note";
  note.textContent = "The same minutes as sound, at the deck's 30x. Sound is an interpretation of the record, not evidence. Nothing plays until you press Listen.";
  const controls = document.createElement("div");
  controls.className = "bbx-listen-controls";
  const play = document.createElement("button");
  play.type = "button";
  play.setAttribute("data-listen-play", "");
  play.textContent = "Listen";
  play.disabled = true;
  const stop = document.createElement("button");
  stop.type = "button";
  stop.setAttribute("data-listen-stop", "");
  stop.textContent = "Stop";
  stop.disabled = true;
  controls.append(play, stop);
  const caption = document.createElement("p");
  caption.className = "bbx-listen-caption";
  caption.setAttribute("data-listen-caption", "");
  caption.setAttribute("aria-live", "polite");
  caption.textContent = "Select an incident to hear it.";
  const cues = document.createElement("ol");
  cues.className = "bbx-listen-cues";
  cues.setAttribute("data-listen-cues", "");
  cues.setAttribute("aria-label", "Every sound in this piece, in order");
  hear.append(hearTitle, note, controls, caption, cues);

  root.append(read, hear);
  return { readList, play, stop, caption, cues };
}

function renderIncident(els, detail, score) {
  els.readList.replaceChildren(...describeIncidentForReading(detail, score).map((text) => {
    const li = document.createElement("li");
    li.textContent = text;
    return li;
  }));
  els.cues.replaceChildren(...score.cues.map((cue) => {
    const li = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = cue.historicalTimestamp;
    time.textContent = utcClock(Date.parse(cue.historicalTimestamp));
    const text = document.createElement("span");
    text.textContent = ` ${cue.caption}`;
    li.append(time, text);
    return li;
  }));
  els.caption.textContent = `${score.cues.length} sounds over ${Math.round(score.durationMs / 1000)} seconds.`;
  els.play.disabled = false;
}

function scheduleTone(context, output, type, frequency, at, length, level) {
  const osc = context.createOscillator();
  const env = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, at);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(level, at + 0.02);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(env).connect(output);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function scheduleScore(context, output, score) {
  const t0 = context.currentTime + 0.1;
  /* Bed: one held tone per frame segment, state taken at its start. */
  score.bed.forEach((segment, index) => {
    const next = score.bed[index + 1];
    const endMs = next ? next.atMs : score.durationMs + 600;
    const state = incidentScoreStateAt(score, segment.atMs);
    const voice = BED_VOICES[state] || BED_VOICES.unknown;
    const at = t0 + segment.atMs / 1000;
    const length = Math.max(0.2, (endMs - segment.atMs) / 1000);
    const osc = context.createOscillator();
    const env = context.createGain();
    osc.type = voice.type;
    osc.frequency.setValueAtTime(voice.frequency, at);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(voice.level, at + 0.08);
    env.gain.setValueAtTime(voice.level, at + Math.max(0.1, length - 0.08));
    env.gain.linearRampToValueAtTime(0.0001, at + length);
    osc.connect(env).connect(output);
    osc.start(at);
    osc.stop(at + length + 0.02);
  });
  /* Cues: short figures at their exact score time. */
  for (const cue of score.cues) {
    const voice = ROLE_VOICES[cue.apuRole] || ROLE_VOICES["context-cue"];
    voice.notes.forEach((frequency, step) => {
      scheduleTone(context, output, voice.type, frequency, t0 + cue.atMs / 1000 + step * 0.12, 0.3, 0.12);
    });
  }
  return t0;
}

function install() {
  const root = document.getElementById("blackbox-listen");
  if (!root) return;
  const els = createPanel(root);
  const state = { detail: null, score: null, audio: null, captionTimers: [], endTimer: null };

  function clearTimers() {
    state.captionTimers.forEach((id) => window.clearTimeout(id));
    state.captionTimers = [];
    if (state.endTimer) window.clearTimeout(state.endTimer);
    state.endTimer = null;
  }

  function stop(fromDeck) {
    clearTimers();
    if (state.audio) {
      state.audio.output.disconnect();
      state.audio = null;
    }
    els.stop.disabled = true;
    els.play.disabled = !state.score;
    if (!fromDeck) window.dispatchEvent(new CustomEvent("atlas:blackbox:replay-request", { detail: { play: false } }));
  }

  els.play.addEventListener("click", async () => {
    if (!state.score) return;
    stop(true);
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      els.caption.textContent = "This browser has no Web Audio, so the piece cannot play. Every sound is listed below as text.";
      return;
    }
    const context = new AudioContextClass();
    if (context.state === "suspended") {
      await Promise.race([
        Promise.resolve(context.resume()).catch(() => undefined),
        new Promise((resolve) => window.setTimeout(resolve, 1000)),
      ]);
    }
    const output = context.createGain();
    output.gain.value = LISTEN_MASTER_GAIN;
    output.connect(context.destination);
    state.audio = { context, output };
    scheduleScore(context, output, state.score);
    for (const cue of state.score.cues) {
      state.captionTimers.push(window.setTimeout(() => {
        els.caption.textContent = `${utcClock(Date.parse(cue.historicalTimestamp))}: ${cue.caption}`;
      }, 100 + cue.atMs));
    }
    state.endTimer = window.setTimeout(() => stop(true), state.score.durationMs + 1200);
    els.play.disabled = true;
    els.stop.disabled = false;
    window.dispatchEvent(new CustomEvent("atlas:blackbox:replay-request", { detail: { play: true } }));
  });
  els.stop.addEventListener("click", () => stop(false));

  window.addEventListener("atlas:blackbox:replay", (event) => {
    if (event.detail && event.detail.playing === false && state.audio) stop(true);
  });

  window.addEventListener("atlas:blackbox:incident", (event) => {
    stop(true);
    const detail = event.detail && event.detail.incident;
    state.detail = detail || null;
    state.score = null;
    try {
      state.score = buildIncidentScore(detail);
    } catch {
      els.readList.replaceChildren();
      els.cues.replaceChildren();
      els.caption.textContent = "This record cannot be turned into sound. The deck above still shows it.";
      els.play.disabled = true;
      return;
    }
    renderIncident(els, detail, state.score);
  });
}

if (typeof document !== "undefined") install();
