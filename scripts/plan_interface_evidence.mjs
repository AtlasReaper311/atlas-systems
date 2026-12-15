import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import {
  allEvidenceRoutes,
  buildEvidencePlan,
  classifyChangedFiles,
  surfaceConvergenceRouteHints,
} from "./interface-evidence/contract.mjs";

function option(name, fallback = null) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} requires a value`);
  return value;
}

function deriveChangedRouteHints(changedFiles, routes) {
  const filePath = "static/js/surface-convergence.js";
  if (!changedFiles.includes(filePath)) return {};

  const baseSha = process.env.BASE_SHA;
  const headSha = process.env.HEAD_SHA;
  if (!baseSha || !headSha) return {};

  try {
    const diffText = execFileSync(
      "git",
      ["diff", "--unified=0", baseSha, headSha, "--", filePath],
      { encoding: "utf8" },
    );
    const routesForFile = surfaceConvergenceRouteHints(diffText, routes);
    return routesForFile.length ? { [filePath]: routesForFile } : {};
  } catch (error) {
    console.warn(`Unable to derive route hints for ${filePath}; falling back to estate-wide evidence: ${error.message}`);
    return {};
  }
}

const sitemapPath = option("--sitemap", "sitemap.xml");
const changedFilesPath = option("--changed-files");
const outputPath = option("--output", "interface-evidence-plan.json");
const githubOutputPath = option("--github-output");

function gitShow(sha, filePath) {
  try {
    return execFileSync("git", ["show", `${sha}:${filePath}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return null;
  }
}

function gitDiff(baseSha, headSha, filePath) {
  return execFileSync(
    "git",
    ["diff", "--unified=0", baseSha, headSha, "--", filePath],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
}

function readFileState(filePath) {
  const extension = path.extname(filePath);
  if (extension !== ".html" && extension !== ".js") return null;
  const baseSha = process.env.BASE_SHA;
  const headSha = process.env.HEAD_SHA;
  if (!baseSha || !headSha) return null;
  return {
    before: gitShow(baseSha, filePath),
    after: gitShow(headSha, filePath),
    diff: gitDiff(baseSha, headSha, filePath),
  };
}

const sitemapXml = fs.readFileSync(sitemapPath, "utf8");
const routes = allEvidenceRoutes(sitemapXml);
const changedFiles = changedFilesPath
  ? fs.readFileSync(changedFilesPath, "utf8").split(/\r?\n/).filter(Boolean)
  : [];
const changedRouteHints = deriveChangedRouteHints(changedFiles, routes);
const fileStates = {};
for (const filePath of changedFiles) {
  const state = readFileState(filePath);
  if (state) fileStates[filePath] = state;
}
const classification = classifyChangedFiles({
  changedFiles,
  routes,
  changedRouteHints,
  fileStates,
});
const plan = buildEvidencePlan({ sitemapXml, changedRoutes: classification.changed_routes });
const payload = {
  ...plan,
  changed_files: changedFiles,
  changed_route_hints: changedRouteHints,
  classification,
};

fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`);
console.log(`Wrote ${outputPath}: ${plan.route_count} routes, ${classification.changed_routes.length} changed route(s)`);

if (githubOutputPath) {
  const lines = [
    `evidence_required=${classification.evidence_required}`,
    `approval_required=${classification.approval_required}`,
    `visual_change=${classification.visual_change}`,
    `evidence_contract_change=${classification.evidence_contract_change}`,
    `changed_routes_json=${JSON.stringify(classification.changed_routes)}`,
    `route_count=${plan.route_count}`,
  ];
  fs.appendFileSync(githubOutputPath, `${lines.join("\n")}\n`);
}
