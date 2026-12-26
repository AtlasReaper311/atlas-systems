import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];
const TENS = [
  "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
];

// atlas-scheduler writes the same words when it publishes a Work card.
function numberWord(count) {
  assert.ok(Number.isInteger(count) && count > 0 && count < 100, `unsupported count ${count}`);
  const word = count < 20
    ? ONES[count]
    : `${TENS[Math.floor(count / 10)]}${count % 10 ? `-${ONES[count % 10]}` : ""}`;
  return word[0].toUpperCase() + word.slice(1);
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

test("every operating domain has a featured card", () => {
  const work = fs.readFileSync("work/index.html", "utf8");
  const cards = [...work.matchAll(/<a href="#([^"]+)" class="work-featured-card"/g)].map((match) => match[1]);
  const filters = [...work.matchAll(/class="filter-btn[^"]*" data-filter="([^"]+)"/g)].filter((match) => match[1] !== "all");
  assert.equal(cards.length, filters.length);
  for (const id of cards) assert.match(work, new RegExp(`<article class="project-entry" id="${id}"`));
});
