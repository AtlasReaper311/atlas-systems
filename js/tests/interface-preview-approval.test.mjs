import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(".github/workflows/interface-preview.yml", "utf8");

test("interface validation remains automatic while Pages publication is opt-in", () => {
  assert.match(workflow, /types:\s*\[opened, synchronize, reopened, labeled, unlabeled\]/);
  assert.match(workflow, /validate:\s*[\s\S]*if: github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.match(
    workflow,
    /deploy-preview:\s*[\s\S]*contains\(github\.event\.pull_request\.labels\.\*\.name, 'interface-preview-approved'\)/,
  );
  assert.match(workflow, /test "\$\{SOURCE_BRANCH\}" != "main"/);
  assert.match(workflow, /test "\$\{PAGES_BRANCH\}" != "production"/);
});

test("preview evidence requires validation, approval, and the guarded deployment", () => {
  const deployBlock = workflow.match(/\n  deploy-preview:\n([\s\S]*?)\n  capture-evidence:/)?.[1];
  const approvalBlock = workflow.match(/\n  approval-gate:\n([\s\S]*?)\n  deploy-preview:/)?.[1];
  const plan = readFileSync("scripts/plan_interface_evidence.mjs", "utf8");
  assert.ok(deployBlock, "deploy-preview job block");
  assert.ok(approvalBlock, "approval-gate job block");
  assert.doesNotMatch(deployBlock, /if:\s*always\(\)/);
  assert.match(approvalBlock, /if \[ "\$\{APPROVAL_REQUIRED\}" = "true" \] && \[ "\$\{APPROVED\}" != "true" \]/);
  assert.match(approvalBlock, /A larger UI change needs the interface-preview-approved label/);
  assert.match(approvalBlock, /Copy and docs changes do not need the label/);
  assert.doesNotMatch(approvalBlock, /if \[ "\$\{EVIDENCE_REQUIRED\}" = "true" \]/);
  assert.match(workflow, /approval_required: \$\{\{ steps\.plan\.outputs\.approval_required \}\}/);
  assert.match(plan, /approval_required=\$\{classification\.approval_required\}/);
  assert.match(plan, /fileStates/);
  assert.match(workflow, /deploy-preview:\s*[\s\S]*needs:\s*\[validate, approval-gate\]/);
  assert.match(workflow, /capture-evidence:\s*[\s\S]*needs:\s*\[validate, deploy-preview\]/);
});
