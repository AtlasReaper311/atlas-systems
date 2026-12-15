import path from "node:path";

export const EVIDENCE_SCHEMA_VERSION = "atlas-systems/browser-evidence/v2";
export const PLAN_SCHEMA_VERSION = "atlas-systems/browser-evidence-plan/v1";

export const STANDARD_VIEWPORTS = Object.freeze([
  Object.freeze({ name: "320", width: 320, height: 760, authority: "required" }),
  Object.freeze({ name: "375", width: 375, height: 812, authority: "required" }),
  Object.freeze({ name: "768", width: 768, height: 900, authority: "required" }),
  Object.freeze({ name: "1024", width: 1024, height: 900, authority: "required" }),
  Object.freeze({ name: "1440", width: 1440, height: 1000, authority: "required" }),
  Object.freeze({ name: "1920", width: 1920, height: 1080, authority: "reporting-only" }),
]);

export const SEMANTIC_VIEWPORT_NAMES = Object.freeze(["375", "1440"]);
export const NON_INDEXED_ROUTES = Object.freeze([
  "/lab/console/",
  "/lab/cascade/",
  "/lab/consensus/",
  "/lab/neon-relay/",
  "/lab/system-symphony/roms/",
  "/lab/system-symphony/build-log/",
  "/lab/system-symphony/radio/",
  "/lab/system-symphony/replay/",
  "/404.html",
]);

const EVIDENCE_CONTRACT_PATHS = Object.freeze([
  ".github/workflows/interface-preview.yml",
  ".github/workflows/speculum-preview-evidence.yml",
  ".github/workflows/preview.yml",
  "scripts/capture_interface_evidence.mjs",
  "scripts/capture_batch_h_evidence.mjs",
  "scripts/capture_speculum_evidence.mjs",
  "scripts/capture_recorded_replay_evidence.mjs",
  "scripts/interface-evidence/screenshot-capture.mjs",
  "scripts/plan_interface_evidence.mjs",
  "scripts/generate_sitemap.py",
  "js/tests/interface-evidence-contract.test.mjs",
  "js/tests/batch-h-browser-evidence.test.mjs",
  "js/tests/recorded-replay-browser-evidence.test.mjs",
  "js/tests/screenshot-capture.test.mjs",
]);

const GLOBAL_VISUAL_PATHS = Object.freeze([
  "index.html",
  "404.html",
  "static/css/estate-shell.css",
  "static/css/atlas-field-consumer.css",
  "static/css/directory-header-fields.css",
  "static/css/card-signatures.css",
  "static/css/editorial-surfaces-v2.css",
  "static/css/v2-directory-pages.css",
  "static/js/estate-shell.js",
  "static/js/estate-status.js",
  "static/js/enable-enhancements.js",
  "static/js/card-signatures.js",
]);

const VISUAL_EXTENSIONS = new Set([".html", ".css", ".js", ".svg"]);
const SURFACE_CONVERGENCE_PATH = "static/js/surface-convergence.js";

function unique(values) {
  return [...new Set(values)];
}

function routeSlug(route) {
  if (route === "/") return "home";
  if (route === "/404.html") return "not-found";
  return route.replace(/^\//, "").replace(/\/$/, "").replaceAll("/", "-");
}

function routeKind(route) {
  if (route === "/") return "homepage";
  if (route === "/404.html") return "error";
  if (route === "/work/") return "work";
  if (route === "/writing/") return "writing";
  if (route.startsWith("/writing/")) return "article";
  if (route === "/lab/") return "lab";
  if (route.startsWith("/lab/")) return "lab-tool";
  if (route === "/systems/") return "systems";
  if (route.startsWith("/systems/")) return "systems-detail";
  if (route === "/about/") return "about";
  return "standard";
}

function routeProfile(route) {
  if (route === "/lab/bearing/") return "bearing";
  if (route === "/lab/speculum/") return "speculum";
  if (route === "/lab/system-symphony/replay/") return "recorded-replay";
  if (route.startsWith("/lab/system-symphony/")) return "system-symphony";
  if (route === "/404.html") return "error";
  return "standard-shell";
}

function activeSection(route) {
  if (route === "/") return "home";
  const first = route.split("/").filter(Boolean)[0];
  return first || "home";
}

export function parseSitemapRoutes(xmlText) {
  const routes = [];
  for (const match of xmlText.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(match[1].trim());
    if (url.origin !== "https://atlas-systems.uk") {
      throw new Error(`Unexpected sitemap origin: ${url.origin}`);
    }
    routes.push(url.pathname);
  }
  return unique(routes);
}

export function allEvidenceRoutes(xmlText) {
  return unique([...parseSitemapRoutes(xmlText), ...NON_INDEXED_ROUTES]);
}

function representativePaths(routes) {
  const firstArticle = routes.find((route) => route.startsWith("/writing/") && route !== "/writing/");
  return new Set([
    "/",
    "/work/",
    "/writing/",
    firstArticle,
    "/lab/",
    "/lab/system-map/",
    "/lab/system-symphony/",
    "/lab/bearing/",
    "/lab/speculum/",
    "/systems/",
    "/systems/observability/",
    "/about/",
    "/404.html",
  ].filter(Boolean));
}

export function routeDescriptor(route, { representative = false, changed = false } = {}) {
  const profile = routeProfile(route);
  const kind = routeKind(route);
  const expanded = representative || changed;
  const viewportNames = expanded
    ? STANDARD_VIEWPORTS.map(({ name }) => name)
    : [...SEMANTIC_VIEWPORT_NAMES];
  return Object.freeze({
    name: routeSlug(route),
    path: route,
    kind,
    profile,
    activeSection: activeSection(route),
    requiresStandardShell:
      profile !== "recorded-replay"
      && (kind === "lab"
      || kind === "lab-tool"
      || profile === "standard-shell"
      || profile === "system-symphony"
      || profile === "error"),
    representative,
    changed,
    viewportNames,
    screenshotViewportNames: expanded ? viewportNames : [],
  });
}

export function buildEvidencePlan({ sitemapXml, changedRoutes = [] }) {
  const routes = allEvidenceRoutes(sitemapXml);
  const known = new Set(routes);
  for (const route of changedRoutes) {
    if (!known.has(route)) throw new Error(`Changed route is not in the evidence inventory: ${route}`);
  }
  const representatives = representativePaths(routes);
  const changed = new Set(changedRoutes);
  const descriptors = routes.map((route) => routeDescriptor(route, {
    representative: representatives.has(route),
    changed: changed.has(route),
  }));
  return Object.freeze({
    schema_version: PLAN_SCHEMA_VERSION,
    sitemap_route_count: parseSitemapRoutes(sitemapXml).length,
    route_count: descriptors.length,
    required_viewports: STANDARD_VIEWPORTS.filter(({ authority }) => authority === "required").map(({ width }) => width),
    reporting_viewports: STANDARD_VIEWPORTS.filter(({ authority }) => authority === "reporting-only").map(({ width }) => width),
    changed_routes: [...changed],
    routes: descriptors,
  });
}

function routeFromIndexPath(filePath) {
  if (filePath === "index.html") return "/";
  if (filePath === "404.html") return "/404.html";
  if (!filePath.endsWith("/index.html")) return null;
  return `/${filePath.slice(0, -"index.html".length)}`;
}

function routePrefixFromPath(filePath) {
  const parts = filePath.split("/");
  if (filePath.startsWith("lab/system-symphony/replay/")) return "/lab/system-symphony/replay/";
  if (parts[0] === "lab" && parts.length >= 2) return `/lab/${parts[1]}/`;
  if (parts[0] === "systems" && parts.length >= 2 && parts[1] !== "index.html") return `/systems/${parts[1]}/`;
  if (parts[0] === "writing" && parts.length >= 2 && parts[1] !== "index.html") return `/writing/${parts[1]}/`;
  if (parts[0] === "work") return "/work/";
  if (parts[0] === "about") return "/about/";
  return null;
}

function routeFromScopedStaticAsset(filePath, routeSet) {
  const match = filePath.match(/^static\/(?:css|js)\/(systems|lab|writing)-(.+)\.(?:css|js|svg)$/);
  if (!match) return null;
  const route = `/${match[1]}/${match[2]}/`;
  return routeSet.has(route) ? route : null;
}

export function surfaceConvergenceRouteHints(diffText, routes) {
  const routeSet = new Set(routes);
  const changedLines = diffText
    .split(/\r?\n/)
    .filter((line) => (line.startsWith("+") || line.startsWith("-"))
      && !line.startsWith("+++")
      && !line.startsWith("---"));
  if (!changedLines.length) return [];

  const hints = new Set();
  for (const line of changedLines) {
    const match = line.match(/^[+-]\s*"(\/[^\"]+)":\s*Object\.freeze\(/);
    if (!match || !routeSet.has(match[1])) return [];
    hints.add(match[1]);
  }
  return [...hints];
}

function visualPath(filePath) {
  if (GLOBAL_VISUAL_PATHS.includes(filePath)) return true;
  if (filePath.startsWith("static/vendor/atlas-interface/")) return true;
  if (filePath.startsWith("lab/shared/")) return true;
  if (filePath.startsWith("static/css/") || filePath.startsWith("static/js/")) {
    return VISUAL_EXTENSIONS.has(path.extname(filePath));
  }
  return VISUAL_EXTENSIONS.has(path.extname(filePath));
}

const PRESENTATION_JS = /<\s*\/?[A-Za-z]|className\b|classList\b|\.style\b|cssText\b|innerHTML\b|outerHTML\b|insertAdjacentHTML\b|createElement\s*\(|insertAdjacentElement\b|setAttribute\s*\(\s*["'](?:class|style|hidden)["']/;

function normalizeNewlines(value) {
  return value.replace(/\r\n/g, "\n");
}

function isIdentChar(char) {
  return typeof char === "string" && /[A-Za-z0-9]/.test(char);
}

function tagEnd(source, from) {
  const end = source.indexOf(">", from);
  return end === -1 ? -1 : end + 1;
}

function findEmbeddedTag(source, lower, name, from) {
  const openNeedle = `<${name}`;
  const closeNeedle = `</${name}`;
  let search = from;
  while (search < source.length) {
    const start = lower.indexOf(openNeedle, search);
    if (start === -1) return null;
    const afterOpen = start + openNeedle.length;
    if (isIdentChar(lower[afterOpen])) {
      search = afterOpen;
      continue;
    }
    const openEnd = tagEnd(source, afterOpen);
    if (openEnd === -1) return null;
    let closeSearch = openEnd;
    while (closeSearch < source.length) {
      const closeAt = lower.indexOf(closeNeedle, closeSearch);
      if (closeAt === -1) return null;
      const afterClose = closeAt + closeNeedle.length;
      if (isIdentChar(lower[afterClose])) {
        closeSearch = afterClose;
        continue;
      }
      const closeEnd = tagEnd(source, afterClose);
      if (closeEnd === -1) return null;
      return { start, end: closeEnd };
    }
    return null;
  }
  return null;
}

function earlierTag(left, right) {
  if (!left) return right;
  if (!right) return left;
  return left.start <= right.start ? left : right;
}

function embeddedParts(source) {
  const parts = [];
  const lower = source.toLowerCase();
  let cursor = 0;
  while (cursor < source.length) {
    const block = earlierTag(
      findEmbeddedTag(source, lower, "script", cursor),
      findEmbeddedTag(source, lower, "style", cursor),
    );
    if (!block) break;
    parts.push({ kind: "html", text: source.slice(cursor, block.start) });
    parts.push({ kind: "embedded", text: source.slice(block.start, block.end) });
    cursor = block.end;
  }
  parts.push({ kind: "html", text: source.slice(cursor) });
  return parts;
}

function markupSkeleton(source) {
  const withoutText = source.replace(/>([^<]*)</g, "><");
  return withoutText.replace(
    /(\s(?:alt|title|aria-label|aria-description|placeholder|content)\s*=\s*)(?:"[^"]*"|'[^']*')/gi,
    '$1""',
  );
}

export function htmlChangeIsCopyOnly(before, after) {
  if (typeof before !== "string" || typeof after !== "string") return false;
  const left = embeddedParts(normalizeNewlines(before));
  const right = embeddedParts(normalizeNewlines(after));
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index].kind !== right[index].kind) return false;
    if (left[index].kind === "embedded") {
      if (left[index].text !== right[index].text) return false;
      continue;
    }
    if (markupSkeleton(left[index].text) !== markupSkeleton(right[index].text)) return false;
  }
  return true;
}

function changedDiffLines(diffText) {
  return diffText.split(/\r?\n/)
    .filter((line) => (line.startsWith("+") || line.startsWith("-"))
      && !line.startsWith("+++")
      && !line.startsWith("---"))
    .map((line) => line.slice(1));
}

function naiveUnifiedDiff(before, after) {
  const beforeLines = before.split(/\n/);
  const afterLines = after.split(/\n/);
  const afterSet = new Set(afterLines);
  const beforeSet = new Set(beforeLines);
  const lines = [];
  for (const line of beforeLines) {
    if (!afterSet.has(line)) lines.push(`-${line}`);
  }
  for (const line of afterLines) {
    if (!beforeSet.has(line)) lines.push(`+${line}`);
  }
  return lines.join("\n");
}

export function javascriptDiffChangesPresentation(diffText) {
  if (typeof diffText !== "string") return true;
  return changedDiffLines(diffText).some((line) => PRESENTATION_JS.test(line));
}

function javascriptChangeDiff(state) {
  if (!state) return null;
  if (typeof state.diff === "string") return state.diff;
  if (typeof state.before === "string" && typeof state.after === "string") {
    return naiveUnifiedDiff(normalizeNewlines(state.before), normalizeNewlines(state.after));
  }
  return null;
}

function sharedPresentationPath(filePath) {
  return filePath.startsWith("static/vendor/atlas-interface/")
    || filePath.startsWith("lab/shared/")
    || filePath.startsWith("static/js/")
    || filePath.startsWith("static/css/");
}

// The preview label stays an opt-in for a larger UI change. Copy-only HTML,
// documentation, and JavaScript that does not change markup, classes, or
// inline style do not require it. Missing file text fails closed.
function presentationChangeRequiresApproval(filePath, state) {
  if (!visualPath(filePath)) return false;
  if (sharedPresentationPath(filePath)) return true;
  const extension = path.extname(filePath);
  if (extension === ".css" || extension === ".svg") return true;
  if (extension === ".html") {
    if (!state || typeof state.before !== "string" || typeof state.after !== "string") return true;
    return !htmlChangeIsCopyOnly(state.before, state.after);
  }
  if (extension === ".js") {
    const diff = javascriptChangeDiff(state);
    if (diff == null) return true;
    return javascriptDiffChangesPresentation(diff);
  }
  return true;
}

export function classifyChangedFiles({ changedFiles, routes, changedRouteHints = {}, fileStates = {} }) {
  const allRoutes = unique(routes);
  const routeSet = new Set(allRoutes);
  const changedRoutes = new Set();
  let globalVisualChange = false;
  let visualChange = false;
  let evidenceContractChange = false;
  let approvalRequired = false;

  for (const filePath of changedFiles.map((value) => value.trim()).filter(Boolean)) {
    if (presentationChangeRequiresApproval(filePath, fileStates[filePath])) {
      approvalRequired = true;
    }
    if (EVIDENCE_CONTRACT_PATHS.includes(filePath) || filePath.startsWith("scripts/interface-evidence/")) {
      evidenceContractChange = true;
    }
    if (!visualPath(filePath)) continue;
    visualChange = true;

    if (GLOBAL_VISUAL_PATHS.includes(filePath) || filePath.startsWith("static/vendor/atlas-interface/")) {
      globalVisualChange = true;
      continue;
    }
    if (filePath.startsWith("lab/shared/")) {
      for (const route of allRoutes.filter((candidate) => candidate === "/lab/" || candidate.startsWith("/lab/"))) {
        changedRoutes.add(route);
      }
      continue;
    }
    if (filePath.startsWith("static/css/article-") || filePath.startsWith("static/css/editorial-")) {
      for (const route of allRoutes.filter((candidate) => candidate.startsWith("/writing/"))) changedRoutes.add(route);
      continue;
    }
    if (filePath.includes("card-signatures")) {
      for (const route of allRoutes.filter((candidate) => candidate === "/lab/" || candidate === "/systems/")) changedRoutes.add(route);
      continue;
    }
    if (filePath === SURFACE_CONVERGENCE_PATH) {
      const hints = changedRouteHints[filePath] || [];
      if (hints.length && hints.every((route) => routeSet.has(route))) {
        for (const route of hints) changedRoutes.add(route);
      } else {
        globalVisualChange = true;
      }
      continue;
    }

    const scopedStaticRoute = routeFromScopedStaticAsset(filePath, routeSet);
    if (scopedStaticRoute) {
      changedRoutes.add(scopedStaticRoute);
      continue;
    }

    const exact = routeFromIndexPath(filePath);
    if (exact && routeSet.has(exact)) {
      changedRoutes.add(exact);
      continue;
    }
    const prefix = routePrefixFromPath(filePath);
    if (prefix && routeSet.has(prefix)) {
      changedRoutes.add(prefix);
      continue;
    }
    if (filePath.startsWith("lab/") && prefix) {
      // Reachable Lab surfaces can exist outside the current evidence inventory
      // (for example /lab/xray/). Bind those files to the Lab directory instead
      // of treating them as a global visual change across the public estate.
      changedRoutes.add("/lab/");
      continue;
    }

    globalVisualChange = true;
  }

  if (globalVisualChange) {
    for (const route of allRoutes) changedRoutes.add(route);
  }

  return Object.freeze({
    visual_change: visualChange,
    evidence_contract_change: evidenceContractChange,
    evidence_required: visualChange || evidenceContractChange,
    approval_required: approvalRequired,
    changed_routes: [...changedRoutes],
  });
}
