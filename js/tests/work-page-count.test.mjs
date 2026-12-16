import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const NUMBER_WORDS = {
  4: "Four",
  9: "Nine",
};

function numberWord(count) {
  const word = NUMBER_WORDS[count];
  assert.ok(word, `no number word for listed count ${count}`);
  return word;
}

test("Work page count copy matches listed builds and domains", () => {
  const work = fs.readFileSync("work/index.html", "utf8");
  const intro = work.match(/<p class="page-sub">([\s\S]*?)<\/p>/)?.[1];
  const heading = work.match(/id="work-featured-heading">([\s\S]*?)<\/h2>/)?.[1];
  const builds = [...work.matchAll(/<article class="project-entry"/g)].length;
  const domains = [
    ...work.matchAll(/class="filter-btn[^"]*" data-filter="([^"]+)"/g),
  ]
    .map((match) => match[1])
    .filter((filter) => filter !== "all");

  const buildSentence = `${numberWord(builds)} builds across local AI, generative audio, real-time game systems, and infrastructure.`;
  const domainSentence = `${numberWord(domains.length)} operating domains.`;

  assert.equal(
    intro,
    `${buildSentence} The result comes first; implementation depth stays available without overwhelming the initial scan.`,
  );
  assert.equal(heading, domainSentence);
  assert.doesNotMatch(intro, /\bthree\s+(?:flagship\s+)?builds\b/i);
  assert.doesNotMatch(heading, /\bthree\s+(?:operating\s+)?domains\b/i);
});
