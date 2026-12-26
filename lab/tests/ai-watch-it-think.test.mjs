import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import test from "node:test";

const pagePath = "ai/watch-it-think/index.html";
const root = "static/media/watch-it-think/v1";
const provenance = JSON.parse(fs.readFileSync(`${root}/provenance.json`, "utf8"));

function sha256(path) {
  return crypto.createHash("sha256").update(fs.readFileSync(path)).digest("hex");
}

test("vendored film, poster and weights match their recorded hashes", () => {
  const { weights } = provenance.network;
  assert.equal(fs.statSync(weights.path).size, weights.bytes);
  assert.equal(sha256(weights.path), weights.sha256);
  for (const key of Object.keys(provenance.film.assets)) {
    const asset = provenance.film.assets[key];
    assert.equal(fs.statSync(asset.path).size, asset.bytes, key);
    assert.equal(sha256(asset.path), asset.sha256, key);
  }
  assert.match(fs.readFileSync("ai/watch-it-think/demo.js", "utf8"), new RegExp(weights.sha256));
});

test("provenance names the merged sources, says it is not a release, and keeps the honest numbers", () => {
  assert.match(provenance.status, /sources merged on 25 December 2026/);
  assert.match(provenance.status, /not a Motion release or a tagged release/);
  assert.equal(provenance.network.parameters, 109386);
  assert.deepEqual(provenance.network.layers, [784, 128, 64, 10]);
  const page = fs.readFileSync(pagePath, "utf8");
  assert.match(page, /97\.47/);
  assert.match(page, /253 wrong/);
  assert.match(page, /97\.10/);
});

test("the page follows the site's media rules: local, user-started, phone-light", () => {
  const page = fs.readFileSync(pagePath, "utf8");
  assert.equal((page.match(/<video\b/g) ?? []).length, 1);
  assert.match(page, /<video[^>]*controls playsinline preload="none"/);
  assert.doesNotMatch(page, /<video[^>]+(?:autoplay|muted|loop)/i);
  assert.doesNotMatch(page, /<(?:source|video|img|script)\b[^>]+(?:src|poster)="https?:/i);
  assert.match(page, /src="\/static\/media\/watch-it-think\/v1\/nn-learns-720p\.mp4"/);
  assert.match(page, /poster="\/static\/media\/watch-it-think\/v1\/nn-learns-poster\.jpg"/);
  assert.match(page, /id="film-transcript"/);
});

test("the demo loads weights lazily, checks them, and sends nothing anywhere", () => {
  const js = fs.readFileSync("ai/watch-it-think/demo.js", "utf8");
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /crypto\.subtle/);
  assert.doesNotMatch(js, /https?:\/\//);
  assert.doesNotMatch(js, /XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|document\.cookie/);
  const page = fs.readFileSync(pagePath, "utf8");
  assert.match(page, /data-weights="\/static\/media\/watch-it-think\/v1\/mnist-mlp\.f32"/);
  assert.match(page, /nothing you draw is sent anywhere/);
});

test("the page offers a keyboard-friendly way in and states its limits", () => {
  const page = fs.readFileSync(pagePath, "utf8");
  assert.match(page, /data-wit-samples/);
  assert.match(page, /It only knows ten shapes/);
  assert.match(page, /not a promise for your handwriting/);
  assert.ok(page.includes('href="https://github.com/AtlasReaper311/atlas-model-lab"'));
});

test("the route is registered in the AI section, directory and sitemap, and the old Lab route redirects", () => {
  assert.doesNotMatch(fs.readFileSync("lab/shared/shell.js", "utf8"), /watch-it-think/);
  assert.match(fs.readFileSync("lab/index.html", "utf8"), /href="\/ai\/"/);
  assert.doesNotMatch(fs.readFileSync("lab/index.html", "utf8"), /href="\/lab\/watch-it-think\/"/);
  assert.ok(fs.readFileSync("sitemap.xml", "utf8").includes("<loc>https://atlas-systems.uk/ai/watch-it-think/</loc>"));
  assert.ok(fs.readFileSync("ai/index.html", "utf8").includes('href="/ai/watch-it-think/"'));
  assert.match(fs.readFileSync("_redirects", "utf8"), /^\/lab\/watch-it-think\/\s+\/ai\/watch-it-think\/\s+301$/m);
  assert.match(fs.readFileSync("ai/watch-it-think/index.html", "utf8"), /data-ai-route="watch-it-think"/);
});
