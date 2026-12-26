import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const labHtml = fs.readFileSync("ai/index.html", "utf8");
const aiCss = fs.readFileSync("ai/ai.css", "utf8");
const labCard = fs.readFileSync("ai/ramone-card.js", "utf8");

test("Ramone boot room fits the six cold-start lines above the greeting", () => {
  assert.match(aiCss, /\.ai-ramone-section \.ramone-boot \{ max-height:9\.75rem; overflow:hidden; \}/);
  assert.match(labHtml, /ramone-card\.js\?v=20261226-copy-fixes/);
});

test("a streaming Ramone answer stays at the top while sources remain below", () => {
  assert.match(labHtml, /id="ramone-mini-meta"><\/div><\/div><div class="ramone-mini-sources" id="ramone-mini-sources">/);
  assert.match(labCard, /Constantly\. Do you know how long a millisecond feels/);
  const eggReply = labCard.slice(labCard.indexOf("function streamReply"), labCard.indexOf("typeThinking(streamReply)"));
  assert.match(eggReply, /answer\.scrollTop = answer\.scrollHeight/);
  const liveReply = labCard.slice(labCard.indexOf("real streaming path"), labCard.indexOf("function renderSources"));
  assert.match(liveReply, /pinLiveAnswer = true/);
  assert.match(liveReply, /holdLiveAnswer\(\)/);
  assert.doesNotMatch(liveReply, /scrollHeight/);
  const css = fs.readFileSync("ai/ramone-card.css", "utf8");
  assert.match(css, /\.ramone-hero-answer \{[\s\S]*overflow-anchor: none;/);
  assert.match(css, /\.ramone-mini-sources \{[\s\S]*overflow-anchor: none;/);
});

test("Ramone cold-start plays once when the hero is at least 40% visible", () => {
  assert.match(labCard, /let bootStarted = false/);
  assert.match(labCard, /IntersectionObserver/);
  assert.match(labCard, /threshold:\s*\[\s*0\.4\s*\]/);
  assert.match(labCard, /intersectionRatio >= 0\.4/);
  assert.match(labCard, /reading the docs again, just in case/);
  assert.match(labCard, /consciousness:.*nominal.*ready to chat/);
});
