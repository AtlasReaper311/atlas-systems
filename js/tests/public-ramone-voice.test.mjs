import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const home = fs.readFileSync("index.html", "utf8");
const systems = fs.readFileSync("systems/index.html", "utf8");
const labCard = fs.readFileSync("ai/ramone-card.js", "utf8");

test("homepage and systems describe the public site voice", () => {
  assert.match(home, /The public site voice answers from published Atlas Systems material\./);
  assert.match(home, /public site voice/);
  assert.match(home, /The public site voice for published Atlas Systems material, kept for this browser session\./);
  assert.doesNotMatch(home, /Private memory|private intelligence|voice-triggered automation/);
  assert.match(systems, /The public site voice\. A conversational edge grounded on published Atlas Systems documentation\./);
  assert.doesNotMatch(systems, /private memory boundaries/);
});

test("the lab composer keeps one tab session and drops it when the page closes", () => {
  assert.match(labCard, /const KEY = "ramone:session_id"/);
  assert.match(labCard, /window\.sessionStorage\.getItem\(KEY\)/);
  assert.match(labCard, /window\.sessionStorage\.setItem\(KEY, fresh\)/);
  assert.match(labCard, /window\.localStorage\.removeItem\(KEY\)/);
  assert.match(labCard, /window\.sessionStorage\.removeItem\("ramone:session_id"\)/);
  assert.doesNotMatch(labCard, /localStorage\.getItem\(KEY\)/);
  assert.doesNotMatch(labCard, /localStorage\.setItem\(KEY/);
  // The public voice must call its own edge. Match the exact constant declaration
  // rather than searching for a hostname inside a URL string, which CodeQL flags
  // as an incomplete URL substring check.
  assert.match(labCard, /^\s*const RAMONE_BASE = "https:\/\/ramone\.atlas-systems\.uk";$/m);
  assert.match(labCard, /fetch\(`\$\{RAMONE_BASE\}\/ask`/);
  assert.match(labCard, /The public corpus is not answering right now/);
  assert.match(labCard, /history: shortThread\(\)/);
  assert.match(labCard, /role: "user"/);
  assert.match(labCard, /role: "assistant"/);
  assert.match(labCard, /THREAD_TURNS = 6/);
  assert.doesNotMatch(labCard, /conversation-console|entry-prompt/);
});
