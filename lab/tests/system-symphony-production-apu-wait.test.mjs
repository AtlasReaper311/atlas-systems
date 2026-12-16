import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { openEvidencePage } from "../../scripts/run_system_symphony_production_loudness.mjs";

const root = new URL("../../", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");
const APU_PAGE_URL = "https://atlas-systems.uk/lab/system-symphony-apu/?symphonyPreviewData=1&atlas-deploy=42ee1184fd80a8bf7318121426ce07bb5dd3214e";
const EVIDENCE_SELECTOR = '[data-apu-root][data-ready="true"]';

const readyEvidence = {
  source: "preview",
  fixtureBannerHidden: false,
  fixtureBannerText: "Preview fixture, not live estate data",
  metricState: "Healthy",
  frame: {
    evidenceMode: "preview",
    previewEstateDerived: true,
    scoreState: "healthy",
  },
};

function assertBoundedTimeout(timeout, label) {
  if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout <= 0) {
    throw new Error(`${label} timeout must stay bounded`);
  }
}

function networkIdleTimeout(url, timeout) {
  const error = new Error(
    `page.goto: Timeout ${timeout}ms exceeded.\n=========================== logs ===========================\nnavigating to "${url}", waiting until "networkidle"\n============================================================`,
  );
  error.name = "TimeoutError";
  return error;
}

function createOpenConnectionPage({
  status = 200,
  evidenceReady = true,
  evidence = readyEvidence,
} = {}) {
  let evidenceVisible = false;
  return {
    async goto(url, options = {}) {
      assertBoundedTimeout(options.timeout, "navigation");
      if (options.waitUntil === "networkidle") throw networkIdleTimeout(url, options.timeout);
      return {
        ok: () => status >= 200 && status < 300,
        status: () => status,
      };
    },
    async waitForSelector(selector, options = {}) {
      assertBoundedTimeout(options.timeout, "evidence");
      if (selector === EVIDENCE_SELECTOR && evidenceReady) {
        evidenceVisible = true;
        return {};
      }
      const error = new Error(
        `page.waitForSelector: Timeout ${options.timeout}ms exceeded.\nwaiting for selector "${selector}"`,
      );
      error.name = "TimeoutError";
      return Promise.reject(error);
    },
    async evaluate() {
      if (!evidenceVisible) {
        return {
          source: null,
          fixtureBannerHidden: null,
          fixtureBannerText: null,
          frame: null,
          metricState: null,
        };
      }
      return evidence;
    },
    on() {},
  };
}

function openHarness(page) {
  return openEvidencePage({
    browser: { newPage: async () => page },
    pageUrl: APU_PAGE_URL,
    diagnostics: {
      audioRequests: [],
      failedRequests: [],
      pageErrors: [],
      consoleErrors: [],
    },
    openPages: new Set(),
  });
}

test("networkidle times out while the APU page keeps a connection open", async () => {
  const page = createOpenConnectionPage();
  await assert.rejects(
    () => page.goto(APU_PAGE_URL, { waitUntil: "networkidle", timeout: 60_000 }),
    /waiting until "networkidle"/,
  );
});

test("production APU proof waits for ready evidence instead of networkidle", () => {
  const source = read("scripts/run_system_symphony_production_loudness.mjs");
  const start = source.indexOf("async function openEvidencePage");
  const end = source.indexOf("async function closeEvidencePage");
  assert.ok(start >= 0 && end > start, "openEvidencePage is missing");
  const open = source.slice(start, end);
  assert.doesNotMatch(open, /waitUntil:\s*["'`]networkidle["'`]/);
  assert.match(open, /waitUntil:\s*"domcontentloaded"/);
  assert.match(open, /timeout:\s*60_000/);
  assert.match(
    open,
    /waitForSelector\(\s*'\[data-apu-root\]\[data-ready="true"\]'\s*,\s*\{\s*timeout:\s*30_000\s*\}\s*\)/,
  );
  assert.match(open, /response\?\.ok\(\)/);
  assert.match(open, /assertPreviewBoundary\(evidence\)/);
  assert.match(source, /\/lab\/system-symphony-apu\/\?symphonyPreviewData=1/);
});

test("production proof passes when the open APU connection still exposes evidence", async () => {
  const opened = await openHarness(createOpenConnectionPage());
  assert.equal(opened.evidence.source, "preview");
  assert.equal(opened.evidence.fixtureBannerHidden, false);
  assert.match(opened.evidence.fixtureBannerText, /not live estate data/i);
  assert.equal(opened.evidence.frame.evidenceMode, "preview");
  assert.equal(opened.evidence.frame.previewEstateDerived, true);
  assert.equal(opened.evidence.frame.scoreState, "healthy");
  assert.equal(opened.evidence.metricState, "Healthy");
});

test("production proof fails when the APU page is missing", async () => {
  await assert.rejects(
    () => openHarness(createOpenConnectionPage({ status: 404, evidenceReady: true })),
    (error) => {
      assert.doesNotMatch(error.message, /networkidle/);
      assert.match(error.message, /production deterministic route answered 404/);
      return true;
    },
  );
});

test("production proof fails when the APU evidence never appears", async () => {
  await assert.rejects(
    () => openHarness(createOpenConnectionPage({ evidenceReady: false })),
    (error) => {
      assert.doesNotMatch(error.message, /networkidle/);
      assert.match(error.message, /waiting for selector "\[data-apu-root\]\[data-ready="true"\]"/);
      return true;
    },
  );
});

test("production proof fails when the ready root is not preview evidence", async () => {
  await assert.rejects(
    () => openHarness(createOpenConnectionPage({
      evidence: {
        ...readyEvidence,
        source: "live",
        fixtureBannerHidden: true,
        frame: { ...readyEvidence.frame, evidenceMode: "live", previewEstateDerived: false },
      },
    })),
    (error) => {
      assert.doesNotMatch(error.message, /networkidle/);
      assert.match(error.message, /preview|not live estate data|Healthy/);
      return true;
    },
  );
});

test("the shipped APU shell is not itself ready evidence", () => {
  const html = read("lab/system-symphony-apu/index.html");
  assert.match(html, /data-apu-root[^>]*data-ready="false"/);
});

test("production symphony smoke still requires the live topology map", () => {
  const smoke = read("scripts/smoke_system_symphony_production.mjs");
  assert.doesNotMatch(smoke, /networkidle/);
  assert.match(smoke, /waitUntil:\s*"domcontentloaded"/);
  assert.match(smoke, /timeout:\s*60_000/);
  assert.match(smoke, /system-symphony-widget/);
  assert.match(smoke, /querySelectorAll\("\[data-node\]"\)\.length > 0/);
  assert.match(smoke, /production topology map has no nodes/);
  assert.match(smoke, /runSystemSymphonyProductionLoudnessProof/);
});
