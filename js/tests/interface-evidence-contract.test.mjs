import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  NON_INDEXED_ROUTES,
  STANDARD_VIEWPORTS,
  allEvidenceRoutes,
  buildEvidencePlan,
  classifyChangedFiles,
  htmlChangeIsCopyOnly,
  javascriptDiffChangesPresentation,
  parseSitemapRoutes,
} from "../../scripts/interface-evidence/contract.mjs";
import {
  REPORTING_BASELINE,
  acceptedReportingFinding,
  reconcileEvidenceReport,
} from "../../scripts/interface-evidence/reporting-baseline.mjs";
import {
  classifyAccessibilityViolations,
  classifyConsoleErrors,
} from "../../scripts/interface-evidence/ownership.mjs";

const sitemapXml = readFileSync("sitemap.xml", "utf8");
const sitemapRoutes = parseSitemapRoutes(sitemapXml);
const routes = allEvidenceRoutes(sitemapXml);
const ownership = readFileSync("scripts/interface-evidence/ownership.mjs", "utf8");

function descriptor(plan, route) {
  return plan.routes.find((candidate) => candidate.path === route);
}

test("the evidence inventory is derived from every current sitemap route plus reviewed non-indexed routes", () => {
  assert.ok(sitemapRoutes.length >= 25, `expected at least 25 sitemap routes, found ${sitemapRoutes.length}`);
  assert.ok(sitemapRoutes.includes("/lab/bearing/"));
  assert.ok(sitemapRoutes.includes("/lab/drift/"));
  assert.ok(sitemapRoutes.includes("/lab/speculum/"));
  assert.ok(sitemapRoutes.includes("/writing/atlas-systems-cicd-pipeline/"));
  for (const route of [
    "/lab/console/",
    "/lab/cascade/",
    "/lab/consensus/",
    "/lab/neon-relay/",
    "/lab/system-symphony/roms/",
    "/lab/system-symphony/build-log/",
    "/lab/system-symphony/radio/",
    "/lab/system-symphony/replay/",
    "/404.html",
  ]) {
    assert.ok(NON_INDEXED_ROUTES.includes(route), `missing reviewed override ${route}`);
    assert.ok(routes.includes(route), `missing evidence route ${route}`);
  }
  for (const route of NON_INDEXED_ROUTES) assert.ok(routes.includes(route), `missing reviewed override ${route}`);
  assert.equal(routes.length, sitemapRoutes.length + NON_INDEXED_ROUTES.length);
});

test("the plan gives every route semantic coverage and expands representative routes across the governed matrix", () => {
  const plan = buildEvidencePlan({ sitemapXml });
  assert.equal(plan.route_count, routes.length);
  assert.deepEqual(plan.required_viewports, [320, 375, 768, 1024, 1440]);
  assert.deepEqual(plan.reporting_viewports, [1920]);
  assert.deepEqual(STANDARD_VIEWPORTS.map(({ width }) => width), [320, 375, 768, 1024, 1440, 1920]);
  for (const route of plan.routes) {
    assert.ok(route.viewportNames.includes("375"), `${route.path} lacks mobile semantic coverage`);
    assert.ok(route.viewportNames.includes("1440"), `${route.path} lacks desktop semantic coverage`);
  }
  for (const route of ["/", "/work/", "/writing/", "/lab/", "/lab/bearing/", "/lab/speculum/", "/systems/", "/404.html"]) {
    assert.deepEqual(descriptor(plan, route).viewportNames, ["320", "375", "768", "1024", "1440", "1920"]);
    assert.deepEqual(descriptor(plan, route).screenshotViewportNames, ["320", "375", "768", "1024", "1440", "1920"]);
  }
});

test("every Lab route requires the governed header, search, and mobile shell", () => {
  const plan = buildEvidencePlan({ sitemapXml });
  const labRoutes = plan.routes.filter(({ path: route, profile }) =>
    (route === "/lab/" || route.startsWith("/lab/")) && profile !== "recorded-replay");
  assert.ok(labRoutes.length >= 16, `expected complete Lab inventory, found ${labRoutes.length}`);
  for (const route of labRoutes) {
    assert.equal(route.requiresStandardShell, true, `${route.path} does not require the governed shell`);
  }
  assert.equal(descriptor(plan, "/lab/bearing/").profile, "bearing");
  assert.equal(descriptor(plan, "/lab/speculum/").profile, "speculum");
  assert.equal(descriptor(plan, "/lab/system-symphony/roms/").profile, "system-symphony");
  assert.equal(descriptor(plan, "/lab/system-symphony/build-log/").profile, "system-symphony");
  assert.equal(descriptor(plan, "/lab/system-symphony/radio/").profile, "system-symphony");
});

test("recorded replay has an explicit no-shell evidence profile", () => {
  const plan = buildEvidencePlan({ sitemapXml });
  const replay = descriptor(plan, "/lab/system-symphony/replay/");
  assert.ok(replay);
  assert.equal(replay.profile, "recorded-replay");
  assert.equal(replay.requiresStandardShell, false);
  assert.deepEqual(replay.viewportNames, ["375", "1440"]);
});

test("changed routes receive the complete screenshot matrix", () => {
  const plan = buildEvidencePlan({ sitemapXml, changedRoutes: ["/lab/anomaly/"] });
  const anomaly = descriptor(plan, "/lab/anomaly/");
  assert.equal(anomaly.changed, true);
  assert.deepEqual(anomaly.screenshotViewportNames, ["320", "375", "768", "1024", "1440", "1920"]);
});

test("changed-file classification binds route work and shared assets to evidence approval", () => {
  const bearing = classifyChangedFiles({ changedFiles: ["lab/bearing/index.html"], routes });
  assert.equal(bearing.evidence_required, true);
  assert.deepEqual(bearing.changed_routes, ["/lab/bearing/"]);

  const sharedLab = classifyChangedFiles({ changedFiles: ["lab/shared/lab-shell-layout.css"], routes });
  const expectedLabRoutes = routes.filter((route) => route === "/lab/" || route.startsWith("/lab/"));
  assert.equal(sharedLab.visual_change, true);
  assert.deepEqual(new Set(sharedLab.changed_routes), new Set(expectedLabRoutes));

  const shared = classifyChangedFiles({ changedFiles: ["static/css/estate-shell.css"], routes });
  assert.equal(shared.visual_change, true);
  assert.deepEqual(new Set(shared.changed_routes), new Set(routes));

  const harness = classifyChangedFiles({ changedFiles: ["scripts/capture_interface_evidence.mjs"], routes });
  assert.equal(harness.visual_change, false);
  assert.equal(harness.evidence_contract_change, true);
  assert.equal(harness.evidence_required, true);
  assert.equal(harness.approval_required, false);

  const xray = classifyChangedFiles({
    changedFiles: ["lab/xray/index.html", "lab/xray/xray.css", "lab/xray/src/app.js"],
    routes,
  });
  assert.equal(xray.visual_change, true);
  assert.deepEqual(xray.changed_routes, ["/lab/"]);
  assert.equal(xray.changed_routes.includes("/"), false);
  assert.equal(xray.changed_routes.includes("/writing/"), false);

  const directoryAndXray = classifyChangedFiles({
    changedFiles: ["lab/index.html", "lab/xray/index.html", "js/tests/editorial-surfaces-v2.test.mjs"],
    routes,
  });
  assert.deepEqual(new Set(directoryAndXray.changed_routes), new Set(["/lab/"]));

  const replay = classifyChangedFiles({
    changedFiles: ["lab/system-symphony/replay/index.html", "lab/system-symphony/replay/recorded-replay.js"],
    routes,
  });
  assert.deepEqual(replay.changed_routes, ["/lab/system-symphony/replay/"]);
  assert.equal(replay.evidence_required, true);
  assert.equal(replay.approval_required, true);
});

test("copy, docs, and non-presentation lab session changes do not require the preview label", () => {
  const homeBefore = '<section><span class="domain-desc">RAG, local models, memory.</span><p>Private memory, retrieval, voice.</p></section>';
  const homeAfter = '<section><span class="domain-desc">The public site voice answers from published Atlas Systems material.</span><p>The public site voice.</p></section>';
  const systemsBefore = "<p>A public conversational edge grounded on Atlas Systems documentation, backed by local inference and private memory boundaries.</p>";
  const systemsAfter = "<p>The public site voice. A conversational edge grounded on published Atlas Systems documentation.</p>";
  const labBefore = [
    "try { stored = window.localStorage && window.localStorage.getItem(KEY); } catch (_) { /* storage disabled */ }",
    'try { window.localStorage && window.localStorage.setItem(KEY, fresh); } catch (_) { /* best-effort only */ }',
    'showError(evt.reason || "error");',
  ].join("\n");
  const labAfter = [
    "try { window.localStorage && window.localStorage.removeItem(KEY); } catch (_) { /* drop any older long-term id */ }",
    "try { stored = window.sessionStorage && window.sessionStorage.getItem(KEY); } catch (_) { /* storage disabled */ }",
    'try { window.sessionStorage && window.sessionStorage.setItem(KEY, fresh); } catch (_) { /* best-effort only */ }',
    'showError(reason.indexOf("retrieval_failed") === 0 ? "The public corpus is not answering right now. Try again in a moment." : (reason || "error"));',
  ].join("\n");

  const result = classifyChangedFiles({
    changedFiles: [
      "index.html",
      "systems/index.html",
      "lab/lab-card.js",
      "js/tests/public-ramone-voice.test.mjs",
      "data/performance-baseline.json",
      "docs/EVIDENCE-CONSOLE.md",
    ],
    routes,
    fileStates: {
      "index.html": { before: homeBefore, after: homeAfter },
      "systems/index.html": { before: systemsBefore, after: systemsAfter },
      "lab/lab-card.js": { before: labBefore, after: labAfter },
    },
  });
  assert.equal(result.visual_change, true);
  assert.equal(result.approval_required, false);

  const docs = classifyChangedFiles({
    changedFiles: ["docs/EVIDENCE-CONSOLE.md", "writing/notes.md"],
    routes,
  });
  assert.equal(docs.evidence_required, false);
  assert.equal(docs.approval_required, false);
});

test("structural UI still requires the preview label and copy detection stays strict", () => {
  const copy = classifyChangedFiles({
    changedFiles: ["lab/bearing/index.html"],
    routes,
    fileStates: {
      "lab/bearing/index.html": {
        before: '<h1 class="page-title">Bearing</h1>',
        after: '<h1 class="page-title">Bearing instrument</h1>',
      },
    },
  });
  assert.equal(copy.approval_required, false);

  const structural = classifyChangedFiles({
    changedFiles: ["lab/bearing/index.html"],
    routes,
    fileStates: {
      "lab/bearing/index.html": {
        before: '<h1 class="page-title">Bearing</h1>',
        after: '<h1 class="page-title page-title-wide">Bearing</h1>',
      },
    },
  });
  assert.equal(structural.approval_required, true);

  const css = classifyChangedFiles({ changedFiles: ["static/css/estate-shell.css"], routes });
  assert.equal(css.approval_required, true);

  const presentationJs = classifyChangedFiles({
    changedFiles: ["lab/lab-card.js"],
    routes,
    fileStates: {
      "lab/lab-card.js": {
        before: 'card.className = "feature-card";',
        after: 'card.className = "feature-card is-wide";',
      },
    },
  });
  assert.equal(presentationJs.approval_required, true);

  const unlabeledHtml = classifyChangedFiles({ changedFiles: ["index.html"], routes });
  assert.equal(unlabeledHtml.approval_required, true);

  assert.equal(htmlChangeIsCopyOnly(
    '<p>Hello</p><script>const n = 1;</script>',
    '<p>Hi</p><script>const n = 1;</script>',
  ), true);
  assert.equal(htmlChangeIsCopyOnly(
    '<p>Hello</p><script>const n = 1;</script>',
    '<p>Hello</p><script>const n = 2;</script>',
  ), false);
  assert.equal(htmlChangeIsCopyOnly(
    '<p>Hello</p><script type="text/javascript">const n = 1;</script >',
    '<p>Hi</p><script type="text/javascript">const n = 1;</script >',
  ), true);
  assert.equal(htmlChangeIsCopyOnly(
    '<p>Hello</p><script>const n = 1;</script >',
    '<p>Hello</p><script>const n = 2;</script >',
  ), false);
  assert.equal(htmlChangeIsCopyOnly(
    '<p>Hello</p><script>const n = 1;</script/>',
    '<p>Hello</p><script>const n = 2;</script/>',
  ), false);
  assert.equal(htmlChangeIsCopyOnly(
    '<p>Hello</p><script>const n = 1;</script foo="x">',
    '<p>Hello</p><script>const n = 2;</script foo="x">',
  ), false);
  assert.equal(htmlChangeIsCopyOnly(
    '<p>Hello <scripting>one</scripting></p>',
    '<p>Hello <scripting>two</scripting></p>',
  ), true);
  assert.equal(htmlChangeIsCopyOnly(
    '<button aria-label="Open menu">Menu</button>',
    '<button aria-label="Open navigation">Menu</button>',
  ), true);
  assert.equal(htmlChangeIsCopyOnly(
    '<a href="/lab/">Lab</a>',
    '<a href="/systems/">Lab</a>',
  ), false);
  assert.equal(javascriptDiffChangesPresentation('+card.innerHTML = "<em>Ramone</em>";'), true);
  assert.equal(javascriptDiffChangesPresentation('+showError("The public corpus is not answering right now.");'), false);
});

test("the reporting baseline is pinned to the reviewed Phase 15 evidence", () => {
  assert.equal(REPORTING_BASELINE.schema_version, "atlas-systems/public-interface-reporting-baseline/v1");
  assert.equal(REPORTING_BASELINE.source.pull_request, "AtlasReaper311/atlas-systems#205");
  assert.equal(REPORTING_BASELINE.source.reviewed_head, "92db23a9fe795c641b640b27dae94d6b0a44d006");
  assert.equal(REPORTING_BASELINE.source.workflow_run, 31066093763);
  assert.equal(REPORTING_BASELINE.source.artifact_id, 8954248381);
  assert.equal(REPORTING_BASELINE.source.reviewed_finding_count, 12);
});

test("retired SONIN CSP findings are no longer accepted by the reporting baseline", () => {
  const accepted = acceptedReportingFinding({
    routeName: "writing-sonin-generative-system",
    browser: "chrome",
    viewport: "375",
    message: 'writing-sonin-generative-system/375: console errors [{"type":"error","text":"Framing \'https://www.youtube.com/\' violates the following Content Security Policy directive: \\"default-src \'self\'\\"."}]',
  });
  assert.equal(accepted, null);
  assert.deepEqual(REPORTING_BASELINE.families, []);

  assert.equal(acceptedReportingFinding({
    routeName: "lab-speculum",
    browser: "chrome",
    viewport: "375",
    message: 'writing-sonin-generative-system/375: console errors [{"type":"error","text":"Framing \'https://www.youtube.com/\' violates the following Content Security Policy directive: \\"default-src \'self\'\\"."}]',
  }), null);

  assert.equal(acceptedReportingFinding({
    routeName: "writing-sonin-generative-system",
    browser: "chrome",
    viewport: "375",
    message: 'writing-sonin-generative-system/375: serious accessibility findings [{"id":"color-contrast","nodes":[{"target":["span[data-layer=\\"noise\\"]"]}]}]',
  }), null);
});

test("retired Firefox SONIN CSP family is absent", () => {
  assert.equal(acceptedReportingFinding({
    routeName: "writing-sonin-generative-system",
    browser: "firefox",
    viewport: "375",
    message: "writing-sonin-generative-system/375: console errors Content-Security-Policy youtube.com/embed/O5f1tB5bdyE default-src 'self'",
  }), null);
});

function axeViolation(impact, target) {
  return { id: `${impact}-${target.join("-")}`, impact, nodes: [{ target }] };
}

test("ownership classifiers are dependency-free and do not load browser tooling", () => {
  assert.doesNotMatch(ownership, /@axe-core\/playwright|from ["']playwright["']/);
});

test("Atlas-owned serious and critical axe findings remain blocking", () => {
  const result = classifyAccessibilityViolations([
    axeViolation("serious", ["main", "button"]),
    axeViolation("critical", ["main", "input"]),
  ], { pageOrigin: "https://preview.example" });
  assert.equal(result.atlasBlocking.length, 2);
  assert.deepEqual(result.thirdParty, []);
});

test("same-origin iframe findings and the iframe element itself remain Atlas-owned", () => {
  const result = classifyAccessibilityViolations([
    axeViolation("serious", ["iframe", "button"]),
    axeViolation("critical", ["iframe"]),
  ], {
    pageOrigin: "https://preview.example",
    iframeOriginsByTarget: new Map([["iframe", ["https://preview.example"]]]),
  });
  assert.equal(result.atlasBlocking.length, 2);
  assert.deepEqual(result.thirdParty, []);
});

test("cross-origin iframe-owned findings are classified as visible third-party diagnostics", () => {
  const finding = axeViolation("critical", ["iframe", ".external-button"]);
  const result = classifyAccessibilityViolations([finding], {
    pageOrigin: "https://preview.example",
    iframeOriginsByTarget: new Map([["iframe", ["https://embed.example"]]]),
  });
  assert.deepEqual(result.atlasBlocking, []);
  assert.deepEqual(result.thirdParty, [finding]);
});

test("console ownership distinguishes embedded-player diagnostics from Atlas errors", () => {
  const cookie = {
    type: "error",
    text: "Cookie rejected in a cross-site context",
    origin: "https://www.youtube.com",
  };
  const atlas = { type: "error", text: "Atlas integration failed", origin: "https://preview.example" };
  const externalIntegration = { type: "error", text: "External integration failed", origin: "https://api.example" };
  const result = classifyConsoleErrors([cookie, atlas, externalIntegration], {
    pageOrigin: "https://preview.example",
    childFrameOrigins: new Set(["https://www.youtube.com"]),
  });
  assert.deepEqual(result.thirdParty, [cookie]);
  assert.deepEqual(result.atlasBlocking, [atlas, externalIntegration]);
});

test("dedicated SONIN evidence keeps its exact external-frame and CSP contracts", () => {
  const genericRunner = readFileSync("scripts/capture_interface_evidence.mjs", "utf8");
  const runner = readFileSync("scripts/capture_sonin_evidence.mjs", "utf8");
  assert.match(genericRunner, /thirdPartyDiagnostics/);
  assert.match(runner, /youtubeOwnedAccessibilityFindings/);
  assert.match(runner, /atlasCspFrameBlockingViolations/);
  assert.match(runner, /!result\.atlasCspFrameBlockingViolations\.length/);
  assert.match(runner, /!result\.atlasAccessibilityBlockingViolations\.length/);
  assert.match(runner, /youtubeChildFrame/);
  assert.match(runner, /expectedIframePresent/);
});

test("the reporting baseline remains empty and does not accept ownership exceptions", () => {
  assert.deepEqual(REPORTING_BASELINE.families, []);
  assert.equal(acceptedReportingFinding({
    routeName: "writing-sonin-generative-system",
    browser: "firefox",
    viewport: "375",
    message: "writing-sonin-generative-system/375: serious accessibility findings third-party iframe",
  }), null);
});

test("SONIN frame evidence is route-scoped and covers both browsers and all required widths", () => {
  const workflow = readFileSync(".github/workflows/interface-preview.yml", "utf8");
  const runner = readFileSync("scripts/capture_sonin_evidence.mjs", "utf8");
  assert.match(workflow, /capture_sonin_evidence\.mjs/);
  assert.match(workflow, /sonin-youtube-evidence-\$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
  assert.match(workflow, /SONIN_CAPTURE_OUTCOME/);
  assert.match(runner, /const ROUTE = "\/writing\/sonin-generative-system\/"/);
  assert.ok(runner.includes('const EXPECTED_IFRAME = "https://www.youtube.com/embed/O5f1tB5bdyE";'));
  for (const width of [320, 375, 768, 1024, 1440, 1920]) {
    assert.match(runner, new RegExp(`name: "${width}"`));
  }
  assert.match(runner, /BROWSERS/);
  assert.match(runner, /atlasCspFrameBlockingViolations/);
  assert.match(runner, /atlasAccessibilityBlockingViolations/);
  assert.match(runner, /content-security-policy/);
});

test("reconciliation retains retired SONIN findings and unknown blockers", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "atlas-interface-baseline-"));
  const reportPath = path.join(directory, "evidence.json");
  const errorPath = path.join(directory, "capture-error.txt");
  const acceptedMessage = 'writing-sonin-generative-system/375: console errors [{"type":"error","text":"Framing \'https://www.youtube.com/\' violates the following Content Security Policy directive: \\"default-src \'self\'\\"."}]';
  const unknownMessage = "lab-speculum/375: expected one h1, found 2";
  writeFileSync(reportPath, `${JSON.stringify({
    routes: [
      {
        routeName: "writing-sonin-generative-system",
        browser: "chrome",
        viewport: "375",
        findings: [],
        blockingFailures: [acceptedMessage],
      },
      {
        routeName: "lab-speculum",
        browser: "chrome",
        viewport: "375",
        findings: [],
        blockingFailures: [unknownMessage],
      },
    ],
    findings: [],
    blockingFailures: [acceptedMessage, unknownMessage],
  }, null, 2)}\n`);

  const result = reconcileEvidenceReport({ reportPath, errorPath });
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  assert.equal(result.reconciled, false);
  assert.equal(result.acceptedCount, 0);
  assert.equal(result.blockingCount, 2);
  assert.equal(report.reportingBaseline.accepted_count, 0);
  assert.deepEqual(report.blockingFailures, [acceptedMessage, unknownMessage]);
  assert.deepEqual(report.findings, []);
  assert.match(readFileSync(errorPath, "utf8"), /writing-sonin-generative-system/);
  assert.match(readFileSync(errorPath, "utf8"), /lab-speculum/);
  rmSync(directory, { recursive: true, force: true });
});
