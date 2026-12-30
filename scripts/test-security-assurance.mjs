import { generateKeyPairSync, sign } from "node:crypto";
import { canonical, resolveSurface, skillRoots } from "../boilerplate/skills/security-gate/scripts/security-lib.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { inspectStatic, inspectExternal, reviewExternal, includeExternal, snapshot, acceptFindings, auditStats, createPlan, coverageSummary, diagnose, preflight, digest, evaluate, installed, json, readFile, reuseResult, safePath, seal, validatePlan } from "../boilerplate/skills/security-gate/scripts/security-lib.mjs";
import { installProvider } from "../boilerplate/skills/security-gate/scripts/install.mjs";
import { resourceClock, verifiedWait } from "../boilerplate/skills/security-gate/scripts/resource-control.mjs";
import { startAudit, readiness, staticMetadata } from "../boilerplate/skills/security-gate/scripts/audit-run.mjs";
import { checkCloudflare, importCloudflare, importOsv, noDependencies, normalizeOsv, runOsv } from "../boilerplate/skills/security-gate/scripts/providers.mjs";
import { dryRun, apply } from "../upgrades/security-assurance/handler.mjs";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "security-assurance-"));
let count = 0;
function put(root, name, value) { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof value === "string" || Buffer.isBuffer(value) ? value : `${JSON.stringify(value)}\n`); return file; }
function fixture(osvBinary = () => "fixture binary\n") {
  const base = fs.mkdtempSync(path.join(temp, "case-"));
  let target = path.join(base, "project"); let outputRoot = path.join(base, "private");
  fs.mkdirSync(target); fs.mkdirSync(outputRoot, { mode: 0o700 });
  target = fs.realpathSync(target); outputRoot = fs.realpathSync(outputRoot);
  put(target, "docs/SECURITY_ASSURANCE.json", { ...json(path.join(kit, "boilerplate/docs/SECURITY_ASSURANCE.json")), owner: "Fixture Owner" });
  put(target, "src/api.js", "export const get = (user, record) => user.id === record.owner ? record : null;\n");
  const bytes = new Map();
  const entry = (name, content) => { const data = Buffer.from(content); bytes.set(name, data); return { path: name, url: `https://raw.githubusercontent.com/fixture/${name}`, sha256: digest(data), size: data.length }; };
  const validator = "const fs=require('node:fs'); const d=JSON.parse(fs.readFileSync(process.argv[2])); process.exit(Array.isArray(d)?0:1);\n";
  const cloudflare = { schemaVersion: 1, provider: "cloudflare", version: "fixture", files: [entry("SKILL.md", "fixture skill\n"), entry("validate-findings.cjs", validator), entry("validate-coverage-ledger.cjs", validator)] };
  const osv = { schemaVersion: 1, provider: "osv", version: "fixture", assets: [{ ...entry(process.platform === "win32" ? "osv-scanner.exe" : "osv-scanner", osvBinary(target)), platform: process.platform, arch: process.arch }], provenance: [entry("provenance.json", "{}\n")] };
  for (const surface of [".agents", ".claude"]) {
    put(target, `${surface}/skills/cloudflare-audit-adapter/provider-lock.json`, cloudflare);
    put(target, `${surface}/skills/osv-dependency-adapter/provider-lock.json`, osv);
  }
  const make = (extra = {}) => createPlan({ target, surface: "codex", trigger: "release", outputRoot, network: "online", estimate: { profile: "standard", seconds: 600, agentInvocations: 8, additionalCostYen: 0, approvedAdditionalCostYen: 0 }, capabilities: { independentAgents: true, skillRecognized: true }, ...extra });
  return { target, outputRoot, make, bytes, fetch: async (value) => bytes.get(value.path), cloudflare, osv };
}
async function test(label, fn, osvBinary) { const f = fixture(osvBinary); await fn(f); count += 1; console.log(`[OK] ${label}`); }
// Preserve the v0.20 import fixtures verbatim. Older plans lack the run contract.
async function legacyImportTest(label, fn) {
  await test("v0.20: " + label, f => {
    const current = f.make;
    f.make = options => {
      const { auditRunVersion, ...legacy } = current(options);
      return seal(legacy);
    };
    return fn(f);
  });
}
function rawOsv(target, advisories = []) { return { results: [{ source: { path: path.join(target, "package-lock.json"), type: "lockfile" }, packages: [{ package: { name: "fixture-dependency", version: "1.0.0", ecosystem: "npm" }, vulnerabilities: advisories }] }] }; }
function attempts(count) { return Array.from({ length: count }, () => ({ outcome: "success", retry: false })); }
function cfReport(f, plan, findings = [], ledger = [{ status: "covered", coverage_id: "fixture-unit" }]) {
  const dir = fs.mkdtempSync(path.join(f.outputRoot, "audit-"));
  put(dir, "run-metadata.json", { run_status: "complete", completed_at: new Date().toISOString(), source_ref: plan.sourceFingerprint, target: plan.target, profile: "standard", scope_paths: plan.scopes, execution_policy: "sandboxed-source-and-local-only", target_execution_performed: false, budget: 32, agent_invocations: 8, duration_seconds: 2, audit_plan_digest: plan.integrity, additional_cost_yen: 0, attempts: attempts(8) });
  put(dir, "coverage-ledger.json", ledger); put(dir, "findings.json", findings);
  for (const file of ["architecture.md", "REPORT.md", "FINDINGS-DETAIL.md", "NEEDS-VALIDATION.md"]) put(dir, file, "Fixture only; no real audit performed.\n");
  return dir;
}
function evidenceResult(f, plan, provider, findings = []) {
  const ledger = [{ status: "covered", coverage_id: "fixture" }];
  const extra = provider === "cloudflare" ? { coverage: coverageSummary(ledger) } : {};
  const file = provider === "cloudflare" ? put(fs.mkdtempSync(path.join(f.outputRoot, "run-")), "coverage-ledger.json", ledger) : put(f.outputRoot, `evidence-${provider}-${Date.now()}-${Math.random()}.json`, "{}\n");
  const evidence = [{ path: file, digest: digest(readFile(file)) }];
  if (provider === "cloudflare" && plan.auditRunVersion) {
    const proof = seal({ kind: "audit-run-v1", status: "complete" });
    extra.runDigest = proof.integrity;
    const runFile = put(path.dirname(file), "audit-run.json", proof);
    evidence.push({ path: runFile, digest: digest(readFile(runFile)) });
  }
  return seal({ ...extra, schemaVersion: 1, kind: "security-result", provider, planDigest: plan.integrity, sourceFingerprint: plan.sourceFingerprint, completedAt: new Date().toISOString(), databaseAt: new Date().toISOString(), state: "complete", findings, coverageGaps: [], evidence });
}
function fixtureGit(target, ...args) {
  const r = spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: target, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}
async function setupRun(f) {
  put(f.target, "docs/SECURITY_ASSURANCE.json", { ...f.make().policy, maxSeconds: 60 });
  fixtureGit(f.target, "init", "-q");
  fixtureGit(f.target, "add", ".");
  fixtureGit(f.target, "commit", "-qm", "fixture");
  const estimate = { profile: "standard", seconds: 50, agentInvocations: 8, additionalCostYen: 0, approvedAdditionalCostYen: 0 };
  const plan = seal({ ...f.make({ estimate }), createdAt: new Date(Date.now() - 120000).toISOString() });
  await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
  return plan;
}
function authorization(plan, request) {
  return { planDigest: plan.integrity, requestDigest: request.integrity, mode: "static",
    qualification: { executorId: "parent", permissionRef: "synthetic-only", method: "synthetic-v1", surface: plan.surface,
      recognition: { status: "passed", ref: "tool" }, independence: { status: "passed", ref: "sessions" },
      parentMeasurement: { status: "passed", ref: "clock" }, originalPreservation: { status: "passed", ref: "archive" } },
    costConfirmation: { role: "executor", checkedBy: "operator", ref: "controls", planDigest: plan.integrity,
      surface: plan.surface, checkedAt: plan.createdAt, expiresAt: new Date(Date.now() + 60000).toISOString(),
      limitYen: 0, contractCovered: true, meteredBlocked: true, autoPurchaseBlocked: true },
    coordinatorId: "parent", approvalRef: "owner-record", independenceRef: "sessions", recognitionRef: "tool" };
}
const retryDecision = failedId => ({ failedId, parentHealthy: true, terminated: true, noDuplicate: true,
  approved: true, reference: "prior authorization", decidedBy: "controller", reason: "verified child did not start",
  approvedAt: new Date(Date.now() - 60000).toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString() });
const launch = id => ({ event: "send", id, role: "review", retry: false, reserveYen: 0, reserveSeconds: 2 });
const end = id => ({ event: "end", id, agentId: "agent-" + id, outcome: "success", costYen: 0 });
function runFixture(f, plan, request = preflight(plan), findings = []) {
  const session = startAudit(plan, plan.integrity, plan.sourceIdentity.commit, request, authorization(plan, request));
  const root = cfReport({ ...f, outputRoot: plan.outputRoot }, plan, findings);
  for (const event of [launch("one"), launch("two"), end("two"), end("one")]) session.event(event);
  const run = session.finish(root);
  assert.equal(run.status, "complete", run.stopReason);
  const metadata = { ...json(path.join(root, "run-metadata.json")), agent_invocations: 2, attempts: attempts(2),
    audit_ticket_digest: session.ticket.integrity, source_identity_digest: session.local.integrity,
    completed_at: run.completedAt, duration_seconds: Math.ceil(run.elapsedMs / 1000) };
  put(root, "source-identity.json", session.local);
  put(root, "audit-ticket.json", session.ticket);
  put(root, "audit-run.json", run);
  put(root, "run-metadata.json", metadata);
  return { root, metadata, ticket: session.ticket, run };
}
const gateCli = path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs");
try {
  await test("scope checks precede enumeration and reads at plan and revalidation", f => {
    const file = put(f.target, "src/nested/item", "fixture");
    const full = snapshot(f.target, ["."]);
    const entries = full.entries.filter(e => e.path === "src/nested/item");
    assert.deepEqual(entries, [{ path: "src/nested/item", mode: fs.statSync(file).mode & 0o777, hash: digest("fixture") }]);
    for (const scopes of [["."], ["src/nested"], ["src/nested/item"]]) {
      const expected = scopes[0] === "." ? full.entries : entries;
      for (const surface of ["codex", "claude", "both", "rovo"]) {
        const make = () => f.make({ surface, scopes });
        const plan = make();
        assert.deepEqual(plan.sourceEntries, expected);
        assert.equal(validatePlan(plan).sourceFingerprint, digest(expected));
        const { lstatSync, openSync, readdirSync } = fs;
        const parent = path.join(f.target, "src");
        const accesses = [];
        try {
          for (const method of ["openSync", "readdirSync"]) {
            const original = fs[method];
            fs[method] = (name, ...args) => {
              if (name === parent || name.startsWith(parent + path.sep)) accesses.push(method);
              return original(name, ...args);
            };
          }
          for (const unknown of [false, true]) {
            fs.lstatSync = (name, ...args) => {
              if (name !== parent) return lstatSync(name, ...args);
              if (unknown) throw new Error("private fixture path");
              return { isSymbolicLink: () => true };
            };
            for (const run of [make, () => validatePlan(plan, plan.integrity)]) {
              assert.throws(run, e => (unknown ? /Cannot verify source scope/u : /symlink/iu).test(e.message) &&
                !e.message.includes("private fixture path") && !e.message.includes(parent));
              assert.deepEqual(accesses, []);
            }
          }
        } finally { Object.assign(fs, { lstatSync, openSync, readdirSync }); }
      }
    }
  });
  async function externalFixture(f, requiredCoverageIds, outOfScopeIds, before) {
    const policy = "docs/SECURITY_ASSURANCE.json";
    put(f.target, policy, { ...f.make().policy, requiredCoverageIds, outOfScopeIds });
    put(f.target, "package-lock.json", "{}\n");
    fixtureGit(f.target, "init", "-q");
    fixtureGit(f.target, "add", ".");
    fixtureGit(f.target, "commit", "-qm", "baseline");
    const local = (name, value) => put(f.outputRoot, name, value);
    const proof = name => ({ path: name, sha256: digest(readFile(local(name, "synthetic " + name))) });
    const original = proof("original");
    const base = f.make({ estimate: null });
    const inventory = snapshot(f.target, ["."]).entries;
    const extras = Array.from({ length: 43 }, (_, i) => ({ path: "out/" + i, hash: digest(String(i)),
      generated: true, distributed: false, basis: "package list" }));
    const findings = [1, 2, 3].map(n => ({ id: "issue-" + n, relation: "new", severity: "critical",
      resolved: true, needsValidation: false, disposition: "fixed", verification: "verified",
      verificationEvidence: proof("check-" + n) }));
    const refs = Object.fromEntries(["execution", "ledger", "inventory", "provenance", "formatCheck", "coverageCheck"]
      .map(key => [key, proof(key)]));
    const assurance = { ...refs, independent: true, authentic: true, profile: "standard", phasesCompleted: 6,
      staticOnly: true, formatPassed: true, coveragePassed: true, validatorsPassed: 2, seconds: 858, agentInvocations: 21, additionalCostYen: 0,
      coverage: [{ coverage_id: "boundary", status: "covered" }], gaps: [], findingIds: findings.map(row => row.id) };
    const review = { reportDigest: original.sha256, owner: base.policy.owner, ownerConfirmation: "delivery",
      auditor: "independent team", independence: "reviewed", channel: "owner archive", toolVersion: "fixture 1",
      method: "static", scope: "all", exclusions: "none", scopeReview: "inventory", fullCoverage: true,
      completedAt: new Date(Date.now() - 60000).toISOString(), completed: true, commit: base.sourceIdentity.commit,
      files: [...inventory, ...extras], findingReview: "checked", unverified: [], findings };
    const confirmation = proof("confirmation");
    const prepare = (plan, changes = {}, quality = {}, override = {}) => {
      const record = { ...review, ...changes };
      const a = { ...assurance, ...quality };
      for (const [key, rows] of [["ledger", a.coverage], ["inventory", record.files]]) {
        refs[key] = a[key] = { path: key, sha256: digest(readFile(local(key, rows))) };
      }
      const index = { ...Object.fromEntries(Object.entries(refs).map(([key, ref]) => [key, ref.sha256])),
        reportDigest: record.reportDigest, completedAt: record.completedAt, commit: record.commit, toolVersion: record.toolVersion,
        profile: "standard", phasesCompleted: 6, staticOnly: true, seconds: a.seconds, agentInvocations: 21,
        additionalCostYen: 0, formatPassed: true, coveragePassed: true,
        filesDigest: digest(record.files), coverageDigest: digest(a.coverage), findingsDigest: digest(a.findingIds) };
      record.assurance = { ...a, validation: { path: "index", sha256: digest(readFile(local("index", index))) } };
      local("review", record);
      const report = path.join(f.outputRoot, "original");
      const preview = reviewExternal(plan, report, record);
      const item = reviewExternal(plan, report, record, preview.binding);
      local("receipt", item);
      if (!before) local("decision", { decision: "accept_code_audit", owner: plan.policy.owner, reason: "checked scope and origin",
        confirmation, decidedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString(),
        report: "original", receipt: "receipt", review: "review", receiptDigest: item.integrity, ...override });
      return item;
    };
    await installProvider(base, "osv", base.integrity, f.fetch);
    const dir = fs.mkdtempSync(path.join(f.outputRoot, "osv-"));
    put(dir, "osv.json", rawOsv(f.target));
    put(dir, "osv-context.json", { planDigest: base.integrity, network: base.network, databaseAt: new Date().toISOString(),
      exitCode: 0, inputs: base.inputs, toolVersion: f.osv.version, toolDigest: f.osv.assets[0].sha256 });
    const osv = importOsv(base, dir, base.integrity);
    const runs = { externalAudit: "decision", osv };
    return { base, runs, findings, prepare, confirmation, osv, local, proof, review, inventory, extras, refs };
  }
  for (const before of [true, false]) for (const [count, legacy, multi] of [[0], [1], [2], [2, true], [2, false, true]])
  await test(`external coverage: before=${before}, exclusions=${count}, legacy=${!!legacy}, multi=${!!multi}`, async f => {
    const requiredCoverageIds = Array.from({ length: 12 }, (_, i) => "unit-" + i);
    const outOfScopeIds = ["deployed", "isolated"];
    const { base, runs, findings, prepare, confirmation, osv, local, proof } =
      await externalFixture(f, requiredCoverageIds, outOfScopeIds, before);
    const pair = findings.slice(0, 2).map(f => f.id);
    const coverage = requiredCoverageIds.map(coverage_id => ({ coverage_id, status: "covered" }));
    const ids = outOfScopeIds.slice(0, count);
    coverage.push(...ids.map(coverage_id => ({ coverage_id, status: "out_of_scope" })));
    if (multi) coverage[0] = { coverage_id: "unit-0", status: "candidate", findingId: pair[0] };
    const pending = findings.slice(0, multi ? 2 : 1).map(({ id, relation, severity }) =>
      ({ id, relation, severity, resolved: false, needsValidation: true }));
    const item = prepare(base, { exclusions: ids.join(",") || "none",
      findings: before ? [...pending, ...findings.slice(pending.length)] : findings }, { coverage });
    assert.equal(item.material, "accepted");
    const originalLedger = readFile(path.join(f.outputRoot, "ledger"));
    const binding = { planDigest: base.integrity, receiptDigest: item.integrity };
    const choices = ids.map(coverageId => ({ ...binding, kind: "external_coverage", coverageId,
      disposition: "outside_plan", boundaryPending: false, owner: base.policy.owner, reason: "private scope reason",
      confirmation, followUp: "private observation task", decidedAt: item.reviewedAt,
      expiresAt: new Date(Date.now() + 3600000).toISOString() }));
    if (before) local("candidate", { report: "original", review: "review", receipt: "receipt",
      runtime: { receiptDigest: item.integrity, items: pending.map(({ id }) => ({ id, isolatedRequired: true,
        impactKnown: true, impact: "fixture", basis: "observation", evidence: proof("runtime-" + id) })) } });
    const run = rows => before ? inspectExternal(base, "candidate", { osv, decisions: rows }, [])
      : evaluate(base, runs, new Date(), rows);
    const passes = r => before ? r.runtimeOnly : r.state === "READY";
    const records = choices.slice();
    if (multi) {
      const link = { ...binding, kind: "external_links", coverageId: "unit-0", findingIds: pair, evidence: proof("links") };
      records.push(link);
      for (const change of [{ findingIds: [] }, { findingIds: [pair[1]] }, { evidence: null },
        { findingIds: [...pair, "unknown"] }, { findingIds: [...pair, pair[0]] }, { receiptDigest: "wrong" },
        { coverageId: "unit-1" }]) assert(!passes(run([...choices, { ...link, ...change }])));
      assert(!passes(run([...records, link])));
      if (before) {
        assert(!passes(run(choices)));
        assert.deepEqual(run(records).candidate.pendingCoverageFindingIds, pair);
      }
    }
    const fallback = run(legacy ? choices.map(c => ({ ...c, kind: "coverage", resultDigest: item.integrity })) : []);
    assert.equal(passes(fallback), !count);
    if (before) {
      assert.equal(fallback.candidate.runtimeMatched, true);
      assert.equal(fallback.candidate.pendingScopeDecisions, count);
      assert(!fs.existsSync(path.join(f.outputRoot, "decision")));
    }
    const answer = run(records);
    assert(passes(answer), JSON.stringify(answer.blockers ?? answer.blocked));
    assert.equal((answer.candidate ?? answer.externalAudit).followUpUnits, count);
    assert(!JSON.stringify(answer).includes("private scope reason"));
    if (before) {
      assert.equal(answer.candidate.ownerDecision, "pending");
      assert.equal(answer.gate.state, "BLOCKED");
      assert.equal(answer.externalTest, "not_granted");
      assert.equal(answer.release, "not_granted");
    }
    if (count === 2) {
      if (!before) {
        const later = new Date(Date.now() + 1000);
        const late = [{ ...records[0], decidedAt: later.toISOString() }, ...records.slice(1)];
        assert.equal(evaluate(base, runs, later, late).state, "BLOCKED");
      }
      assert(!passes(run(records.slice(1))));
      assert(!passes(run([...records, records[0]])));
      for (const change of [{ planDigest: "other" }, { receiptDigest: "other" }, { owner: "other" },
        { reason: "" }, { followUp: "" }, { boundaryPending: true }, { disposition: "required" },
        { confirmation: null }, { coverageId: "unit-0" }, { expiresAt: "2000-01-01T00:00:00.000Z" },
        { decidedAt: "2000-01-01T00:00:00.000Z" }, { expiresAt: "2099-01-01T00:00:00.000Z" }])
        assert(!passes(run([{ ...records[0], ...change }, ...records.slice(1)])));
      assert(!passes(before ? inspectExternal(base, "candidate", { decisions: records }, [])
        : evaluate(base, { externalAudit: "decision" }, new Date(), records)));
      const proc = spawnSync(process.execPath, [gateCli, before ? "inspect-external" : "gate", "--plan", local("plan", base),
        "--osv-result", local("osv", osv), "--decisions", local("choices", records),
        ...(before ? ["--candidate", "candidate"] : ["--external-audit", "decision"])], { encoding: "utf8" });
      assert.equal(proc.status, 0, proc.stderr + proc.stdout);
      assert(passes(JSON.parse(proc.stdout)));
    }
    assert.deepEqual(readFile(path.join(f.outputRoot, "ledger")), originalLedger);
  });
  for (const variant of ["array", "missing", "conflict", "undeclared", "mandatory", "allOutside"]) {
    await test("external ledger validation: " + variant, async f => {
      const { base, runs, prepare, proof, confirmation } =
        await externalFixture(f, variant === "allOutside" ? [] : ["boundary"], ["later"], false);
      const pair = ["issue-1", "issue-2"];
      const row = { coverage_id: "boundary", status: "candidate", findingIds: pair };
      const excluded = { coverage_id: "later", status: "out_of_scope" };
      if (variant === "conflict") row.findingId = "issue-3";
      const coverage = variant === "undeclared" ? [row, { ...excluded, coverage_id: "other" }]
        : variant === "mandatory" ? [{ ...excluded, coverage_id: "boundary" }]
        : variant === "allOutside" ? [excluded] : [row];
      const item = prepare(base, {}, { coverage });
      const binding = { planDigest: base.integrity, receiptDigest: item.integrity };
      const choices = variant === "missing" ? [{ ...binding, kind: "external_links", coverageId: "boundary",
        findingIds: pair.slice(0, 1), evidence: proof("partial") }] : coverage.filter(r => r.status === "out_of_scope")
        .map(r => ({ ...binding, kind: "external_coverage", coverageId: r.coverage_id, owner: base.policy.owner,
          boundaryPending: false, reason: "observation", confirmation, disposition: "outside_plan", followUp: "later",
          decidedAt: item.reviewedAt, expiresAt: new Date(Date.now() + 3600000).toISOString() }));
      assert.equal(evaluate(base, runs, new Date(), choices).state, variant === "array" ? "READY" : "BLOCKED");
    });
  }
  await test("retroactive gate: verified evidence satisfies code only, all independent blockers survive", async f => {
    const { base, runs, findings, prepare, osv, local, proof, review, inventory, extras, refs } =
      await externalFixture(f, ["boundary"], [], false);
    const check = () => evaluate(base, runs);
    const cli = (...args) => spawnSync(process.execPath, [gateCli, "gate", "--plan", local("plan", base),
      "--osv-result", local("osv", osv), "--external-audit", "decision", ...args], { encoding: "utf8" });
    assert.equal(evaluate(base, { osv }).state, "BLOCKED");
    prepare(base, { findings: findings.map(row => ({ ...row, needsValidation: true })) });
    assert.equal(cli().status, 2);
    assert.equal(check().externalAudit.unresolved, 3);
    prepare(base, { completed: false });
    assert.equal(check().assessment.progress.reported, "incomplete");
    const waiting = { ...findings[0], resolved: false, needsValidation: true, disposition: undefined,
      verification: undefined, verificationEvidence: undefined };
    const runtimeItem = { id: waiting.id, isolatedRequired: true, impactKnown: true, impact: "test tenant",
      basis: "requires observation", evidence: proof("runtime") };
    const inspect = (changes = {}, quality = {}, items = [runtimeItem], extra = {}, dependencies = osv, materials = []) => {
      const item = prepare(base, { findings: [waiting, ...findings.slice(1)], ...changes }, quality);
      local("candidate", { report: "original", review: "review", receipt: "receipt",
        runtime: { receiptDigest: item.integrity, items }, ...extra });
      return inspectExternal(base, "candidate", { osv: dependencies }, materials);
    };
    for (const [seconds, status] of [[undefined, "missing"], [0, "invalid"], ["5", "invalid"], [900, "within_limit"], [901, "exceeded"]]) {
      const result = inspect({}, { seconds });
      assert.equal(result.candidate.duration.secondsStatus, status);
      assert.equal(result.runtimeOnly, seconds === 900, JSON.stringify(result.blockers));
      assert.equal(result.gate.state, "BLOCKED");
      assert.equal(result.candidate.ownerDecision, "pending");
      assert.equal(result.externalTest, "not_granted");
      assert.equal(result.release, "not_granted");
    }
    assert(inspect({}, { coverage: [{ coverage_id: "boundary", status: "candidate", findingId: waiting.id }] }).runtimeOnly);
    for (const args of [
      [{ exclusions: "unknown" }], [{ unverified: ["other"] }], [{ findings: [waiting, { ...waiting, id: "issue-2" }, findings[2]] }],
      [{}, { supplement: {} }], [{}, { independent: false }], [{}, { validation: null, execution: null }],
      [{}, { findingIds: ["other"] }], [{}, {}, []], [{}, {}, [{ ...runtimeItem, impactKnown: false }]],
      [{}, {}, [{ ...runtimeItem, evidence: null }]], [{}, {}, [runtimeItem, runtimeItem]],
      [{}, {}, undefined, { runtime: { receiptDigest: "stale", items: [runtimeItem] } }],
      [{}, {}, undefined, {}, seal({ ...osv, databaseAt: "2020-01-01T00:00:00Z" })],
    ]) assert.equal(inspect(...args).runtimeOnly, false);
    const extra = prepare(base, { unverified: ["other"] });
    const combined = inspect({}, {}, undefined, {}, osv, [extra]);
    assert(!combined.runtimeOnly);
    assert.equal(combined.gate.externalMaterials[0].material, "accepted");
    assert(combined.blockers.includes("external: unverified") && combined.blockers.includes("cloudflare: not_run"));
    const expired = json(path.join(f.outputRoot, "decision"));
    assert(inspect({}, {}, undefined, { ...expired, expiresAt: expired.decidedAt }).candidate.reasons.includes("owner_decision"));
    inspect();
    fs.unlinkSync(path.join(f.outputRoot, "decision"));
    const previewCli = (...args) => spawnSync(process.execPath, [gateCli, "inspect-external", "--plan", local("plan", base),
      "--osv-result", local("osv", osv), "--candidate", "candidate", ...args], { encoding: "utf8" });
    const preview = previewCli();
    assert.equal(preview.status, 0, preview.stderr);
    assert.equal(JSON.parse(preview.stdout).runtimeOnly, true);
    assert.equal(previewCli("--save", path.join(f.outputRoot, "saved")).status, 1);
    assert.equal(evaluate(base, { externalAudit: "candidate", osv }).state, "BLOCKED");
    const receipt = prepare(base);
    const generated = spawnSync(process.execPath, [gateCli, "external-index", "--plan", local("plan", base),
      "--review", path.join(f.outputRoot, "review")], { encoding: "utf8" });
    assert.equal(generated.status, 0, generated.stderr);
    assert.deepEqual(JSON.parse(generated.stdout), json(path.join(f.outputRoot, "index")));
    const ready = cli();
    assert.equal(ready.status, 0, ready.stderr + ready.stdout);
    assert.equal(JSON.parse(ready.stdout).state, "READY");
    assert.equal(check().externalAudit.state, "satisfied");
    assert.equal(check().cloudflareStatus, "not_submitted");
    assert.equal(check().assessment.progress.overall, "READY");
    assert(!check().actions.some(a => a.action === "obtain_valid_audit"));
    assert.deepEqual(diagnose(base, base, runs).current.recheck, []);
    assert.equal(includeExternal(evaluate(base, { osv }), base, [receipt]).state, "BLOCKED");
    assert.equal(evaluate(base, { externalAudit: "decision" }).state, "BLOCKED");
    assert.equal(evaluate(base, { ...runs, osv: seal({ ...osv, databaseAt: "2020-01-01T00:00:00Z" }) }).state, "BLOCKED");
    assert.equal(evaluate(base, { ...runs, externalAudit: "absent" }).state, "BLOCKED");
    prepare(base, {}, { coverage: [{ coverage_id: "boundary", status: "candidate", findingId: "issue-1" }] });
    assert.equal(check().state, "READY");
    assert.equal(evaluate(base, { ...runs, osv: evidenceResult(f, base, "osv", [{ severity: "high", id: "dependency" }]) }).state, "BLOCKED");
    assert.equal(evaluate(base, { ...runs, cloudflare: evidenceResult(f, base, "cloudflare") }).state, "BLOCKED");
    assert.equal(evaluate(base, runs, new Date(Date.now() + 7200000)).state, "BLOCKED");
    assert.equal(evaluate(f.make({ estimate: null }), runs).state, "BLOCKED");
    for (const [changes, quality, override] of [
      [{ completed: false }], [{ independence: null }], [{ unverified: ["boundary"] }], [{ fullCoverage: false }],
      [{ completedAt: "2020-01-01T00:00:00Z" }], [{ files: review.files.slice(1) }],
      [{ files: [...inventory, { ...extras[0], distributed: true }] }], [{ findings: [] }],
      [{ findings: findings.map(row => ({ ...row, verificationEvidence: null })) }],
      [{}, { coverage: [{ coverage_id: "other", status: "covered" }] }], [{}, { gaps: ["not checked"] }],
      [{}, { coverage: [{ coverage_id: "boundary", status: "candidate", findingId: "absent" }] }],
      [{}, { formatPassed: false }], [{}, { validatorsPassed: 1 }], [{}, { independent: false }], [{}, { phasesCompleted: 5 }],
      [{}, { seconds: 901 }], [{}, { agentInvocations: 33 }], [{}, { additionalCostYen: 1 }],
      [{}, { execution: refs.ledger }], [{}, {}, { owner: "other" }], [{}, {}, { receiptDigest: digest("other") }],
      [{}, {}, { decision: "accept_risk" }], [{}, {}, { confirmation: null }], [{}, {}, { review: "../other" }],
    ]) {
      prepare(base, changes, quality, override);
      assert.equal(check().state, "BLOCKED", JSON.stringify([changes, quality, override]));
    }
    prepare(base);
    for (const name of ["original", "review", "receipt", "ledger", "inventory", "index", "formatCheck", "check-1", "confirmation"]) {
      const bytes = readFile(path.join(f.outputRoot, name));
      local(name, "replaced");
      assert.equal(check().state, "BLOCKED", name);
      local(name, bytes);
    }
    assert.equal(check().state, "READY");
    put(f.target, "src/api.js", "export const revised = true;\n");
    fixtureGit(f.target, "commit", "-qam", "revision");
    const next = f.make({ estimate: null });
    const updated = { ...runs, osv: evidenceResult(f, next, "osv") };
    prepare(next);
    assert.equal(evaluate(next, updated).state, "BLOCKED");
    const change = { path: "src/api.js", before: inventory.find(row => row.path === "src/api.js").hash,
      after: digest(readFile(path.join(f.target, "src/api.js"))), covered: true };
    const supplement = { commit: next.sourceIdentity.commit, sourceFingerprint: next.sourceFingerprint,
      reportDigest: review.reportDigest, independent: true, reviewer: "independent reviewer", impact: "one fix",
      verification: proof("follow-up"), regression: proof("regression"), noGaps: true,
      completedAt: new Date().toISOString(), files: [change] };
    prepare(next, {}, { supplement });
    assert.equal(evaluate(next, updated).state, "READY");
    prepare(next, {}, { supplement: { ...supplement, files: [] } });
    assert.equal(evaluate(next, updated).state, "BLOCKED");
  });
  for (const scenario of ["mixed", "added", "generated", "retrospective"]) await test("external delta: " + scenario, async f => {
    const moved = scenario === "retrospective";
    const variant = moved ? "mixed" : scenario;
    const outside = moved ? ["isolated", "deployed"] : [];
    const source = Array.from({ length: 16 }, (_, i) => "src/unit" + i + ".js");
    for (const name of source) put(f.target, name, "export default 1");
    const { prepare, runs, review, findings, local, proof } = await externalFixture(f, ["boundary"], outside, false);
    if (variant === "mixed") for (const name of source) put(f.target, name, "export default 2");
    if (variant !== "generated") {
      put(f.target, "notes.md", "local record");
      fixtureGit(f.target, "add", "src", "notes.md");
      fixtureGit(f.target, "commit", "-qm", "candidate");
    }
    if (variant !== "added") for (let i = 0; i < 3; i++) put(f.target, "out/" + i, "built " + i);
    const db = fs.mkdtempSync(path.join(temp, "db-"));
    put(db, "osv-scalibr/npm/all.zip", "initial");
    const options = { estimate: null, network: "offline", databaseRoot: db, databaseAt: new Date().toISOString() };
    const { deadlineVersion, ...legacy } = f.make(options);
    const plan = variant === "mixed" ? seal(legacy) : f.make(options);
    const osv = evidenceResult(f, plan, "osv");
    const check = () => evaluate(plan, { ...runs, osv });
    const first = prepare(plan);
    assert.equal(first.material, "accepted");
    assert.equal(check().state, "BLOCKED");
    const delta = first.differences.delta;
    assert.equal(delta.files?.length, { mixed: 20, added: 1, generated: 3 }[variant], JSON.stringify(delta));
    if (variant !== "generated") assert.equal(delta.files.find(r => r.kind === "added").before, null);
    const { state, ...binding } = delta;
    const common = { reviewer: "second team", completedAt: new Date().toISOString(), independent: true, impact: "API and build" };
    const affected = ["src/api.js", ...delta.files.filter(r => r.kind === "generated").slice(0, 1).map(r => r.path)];
    const result = { deltaDigest: delta.deltaDigest, affected, passed: true, results: "checked affected paths" };
    const inputs = snapshot(f.target, ["."]).entries.filter(r => source.includes(r.path));
    const outputs = delta.files.filter(r => r.kind === "generated").map((r, i) => ({
      path: r.path, hash: r.after, inputs, conditions: "locked build", evidence: proof("build-record"), distributed: !i,
      destination: !i ? "worker" : undefined, basis: "checked deployment manifest" }));
    const ref = (path, value) => ({ path, sha256: digest(readFile(local(path, value))) });
    const submit = (changes = {}, verify = {}, regress = {}, original = {}) => {
      const supplement = { ...binding, ...common, noGaps: true,
        verification: ref("follow", { ...result, ...common, outputs, gaps: [], ...verify }),
        regression: ref("tests", { ...result, ...regress }), ...changes };
      return prepare(plan, original, { supplement });
    };
    if (moved) {
      assert.equal(plan.auditRole, undefined);
      assert.equal(plan.requestDigest, undefined);
      const pending = [...findings, { ...findings[0], id: "fourth" }].map(row =>
        ({ ...row, resolved: false, needsValidation: true, disposition: undefined }));
      const ids = pending.map(row => row.id);
      const unverified = ids.map(id => "observe " + id);
      submit({}, {}, {}, { unverified, findings: pending });
      const record = json(path.join(f.outputRoot, "review"));
      const coverage = [...record.assurance.coverage, ...outside.map(coverage_id => ({ coverage_id, status: "out_of_scope" }))];
      const initial = prepare(plan, { unverified, findings: pending, exclusions: outside.join(",") },
        { ...record.assurance, coverage, findingIds: ids });
      assert.equal(initial.kind, "external-material-v1");
      assert.equal(initial.priorRequest, "absent");
      local("initial", initial);
      local("candidate", { report: "original", receipt: "receipt", review: "review",
        runtime: { receiptDigest: initial.integrity, items: ids.map(id => ({ id, isolatedRequired: true,
          impactKnown: true, impact: "API", basis: "needs measurement", evidence: proof(id) })) } });
    }
    const inspect = () => inspectExternal(plan, "candidate", { osv }, []);
    if (!moved) {
      submit();
      assert.equal(check().externalAudit.state, "satisfied", JSON.stringify(check().externalAudit));
      assert.equal(check().state, "READY");
      local("candidate", { report: "original", receipt: "receipt", review: "review" });
      assert.equal(inspect().candidate.supplement, true);
    }
    // Keep the first receipt and both independent records unchanged across every refresh.
    const origin = { plan, receipt: "initial" };
    const refresh = (runtime = false) => {
      local("initial", json(path.join(f.outputRoot, "receipt")));
      const archive = name => readFile(path.join(f.outputRoot, name));
      const unchanged = ["review", "initial", "follow", "tests", "original"].map(archive);
      let stable;
      for (const step of ["replan", "reacquire", "update", "move"]) {
        if (step === "update") put(db, "osv-scalibr/npm/all.zip", "updated");
        const outputRoot = step === "move" ? fs.mkdtempSync(path.join(temp, "moved-")) : f.outputRoot;
        if (step === "move") fs.cpSync(f.outputRoot, outputRoot, { recursive: true });
        const current = f.make({ ...options, outputRoot, ...(step === "replan" ? {} : { databaseAt: new Date().toISOString() }) });
        const save = (name, value) => put(outputRoot, name, value);
        const original = path.join(outputRoot, "original"), record = json(path.join(outputRoot, "review"));
        const receipt = reviewExternal(current, original, record, reviewExternal(current, original, record).binding);
        save("new-receipt", receipt);
        const candidate = { ...json(path.join(outputRoot, "candidate")), receipt: "new-receipt" };
        if (runtime) candidate.runtime.receiptDigest = receipt.integrity;
        save("pending", candidate);
        const dir = fs.mkdtempSync(path.join(outputRoot, "scan-"));
        put(dir, "osv.json", rawOsv(f.target));
        put(dir, "osv-context.json", { planDigest: current.integrity, network: current.network, inputs: current.inputs,
          databaseAt: current.database.acquiredAt, databaseFingerprint: current.database.fingerprint,
          exitCode: 0, toolVersion: f.osv.version, toolDigest: f.osv.assets[0].sha256 });
        const scan = importOsv(current, dir, current.integrity);
        const evidence = { osv: scan, origin };
        if (moved) {
          if (step !== "move") continue;
          const first = json(path.join(outputRoot, "initial"));
          const archiveRoot = f.outputRoot + "-relocated";
          fs.renameSync(f.outputRoot, archiveRoot);
          assert(!fs.existsSync(plan.outputRoot));
          const inspect = () => inspectExternal(current, "pending", evidence, []);
          assert(inspect().candidate.reasons.includes("original_evidence_mismatch"));
          const binding = { planDigest: current.integrity, receiptDigest: receipt.integrity,
            owner: current.policy.owner, reason: "reviewed each row", decidedAt: receipt.reviewedAt,
            expiresAt: new Date(Date.now() + 3600000).toISOString() };
          evidence.decisions = outside.map(coverageId => ({ ...binding, coverageId, kind: "external_coverage",
            confirmation: record.assurance.execution, disposition: "outside_plan", boundaryPending: false, followUp: "observe" }));
          const rows = inspect().candidate.unverifiedRows.map((row, i) => ({ ...row, reviewer: "receiver",
            basis: "same observation and scope", impact: "API", impactKnown: true, noOtherGap: true,
            evidence: candidate.runtime.items[i].evidence, findingIds: [candidate.runtime.items[i].id], status: "runtime_duplicate" }));
          evidence.origin.refresh = "refresh";
          const approve = (changes = {}) => {
            const payload = { ...binding, archiveRoot, kind: "external-refresh-v1", previousPlan: plan.integrity,
              originalReceipt: first.integrity, rows, runtimeDigest: digest(candidate.runtime), ...changes };
            const confirmation = { path: "approval", sha256: digest(readFile(save("approval", { approvedDigest: digest(payload) }))) };
            save("refresh", { ...payload, confirmation });
          };
          approve();
          const preview = inspect();
          assert(preview.runtimeOnly, JSON.stringify(preview.blockers));
          assert(preview.candidate.supplement && preview.candidate.runtimeMatched && preview.candidate.rowsVerified);
          assert.equal(preview.gate.state, "BLOCKED");
          assert.equal(preview.release, "not_granted");
          assert.equal(preview.externalTest, "not_granted");
          assert.equal(inspectExternal(current, "pending", { ...evidence, decisions: [] }, []).runtimeOnly, false);
          const cli = cmd => {
            const inspecting = cmd === "inspect-external";
            const proc = spawnSync(process.execPath, [gateCli, cmd, "--plan", save("new-plan", current),
              "--previous-plan", save("first-plan", plan), "--previous-receipt", "initial", "--external-refresh", "refresh",
              inspecting ? "--candidate" : "--external-audit", inspecting ? "pending" : "renewed",
              "--osv-result", save("new-scan", scan), "--decisions", save("choices", evidence.decisions)], { encoding: "utf8" });
            assert.equal(proc.status, cmd === "gate" ? 2 : 0, proc.stderr);
            return JSON.parse(proc.stdout);
          };
          save("renewed", { ...json(path.join(outputRoot, "decision")), ...candidate, ...binding });
          assert(cli("inspect-external").runtimeOnly);
          assert(cli("gate").externalAudit.supplement);
          assert(!cli("diagnose").current.reasons.includes("original_evidence_mismatch"));
          for (const changes of [{ originalReceipt: digest("other") }, { receiptDigest: first.integrity },
            { expiresAt: binding.decidedAt }, { rows: [] }, { rows: rows.map(() => rows[0]) },
            ...[{ status: "independent_gap" }, { status: "unclassified" }, { impactKnown: false },
              { evidence: null }, { findingIds: ["other"] }, { rowDigest: digest("other") },
              { status: "approved_step" }, { status: "resolved" }].map(change => ({ rows: [{ ...rows[0], ...change }, ...rows.slice(1)] }))]) {
            approve(changes);
            assert.equal(inspect().runtimeOnly, false);
          }
          for (const change of [{ status: "resolved", verification: "checked outcome" },
            { status: "approved_step", authorization: record.assurance.execution, procedure: "recheck",
              completed: true, verification: "checked independently" }]) {
            approve({ rows: [{ ...rows[0], ...change }, ...rows.slice(1)] });
            assert(inspect().runtimeOnly);
          }
          approve();
          const approved = json(path.join(outputRoot, "refresh"));
          save("refresh", { ...approved, reason: "changed" });
          assert.equal(inspect().runtimeOnly, false);
          save("refresh", approved);
          save("approval", {});
          assert.equal(inspect().runtimeOnly, false);
          approve();
          fs.renameSync(path.join(archiveRoot, "tests"), path.join(archiveRoot, "missing"));
          assert.equal(inspect().runtimeOnly, false);
          put(archiveRoot, "tests", "changed");
          assert.equal(inspect().runtimeOnly, false);
          return;
        }
        const view = inspectExternal(current, "pending", evidence, []);
        assert.equal(view.candidate.supplement, true, JSON.stringify(view.candidate));
        assert.equal(view.runtimeOnly, runtime);
        assert.equal(view.release, "not_granted");
        assert.equal(view.externalTest, "not_granted");
        assert.equal(view.candidate.followUp, "owner_decision");
        stable ??= view.candidate.reconciliation.codeDigest;
        assert.equal(view.candidate.reconciliation.codeDigest, stable);
        save("renewed", { ...json(path.join(outputRoot, "decision")), ...candidate,
          decidedAt: receipt.reviewedAt, receiptDigest: receipt.integrity });
        const run = { ...evidence, externalAudit: "renewed" };
        const gate = (changes = {}) => evaluate(current, { ...run, ...changes });
        assert.equal(gate().state, runtime ? "BLOCKED" : "READY");
        assert.equal(gate({ origin: undefined }).state, "BLOCKED");
        assert.equal(gate({ externalAudit: "decision" }).state, "BLOCKED");
        if (runtime) continue;
        assert.equal(diagnose(current, plan, run).current.followUp, "complete");
        assert.equal(gate({ osv: undefined }).externalAudit.followUp, "refresh_osv");
        for (const changes of [{ coverageGaps: ["missing"] }, { reusedFromPlan: plan.integrity },
          { databaseAt: "2020-01-01T00:00:00Z" }, { findings: [{ id: "issue", severity: "high" }] }]) {
          const blocked = gate({ osv: seal({ ...scan, ...changes }) });
          assert.equal(blocked.state, "BLOCKED");
          if (changes.findings) assert.equal(blocked.externalAudit.followUp, "review_dependency_impact_on_code");
        }
        assert.equal(gate({ origin: { plan: seal({ ...plan, inputs: [] }), receipt: "initial" } }).state, "BLOCKED");
        const expired = new Date(Date.parse(review.completedAt) + plan.policy.baselineMaxAgeHours * 3600000);
        assert.equal(evaluate(current, run, expired).externalAudit.followUp, "full_review");
        if (step === "move") {
          const cli = spawnSync(process.execPath, [gateCli, "gate", "--plan", save("new-plan", current),
            "--previous-plan", save("first-plan", plan), "--previous-receipt", "initial", "--external-audit", "renewed",
            "--osv-result", save("new-scan", scan)], { encoding: "utf8" });
          assert.equal(cli.status, 0, cli.stderr);
          assert.equal(JSON.parse(cli.stdout).state, "READY");
          for (const name of ["follow", "tests", "initial", "build-record"]) {
            const bytes = archive(name);
            local(name, "changed");
            assert.equal(gate().state, "BLOCKED");
            local(name, bytes);
          }
        }
      }
      put(db, "osv-scalibr/npm/all.zip", "initial");
      assert.deepEqual(unchanged, ["review", "initial", "follow", "tests", "original"].map(archive));
    };
    if (moved) return refresh(true);
    if (variant !== "added") refresh();

    for (const args of [
      [{ files: delta.files.slice(1) }], [{ files: [...delta.files, delta.files[0]] }],
      [{ files: delta.files.map(r => ({ ...r, after: digest("wrong") })) }],
      [{ files: delta.files.filter(r => r.kind === "tracked") }],
      [{ deltaDigest: digest("other") }], [{}, { gaps: ["unknown"] }], [{}, {}, { affected: [] }],
      [{}, {}, { deltaDigest: digest("other") }], [{}, { independent: false }],
      [{}, {}, {}, { files: review.files.filter(r => r.path !== source[0]) }],
      [{}, {}, {}, { completedAt: "2020-01-01T00:00:00Z" }],
      ...(outputs.length ? [[{}, { outputs: [] }], [{}, { outputs: outputs.map(r => ({ ...r, evidence: null })) }], [{}, { outputs: outputs.map(r => ({ ...r, distributed: null })) }],
        [{}, { outputs: outputs.map(r => ({ ...r, inputs: [] })) }], [{}, { outputs: outputs.map(r => ({ ...r, basis: "" })) }]] : []),
    ]) {
      submit(...args);
      assert.equal(check().state, "BLOCKED");
      assert(inspect().candidate.reasons.length);
    }
    const waiting = { ...findings[0], resolved: false, needsValidation: true, disposition: undefined };
    const item = submit({}, {}, {}, { findings: [waiting, ...findings.slice(1)] });
    assert.equal(check().state, "BLOCKED");
    local("candidate", { report: "original", receipt: "receipt", review: "review",
      runtime: { receiptDigest: item.integrity, items: [{ id: waiting.id, isolatedRequired: true, impactKnown: true,
        impact: "tenant", basis: "observation", evidence: proof("observation") }] } });
    assert.equal(inspect().runtimeOnly, true);
    assert.equal(inspect().release, "not_granted");
    if (variant === "mixed") refresh(true);
    fixtureGit(f.target, "rm", "-q", source[0]);
    fixtureGit(f.target, "commit", "-qm", "delete");
    assert.equal(prepare(f.make({ estimate: null })).differences.delta.state, "full_review");
  });
  await test("external material binds local review without a request or estimate", f => {
    for (const args of [["init", "-q"], ["add", "."], ["commit", "-qm", "fixture"]]) {
      assert.equal(spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=test@example.invalid",
        "-c", "commit.gpgsign=false", ...args], { cwd: f.target }).status, 0);
    }
    const plan = f.make({ estimate: null });
    const report = put(f.outputRoot, "original", "synthetic report");
    const files = snapshot(f.target, ["."]).entries;
    const extra = Array.from({ length: 43 }, (_, i) => ({ path: "dist/" + i, hash: digest(String(i)),
      generated: true, distributed: false, basis: "build manifest and package inventory" }));
    const review = { reportDigest: digest("synthetic report"), owner: plan.policy.owner, ownerConfirmation: "record",
      auditor: "fixture", independence: "separate organization record", channel: "owner archive", toolVersion: "fixture 1",
      method: "static", scope: "all", exclusions: "none", scopeReview: "inventory", fullCoverage: true,
      completedAt: new Date().toISOString(), completed: true, commit: plan.sourceIdentity.commit, files: [...files, ...extra],
      findingReview: "checked all rows", unverified: [], findings: [] };
    const inspect = changes => reviewExternal(plan, report, { ...review, ...changes });
    const preview = inspect({});
    assert.equal(preview.material, "pending");
    assert.equal(preview.differences.generated.length, 43);
    const accepted = reviewExternal(plan, report, review, preview.binding);
    assert.deepEqual(accepted.blockers, []);
    assert.equal(accepted.priorAuthorization, "unverified");
    assert.equal(includeExternal(evaluate(plan, {}), plan, [accepted]).state, "BLOCKED");
    const ready = () => ({ state: "READY", blocked: [], actions: [], assessment: { progress: { overall: "READY" } } });
    assert.equal(includeExternal(ready(), plan, [accepted]).state, "READY");
    assert.equal(includeExternal(ready(), plan, [accepted], new Date(Date.now() + 31 * 86400000)).state, "BLOCKED");
    assert.throws(() => includeExternal(ready(), plan, [{ ...accepted, findings: [{}] }]));
    assert.throws(() => includeExternal(ready(), f.make(), [accepted]));
    for (const key of ["ownerConfirmation", "independence", "channel", "reportDigest", "owner"]) {
      assert.equal(inspect({ [key]: null }).material, "held");
    }
    assert.throws(() => reviewExternal(plan, report, { ...review, scope: "changed" }, preview.binding));
    assert.throws(() => inspect({ files: [...files, files[0]] }));
    assert.throws(() => inspect({ files: [{ ...files[0], path: "../bad" }] }));
    const diff = inspect({ files: [{ ...files[1], hash: digest("changed") },
      { ...extra[0], distributed: true }, { ...extra[1], basis: null }] }).differences;
    assert(diff.missingTracked.includes(files[0].path));
    assert.deepEqual(diff.changedTracked, [files[1].path]);
    assert.deepEqual(diff.distributionImpact, ["dist/0"]);
    assert(diff.unknown.includes("dist/1"));
    assert(inspect({ files: null }).blockers.includes("file_identity"));
    assert(inspect({ completedAt: "2020-01-01T00:00:00Z" }).blockers.includes("freshness"));
    assert(inspect({ commit: "other" }).blockers.includes("commit"));
    assert(inspect({ completedAt: "2099-02-30T00:00:00Z" }).blockers.includes("freshness"));
    assert(inspect({ unverified: ["excluded path"] }).blockers.includes("unverified"));
    assert(inspect({ fullCoverage: false }).blockers.includes("coverage"));
    const critical = { id: "critical", severity: "critical", relation: "new", resolved: true, needsValidation: true, verification: "pending check" };
    assert.equal(inspect({ findings: [critical] }).unresolved, 1);
    const prior = { previousReport: digest("old"), previousId: "old-1", basis: "same location and cause" };
    const fixed = { ...prior, id: "changed", relation: "improved", resolved: true, verification: "regression evidence" };
    assert.equal(inspect({ findings: [fixed] }).unresolved, 0);
    assert.equal(inspect({ findings: [{ ...fixed, relation: "recheck" }] }).unresolved, 1);
    const findings = [{ id: "A", relation: "new" }, { id: "B", relation: "continuing", ...prior, accepted: true },
      { id: "C", relation: "recheck" }];
    const cli = (...args) => spawnSync(process.execPath, [gateCli, ...args], { encoding: "utf8" });
    const input = put(f.outputRoot, "local", plan);
    const save = path.join(f.outputRoot, "receipt");
    const result = cli("review-external", "--plan", input, "--report", report, "--review",
      put(f.outputRoot, "review", { ...review, findings }), "--accept-digest", inspect({ findings }).binding, "--save", save);
    assert.equal(result.status, 0, result.stderr);
    const material = json(save);
    assert.equal(material.material, "accepted");
    assert.equal(material.unresolved, 3);
    assert.equal(material.findings[1].decisionInherited, false);
    assert.equal(material.findings[2].relation, "unknown");
    assert.equal(includeExternal(ready(), plan, [material]).state, "BLOCKED");
    const gate = cli("gate", "--plan", input, "--external-material", save);
    assert.equal(gate.status, 2);
    assert(JSON.parse(gate.stdout).blocked.includes("external: unresolved_finding"));
    put(f.outputRoot, "original", "other");
    assert.equal(inspect({}).material, "held");
    assert.throws(() => reviewExternal(plan, report, review, preview.binding));
  });
  await test("no launch before requested version, capabilities, approval and estimate agree", async f => {
    const plan = await setupRun(f), request = preflight(plan), auth = authorization(plan, request);
    const expected = plan.sourceIdentity.commit;
    const cli = (...args) => spawnSync(process.execPath, [gateCli, "start-audit", ...args], { input: "", encoding: "utf8" });
    assert.match(cli().stderr, /Missing --plan/u);
    const args = ["--plan", put(f.outputRoot, "plan", plan), "--request", put(f.outputRoot, "request", request),
      "--authorization", put(f.outputRoot, "auth", auth), "--directory", "run"];
    for (const additional of [[], ["--approve-plan", plan.integrity, "--expected-commit", "wrong"]]) {
      const reject = cli(...args, ...additional);
      assert.equal(reject.status, 1);
      assert.equal(reject.stdout, "");
      assert(!fs.existsSync(path.join(f.outputRoot, "run")));
    }
    assert.throws(() => startAudit(plan, plan.integrity, expected, request, { ...auth, independenceRef: "" }), /capability_evidence/u);
    assert.throws(() => startAudit(plan, plan.integrity, expected, seal({ ...request, excludedSegments: [] }), auth), /preflight_mismatch/u);
    assert.throws(() => startAudit(plan, plan.integrity, expected, request, { ...auth, mode: "sandbox" }), /sandbox/u);
    const setup = f.make({ estimate: null });
    assert.equal(preflight(setup).auditBudget.estimate, null);
    assert.throws(() => startAudit(setup, setup.integrity, expected, request, auth), /estimate/u);
    const incapable = f.make({ estimate: plan.auditBudget.estimate, capabilities: {} });
    assert.throws(() => startAudit(incapable, incapable.integrity, expected, request, auth), /capability/u);
    const stopped = cli(...args, "--approve-plan", plan.integrity, "--expected-commit", expected);
    assert.equal(stopped.status, 2, stopped.stderr);
    const record = json(path.join(f.outputRoot, "run/audit-run.json"));
    assert.equal(record.status, "incomplete");
    assert.equal(record.stopReason, "input_closed");
    assert.equal(record.attempts.length, 0);
    fixtureGit(f.target, "commit", "-qm", "different version", "--allow-empty");
    assert.throws(() => startAudit(plan, plan.integrity, expected, request, auth), /Stale/u);
  });
  await test("parent wall and monotonic time, exact limit, overrun and missing clocks share one submission check", async f => {
    const plan = await setupRun(f);
    const { root, metadata, ticket, run } = runFixture(f, plan);
    const inspect = (wall, mono, declared, pattern) => {
      const startedAt = new Date(Date.parse(run.completedAt) - wall).toISOString();
      const t = seal({ ...ticket, startedAt });
      const r = seal({ ...run, ticketDigest: t.integrity, elapsedMs: mono });
      put(root, "audit-ticket.json", t);
      put(root, "audit-run.json", r);
      put(root, "run-metadata.json", { ...metadata, audit_ticket_digest: t.integrity, duration_seconds: declared });
      const args = [plan, root, plan.integrity, r.integrity];
      const before = fs.readdirSync(f.outputRoot);
      if (pattern) {
        assert.throws(() => checkCloudflare(...args), pattern);
        assert.deepEqual(fs.readdirSync(f.outputRoot), before);
        assert.throws(() => importCloudflare(...args), pattern);
        const receipt = json(path.join(f.outputRoot, fs.readdirSync(f.outputRoot).find(name => !before.includes(name))));
        assert.equal(evaluate(plan, {}, new Date(), [], receipt).state, "BLOCKED");
        return receipt;
      }
      const checked = checkCloudflare(...args);
      assert.equal(checked.checked, true);
      assert.equal(checked.state, undefined);
      const result = importCloudflare(...args);
      assert.equal(checked.reportDigest, result.reportDigest);
      assert.equal(result.usage.seconds, Math.max(wall, mono) / 1000);
      assert.equal(evaluate(plan, { cloudflare: result, osv: evidenceResult(f, plan, "osv") }).state, "READY");
    };
    inspect(50000, 50000, 50);
    inspect(59999, 59999.8, 60);
    inspect(60000, 60000, 60);
    inspect(60000, 60000.01, 60, /budget_time/u);
    inspect(61000, 61000, 61, /budget_time/u);
    inspect(50000, undefined, 50, /measurement_unverified/u);
    const mismatch = inspect(75000, 50000, 50, /clock_mismatch/u);
    assert(mismatch.reasons.includes("duration_mismatch") && mismatch.reasons.includes("budget_time"));
    assert.equal(mismatch.usage.seconds, 75);
  });
  await test("binding, independent sessions, parent costs and final content are mandatory on both sides", async f => {
    const plan = await setupRun(f);
    const { root, metadata, ticket, run } = runFixture(f, plan);
    const check = (pattern, proof = run.integrity) => {
      for (const fn of [checkCloudflare, importCloudflare]) assert.throws(() => fn(plan, root, plan.integrity, proof), pattern);
    };
    check(/unconfirmed_parent_record/u, null);
    const accepted = importCloudflare(plan, root, plan.integrity, run.integrity);
    const stripped = seal({ ...accepted, evidence: accepted.evidence.filter(e => path.basename(e.path) !== "audit-run.json") });
    assert.equal(evaluate(plan, { cloudflare: stripped, osv: evidenceResult(f, plan, "osv") }).state, "BLOCKED");
    for (const key of ["source_ref", "audit_plan_digest", "source_identity_digest", "audit_ticket_digest"]) {
      put(root, "run-metadata.json", { ...metadata, [key]: undefined });
      check(/run_binding_mismatch/u);
    }
    put(root, "run-metadata.json", metadata);
    put(root, "audit-ticket.json", runFixture(f, plan).ticket);
    check(/run_binding_mismatch/u);
    put(root, "audit-ticket.json", ticket);
    for (const [changes, pattern] of [[{ agentId: run.attempts[0].agentId }, /independence/u],
      [{ endedAt: null }, /parent_attempt/u], [{ costYen: 1 }, /parent_cost/u]]) {
      const altered = seal({ ...run, attempts: [run.attempts[0], { ...run.attempts[1], ...changes }] });
      put(root, "audit-run.json", altered);
      check(pattern, altered.integrity);
    }
    put(root, "audit-run.json", run);
    put(root, "REPORT.md", "changed");
    check(/content_mismatch/u);
    put(f.target, "src/api.js", "changed source");
    check(/Stale/u);
  });
  await test("same revision in another checkout binds both plans, allows scope reordering and rejects policy drift", async f => {
    const initial = await setupRun(f);
    const opts = { estimate: initial.auditBudget.estimate, trigger: "change" };
    const plan = f.make({ ...opts, scopes: ["src", "docs"] });
    const request = preflight(plan);
    const other = path.join(f.outputRoot, "other");
    fixtureGit(f.target, "clone", "-q", "--no-local", f.target, other);
    const remote = f.make({ ...opts, scopes: ["docs", "src"], target: other, outputRoot: fs.mkdtempSync(path.join(f.outputRoot, "remote-")) });
    await installProvider(remote, "cloudflare", remote.integrity, f.fetch);
    const bad = seal({ ...request, policyDigest: digest("different") });
    assert.throws(() => startAudit(remote, remote.integrity, remote.sourceIdentity.commit, bad, authorization(remote, bad)), /preflight/u);
    const { root, run } = runFixture(f, remote, request);
    assert(checkCloudflare(remote, root, remote.integrity, run.integrity).checked);
    const accepted = importCloudflare(plan, root, plan.integrity, run.integrity);
    assert(accepted.crossEnvironment.scopeOrderChanged);
    const unrelated = f.make({ ...opts, scopes: plan.scopes });
    assert.throws(() => importCloudflare(unrelated, root, unrelated.integrity, run.integrity), /run_binding/u);
    const legacy = seal({ ...plan, auditRunVersion: undefined });
    assert.throws(() => importCloudflare(legacy, root, legacy.integrity, run.integrity), /legacy_plan/u);
  });
  await test("surface registry separates products from placement and refuses untrusted definitions", f => {
    const agents = [path.join(f.target, ".agents/skills")], claude = [path.join(f.target, ".claude/skills")];
    for (const id of ["codex", "rovo", "antigravity"]) assert.deepEqual(skillRoots(f.target, id), agents);
    assert.deepEqual(skillRoots(f.target, "claude"), claude);
    assert.deepEqual(skillRoots(f.target, "both"), [...agents, ...claude]);
    assert.throws(() => f.make({ surface: "unknown" }), /unregistered_surface/u);
    const { checks, method, placement } = resolveSurface("codex");
    const row = { id: "synthetic", checks, method, placement };
    assert.equal(resolveSurface(row.id, [row]).id, row.id);
    for (const rows of [[row, row], ...[{ placement: "../outside" }, { checks: [] }, { method: "run" }, { script: "run" }].map(x => [{ ...row, ...x }])])
      assert.throws(() => resolveSurface(row.id, rows), /registry/u);
    const plan = f.make();
    assert.throws(() => preflight(seal({ ...plan, surfaceBinding: { ...plan.surfaceBinding, registryDigest: digest("old") } })), /registry/u);
    fs.renameSync(path.dirname(agents[0]), path.join(f.outputRoot, "outside"));
    fs.symlinkSync(path.join(f.outputRoot, "outside"), path.dirname(agents[0]), "dir");
    assert.throws(() => skillRoots(f.target, "antigravity"), /Symlink/u);
  });
  await test("Antigravity requires executor checks and scoped cost evidence at launch", async f => {
    const initial = await setupRun(f);
    const makeRequest = () => preflight(f.make({ auditRole: "receive-static", estimate: initial.auditBudget.estimate }));
    let request = makeRequest();
    const make = surface => f.make({ surface, request, estimate: null });
    let plan = make("antigravity");
    const ready = auth => readiness(plan, request, true, auth);
    const start = auth => startAudit(plan, plan.integrity, plan.sourceIdentity.commit, request, auth);
    const auth = authorization(plan, request);
    assert(!ready().externalReady);
    assert(ready(auth).externalReady);
    const dual = make("both");
    assert(!readiness(dual, request, true, authorization(dual, request)).externalReady);
    for (const key of plan.surfaceBinding.checks) {
      for (const status of ["failed", "unverified"]) {
        const bad = structuredClone(auth);
        bad.qualification[key].status = status;
        assert.equal(ready(bad).issues.find(i => i.check === key).status, status);
        assert.throws(() => start(bad), /execution_checks/u);
      }
    }
    assert(!ready({ ...auth, qualification: { ...auth.qualification, surface: "codex" } }).externalReady);
    assert(!ready({ ...auth, costConfirmation: { ...auth.costConfirmation, role: "owner" } }).externalReady);
    const policy = "docs/SECURITY_ASSURANCE.json";
    put(f.target, policy, { ...plan.policy, allowOwnerCostConfirmation: true });
    request = makeRequest();
    plan = make("antigravity");
    const owner = authorization(plan, request);
    owner.costConfirmation.role = "owner";
    assert(ready(owner).externalReady && ready(owner).externalReady);
    for (const change of [{ expiresAt: plan.createdAt }, { checkedAt: "unknown" }, { surface: "rovo" }, { limitYen: 1 },
      { ref: "" }, { planDigest: auth.planDigest }, { contractCovered: false }, { meteredBlocked: false }, { autoPurchaseBlocked: false }]) {
      const bad = { ...owner, costConfirmation: { ...owner.costConfirmation, ...change } };
      assert(!ready(bad).externalReady);
      assert.throws(() => start(bad), /execution_checks/u);
    }
    const session = start(owner);
    session.event(launch("missing"));
    assert.throws(() => session.event({ ...end("missing"), costYen: null }), /invalid_attempt_end/u);
    assert.equal(session.finish(f.outputRoot, "other").attempts[0].costYen, undefined);
  });
  await test("CLI shares scope and estimate once and explains missing executor capabilities", async f => {
    const initial = await setupRun(f);
    const cli = (...args) => spawnSync(process.execPath, [gateCli, ...args], { encoding: "utf8" });
    const read = (...args) => {
      const row = cli(...args);
      assert.equal(row.status, 0, row.stderr);
      return JSON.parse(row.stdout);
    };
    const base = ["plan", "--target", f.target, "--output-root", f.outputRoot, "--ai-surface", "codex", "--trigger", "change"];
    const file = key => path.join(f.outputRoot, key);
    const receiver = read(...base, "--audit-role", "receive-static", "--estimate", put(f.outputRoot, "estimate", initial.auditBudget.estimate),
      "--scope", "src", "--save", file("receiver"));
    read("preflight", "--plan", file("receiver"), "--save", file("request"));
    const exec = read(...base, "--request", file("request"), "--save", file("exec"));
    assert.deepEqual(exec.scopes, ["src"]);
    assert.deepEqual(exec.auditBudget, receiver.auditBudget);
    assert.equal(cli(...base, "--request", file("request"), "--scope", ".").status, 1);
    const info = read("readiness", "--plan", file("exec"), "--request", file("request"));
    assert.deepEqual(info.issues.filter(i => !i.check).map(i => i.action), ["verify_independent_sessions", "verify_skill_recognition"]);
    assert.equal(info.advisoryOnly, true);
    const report = evaluate(receiver, {});
    assert.equal(report.assessment.needsValidation, null);
    assert(report.actions.some(i => i.action === "obtain_valid_audit"));
  });
  await test("external intent stops before dispatch and distinguishes request, role and source drift", async f => {
    const initial = await setupRun(f);
    const before = fs.readdirSync(f.outputRoot);
    const cli = (...args) => spawnSync(process.execPath, [gateCli, ...args], { encoding: "utf8", input: "" });
    const wait = cli("readiness", "--intent", "external-static");
    assert.match(cli("plan", "--intent", "external-static", "--save", path.join(f.outputRoot, "none")).stderr, /provide_request/u);
    assert.equal(wait.status, 2);
    assert.equal(JSON.parse(wait.stdout).issues[0].action, "provide_request");
    assert.deepEqual(fs.readdirSync(f.outputRoot), before);
    const makeRequest = () => preflight(f.make({ auditRole: "receive-static", estimate: initial.auditBudget.estimate, capabilities: {} }));
    const request = makeRequest(), other = makeRequest();
    const opts = { request, estimate: null };
    const exec = f.make(opts);
    const actions = (p, r) => readiness(p, r, true).issues.map(i => i.action);
    assert(actions(initial, request).includes("plan_from_receiver_request"));
    const stopped = cli("start-audit", "--intent", "external-static", "--plan", put(f.outputRoot, "single", initial));
    assert.match(stopped.stderr, /plan_from_receiver_request/u);
    assert(actions(exec).includes("provide_request"));
    assert(actions(exec, other).includes("use_original_request"));
    assert(actions(exec, { ...request, scopes: [] }).includes("provide_valid_receiver_request"));
    assert(readiness(exec, request, true, authorization(exec, request)).externalReady);
    const check = cli("readiness", "--intent", "external-static", "--plan", put(f.outputRoot, "exec", exec),
      "--request", put(f.outputRoot, "req", request), "--authorization", put(f.outputRoot, "auth", authorization(exec, request)));
    assert.equal(check.status, 0, check.stderr);
    assert(JSON.parse(check.stdout).externalReady);
    assert(!readiness(initial).externalReady);
    put(f.target, "generated.txt", "extra");
    assert.deepEqual(readiness(exec, request).localChanges, { added: 1, removed: 0, content: 0 });
    const added = f.make(opts);
    const diff = readiness(added, request);
    assert(!diff.externalReady);
    assert.equal(diff.comparison.added, null);
    assert.equal(diff.comparison.breakdown, "unavailable_from_digests");
    fs.unlinkSync(path.join(f.target, "generated.txt"));
    put(f.target, "src/api.js", "changed");
    assert.deepEqual(readiness(added, request).localChanges, { added: 0, removed: 1, content: 1 });
    const changed = readiness(f.make(opts), request);
    assert(changed.comparison.sameFiles && !changed.comparison.sameContents && !changed.externalReady);
    assert.equal(changed.comparison.content, null);
  });
  await test("mock clock preserves unfinished final checks without creating an import receipt", async f => {
    const plan = await setupRun(f), request = preflight(plan);
    const session = startAudit(plan, plan.integrity, plan.sourceIdentity.commit, request, authorization(plan, request));
    const before = fs.readdirSync(f.outputRoot);
    const original = process.hrtime.bigint;
    try {
      const tick = original();
      process.hrtime.bigint = () => tick + 55000000000n;
      assert(session.canFinish(1));
      assert(!session.canFinish(6));
      process.hrtime.bigint = () => tick + 61000000000n;
      const run = session.finish(f.outputRoot);
      assert.equal(run.status, "incomplete");
      assert.equal(run.stopReason, "time");
      assert.deepEqual(run.pending, ["validate_reports", "recheck_source"]);
      assert.throws(() => staticMetadata(plan, session.ticket, run), /Cannot finalize/u);
      assert.throws(() => session.finish(f.outputRoot), /closed/u);
    } finally { process.hrtime.bigint = original; }
    assert.deepEqual(fs.readdirSync(f.outputRoot), before);
  });
  await test("finding decisions require the policy owner and provider lifetime on creation and read", f => {
    put(f.target, "package-lock.json", {});
    const plan = f.make();
    for (const provider of ["cloudflare", "osv"]) {
      const finding = { id: "issue", verdict: "confirmed", severity: "medium" };
      const runs = { osv: evidenceResult(f, plan, "osv"), cloudflare: evidenceResult(f, plan, "cloudflare") };
      const result = runs[provider] = evidenceResult(f, plan, provider, [finding]);
      const hours = provider === "osv" ? plan.policy.dependencyMaxAgeHours : plan.policy.baselineMaxAgeHours;
      const limit = Date.parse(result.completedAt) + hours * 3600000;
      const create = time => acceptFindings(plan, provider, result, ["issue"], "reviewed", new Date(time).toISOString(), plan.integrity, "control");
      assert.throws(() => create(limit + 1), /bounded/u);
      const [decision] = create(limit);
      const state = patch => evaluate(plan, runs, new Date(), [{ ...decision, ...patch }]).state;
      assert.equal(state({}), "READY");
      assert.equal(state({ owner: "other" }), "REVIEW_REQUIRED");
      assert.equal(state({ expiresAt: new Date(limit + 1).toISOString() }), "REVIEW_REQUIRED");
      assert.equal(state({ expiresAt: new Date().toISOString() }), "REVIEW_REQUIRED");
      const next = f.make();
      const rebound = reuseResult(next, plan, result, next.integrity);
      const other = provider === "osv" ? "cloudflare" : "osv";
      const fresh = { [provider]: rebound, [other]: evidenceResult(f, next, other) };
      assert.equal(evaluate(next, fresh, new Date(), [decision]).state, "REVIEW_REQUIRED");
    }
  });
  await test("a completed standalone submission can fail intake for three independent reasons", async f => {
    const standalone = await setupRun(f);
    const { root, run } = runFixture(f, standalone);
    const originals = () => fs.readdirSync(root).sort().map(file => digest(readFile(path.join(root, file))));
    const before = originals();
    assert(checkCloudflare(standalone, root, standalone.integrity, run.integrity).checked);
    put(f.target, "generated.txt", "extra");
    const receiver = f.make({ auditRole: "receive-static", estimate: null, capabilities: {} });
    const files = fs.readdirSync(f.outputRoot);
    assert.throws(() => importCloudflare(receiver, root, receiver.integrity, run.integrity), /plan_mismatch/u);
    const receipt = json(path.join(f.outputRoot, fs.readdirSync(f.outputRoot).find(file => !files.includes(file))));
    const report = evaluate(receiver, {}, new Date(), [], receipt);
    assert.deepEqual(report.assessment.progress, { reported: "complete", intake: "rejected", overall: "BLOCKED" });
    assert.deepEqual(report.assessment.handoffIssues, ["request_or_role", "source_or_scope", "missing_estimate"]);
    assert.equal(receipt.execution, "incomplete_or_unknown");
    assert.deepEqual(originals(), before);
  });
  await test("intake diagnostics retain individual issues and never infer completion from rejection", f => {
    const plan = f.make();
    const inspect = fields => evaluate(plan, {}, new Date(), [], seal({ kind: "cloudflare-rejection",
      status: "plan_mismatch", planDigest: plan.integrity, ...fields })).assessment;
    for (const [reason, issue] of [["static_role_or_request_mismatch", "request_or_role"],
      ["contents_mismatch", "source_or_scope"], ["missing_estimate", "missing_estimate"]]) {
      assert.deepEqual(inspect({ reasons: [reason] }).handoffIssues, [issue]);
    }
    for (const status of ["interrupted", "incomplete", "complete"]) {
      assert.deepEqual(inspect({ reportedStatus: status }).progress, { reported: status, intake: "rejected", overall: "BLOCKED" });
    }
    assert.equal(inspect({ execution: "incomplete_or_unknown" }).progress.reported, "unknown");
    assert.equal(inspect({ execution: "reported_complete" }).progress.reported, "complete");
    assert.equal(evaluate(plan, {}).assessment.progress.intake, "not_submitted");
  });
  await test("same checkout does not establish who receives a review", async f => {
    const initial = await setupRun(f);
    const request = preflight(f.make({ estimate: initial.auditBudget.estimate, auditRole: "receive-static", capabilities: {} }));
    const exec = f.make({ request, estimate: null });
    assert(readiness(exec, request, true, authorization(exec, request)).externalReady);
    assert(!readiness(initial, request, true).externalReady);
    assert(!readiness(exec, preflight(initial), true).externalReady);
    assert(!readiness(exec, undefined, true).externalReady);
    const unrelated = seal({ ...request, auditBudget: { ...request.auditBudget, estimate: null },
      sourceIdentity: { ...request.sourceIdentity, contents: digest("other") } });
    const blocked = readiness(exec, unrelated, true, authorization(exec, request));
    assert(!blocked.externalReady);
    assert.deepEqual(blocked.issues.map(i => i.action), ["provide_estimated_request", "use_original_request",
      "compare_local_snapshots_including_untracked"]);
  });
  await test("full and delegated preflight refuse an estimate beyond either plan before dispatch", async f => {
    const p = await setupRun(f);
    const almost = new Date(Date.now() - 86400000 + 5000).toISOString();
    const plan = seal({ ...p, createdAt: almost });
    const request = preflight(plan);
    assert.equal(readiness(plan).timeWindow.action, "renew_plan_and_reapprove");
    assert.throws(() => startAudit(plan, plan.integrity, plan.sourceIdentity.commit, request,
      authorization(plan, request)), /renew_plan_and_reapprove/u);
    const receiver = seal({ ...f.make({ auditRole: "receive-static", estimate: p.auditBudget.estimate }), createdAt: almost });
    const issued = preflight(receiver);
    const exec = f.make({ request: issued, estimate: null });
    assert.equal(readiness(exec, issued).timeWindow.limiting, "receiver");
    assert.throws(() => startAudit(exec, exec.integrity, exec.sourceIdentity.commit, issued,
      authorization(exec, issued)), /renew_receiver_request/u);
    const fresh = seal({ ...p, createdAt: new Date(Date.now() - 86400000 + 55000).toISOString() });
    const r = preflight(fresh);
    const parent = startAudit(fresh, fresh.integrity, fresh.sourceIdentity.commit, r, authorization(fresh, r));
    assert(parent.progress().remainingMs <= 55000);
    assert(!parent.canFinish(56));
    assert.throws(() => parent.event({ ...launch("late"), reserveSeconds: 56 }), /time/u);
  });
  await test("earliest limit bounds running work, approval holds and remaining estimates", f => {
    const start = Date.now();
    let ms = 0;
    const budget = { ...f.make().auditBudget, controls: { maxWaitSeconds: 3600, maxElapsedSeconds: 4200,
      finishReserveSeconds: 5, checkAfterSeconds: 900 } };
    const make = limits => resourceClock(budget, reason => { throw Error(reason); }, () => digest("stable"),
      x => x, { wall: () => start + ms, mono: () => ms }, limits);
    const pause = { event: "pause", stopped: true, reason: "owner review", scope: "tests" };
    const resume = (challenge, remainingSeconds) => ({ event: "resume", remainingSeconds,
      decision: { challenge, approved: true, owner: "operator", reference: "approval", decidedAt: new Date(start + ms).toISOString() } });
    for (const key of ["plan","receiver","baseline","approval"]) {
      ms = 0;
      const clock = make({ plan: start + 2000000, [key]: start + 900000 });
      const { challenge } = clock.event(pause, 0);
      ms = 900000;
      assert.equal(clock.stop(), key + "_expired");
      assert.throws(() => clock.event(resume(challenge, 1)), /expired/u);
    }
    ms = 0;
    const late = make({ plan: start + 1200000 });
    const hold = late.event(pause, 0);
    ms = 610000;
    assert.throws(() => late.event(resume(hold.challenge, 1)), /renew_plan_and_reapprove/u);
    const update = make({ approval: start + ms + 800000 });
    const waiting = update.event(pause, 0);
    ms += 100000;
    assert.throws(() => update.event(resume(waiting.challenge, 750)), /renew_follow_up_approval/u);
    assert.equal(make({}).view(0, 0).timeWindow.limiting, "active");
    const elapsed = make({});
    elapsed.event(pause, 0);
    ms += 3500000;
    assert.equal(elapsed.view(0, 0).timeWindow.limiting, "elapsed");
  });
  await test("resource clock distinguishes approval, idle, service failure, limits and tampering", async f => {
    const policy = "docs/SECURITY_ASSURANCE.json";
    put(f.target, policy, { ...f.make().policy, auditResources: { fullSeconds: 7200, fullCalls: 128,
      maxWaitSeconds: 86400, maxElapsedSeconds: 93600, checkAfterSeconds: 900, finishReserveSeconds: 120 } });
    const plan = f.make(), budget = plan.auditBudget;
    assert.equal(preflight(plan).maxAgentInvocations, 128);
    assert.equal(budget.maxSeconds, 7200);
    assert.equal(preflight(plan).osvMaxSeconds, 900);
    assert.equal(f.make({ scopes: ["src"] }).auditBudget.maxAgentInvocations, 32);
    assert.equal(f.make({ scopes: ["src"] }).auditBudget.maxSeconds, 900);
    const start = Date.now();
    let ms = 0, state = digest("snapshot");
    const clock = () => resourceClock(budget, reason => { throw Error(reason); }, () => state, d => d,
      { mono: () => ms, wall: () => start + ms });
    const pause = { event: "pause", reason: "operator review", scope: "test authorization", stopped: true };
    const resume = challenge => ({ event: "resume", decision: { approved: true, owner: "owner", reference: "ref",
      challenge, decidedAt: new Date(start + ms).toISOString() } });
    ms = 3600000;
    const meter = clock();
    assert.equal(meter.active(), 0);
    ms += 601000;
    assert.equal(meter.view(1, 0).estimateStatus, "record_overrun");
    ms += 300000;
    assert.equal(meter.view(1, 0).estimateStatus, "reassess");
    assert(meter.view(1, 0).checkPending);
    assert.equal(meter.view(1, 0).tokens, null);
    assert.equal(meter.view(1, 0).remainingQuota, null);
    assert.throws(() => meter.event(pause, 1), /unsafe_pause/u);
    const { challenge } = meter.event(pause, 0);
    ms += 7200000;
    assert.equal(meter.active(), 901000);
    meter.event(resume(challenge), 0);
    const run = { resources: meter.record(), attempts: [], elapsedMs: meter.total(), completedAt: new Date(start + ms).toISOString() };
    assert.equal(verifiedWait(run, start + 3600000, budget, assert.fail), 7200000);
    assert.throws(() => verifiedWait({ ...run, resources: { ...run.resources, waitMs: 1 } }, start + 3600000, budget, assert.fail));
    assert.throws(() => verifiedWait({ ...run, attempts: [{ startedAt: new Date(start).toISOString(), endedAt: run.completedAt }] },
      start + 3600000, budget, assert.fail));
    for (const reason of ["429", "quota", "RESOURCE_EXHAUSTED", "network", "parent_lost", "agent_failed"])
      assert.throws(() => clock().event({ event: "service", reason }), /service_/u);
    const limited = resourceClock({ ...budget, controls: { ...budget.controls, maxTokens: 100 } },
      assert.fail, () => state, d => d, { mono: () => ms, wall: () => start + ms });
    assert.equal(limited.event({ event: "metrics", tokens: 75, remainingQuota: 10 }).tokens, 75);
    assert.throws(() => limited.event({ event: "metrics", tokens: 101 }), /tokens/u);
    const held = clock(), id = held.event(pause, 0).challenge;
    assert.throws(() => held.event(launch("bad")), /work_during_wait/u);
    assert.throws(() => held.event({ event: "resume", decision: { approved: false } }), /approval_denied/u);
    state = digest("changed");
    assert.throws(() => held.event(resume(id)), /changed_during_wait/u);
    ms += 6200000;
    assert.equal(meter.view(12, 0).preserveEvidence, true);
    assert.equal(meter.stop(), null);
    ms += 86400001;
    assert.equal(held.stop(), "approval_expired");
    assert.equal(meter.stop(), "time");
  });
  await test("resource control: parent handles live approval with no active agents and keeps the run importable", async f => {
    const initial = await setupRun(f);
    put(f.target, "docs/SECURITY_ASSURANCE.json", { ...initial.policy, auditResources: { maxWaitSeconds: 120 } });
    fixtureGit(f.target, "commit", "-qam", "limits");
    const plan = f.make({ estimate: initial.auditBudget.estimate }), request = preflight(plan);
    const save = (n, v) => put(f.outputRoot, n, v);
    const args = ["start-audit", "--plan", save("plan", plan), "--approve-plan", plan.integrity,
      "--expected-commit", plan.sourceIdentity.commit, "--request", save("request", request),
      "--authorization", save("auth", authorization(plan, request))];
    const child = spawn(process.execPath, [gateCli, ...args, "--directory", "live"]);
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const next = async () => JSON.parse((await lines.next()).value);
    const send = async row => { child.stdin.write(JSON.stringify(row) + "\n"); return next(); };
    try {
      assert.equal((await next()).status, "started");
      const { challenge } = await send({ event: "pause", stopped: true, scope: "approval", reason: "test" });
      save("approval", { challenge, approved: true, decidedAt: new Date().toISOString(), owner: plan.policy.owner, reference: "owner" });
      assert((await send({ event: "resume", decision: "approval" })).resumed);
      for (const row of [launch("1"), launch("2"), end("1"), end("2")]) assert((await send(row)).accepted);
      const source = cfReport(f, plan), root = path.join(f.outputRoot, "live");
      for (const name of fs.readdirSync(source)) if (name !== "run-metadata.json") fs.copyFileSync(path.join(source, name), path.join(root, name));
      const done = await send({ event: "finish", generateMetadata: true, target_execution_performed: false,
        execution_policy: "sandboxed-source-and-local-only" });
      assert.equal(done.status, "complete");
      assert.equal(importCloudflare(plan, root, plan.integrity, done.runDigest).state, "complete");
    } finally { child.stdin.end(); }
    for (const [directory, events, reason] of [["service", [{ event: "service", reason: "429" }], "service_429"],
      ["lost", [launch("lost")], "input_closed"], ["forged", [{ event: "finish", waitMs: 10 }], "invalid_finish"],
      ["money", [launch("one"), { ...end("one"), costYen: null }], "invalid_attempt_end"]]) {
      const command = spawnSync(process.execPath, [gateCli, ...args, "--directory", directory], { input: events.map(e => JSON.stringify(e) + "\n").join("") });
      assert.equal(command.status, 2);
      const stopped = json(path.join(f.outputRoot, directory, "audit-run.json"));
      assert.equal(stopped.status, "incomplete");
      assert.equal(stopped.stopReason, reason);
    }
  });
  for (const moved of [false, true, "delegated"]) await test(moved === "delegated" ?
    "external follow-up: separate clones, observer, descendants, isolated regression, receipt and gate" : moved ? "static relocation, two rounds, second move and tampering" :
    "596 files, shallow original, 1616 seconds and 28 calls: separate budget covers 46 changes in a second checkout", async f => {
    const policy = "docs/SECURITY_ASSURANCE.json";
    put(f.target, policy, { ...f.make().policy, codeAuditMaxSeconds: 1800 });
    if (moved) put(f.target, "package-lock.json", "{}");
    const size = snapshot(f.target, ["."]).entries.length;
    for (let i = 0; i < 596 - size; i++) put(f.target, "src/file" + i, "v1");
    const initial = await setupRun(f);
    fixtureGit(f.target, "commit", "--allow-empty", "-qm", "base");
    const clone = (name, shallow = false) => {
      const target = path.join(f.outputRoot, name);
      fixtureGit(f.target, "clone", "-q", "--no-local", ...(shallow ? ["--depth", "1"] : []), f.target, target);
      return target;
    };
    const originalTarget = clone("shallow", true);
    let candidate = clone("candidate");
    assert(fs.existsSync(path.join(originalTarget, ".git/shallow")));
    const outputRoot = fs.mkdtempSync(path.join(f.outputRoot, "old-"));
    const estimate = { ...initial.auditBudget.estimate, seconds: 1600, agentInvocations: 24 };
    const createdAt = new Date(Date.now() - 1700000).toISOString();
    const old = seal({ ...f.make({ target: originalTarget, outputRoot, estimate, auditRole: "receive-static", capabilities: {} }), createdAt });
    const request = preflight(old);
    const exec = seal({ ...f.make({ request, estimate: null, outputRoot }), createdAt });
    const findings = Array.from({ length: 7 }, (_, i) => ({ fingerprint: "F" + i,
      verdict: i === 6 ? "needs_validation" : "confirmed", severity: { overall_severity: "low" } }));
    const fixture = runFixture(f, exec, request, findings);
    const { root } = fixture;
    const ticket = seal({ ...fixture.ticket, startedAt: new Date(Date.parse(fixture.run.completedAt) - 1616043).toISOString() });
    const run = seal({ ...fixture.run, ticketDigest: ticket.integrity, elapsedMs: 1616043,
      attempts: Array.from({ length: 28 }, (_, i) => ({ ...fixture.run.attempts[i % 2], id: "try-" + i })) });
    put(root, "audit-ticket.json", ticket);
    put(root, "audit-run.json", run);
    put(root, "run-metadata.json", staticMetadata(exec, ticket, run));
    await installProvider(old, "cloudflare", old.integrity, f.fetch);
    const result = importCloudflare(old, root, old.integrity, run.integrity);
    assert.equal(result.usage.seconds, 1616.043);
    assert.equal(old.sourceEntries.length, 596);
    let P = fs.mkdtempSync(path.join(f.outputRoot, "private-"));
    const save = (n, data) => put(P, n, data);
    save("old", old);
    save("accepted", result);
    const base = { plan: "old", result: "accepted", runDigest: run.integrity };
    save("base", base);
    for (let i = 0; i < 32; i++) put(candidate, "src/file" + i, "v2");
    for (let i = 0; i < 13; i++) put(candidate, "test/" + i, "new");
    if (moved === "delegated") put(candidate, "test/0",
      'require("node:assert/strict").equal(require("node:fs").readFileSync(process.argv[2],"utf8"),"v2"); console.log("passed");');
    put(candidate, policy, { ...old.policy, auditResources: { fullSeconds: 7200, fullCalls: 128, followUpSeconds: 900, followUpCalls: 16, ...(moved ? { maxWaitSeconds: 120 } : {}) } });
    const commit = () => { fixtureGit(candidate, "add", "."); fixtureGit(candidate, "commit", "-qm", "candidate"); };
    commit();
    const make = (target = candidate) => f.make({ target, outputRoot: P, estimate, auditRole: "receive-static", capabilities: {} });
    let plan = make();
    save("plan", plan);
    const preview = (p = plan, b = "base", budget) => inspectStatic(p, b, undefined, [], new Date(), budget);
    let archive = outputRoot;
    const relocate = (head, overrides = {}, success = true) => {
      const args = { plan: path.join(P, "plan"), "approve-plan": plan.integrity, "static-base": "base",
        request: "issued", "archive-root": archive, "result-digest": result.integrity, "run-digest": run.integrity,
        "previous-move": base.relocation ?? "none", "history-head": head, owner: plan.policy.owner,
        reason: "private archive migration", confirm: "authorized-single-ledger", ...overrides };
      const cli = spawnSync(process.execPath, [gateCli, "relocate-static",
        ...Object.entries(args).flatMap(([k, v]) => ["--" + k, v])], { encoding: "utf8" });
      assert.equal(cli.status, success ? 0 : 1, cli.stderr || cli.stdout);
      if (success) return JSON.parse(cli.stdout);
    };
    const report = () => path.join(archive, path.basename(root), "REPORT.md");
    const originalReport = readFile(report());
    if (moved) {
      assert.equal(preview().delta.state, "supplementable");
      archive = outputRoot + "-restored";
      fs.renameSync(outputRoot, archive);
      assert(!fs.existsSync(outputRoot));
      fs.renameSync(candidate, candidate + "-restored");
      candidate += "-restored";
      plan = make();
      save("plan", plan);
      save("issued", request);
      assert.deepEqual(preview().reasons, ["invalid_original"]);
      const link = archive + "-link";
      fs.symlinkSync(archive, link);
      for (const override of [{ "archive-root": link }, { "archive-root": candidate }, { request: "../issued" },
        { confirm: "unknown" }, { "run-digest": digest("other") }, { "result-digest": digest("other") },
        { "history-head": digest("other") }, { "previous-move": digest("missing") }])
        relocate(result.integrity, override, false);
      fs.chmodSync(archive, 0o755);
      if (process.platform !== "win32") relocate(result.integrity, {}, false);
      fs.chmodSync(archive, 0o700);
      const checked = relocate(result.integrity);
      assert.equal(checked.rounds, 0);
      assert(!preview().delta);
      base.relocation = checked.relocation;
      save("base", base);
      assert.equal(preview().delta.state, "supplementable");
      assert.equal(evaluate(plan, { staticBase: "base" }).state, "BLOCKED");
      for (const entry of result.evidence) {
        const name = path.join(archive, path.relative(outputRoot, entry.path));
        const saved = readFile(name);
        fs.writeFileSync(name, "other audit");
        assert.equal(preview().missingOrChanged, path.basename(name));
        fs.writeFileSync(name, saved);
      }
      fs.renameSync(report(), report() + ".bak");
      assert(!preview().delta);
      fs.symlinkSync(report() + ".bak", report());
      assert(!preview().delta);
      fs.unlinkSync(report());
      fs.renameSync(report() + ".bak", report());
    }
    const first = preview();
    assert.deepEqual(first.reasons, ["supplement_required"], JSON.stringify(first.reasons));
    const { delta, resources } = first;
    assert.equal(delta.files.filter(e => e.kind === "tracked").length, 33);
    assert.equal(delta.files.filter(e => e.kind === "added").length, 13);
    assert.equal(first.findingIds.length, 7);
    assert.deepEqual(resources.available.shared, { seconds: 183, agentInvocations: 4, additionalCostYen: 0 });
    assert.equal(resources.canStart, false);
    const limits = { seconds: 600, agentInvocations: 8, additionalCostYen: 0 };
    const authorize = (view, changes = {}) => {
      save("approval", { approved: true, mode: "separate", purpose: "review 46 files", reference: "owner consent",
        owner: plan.policy.owner, previous: view.resources.previous, deltaDigest: view.delta.deltaDigest, estimate: limits,
        limits, approvedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString(), ...changes });
    };
    for (const change of [{ mode: "shared" }, { approved: false }, { previous: "wrong" },
      ...[{ seconds: 901 }, { agentInvocations: 17 }, { additionalCostYen: 1 }].map(row => ({ limits: { ...limits, ...row } }))]) {
      authorize(first, change);
      assert.equal(preview(plan, "base", "approval").resources.canStart, false);
    }
    const created = Date.parse(plan.createdAt);
    const nearExpiry = new Date(created + 86400000 - 300000);
    const estimate15 = { ...limits, seconds: 900 };
    authorize(first, { estimate: estimate15, limits: estimate15, expiresAt: new Date(created + 2 * 86400000).toISOString() });
    const late = inspectStatic(plan, "base", undefined, [], nearExpiry, "approval").resources;
    assert.equal(late.canStart, false);
    assert.equal(late.action, "renew_plan_and_reapprove");
    assert.equal(late.timeWindow.remainingMs, 300000);
    assert.equal(late.timeWindow.requiredMs, 900000);
    authorize(first, { expiresAt: new Date(created + 300000).toISOString() });
    assert.equal(preview(plan, "base", "approval").resources.action, "renew_follow_up_approval");
    authorize(first);
    assert.equal(preview(plan, "base", "approval").resources.canStart, true);
    const ref = (name, data) => ({ path: name, sha256: digest(readFile(save(name, data))) });
    if (moved === "delegated") {
      const keys = generateKeyPairSync("ed25519");
      const signBody = body => ({ ...body,
        signature: sign(null, Buffer.from(JSON.stringify(canonical(body))), keys.privateKey).toString("base64") });
      const remote = fs.mkdtempSync(path.join(f.outputRoot, "controller-"));
      const target = path.join(f.outputRoot, "auditor-checkout");
      fixtureGit(candidate, "clone", "-q", "--no-local", candidate, target);
      const context = put(remote, "context", { findings: first.findingIds });
      const suite = path.join(target, "test/0");
      const delegation = { coordinator: "auditor", developer: "developer", receiver: "receiver", service: "fixture",
        observerKey: keys.publicKey.export({ type: "spki", format: "der" }).toString("base64"),
        contextDigest: digest(readFile(context)), suiteDigest: digest(readFile(suite)) };
      authorize(first, { delegation });
      const argv = (cmd, opts) => [gateCli, cmd, ...Object.entries(opts).flatMap(([key,val]) => ["--" + key, val])];
      const cli = (cmd, opts, reject = false) => {
        const call = spawnSync(process.execPath, argv(cmd,opts), { encoding: "utf8", timeout: 15000 });
        assert.equal(call.status, reject ? 1 : 0, cmd + " " + call.stderr);
        if (reject && cmd === "start-followup") return;
        return JSON.parse(reject ? call.stderr : call.stdout);
      };
      const receiver = { plan: path.join(P,"plan"), "approve-plan": plan.integrity, "static-base": "base", budget: "approval" };
      const issue = { ...receiver, directory: "external-1" };
      cli("start-followup", issue, true);
      const refs = Object.fromEntries(["recognition","independence","parentMeasurement","originalPreservation",
        "allDispatches","failClosed","singleLedger","isolatedRegression","noReceiverAccess"].map(k => [k,digest(k)]));
      const qualificationBody = { kind: "external-followup-qualification-v1", eligible: true, ...refs,
        environmentDigest: digest("fixture environment"), scopeDigest: digest(delegation), planDigest: plan.integrity,
        previous: resources.previous, deltaDigest: delta.deltaDigest, verifiedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString() };
      const qualification = signBody(qualificationBody);
      assert.equal(cli("issue-followup",issue,true).reason, "qualification_unverified");
      for (const change of [{ eligible:false }, { expiresAt: plan.createdAt }, { allDispatches:null },
        { planDigest:digest("wrong") }, { scopeDigest:digest("other") }]) {
        authorize(first, { delegation, qualification: signBody({ ...qualificationBody,...change }) });
        assert.equal(preview(plan,"base","approval").resources.canStart,false);
        assert.equal(cli("issue-followup",issue,true).reason,"qualification_unverified");
      }
      const capped = path.join(f.outputRoot,"capped");
      fixtureGit(candidate,"clone","-q","--no-local",candidate,capped);
      put(capped,policy,{ ...plan.policy, auditResources: { ...plan.policy.auditResources, maxTokens: 10000 } });
      fixtureGit(capped,"commit","-qam","token cap");
      const limited = make(capped), before = preview(limited);
      authorize(before);
      assert.equal(preview(limited,"base","approval").resources.canStart,true);
      authorize(before, { delegation, qualification: signBody({ ...qualificationBody, planDigest:limited.integrity,
        deltaDigest:before.delta.deltaDigest, verifiedAt:new Date().toISOString() }) });
      const stopped = preview(limited,"base","approval").resources;
      assert.equal(stopped.canStart,false);
      assert.equal(stopped.action,"external_max_tokens_unsupported");
      assert.equal(cli("issue-followup",{ ...issue,plan:save("limited",limited),"approve-plan":limited.integrity },
        true).reason,"external_max_tokens_unsupported");
      authorize(first, { delegation, qualification, estimate: { ...limits, annotation: "not for export" } });
      cli("issue-followup", issue, true);
      assert(!fs.existsSync(path.join(P,"follow-up-" + resources.previous + ".json")));
      authorize(first, { delegation, qualification });
      assert(preview(plan,"base","approval").resources.canStart);
      const q = cli("issue-followup", issue);
      cli("issue-followup", issue, true);
      for (const secret of [archive, P, originalTarget, candidate, plan.policy.owner, "owner consent"])
        assert(!JSON.stringify(q).includes(secret));
      const local = { request: put(remote,"request",q), "request-digest": q.integrity, "output-root": remote, target, context };
      const grant = { kind: "external-followup-permit-v1", requestDigest: q.integrity, rootDigest: digest(remote),
        costConfirmation: { role: "executor", checkedBy: "observer", ref: "controlled", planDigest: q.integrity,
          surface: delegation.service, checkedAt: new Date().toISOString(), expiresAt: new Date(q.expires).toISOString(),
          limitYen: 0, contractCovered: true, meteredBlocked: true, autoPurchaseBlocked: true } };
      for (const k of ["recognition","independence","parentMeasurement","originalPreservation","allDispatches",
        "failClosed","singleLedger","isolatedRegression","noReceiverAccess"]) grant[k] = digest(k);
      const start = { ...local, permit: put(remote, "permit", signBody(grant)) };
      const badQ = seal({ ...q, budget: stopped.budget });
      assert.equal(cli("start-external-followup", { ...start, request:put(remote,"bad-request",badQ),
        "request-digest":badQ.integrity },true).reason,"external_max_tokens_unsupported");
      assert(!fs.existsSync(path.join(remote,"used-" + q.runId + ".json")));
      for (const change of [{ failClosed: null }, { rootDigest: digest(P) }, { allDispatches: false },
        { costConfirmation: { ...grant.costConfirmation, autoPurchaseBlocked: false } }])
        cli("start-external-followup", { ...start, permit: put(remote,"bad",signBody({ ...grant,...change })) }, true);
      cli("start-external-followup", { ...start, target: originalTarget }, true);
      cli("start-external-followup", { ...start, "request-digest": digest("wrong") }, true);
      cli("start-external-followup", { ...start, context: put(remote,"other","wrong") }, true);
      const child = spawn(process.execPath, argv("start-external-followup",start));
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      const next = async () => JSON.parse((await lines.next()).value);
      const send = async event => { child.stdin.write(JSON.stringify(event) + "\n"); return next(); };
      const dir = path.join(remote,q.runId), dispatches = [];
      const dispatch = async (id, parentId, role, agentId, retry = false, outcome = "success") => {
        const event = { ...launch(id), parentId, role, retry };
        if (retry) event.retryDecision = retryDecision("refusal");
        assert((await send(event)).accepted);
        dispatches.push({ id, parentId, role, retry, agentId, outcome, costYen: 0 });
        return async () => assert((await send({ ...end(id), agentId, outcome, ...(outcome === "refused" ? { failure: "child_not_started" } : {}) })).accepted);
      };
      let done;
      const deltaDigest = q.delta.deltaDigest;
      try {
        assert.equal((await next()).status, "started");
        cli("start-external-followup", start, true);
        const parent = await dispatch("root",null,"coordinator","auditor");
        const review = await dispatch("review","root","review","independent");
        await (await dispatch("refusal","review","test",null,false,"refused"))();
        const tested = await dispatch("test","review","test","runner",true);
        const input = path.join(target,"src/file1");
        const regression = spawnSync(process.execPath, ["--permission","--allow-fs-read=" + suite,"--allow-fs-read=" + input,suite,input],
          { cwd: remote, env: {}, encoding: "utf8" });
        assert.equal(regression.status, 0, regression.stderr);
        await tested();
        const shared = { deltaDigest, passed: true, affected: [...delta.files.map(x => x.path),"src/api.js"] };
        const people = { developer: "developer", receiver: "receiver", reviewer: "independent" };
        const basis = put(dir,"independence.json",{ ...people, deltaDigest, basis: "separate sessions" });
        put(dir,"review.json",{ ...shared,...people, results: "checked fixes", impact: "checked callers", independent: true,
          gaps: [], completedAt: new Date().toISOString(), independence: { path: q.directory + "/independence.json",
            sha256: digest(readFile(basis)) }, newFindings: [], resolutions: q.findingIds.map(id =>
            ({ id, path: "src/file1", resolved: true, results: "verified" })) });
        put(dir,"tests.json",{ ...shared, suiteDigest: delegation.suiteDigest, isolated: true,
          results: "exit 0", logDigest: digest(regression.stdout) });
        await review();
        await parent();
        done = await send({ event: "finish" });
        assert.equal(done.status, "complete", JSON.stringify(done));
      } finally { child.stdin.end(); }
      const observation = { kind: "external-followup-observation-v1", requestDigest: q.integrity, runDigest: done.runDigest,
        complete: true, singleUse: true, dispatches, isolated: true, suiteDigest: delegation.suiteDigest, logDigest: digest("passed\n") };
      for (const change of [{ dispatches: dispatches.slice(0,3) }, { dispatches: [...dispatches,dispatches[0]] },
        { complete: false }, { isolated: false }, { singleUse: false }, { runDigest: digest("other") }])
        cli("check-followup", { ...local, observation: put(remote,"bad",signBody({ ...observation,...change })) }, true);
      const returned = cli("check-followup", { ...local, observation: put(remote,"observation",signBody(observation)) });
      const intake = { ...receiver, "run-digest": done.runDigest, "request-digest": q.integrity, bundle: "bundle" };
      save("bundle",{ ...returned, observation: { ...returned.observation, signature: "wrong" } });
      cli("import-followup",intake,true);
      // An observation is necessary but cannot override the local contract.
      const { attempts, files } = returned.run;
      for (const bad of [
        { attempts: attempts.map((a,i) => i === 1 ? { ...a,agentId: "developer" } : a) },
        { attempts: attempts.map((a,i) => i === 3 ? { ...a,parentId: "missing" } : a) },
        { attempts: attempts.map((a,i) => i === 3 ? { ...a,costYen: 1 } : a) },
        { attempts: attempts.map((a,i) => i === 3 ? { ...a,costYen: null } : a) },
        { files: { ...files, "../outside": "other" } },
        { files: { ...files, "tests.json": JSON.stringify({ ...JSON.parse(files["tests.json"]), isolated: false }) } },
        { elapsedMs: 601000 }, { status: "incomplete" },
      ]) {
        const run = seal({ ...returned.run, ...bad });
        const observed = signBody({ ...observation, runDigest: run.integrity, dispatches: run.attempts.map(
          ({ id,parentId,role,retry,outcome,agentId,costYen }) => ({ id,parentId,role,retry,outcome,agentId,costYen })) });
        save("bundle", { run, observation: observed });
        cli("import-followup", { ...intake, "run-digest": run.integrity },true);
        assert(!fs.existsSync(path.join(P,q.directory)));
      }
      save("bundle", returned);
      cli("import-followup",{ ...intake,"run-digest": digest("other") },true);
      fs.writeFileSync(report(), "changed before import");
      cli("import-followup",intake,true);
      fs.writeFileSync(report(),originalReport);
      const lookup = { "output-root":P, plan:"plan", previous:q.previous, "request-digest":q.integrity,
        "run-digest":done.runDigest };
      assert.equal(cli("lookup-followup",lookup,true).reason,"receipt_unknown");
      const received = cli("import-followup",intake);
      const recovered = cli("lookup-followup",lookup);
      assert.deepEqual(recovered, { status:"receipt_verified",requestDigest:q.integrity,runDigest:done.runDigest,
        receiptDigest:received.run.runDigest,runId:q.runId,historicalOnly:true,retryAllowed:false });
      assert.deepEqual(cli("lookup-followup",{ ...lookup,"receipt-digest":received.run.runDigest }),recovered);
      for (const field of ["request-digest","run-digest","receipt-digest"])
        assert.equal(cli("lookup-followup",{ ...lookup,[field]:digest("other") },true).reason,"receipt_mismatch");
      const marker = path.join(P,received.run.path);
      fs.renameSync(marker,marker+".hold");
      assert.equal(cli("lookup-followup",lookup,true).reason,"receipt_unknown");
      fs.renameSync(marker+".hold",marker);
      cli("import-followup",intake,true);
      assert.deepEqual(received.inspection.reasons, ["owner_decision"]);
      assert.equal(received.inspection.resources.cumulative.agentInvocations,32);
      await installProvider(plan,"osv",plan.integrity,f.fetch);
      const db = fs.mkdtempSync(path.join(P,"osv-"));
      put(db,"osv.json",rawOsv(candidate));
      put(db,"osv-context.json",{ planDigest: plan.integrity, network: plan.network, databaseAt: new Date().toISOString(),
        exitCode: 0, inputs: plan.inputs, toolVersion: f.osv.version, toolDigest: f.osv.assets[0].sha256 });
      const runs = { staticBase: "base", supplement: received.decision, osv: importOsv(plan,db,plan.integrity) };
      assert.equal(evaluate(plan,runs).state,"BLOCKED");
      const statement = { digest: received.inspection.approvalDigest, owner: plan.policy.owner, accept: true, reason: "reviewed",
        decidedAt: new Date().toISOString(), expiresAt: new Date(Date.now()+3600000).toISOString() };
      save("adopt",{ ...json(path.join(P,received.decision)), approval: { ...statement, confirmation: ref("owner",statement) } });
      runs.supplement = "adopt";
      assert.equal(evaluate(plan,{ ...runs,osv: undefined }).state,"BLOCKED");
      assert.equal(evaluate(plan,runs).state,"READY");
      save("extended",{ ...base, history: [{ ...received.run, plan: "plan", decision: "adopt" }], historyHead: received.run.runDigest });
      assert.equal(preview(plan,"extended").resources.cumulative.agentInvocations,32);
      save(q.directory + "/external.json", { ...returned, observation: signBody({ ...observation,dispatches: [] }) });
      assert.equal(evaluate(plan,runs).state,"BLOCKED");
      assert(!preview(plan,"extended").resources);
      assert.equal(cli("lookup-followup",lookup,true).reason,"receipt_mismatch");
      save(q.directory + "/external.json",returned);
      const extended = json(path.join(P,"extended"));
      save("base", extended);
      fs.renameSync(archive, archive + "-after-import");
      archive += "-after-import";
      const nextMove = relocate(received.run.runDigest);
      assert.deepEqual(cli("lookup-followup",lookup),recovered);
      assert.equal(nextMove.cumulative.agentInvocations,32);
      assert.equal(nextMove.expiresAt,first.resources.expiresAt);
      save("base",{ ...extended,relocation: nextMove.relocation });
      assert.deepEqual(preview().reasons,["supplement_required"]);
      assert.equal(evaluate(plan,runs).state,"BLOCKED");
      return;
    }
    const execute = async (n, view, newFindings) => {
      const directory = "round-" + n;
      const child = spawn(process.execPath, [gateCli, "start-followup", "--plan", path.join(P, "plan"), "--approve-plan", plan.integrity,
        "--static-base", "base", "--budget", "approval", "--directory", directory]);
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      const next = async () => JSON.parse((await lines.next()).value);
      const send = async row => { child.stdin.write(JSON.stringify(row) + "\n"); return next(); };
      try {
        assert.equal((await next()).status, "started");
        if (moved) {
          const { challenge } = await send({ event: "pause", stopped: true, scope: "approval", reason: "test" });
          save(directory + "-consent", { challenge, approved: true, decidedAt: new Date().toISOString(),
            owner: plan.policy.owner, reference: "owner" });
          assert((await send({ event: "resume", decision: directory + "-consent", remainingSeconds: 30 })).resumed);
        }
        assert((await send(launch("x"))).accepted);
        const reviewer = "agent-x", developer = "developer", receiver = "receiver", deltaDigest = delta.deltaDigest;
        const common = { reviewer, independent: true, impact: "all callers checked", completedAt: new Date().toISOString() };
        const shared = { deltaDigest, passed: true, affected: [...delta.files.map(r => r.path), "src/api.js"] };
        const verification = ref(directory + "/review.json", { ...common, ...shared, developer, receiver, gaps: [],
          independence: ref(directory + "/independence", { deltaDigest, developer, receiver, reviewer, basis: "separate session" }),
          results: "reviewed", newFindings, resolutions: view.findingIds.map(id => ({ id, path: "src/file1", resolved: true, results: "verified" })) });
        const regression = ref(directory + "/tests.json", { ...shared, results: "tests passed" });
        assert((await send(end("x"))).accepted);
        const done = await send({ event: "finish" });
        assert.equal(done.status, "complete", JSON.stringify(done));
        const run = { path: directory + "/follow-up-run.json", runDigest: done.runDigest };
        const supplement = { ...delta, ...common, verification, regression, noGaps: true, run };
        save("decision", { supplement });
        const checked = inspectStatic(plan, "base", "decision");
        if (n === 1) assert(checked.reasons.includes("unresolved_finding"));
        else {
          assert.deepEqual(checked.reasons, ["owner_decision"]);
          const statement = { digest: checked.approvalDigest, owner: plan.policy.owner, accept: true, reason: "approved",
            decidedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString() };
          save("decision", { supplement, approval: { ...statement, confirmation: ref("confirmation", statement) } });
        }
        return run;
      } finally { child.stdin.end(); }
    };
    const prior = await execute(1, first, [{ id: "later", severity: "low", path: "src/file1", resolved: false }]);
    const history = { ...base, history: [{ ...prior, plan: "plan", decision: null }], historyHead: prior.runDigest };
    save("base", history);
    const previousRun = json(path.join(P, prior.path));
    const originalAttempt = previousRun.attempts[0];
    for (const change of [
      { elapsedMs: 601000 }, { attempts: Array.from({ length: 9 }, (_, i) => ({ ...originalAttempt, id: String(i) })) },
      { attempts: [{ ...originalAttempt, costYen: 1 }] }, { status: "incomplete" },
    ]) {
      const invalid = seal({ ...previousRun, ...change });
      save(prior.path, invalid);
      save("base", { ...history, history: [{ ...prior, plan: "plan", runDigest: invalid.integrity }], historyHead: invalid.integrity });
      assert.deepEqual(preview().reasons, ["invalid_follow_up_history"]);
    }
    save(prior.path, previousRun);
    save("base", history);
    const second = preview();
    assert(second.findingIds.includes("later"));
    assert.equal(second.resources.cumulative.agentInvocations, 29);
    assert.equal(preview(plan, "base", "approval").resources.canStart, false);
    authorize(second);
    const last = await execute(2, second, []);
    let osv;
    if (moved) {
      await installProvider(plan, "osv", plan.integrity, f.fetch);
      const dir = fs.mkdtempSync(path.join(P, "osv-"));
      put(dir, "osv.json", rawOsv(candidate));
      put(dir, "osv-context.json", { planDigest: plan.integrity, network: plan.network, databaseAt: new Date().toISOString(),
        exitCode: 0, inputs: plan.inputs, toolVersion: f.osv.version, toolDigest: f.osv.assets[0].sha256 });
      osv = importOsv(plan, dir, plan.integrity);
    } else osv = noDependencies(plan, "fixture", plan.integrity);
    const gate = evaluate(plan, { staticBase: "base", supplement: "decision", osv });
    assert.equal(gate.state, "READY", JSON.stringify(gate));
    assert.equal(gate.staticAudit.usage.agentInvocations, 30);
    assert.equal(first.resources.expiresAt, second.resources.expiresAt);
    assert.equal(snapshot(originalTarget, ["."]).fingerprint, old.sourceFingerprint);
    if (moved) {
      const complete = { ...history, history: [...history.history, { ...last, plan: "plan", decision: "decision" }],
        historyHead: last.runDigest };
      assert.equal(evaluate(plan, { staticBase: "base", supplement: "decision" }).state, "BLOCKED");
      fs.writeFileSync(report(), "changed after inspection");
      assert.equal(evaluate(plan, { staticBase: "base", supplement: "decision", osv }).state, "BLOCKED");
      fs.writeFileSync(report(), originalReport);
      fs.renameSync(P, P + "-again");
      P += "-again";
      fs.renameSync(archive, archive + "-again");
      archive += "-again";
      plan = make();
      save("new-plan", plan);
      const options = { plan: path.join(P, "new-plan") };
      relocate(prior.runDigest, options, false);
      save("base", complete);
      relocate(prior.runDigest, options, false);
      const firstMove = "static-move-" + result.integrity + "-1.json";
      fs.renameSync(path.join(P, firstMove), path.join(P, "hidden"));
      const { relocation, ...withoutMove } = complete;
      save("base", withoutMove);
      relocate(last.runDigest, { ...options, "previous-move": "none" }, false);
      fs.renameSync(path.join(P, "hidden"), path.join(P, firstMove));
      save("base", complete);
      const checked = relocate(last.runDigest, options);
      assert.equal(checked.rounds, 2);
      assert.deepEqual(checked.cumulative, gate.staticAudit.usage);
      assert.equal(checked.expiresAt, first.resources.expiresAt);
      complete.relocation = checked.relocation;
      save("base", complete);
      const third = preview();
      assert.deepEqual(third.reasons, ["supplement_required"]);
      assert(third.findingIds.includes("later"));
      assert.equal(third.resources.cumulative.agentInvocations, 30);
      assert.equal(preview(plan, "base", "approval").resources.canStart, false);
      assert.equal(inspectStatic(plan, "base", "decision").state, "BLOCKED");
      assert.deepEqual(inspectStatic(plan, "base", undefined, [], new Date(checked.expiresAt)).reasons, ["stale_baseline"]);
      for (const name of ["follow-up-" + result.integrity + ".json", "plan", "round-1/review.json",
        "round-1/tests.json", "round-2/follow-up-ticket.json", "round-1/independence", "decision", "confirmation",
        prior.path, last.path, checked.name, "issued"]) {
        const full = path.join(P, name);
        fs.renameSync(full, full + ".bak");
        assert(!preview().resources, name);
        fs.renameSync(full + ".bak", full);
      }
      save("base", { ...complete, history: [], historyHead: result.integrity });
      assert(!preview().resources);
      save("base", complete);
      const fork = save("follow-up-" + digest("other") + ".json", { directory: "round-1", runId: previousRun.runId });
      assert(!preview().resources);
      fs.unlinkSync(fork);
      authorize(third);
      assert(preview(plan, "base", "approval").resources.canStart);
      const start = [gateCli, "start-followup", "--plan", options.plan, "--approve-plan", plan.integrity,
        "--static-base", "base", "--budget", "approval", "--directory", "round-3"];
      fs.writeFileSync(report(), "changed before start");
      assert.equal(spawnSync(process.execPath, start).status, 1);
      fs.writeFileSync(report(), originalReport);
      const child = spawn(process.execPath, start);
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
      const next = async () => JSON.parse((await lines.next()).value);
      try {
        assert.equal((await next()).status, "started");
        for (const event of [launch("x"), end("x")]) {
          child.stdin.write(JSON.stringify(event) + "\n");
          assert((await next()).accepted);
        }
        save("round-3/review.json", { reviewer: "agent-x", deltaDigest: third.delta.deltaDigest, newFindings: [] });
        save("round-3/tests.json", { deltaDigest: third.delta.deltaDigest });
        fs.writeFileSync(report(), "changed before finish");
        child.stdin.write('{"event":"finish"}\n');
        assert.equal((await next()).stopReason, "review_or_binding_unverified");
      } finally { child.stdin.end(); }
      fs.writeFileSync(report(), originalReport);
      assert(!preview().resources);
      return;
    }
    save("base", { ...history, historyHead: digest("wrong") });
    assert.deepEqual(preview().reasons, ["invalid_follow_up_history"]);
    save("base", base);
    assert.equal(preview(plan, "base", "approval").resources.canStart, false);
    const over = seal({ ...result, usage: { ...result.usage, seconds: 1801 } });
    save("accepted", over);
    assert.deepEqual(preview().reasons, ["invalid_original"]);
    save("accepted", result);
    const { sourceEntries, ...missing } = old;
    save("old", seal(missing));
    assert.deepEqual(preview().reasons, ["restore_original_inventory"]);
    save("old", old);
    put(candidate, policy, { ...plan.policy, owner: "other" });
    assert.deepEqual(preview(make()).reasons, ["incompatible_policy_or_tools"]);
    put(candidate, policy, plan.policy);
    const shallow = path.join(f.outputRoot, "insufficient");
    fixtureGit(candidate, "clone", "--no-local", "--depth", "1", "-q", candidate, shallow);
    assert.equal(preview(make(shallow)).delta.reason, "restore_original_commit");
    fixtureGit(shallow, "fetch", "-q", "--unshallow");
    assert.equal(preview(make(shallow)).delta.state, "supplementable");
    put(candidate, "undeclared", "output");
    assert.equal(preview(make()).delta.reason, "unknown_origin");
    fs.unlinkSync(path.join(candidate, "undeclared"));
    fs.chmodSync(path.join(candidate, "src/file1"), 0o755);
    assert.equal(preview(make()).delta.reason, "mode_changed");
    fs.chmodSync(path.join(candidate, "src/file1"), 0o644);
    fixtureGit(candidate, "mv", "src/file1", "src/renamed");
    commit();
    assert.equal(preview(make()).delta.state, "full_review");
    fixtureGit(candidate, "checkout", "--orphan", "unrelated");
    commit();
    assert.equal(preview(make()).delta.reason, "unrelated_history");
  });
  await test("planned external-static: unchanged runtime evidence needs complete independent observations", async f => {
    put(f.target, "src/caller.js", 'export { get } from "./api.js";');
    put(f.target, "package-lock.json", "{}");
    const { estimate } = (await setupRun(f)).auditBudget;
    const receiver = () => f.make({ estimate, auditRole: "receive-static", capabilities: {} });
    const old = receiver(), request = preflight(old);
    const target = path.join(f.outputRoot, "clone");
    fixtureGit(f.target, "clone", "-q", "--no-local", f.target, target);
    const exec = f.make({ target, request, estimate: null, outputRoot: fs.mkdtempSync(path.join(f.outputRoot, "run-")) });
    await installProvider(exec, "cloudflare", exec.integrity, f.fetch);
    const { root, ticket, run } = runFixture(f, exec, request, [
      { fingerprint: "F1", verdict: "needs_validation" },
      { fingerprint: "F2", verdict: "needs_validation" },
    ]);
    put(root, "run-metadata.json", staticMetadata(exec, ticket, run));
    const original = importCloudflare(old, root, old.integrity, run.integrity);
    assert.equal(evaluate(old, { cloudflare: original, osv: evidenceResult(f, old, "osv") }).state, "BLOCKED");
    const save = (name, data) => put(f.outputRoot, name, data);
    save("old", old);
    save("accepted", original);
    save("base", { plan: "old", result: "accepted", runDigest: run.integrity });
    assert.equal(inspectStatic(receiver(), "base").delta.reason, "no_verifiable_change");
    const scope = { environment: "private", version: "build-1", owner: old.policy.owner,
      resultDigest: original.integrity, sourceFingerprint: old.sourceFingerprint, distribution: "all tracked files",
      findings: ["F1", "F2"].map(id => ({ id, runtimeOnly: true, path: "src/api.js", basis: "configuration",
        conditions: [{ key: "access", expected: "private", availableAt: "test", requiredAt: "release" }] })) };
    const runtime = { path: "scope", sha256: digest(readFile(save("scope", scope))) };
    save("base", { plan: "old", result: "accepted", runDigest: run.integrity, runtime });
    const regressionRun = { status: 0 };
    const plan = receiver();
    await installProvider(plan, "osv", plan.integrity, f.fetch);
    const dir = fs.mkdtempSync(path.join(f.outputRoot, "osv-"));
    put(dir, "osv.json", rawOsv(f.target));
    put(dir, "osv-context.json", { planDigest: plan.integrity, network: plan.network, databaseAt: new Date().toISOString(),
      exitCode: 0, inputs: plan.inputs, toolVersion: f.osv.version, toolDigest: f.osv.assets[0].sha256 });
    const runs = { staticBase: "base", osv: importOsv(plan, dir, plan.integrity) };
    const preview = inspectStatic(plan, "base");
    assert.deepEqual(preview.reasons, ["supplement_required"]);
    assert.deepEqual(preview.findingIds, ["F1", "F2"]);
    assert.equal(evaluate(plan, runs).state, "BLOCKED");
    const ref = (path, data) => ({ path, sha256: digest(readFile(save(path, data))) });
    const { delta } = preview;
    const limits = { seconds: 20, agentInvocations: 2, additionalCostYen: 0 };
    function authorize(view, mode = "shared", cap = limits) {
      return { mode, approved: true, reference: "private consent", purpose: "verify fixes", owner: plan.policy.owner,
        previous: view.resources.previous, deltaDigest: view.delta.deltaDigest, approvedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(), limits: cap, estimate: cap };
    }
    const auth = authorize(preview);
    save("budget", auth);
    const inspectBudget = (p = plan, base = "base") => inspectStatic(p, base, undefined, [], new Date(), "budget");
    const planned = inspectBudget();
    assert.equal(planned.resources.canStart, true, JSON.stringify(planned));
    const measured = (view, reviewer, at, supplement, findings, change = {}) => seal({
      kind: "static-follow-up-v1", runId: "test-round", planDigest: view.planDigest ?? plan.integrity, original: original.integrity,
      deltaDigest: view.delta.deltaDigest, authorization: view.resources.authorization, budget: view.resources.budget,
      startedAt: at, completedAt: at, elapsedMs: 1, resources: { waitMs: 0, waits: [], tokens: null },
      attempts: [{ id: "a", agentId: reviewer, outcome: "success", startedAt: at, endedAt: at, costYen: 0 }],
      status: "complete", stopReason: null, reviewer, verification: supplement.verification.sha256,
      regression: supplement.regression.sha256, findingIds: findings.map(f => f.id), ...change });
    const common = { reviewer: "independent", completedAt: new Date().toISOString(), impact: "checked callers", independent: true };
    const shared = { deltaDigest: delta.deltaDigest, affected: ["src/api.js", "src/caller.js"], passed: true };
    const verification = { completeDistribution: true, runtimeOnly: true, ...common, ...shared, results: "checked both fixes", gaps: [], developer: "dev", receiver: "intake",
      independence: ref("sessions", { deltaDigest: delta.deltaDigest, reviewer: common.reviewer, developer: "dev", receiver: "intake", basis: "separate session" }), usage: { seconds: 1, agentInvocations: 1, additionalCostYen: 0 },
      resolutions: preview.findingIds.map(id => ({ id, resolved: true, path: "src/api.js", results: "checked settings",
        observations: [ref(id, { id, key: "access", expected: "private", observed: "private", method: "read-only probe",
          kind: "direct", collector: "ops", environment: scope.environment, version: scope.version,
          sourceFingerprint: scope.sourceFingerprint, observedAt: common.completedAt,
          expiresAt: new Date(Date.now()+60000).toISOString() })] })), newFindings: [] };
    const regression = { ...shared, results: "node test.js exit " + regressionRun.status };
    runs.supplement = "decision";
    function prepare(changes = {}, tests = {}, override = {}) {
      const supplement = { ...delta, ...common, noGaps: true, verification: ref("review", { ...verification, ...changes }),
        regression: ref("tests", { ...regression, ...tests }) };
      const measurement = measured(planned, common.reviewer, common.completedAt, supplement, changes.newFindings ?? []);
      save("follow-up-" + original.integrity + ".json", { directory: "synthetic", runId: measurement.runId });
      const keys = ["kind", "runId", "planDigest", "original", "deltaDigest", "authorization", "budget", "startedAt"];
      save("synthetic/follow-up-ticket.json", seal(Object.fromEntries(keys.map(k => [k, measurement[k]]))));
      save("synthetic/review.json", { ...verification, ...changes });
      save("synthetic/tests.json", { ...regression, ...tests });
      save("synthetic/follow-up-run.json", measurement);
      supplement.run = { path: "synthetic/follow-up-run.json", runDigest: measurement.integrity };
      save("decision", { supplement });
      const { approvalDigest } = inspectStatic(plan, "base", "decision");
      const statement = { digest: approvalDigest, owner: plan.policy.owner, accept: true,
        reason: "checked originals", decidedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(), ...override };
      save("decision", { supplement, approval: { ...statement, confirmation: ref("owner", statement) } });
      return evaluate(plan, runs);
    }
    const [one, two] = verification.resolutions;
    const initial = evaluate(plan, { ...runs, supplement: undefined });
    assert.equal(initial.stages.testAuthorization, "blocked");
    const testPermission = ref("permission", { owner: plan.policy.owner, planDigest: plan.integrity, scopeDigest: runtime.sha256,
      isolated: true, ownerOnly: true, syntheticOnly: true, rollback: "remove version", reference: "owner record",
      approvedAt: plan.createdAt, expiresAt: new Date(Date.now()+60000).toISOString() });
    save("base", { plan: "old", result: "accepted", runDigest: run.integrity, runtime, testPermission });
    const authorized = evaluate(plan, { ...runs, supplement: undefined });
    assert.equal(authorized.stages.testAuthorization, "owner_only_synthetic", JSON.stringify(authorized));
    assert.equal(authorized.state, "BLOCKED");
    assert.equal(prepare({ resolutions: [one] }).state, "BLOCKED");
    assert.deepEqual(inspectStatic(plan, "base", "decision").remaining, ["F2"]);
    assert.equal(prepare({ resolutions: [one, one] }).state, "BLOCKED");
    assert.equal(prepare({ runtimeOnly: false }).state, "BLOCKED");
    assert.equal(prepare({ resolutions: [one, { ...two, observations: [] }] }).state, "BLOCKED");
    const obs = json(path.join(f.outputRoot, "F2"));
    for (const bad of [{ environment: "other" }, { version: "wrong" }, { kind: "inferred" },
      { collector: common.reviewer }, { expiresAt: common.completedAt }]) {
      const observations = [ref("other", { ...obs, ...bad })];
      assert.equal(prepare({ resolutions: [one, { ...two, observations }] }).state, "BLOCKED");
    }
    const ready = prepare();
    assert.equal(ready.state, "READY", JSON.stringify(ready));
    assert.equal(ready.stages.publishAuthorized, false);
    assert.equal(evaluate(plan, { ...runs, osv: seal({ ...runs.osv, reusedFromPlan: old.integrity }) }).state, "BLOCKED");
    save("F2", {});
    assert.equal(evaluate(plan, runs).state, "BLOCKED");
    assert.deepEqual(json(path.join(f.outputRoot, "accepted")), original);
    fs.unlinkSync(path.join(f.target, "src/caller.js"));
    put(f.target,"src/output.js","generated");
    const inventory = receiver().followUpEligibility;
    assert.deepEqual(inventory.missing, ["src/caller.js"]);
    assert.deepEqual(inventory.candidateOnly, ["src/output.js"]);
    fixtureGit(f.target,"add","-A");
    assert.equal(receiver().followUpEligibility.reason, "resolve_index_changes");
  });
  await test("retry requires prior permission, definite child failure and remaining reservations", async f => {
    const plan = await setupRun(f), request = preflight(plan);
    const begin = () => startAudit(plan, plan.integrity, plan.sourceIdentity.commit, request, authorization(plan, request));
    const first = begin();
    first.event(launch("failed"));
    first.event({ ...end("failed"), outcome: "failed", httpStatus: 404, failure: "child_not_started" });
    const retry = { ...launch("second"), retry: true, retryDecision: retryDecision("failed") };
    for (const change of [{ approved: false }, { parentHealthy: false }, { terminated: false }, { failedId: "wrong" }])
      assert.throws(() => first.event({ ...retry, retryDecision: { ...retry.retryDecision, ...change } }), /retry_not_authorized/);
    for (const change of [{ reserveSeconds: 9999 }, { reserveYen: 1 }]) assert.throws(() => first.event({ ...retry, ...change }));
    first.event(retry);
    first.event(end("second"));
    assert.equal(first.tracker.attempts.length, 2);
    for (const httpStatus of [404, 429]) {
      const session = begin();
      session.event(launch("failed"));
      assert.throws(() => session.event({ ...end("failed"), outcome: "unknown", httpStatus }), /preserve/);
      assert.throws(() => session.event(retry), /preserve/);
    }
  });
  await test("planned external-static: accepted baseline plus independent fix review reaches READY only for the bound release", async f => {
    put(f.target, "src/caller.js", 'export { get } from "./api.js";');
    put(f.target, "package-lock.json", "{}");
    const { estimate } = (await setupRun(f)).auditBudget;
    const receiver = () => f.make({ estimate, auditRole: "receive-static", capabilities: {} });
    const old = receiver(), request = preflight(old);
    const target = path.join(f.outputRoot, "clone");
    fixtureGit(f.target, "clone", "-q", "--no-local", f.target, target);
    const exec = f.make({ target, request, estimate: null, outputRoot: fs.mkdtempSync(path.join(f.outputRoot, "run-")) });
    await installProvider(exec, "cloudflare", exec.integrity, f.fetch);
    const { root, ticket, run } = runFixture(f, exec, request, [
      { fingerprint: "F1", verdict: "confirmed", severity: { overall_severity: "high" } },
      { fingerprint: "F2", verdict: "needs_validation" },
    ]);
    put(root, "run-metadata.json", staticMetadata(exec, ticket, run));
    const original = importCloudflare(old, root, old.integrity, run.integrity);
    assert.equal(evaluate(old, { cloudflare: original, osv: evidenceResult(f, old, "osv") }).state, "BLOCKED");
    const save = (name, data) => put(f.outputRoot, name, data);
    save("old", old);
    save("accepted", original);
    save("base", { plan: "old", result: "accepted", runDigest: run.integrity });
    const commit = () => { fixtureGit(f.target, "add", "-A", "src/api.js", "test.js"); fixtureGit(f.target, "commit", "-qm", "fix"); };
    put(f.target, "src/api.js", "export const get = () => null;");
    put(f.target, "test.js", 'import { get } from "./src/caller.js"; import assert from "node:assert/strict"; assert.equal(get({}, {}), null);');
    const regressionRun = spawnSync(process.execPath, ["test.js"], { cwd: f.target });
    assert.equal(regressionRun.status, 0);
    commit();
    const plan = receiver();
    await installProvider(plan, "osv", plan.integrity, f.fetch);
    const dir = fs.mkdtempSync(path.join(f.outputRoot, "osv-"));
    put(dir, "osv.json", rawOsv(f.target));
    put(dir, "osv-context.json", { planDigest: plan.integrity, network: plan.network, databaseAt: new Date().toISOString(),
      exitCode: 0, inputs: plan.inputs, toolVersion: f.osv.version, toolDigest: f.osv.assets[0].sha256 });
    const runs = { staticBase: "base", osv: importOsv(plan, dir, plan.integrity) };
    const preview = inspectStatic(plan, "base");
    assert.deepEqual(preview.reasons, ["supplement_required"]);
    assert.deepEqual(preview.findingIds, ["F1", "F2"]);
    assert.equal(evaluate(plan, runs).state, "BLOCKED");
    const ref = (path, data) => ({ path, sha256: digest(readFile(save(path, data))) });
    const { delta } = preview;
    const limits = { seconds: 20, agentInvocations: 2, additionalCostYen: 0 };
    function authorize(view, mode = "shared", cap = limits) {
      return { mode, approved: true, reference: "private consent", purpose: "verify fixes", owner: plan.policy.owner,
        previous: view.resources.previous, deltaDigest: view.delta.deltaDigest, approvedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(), limits: cap, estimate: cap };
    }
    const auth = authorize(preview);
    save("budget", auth);
    const inspectBudget = (p = plan, base = "base") => inspectStatic(p, base, undefined, [], new Date(), "budget");
    const planned = inspectBudget();
    assert.equal(planned.resources.canStart, true, JSON.stringify(planned));
    const measured = (view, reviewer, at, supplement, findings, change = {}) => seal({
      kind: "static-follow-up-v1", runId: "test-round", planDigest: view.planDigest ?? plan.integrity, original: original.integrity,
      deltaDigest: view.delta.deltaDigest, authorization: view.resources.authorization, budget: view.resources.budget,
      startedAt: at, completedAt: at, elapsedMs: 1, resources: { waitMs: 0, waits: [], tokens: null },
      attempts: [{ id: "a", agentId: reviewer, outcome: "success", startedAt: at, endedAt: at, costYen: 0 }],
      status: "complete", stopReason: null, reviewer, verification: supplement.verification.sha256,
      regression: supplement.regression.sha256, findingIds: findings.map(f => f.id), ...change });
    const common = { reviewer: "independent", completedAt: new Date().toISOString(), impact: "checked callers", independent: true };
    const shared = { deltaDigest: delta.deltaDigest, affected: ["src/api.js", "test.js", "src/caller.js"], passed: true };
    const verification = { ...common, ...shared, results: "checked both fixes", gaps: [], developer: "dev", receiver: "intake",
      independence: ref("sessions", { deltaDigest: delta.deltaDigest, reviewer: common.reviewer, developer: "dev", receiver: "intake", basis: "separate session" }), usage: { seconds: 1, agentInvocations: 1, additionalCostYen: 0 },
      resolutions: preview.findingIds.map(id => ({ id, resolved: true, path: "src/api.js", results: "checked fix" })), newFindings: [] };
    const regression = { ...shared, results: "node test.js exit " + regressionRun.status };
    runs.supplement = "decision";
    function prepare(changes = {}, tests = {}, override = {}) {
      const supplement = { ...delta, ...common, noGaps: true, verification: ref("review", { ...verification, ...changes }),
        regression: ref("tests", { ...regression, ...tests }) };
      const measurement = measured(planned, common.reviewer, common.completedAt, supplement, changes.newFindings ?? []);
      save("follow-up-" + original.integrity + ".json", { directory: "synthetic", runId: measurement.runId });
      const keys = ["kind", "runId", "planDigest", "original", "deltaDigest", "authorization", "budget", "startedAt"];
      save("synthetic/follow-up-ticket.json", seal(Object.fromEntries(keys.map(k => [k, measurement[k]]))));
      save("synthetic/review.json", { ...verification, ...changes });
      save("synthetic/tests.json", { ...regression, ...tests });
      save("synthetic/follow-up-run.json", measurement);
      supplement.run = { path: "synthetic/follow-up-run.json", runDigest: measurement.integrity };
      save("decision", { supplement });
      const { approvalDigest } = inspectStatic(plan, "base", "decision");
      const statement = { digest: approvalDigest, owner: plan.policy.owner, accept: true,
        reason: "checked originals", decidedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600000).toISOString(), ...override };
      save("decision", { supplement, approval: { ...statement, confirmation: ref("owner", statement) } });
      return evaluate(plan, runs);
    }
    const inspect = spawnSync(process.execPath, [gateCli, "inspect-static", "--plan", save("fixed.json", plan), "--static-base", "base"], { encoding: "utf8" });
    assert.equal(inspect.status, 0, inspect.stderr);
    assert.deepEqual(JSON.parse(inspect.stdout), preview);
    assert.equal(prepare({ usage: { ...verification.usage, seconds: 999999 } }).state, "BLOCKED");
    assert.equal(prepare({ usage: { ...verification.usage, agentInvocations: 32 } }).state, "BLOCKED");
    assert.equal(prepare({ resolutions: [verification.resolutions[0], verification.resolutions[0]] }).state, "BLOCKED");
    assert.equal(prepare({ resolutions: [{ ...verification.resolutions[0], resolved:false }, verification.resolutions[1]] }).state, "BLOCKED");
    assert.equal(prepare({}, { deltaDigest: "other" }).state, "BLOCKED");
    assert.equal(prepare({}, { affected: shared.affected.slice(1) }).state, "BLOCKED");
    assert.equal(prepare({}, {}, { expiresAt: new Date(Date.now() + 800 * 3600000).toISOString() }).state, "BLOCKED");
    save("bad", { plan: "old", result: "accepted", runDigest: digest("other") });
    assert.equal(evaluate(plan, { ...runs, staticBase: "bad" }).state, "BLOCKED");
    assert.equal(evaluate(plan, { ...runs, supplement: "missing" }).state, "BLOCKED");
    assert.equal(evaluate(plan, { ...runs, osv: evidenceResult(f, old, "osv") }).state, "BLOCKED");
    const ready = prepare();
    assert.equal(ready.state, "READY", JSON.stringify(ready));
    const cli = spawnSync(process.execPath, [gateCli, "gate", "--plan", save("plan", plan), "--static-base", "base",
      "--supplement", "decision", "--osv-result", save("osv", runs.osv)], { encoding: "utf8" });
    assert.equal(cli.status, 0, cli.stderr || cli.stdout);
    assert.equal(JSON.parse(cli.stdout).state, "READY");
    for (const changes of [{ developer: common.reviewer }, { receiver: common.reviewer }, { independent: false },
      { resolutions: [] }, { resolutions: verification.resolutions.slice(1) }, { newFindings: [{ id: "F3" }] },
      { usage: { ...verification.usage, additionalCostYen: 1 } }, { gaps: ["unreviewed"] }, { independence: null }])
      assert.equal(prepare(changes).state, "BLOCKED");
    for (const affected of [["src/api.js", "test.js"], shared.affected.slice(1)])
      assert.equal(prepare({ affected }, { affected }).state, "BLOCKED");
    assert.equal(prepare({ newFindings: [{ id: "F3", severity: "high", path: "src/api.js", resolved: true,
      results: "verified on fixed commit", evidence: ref("F3", "independent retest") }] }).state, "READY");
    assert.equal(prepare({}, { passed: false }).state, "BLOCKED");
    assert.equal(prepare({}, {}, { expiresAt: new Date(Date.now() - 1000).toISOString() }).state, "BLOCKED");
    assert.equal(prepare({}, {}, { owner: "other" }).state, "BLOCKED");
    assert.equal(prepare({}, {}, { digest: "other" }).state, "BLOCKED");
    prepare();
    assert.equal(evaluate(plan, { ...runs, osv: undefined }).state, "BLOCKED");
    assert.equal(evaluate(plan, { ...runs, cloudflare: original }).state, "BLOCKED");
    assert.deepEqual(inspectStatic(plan, "base", "decision", [], new Date(Date.now() + 800 * 3600000)).reasons, ["stale_baseline"]);
    save("owner", { accept: true });
    assert.equal(evaluate(plan, runs).state, "BLOCKED");
    prepare();
    save("tests", "changed");
    assert.equal(evaluate(plan, runs).state, "BLOCKED");
    prepare();
    assert.deepEqual(json(path.join(f.outputRoot, "accepted")), original);
    put(f.target, "src/api.js", "second fix");
    assert.throws(() => evaluate(plan, runs), /Stale/u);
    commit();
    assert.equal(inspectStatic(receiver(), "base", "decision").state, "BLOCKED");
    fs.unlinkSync(path.join(f.target, "test.js"));
    fs.unlinkSync(path.join(f.target, "src/api.js"));
    commit();
    assert.deepEqual(inspectStatic(receiver(), "base").reasons, ["full_review_required"]);
    put(root, "REPORT.md", "tampered");
    assert.deepEqual(inspectStatic(receiver(), "base").reasons, ["invalid_original"]);
  });
  await test("receiver without execution capabilities imports only its own static request", async f => {
    const estimate = (await setupRun(f)).auditBudget.estimate;
    const receiver = () => f.make({ estimate, auditRole: "receive-static", capabilities: {} });
    const plan = receiver(), request = preflight(plan);
    assert.deepEqual(readiness(plan).issues, []);
    const target = path.join(f.outputRoot, "other");
    fixtureGit(f.target, "clone", "-q", "--no-local", f.target, target);
    const opts = { request, estimate: null, target, outputRoot: fs.mkdtempSync(path.join(f.outputRoot, "run-")) };
    const exec = f.make(opts);
    await installProvider(exec, "cloudflare", exec.integrity, f.fetch);
    assert.deepEqual(readiness(exec, request, true, authorization(exec, request)).issues, []);
    assert.deepEqual(exec.auditBudget, plan.auditBudget);
    assert.throws(() => f.make({ ...opts, estimate }), /conflicting/u);
    const start = (p, r, mode = "static") => startAudit(p, p.integrity, p.sourceIdentity.commit, r, { ...authorization(p, r), mode });
    for (const key of ["independentAgents", "skillRecognized"]) {
      const limited = f.make({ ...opts, capabilities: { ...exec.capabilities, [key]: false } });
      assert.equal(readiness(limited, request, true, authorization(limited, request)).issues.length, 1);
      assert.throws(() => start(limited, request), /missing_capability/u);
    }
    assert.throws(() => start(plan, request), /static_role/u);
    assert.throws(() => start(exec, request, "sandbox"), /static_role/u);
    const other = receiver();
    assert.throws(() => start(exec, preflight(other)), /static_role/u);
    const { root, run, ticket } = runFixture(f, exec, request);
    put(root, "run-metadata.json", staticMetadata(exec, ticket, run));
    assert(checkCloudflare(exec, root, exec.integrity, run.integrity).checked);
    const receive = (p, proof = run.integrity) => importCloudflare(p, root, p.integrity, proof);
    assert.throws(() => receive(other), /static_role/u);
    assert.throws(() => receive(exec), /wrong_audit_role/u);
    assert.throws(() => receive(plan, "wrong"), /unconfirmed_parent_record/u);
    const cloudflare = receive(plan);
    const gate = evaluate(plan, { cloudflare, osv: evidenceResult(f, plan, "osv") });
    assert.equal(gate.state, "READY");
    assert.deepEqual(gate.assessment.progress, { reported: "complete", intake: "accepted", overall: "READY" });
    assert.deepEqual(evaluate(plan, { cloudflare }).assessment.progress, { reported: "complete", intake: "accepted", overall: "BLOCKED" });
    assert.equal(gate.assessment.needsValidation, 0);
    assert.equal(gate.assessment.runtimeValidation, "unknown");
    assert.equal(diagnose(plan, exec).changes.auditRole, true);
    const combined = f.make({ estimate });
    assert.throws(() => reuseResult(combined, plan, cloudflare, combined.integrity), /audit roles/u);
    put(root, "run-metadata.json", { ...staticMetadata(exec, ticket, run), target_execution_performed: true });
    assert.throws(() => receive(plan), /source_only_required/u);
  });
  await test("rehearsal shares the wire protocol without issuing evidence", async f => {
    const before = fs.readdirSync(f.outputRoot);
    const query = { event: "progress" };
    const pair = [launch("A"), launch("B"), end("B")];
    function play(rows, reason) {
      const result = spawnSync(process.execPath, [gateCli, "rehearse-audit"], { cwd: f.outputRoot,
        input: rows.map(row => JSON.stringify(row) + "\n").join(""), encoding: "utf8", timeout: 5000 });
      assert.equal(result.status, reason ? 2 : 0, result.stderr);
      const replies = result.stdout.trim().split("\n").map(line => JSON.parse(line));
      assert.equal(replies.length, rows.length + 1);
      assert(replies.every(r => r.rehearsal === true && !r.ticket && !r.runDigest && !r.integrity));
      assert.equal(replies.at(-1).stopReason, reason);
      return replies;
    }
    const replies = play([query, ...pair, query, query, end("A"), { event: "finish" }], null);
    assert.equal(replies[1].sinceLastAcceptedMs, null);
    assert.equal(replies[5].ended, 1);
    assert.deepEqual(replies[5].pendingIds, ["A"]);
    assert(replies[6].sinceLastAcceptedMs >= replies[5].sinceLastAcceptedMs);
    assert.equal(replies[7].attempts, 2);
    assert.equal(replies[7].committedYen, 0);
    assert(replies[7].remainingMs <= replies[4].remainingMs);
    assert.equal(replies[8].status, "rehearsed");
    assert.equal(replies[8].ended, 2);
    assert.deepEqual(replies[8].pendingIds, []);
    assert.equal(play([...pair, end("B")], "invalid_attempt_end").at(-1).ended, 1);
    assert.deepEqual(play([...pair, { ...end("A"), costYen: 1 }], "cost").at(-1).pendingIds, ["A"]);
    play([...pair, { event: "finish" }], "unfinished_attempt");
    play([{ ...launch("A"), reserveSeconds: 121 }], "time");
    assert.deepEqual(fs.readdirSync(f.outputRoot), before);
  });
  await test("interactive coordinator emits a ticket before dispatch and a separate digest before inspection", async f => {
    const plan = await setupRun(f), request = preflight(plan);
    const args = ["--plan", put(f.outputRoot, "plan", plan), "--approve-plan", plan.integrity];
    const child = spawn(process.execPath, [gateCli, "start-audit", ...args, "--directory", "interactive",
      "--expected-commit", plan.sourceIdentity.commit, "--request", put(f.outputRoot, "request", request),
      "--authorization", put(f.outputRoot, "authorization", authorization(plan, request))]);
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    const next = async () => JSON.parse((await lines.next()).value);
    const exit = new Promise(resolve => child.on("exit", resolve));
    try {
      const root = path.join(f.outputRoot, "interactive");
      const started = await next();
      assert.equal(started.status, "started");
      assert.equal(started.ticket.preflightDigest, request.integrity);
      for (const row of [launch("1"), launch("2"), end("2"), end("1")]) {
        child.stdin.write(JSON.stringify(row) + "\n");
        assert.equal((await next()).accepted, true);
        if (row.event === "end") {
          child.stdin.write('{"event":"progress"}\n');
          const view = await next();
          assert.equal(view.status, "progress");
          assert.equal(view.ended, row.id === "2" ? 1 : 2);
          assert.deepEqual(view.pendingIds, row.id === "2" ? ["1"] : []);
          assert(view.sinceLastAcceptedMs >= 0);
        }
      }
      const source = cfReport(f, plan);
      for (const name of fs.readdirSync(source)) if (name !== "run-metadata.json") fs.copyFileSync(path.join(source, name), path.join(root, name));
      child.stdin.write('{"event":"finish","generateMetadata":true,"target_execution_performed":false,"execution_policy":"sandboxed-source-and-local-only"}\n');
      const done = await next();
      assert.equal(done.status, "complete");
      child.stdin.end();
      assert.equal(await exit, 0);
      assert.equal(json(path.join(root, "run-metadata.json")).agent_invocations, 2);
      for (const command of ["check-cloudflare", "import-cloudflare"]) {
        const result = spawnSync(process.execPath, [gateCli, command, ...args, "--report", root, "--run-digest", done.runDigest], { encoding: "utf8" });
        assert.equal(result.status, 0, result.stderr);
        const data = JSON.parse(result.stdout);
        assert.equal(data.runDigest, done.runDigest);
        assert.equal(data.state, command === "check-cloudflare" ? undefined : "complete");
      }
    } finally { child.stdin.end(); }
  });
  await test("parallel work retains reservations, incomplete and changed targets cannot finish cleanly", async f => {
    const plan = await setupRun(f), request = preflight(plan);
    const begin = () => startAudit(plan, plan.integrity, plan.sourceIdentity.commit, request, authorization(plan, request));
    const root = cfReport({ ...f, outputRoot: plan.outputRoot }, plan);
    const session = begin();
    assert.throws(() => session.event({ ...launch("a"), reserveYen: 1 }), /cost/u);
    assert.throws(() => session.event({ ...launch("a"), reserveSeconds: 61 }), /time/u);
    session.event(launch("a"));
    assert.throws(() => session.event(launch("a")), /reservation/u);
    assert.equal(session.finish(root).status, "incomplete");
    assert.throws(() => session.event(end("a")), /closed/u);
    const changed = begin();
    for (const e of [launch("a"), launch("b"), end("a"), end("b")]) changed.event(e);
    put(f.target, "src/api.js", "different");
    assert.equal(changed.finish(root).status, "incomplete");
  });
  await test("diagnosis separates declared roles, unknowns, mode, inputs and simultaneous changes", (f) => {
    const policy = "docs/SECURITY_ASSURANCE.json";
    const roles = { "history.md": "record", "screen.md": "artifact", "settings": "config", "check.js": "rules", "build/out": "generated" };
    put(f.target, policy, { ...json(path.join(f.target, policy)), diagnosticPaths: roles });
    for (const name of ["history.md", "screen.md", "settings", "check.js", "package-lock.json"]) put(f.target, name, "v1");
    const old = f.make();
    const compare = () => diagnose(f.make(), old).changes;
    assert.equal(compare().source, false);
    for (const [file, role] of Object.entries(roles)) {
      put(f.target, file, "v1\nv2");
      assert.equal(compare().files[role], 1);
      if (role === "generated") fs.unlinkSync(path.join(f.target, file));
      else put(f.target, file, "v1");
    }
    put(f.target, "history.md", "v1\nv2");
    put(f.target, "package-lock.json", "v2");
    fs.unlinkSync(path.join(f.target, "settings"));
    fs.chmodSync(path.join(f.target, "check.js"), 0o755);
    put(f.target, "other.md", "private");
    put(f.target, policy, { ...old.policy, owner: "different" });
    const diff = compare();
    assert(diff.source && diff.policy && diff.inputContents && !diff.inputs);
    assert.deepEqual(diff.files, { added: 1, removed: 1, content: 3, mode: 1, record: 1, generated: 0, config: 1, rules: 2, artifact: 0, unknown: 2 });
    assert.equal(diagnose(f.make(), seal({ ...old, sourceEntries: undefined })).changes.files, null);
    assert.throws(() => diagnose(old, old), /Stale source/u);
  });
  await test("CLI diagnoses old and refreshed evidence privately without changing originals or saving", (f) => {
    const db = fs.mkdtempSync(path.join(f.outputRoot, "db-"));
    const older = new Date(Date.now() - 365 * 86400000).toISOString();
    put(db, "osv-scalibr/npm/all.zip", "before");
    const previous = f.make({ network: "offline", databaseRoot: db, databaseAt: older });
    const cf = evidenceResult(f, previous, "cloudflare", [{ id: "private-id-coverage", severity: "critical" }]);
    const osv = seal({ ...evidenceResult(f, previous, "osv"), databaseAt: older });
    put(db, "osv-scalibr/npm/all.zip", "after");
    const plan = f.make({ network: "offline", databaseRoot: db, databaseAt: new Date().toISOString() });
    const reused = reuseResult(plan, previous, cf, plan.integrity);
    const fresh = evidenceResult(f, plan, "osv");
    const data = { plan, "previous-plan": previous, "cloudflare-result": reused, "previous-cloudflare-result": cf,
      "previous-osv-result": osv, "osv-result": { directory: "private", result: fresh }, "previous-decisions": [] };
    const args = Object.entries(data).flatMap(([key, value]) => ["--" + key, put(f.outputRoot, key + ".json", value)]);
    const files = [...args.filter(x => !x.startsWith("--")), ...[cf, osv, fresh].map(x => x.evidence[0].path)];
    const hashes = () => files.map(file => digest(readFile(file)));
    const before = hashes();
    const cli = (...extra) => spawnSync(process.execPath, [path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs"), "diagnose", ...args, ...extra], { encoding: "utf8" });
    const run = cli();
    assert.equal(run.status, 0, run.stderr);
    const summary = JSON.parse(run.stdout);
    assert(summary.linkedCode && summary.changes.database && summary.changes.acquiredAt && !summary.changes.source);
    assert.equal(summary.prior.database, "expired");
    assert.equal(summary.current.database, "fresh");
    assert.equal(summary.current.stopReasons.findingOrOther, 1);
    assert.deepEqual(summary.current.recheck, ["cloudflare"]);
    assert.equal(reused.completedAt, cf.completedAt);
    for (const value of ["private-id", "api.js", previous.integrity, plan.target, cf.integrity, plan.policy.owner, older, "READY"]) assert(!run.stdout.includes(value));
    const save = path.join(f.outputRoot, "forbidden");
    assert.equal(cli("--save", save).status, 1);
    assert(!fs.existsSync(save));
    assert.deepEqual(hashes(), before);
  });
  await test("preflight discloses only comparison fields", (f) => {
    const plan = f.make({ capabilities: { privateNote: "sensitive" } });
    const summary = preflight(plan);
    assert.equal(summary.sourceFingerprint, plan.sourceFingerprint);
    assert.equal(summary.toolVersion, "fixture");
    for (const value of [plan.target, plan.outputRoot, plan.policy.owner, "sensitive"]) assert(!JSON.stringify(summary).includes(value));
  });
  await legacyImportTest("Cloudflare receipts separate run, format, plan and pending validation", async (f) => {
    const plan = f.make({ scopes: ["src", "docs"], trigger: "change" });
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const dir = cfReport(f, plan), file = path.join(dir, "run-metadata.json");
    const metadata = json(file), osv = evidenceResult(f, plan, "osv");
    assert.equal(evaluate(plan, { osv }).cloudflareStatus, "not_submitted");
    const reject = (changes, status) => {
      put(dir, "run-metadata.json", { ...metadata, ...changes });
      const before = readFile(file), existing = fs.readdirSync(f.outputRoot);
      assert.throws(() => importCloudflare(plan, dir, plan.integrity), /Receipt/u);
      assert.deepEqual(readFile(file), before);
      const name = fs.readdirSync(f.outputRoot).find((entry) => !existing.includes(entry));
      const receipt = json(path.join(f.outputRoot, name));
      assert(!JSON.stringify(receipt).includes("private-value"));
      const gate = evaluate(plan, { osv }, new Date(), [], receipt);
      assert.equal(gate.state, "BLOCKED");
      assert.equal(gate.cloudflareStatus, status);
      assert.throws(() => evaluate(f.make(), {}, new Date(), [], receipt), /receipt/u);
      return receipt;
    };
    const mismatch = reject({ target: "/private-value", source_ref: "private-value", scope_paths: ["src", "extra"], target_execution_performed: true }, "plan_mismatch");
    assert.equal(mismatch.execution, "reported_complete");
    assert.deepEqual(mismatch.validators, { findings: "passed", coverage: "passed" });
    for (const code of ["target_mismatch", "source_ref_mismatch", "scope_missing", "scope_extra", "sandbox_capability"]) assert(mismatch.reasons.includes(code));
    assert.deepEqual(reject({ scope_paths: ["docs", "src"] }, "plan_mismatch").reasons, ["scope_order_only"]);
    put(dir, "findings.json", "{");
    assert.deepEqual(reject({}, "invalid_format").validators, { findings: "failed", coverage: "passed" });
    put(dir, "findings.json", [{ fingerprint: "pending", verdict: "needs_validation" }]);
    const pending = evaluate(plan, { osv, cloudflare: importCloudflare(plan, dir, plan.integrity) });
    assert.equal(pending.cloudflareStatus, "pending_validation");
    assert.equal(pending.state, "BLOCKED");
    put(dir, "findings.json", []);
    assert.equal(evaluate(plan, { osv, cloudflare: importCloudflare(plan, dir, plan.integrity) }).state, "READY");
  });
  await legacyImportTest("source-only import across Git checkouts checks commit, relative files and bytes independently", async (f) => {
    const git = (cwd, ...args) => {
      const run = spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr);
    };
    const policyPath = "docs/SECURITY_ASSURANCE.json";
    put(f.target, policyPath, { ...json(path.join(f.target, policyPath)), diagnosticPaths: { "src/untracked.js": "generated" } });
    git(f.target, "init", "-q");
    git(f.target, "add", ".");
    git(f.target, "commit", "-qm", "fixture");
    const other = path.join(f.outputRoot, "linux");
    git(f.target, "clone", "-q", "--no-local", f.target, other);
    const plan = f.make({ scopes: ["docs", "src"], trigger: "change" });
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const remotePlan = () => f.make({ target: other, outputRoot: fs.mkdtempSync(path.join(f.outputRoot, "remote-")), scopes: ["src", "docs"], trigger: "change" });
    const report = (remote, changes = {}) => {
      const dir = cfReport(f, remote);
      const summary = preflight(remote);
      put(dir, "source-identity.json", summary);
      const file = path.join(dir, "run-metadata.json");
      put(dir, "run-metadata.json", { ...json(file), source_identity_digest: summary.integrity, ...changes });
      return dir;
    };
    const copied = path.join(other, "copy");
    fs.cpSync(f.target, copied, { recursive: true, filter: (file) => path.basename(file) !== ".git" });
    assert.equal(f.make({ target: copied, outputRoot: fs.mkdtempSync(path.join(f.outputRoot, "copy-output-")) }).sourceIdentity.commit, null);
    fs.chmodSync(path.join(other, "src/api.js"), (fs.statSync(path.join(f.target, "src/api.js")).mode & 0o777) ^ 0o040);
    const remote = remotePlan();
    assert.notEqual(remote.sourceFingerprint, plan.sourceFingerprint);
    assert.deepEqual(plan.sourceIdentity, remote.sourceIdentity);
    const dir = report(remote);
    const receive = (root) => importCloudflare(plan, root, plan.integrity);
    const accepted = receive(dir);
    const different = f.make({ target: other, outputRoot: remote.outputRoot, scopes: remote.scopes, trigger: "change",
      estimate: { ...remote.auditBudget.estimate, seconds: 700 } });
    assert.throws(() => receive(report(different)), /preflight_budget_mismatch/u);
    assert.equal(accepted.crossEnvironment.commit, plan.sourceIdentity.commit);
    assert.equal(accepted.crossEnvironment.scopeOrderChanged, true);
    assert.equal(evaluate(plan, { cloudflare: accepted, osv: evidenceResult(f, plan, "osv") }).state, "READY");
    assert.throws(() => receive(report(remote, { target_execution_performed: true })), /source_only_required/u);
    assert.throws(() => receive(report(remote, { source_ref: "changed" })), /preflight_report_mismatch/u);
    put(dir, "source-identity.json", {});
    assert.throws(() => receive(dir), /invalid_preflight/u);
    assert(evaluate(plan, { cloudflare: accepted }).blocked.includes("cloudflare: changed evidence"));
    const original = readFile(path.join(other, "src/api.js"));
    put(other, "src/api.js", "different");
    assert.throws(() => receive(report(remotePlan())), /contents_mismatch/u);
    put(other, "src/api.js", original);
    const extra = put(other, "src/untracked.js", "extra");
    const added = diagnose(remotePlan(), plan).changes;
    assert.equal(added.commit, false);
    assert.equal(added.files.generated, 1);
    assert.equal(added.files.added, 1);
    assert.equal(added.files.mode, 1);
    assert.throws(() => receive(report(remotePlan())), /files_mismatch/u);
    fs.unlinkSync(extra);
    git(other, "commit", "-q", "--allow-empty", "-m", "other commit");
    assert.equal(diagnose(remotePlan(), plan).changes.commit, true);
    assert.throws(() => receive(report(remotePlan())), /commit_mismatch/u);
    git(f.target, "commit", "-q", "--allow-empty", "-m", "local head change");
    assert.throws(() => validatePlan(plan), /Stale source/u);
  });
  await legacyImportTest("CLI keeps a rejected report separate from a result", async (f) => {
    const plan = f.make();
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const file = put(f.outputRoot, "plan.json", plan);
    const cli = (command, ...args) => spawnSync(process.execPath, [
      path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs"), command, "--plan", file, ...args,
    ], { encoding: "utf8" });
    assert.deepEqual(JSON.parse(cli("preflight").stdout), preflight(plan));
    const dir = cfReport(f, { ...plan, target: "/private-value" });
    const output = path.join(f.outputRoot, "result.json");
    const rejected = cli("import-cloudflare", "--approve-plan", plan.integrity, "--report", dir, "--save", output);
    assert.equal(rejected.status, 1);
    assert(!rejected.stderr.includes("private-value"));
    assert(!fs.existsSync(output));
    const receipt = path.join(f.outputRoot, rejected.stderr.match(/Receipt: (.+[.]json)/u)[1]);
    const gate = cli("gate", "--cloudflare-receipt", receipt);
    assert.equal(gate.status, 2);
    assert.equal(JSON.parse(gate.stdout).cloudflareStatus, "plan_mismatch");
  });
  await test("only circular evidence rows stop planning", (f) => {
    const file = "docs/SECURITY_ASSURANCE.json", policy = json(path.join(f.target, file));
    policy.evidenceStages = [{ availableAt: "planning", requiredAt: "test" }, { availableAt: "test", requiredAt: "test" }];
    put(f.target, file, policy);
    assert.equal(evaluate(f.make(), {}).state, "BLOCKED");
    policy.evidenceStages.push({ availableAt: "release", requiredAt: "test" });
    put(f.target, file, policy);
    assert.throws(() => f.make(), /rows 3\./u);
  });
  await test("OSV reuse requires identical verified inputs, mode and fresh database", (f) => {
    put(f.target, "package-lock.json", "{}");
    put(f.target, "yarn.lock", "fixture");
    const db = (value) => {
      const root = fs.mkdtempSync(path.join(f.outputRoot, "db-"));
      put(root, "osv-scalibr/npm/all.zip", value);
      return root;
    };
    const opts = { network: "offline", databaseRoot: db("one"), databaseAt: new Date().toISOString() };
    const prior = f.make(opts);
    const result = seal({ ...evidenceResult(f, prior, "osv"), databaseAt: opts.databaseAt });
    const reuse = (changes, record = result, previous = prior) => {
      const current = f.make({ ...opts, ...changes });
      return reuseResult(current, previous, record, current.integrity);
    };
    assert.equal(reuse({}).completedAt, result.completedAt);
    assert.equal(reuse({}).databaseAt, result.databaseAt);
    assert.throws(() => reuse({}, seal({ ...result, reusedFromPlan: "legacy" })), /Run OSV/u);
    for (const changes of [{ inputs: ["yarn.lock"] }, { network: "online" }, { databaseRoot: db("two") }, { databaseAt: new Date(Date.now() - 5000).toISOString() }, { databaseRoot: undefined }]) {
      assert.throws(() => reuse(changes), /Run OSV/u);
    }
    for (const changes of [{ completedAt: "2000-01-01T00:00:00Z" }, { databaseAt: undefined }]) {
      assert.throws(() => reuse({}, seal({ ...result, ...changes })), /Run OSV/u);
    }
    const old = { databaseAt: "2000-01-01T00:00:00Z" }, stale = f.make({ ...opts, ...old });
    assert.throws(() => reuse(old, seal({ ...result, ...old, planDigest: stale.integrity }), stale), /Run OSV/u);
    put(f.target, "yarn.lock", "changed");
    assert.throws(() => reuse({}), /Stale source/u);
  });
  await test("plan is read-only and never requests Mantis", (f) => { const plan = f.make(); assert.deepEqual(plan.required, ["cloudflare", "osv"]); assert.deepEqual(plan.optional, []); assert.equal(fs.readdirSync(f.outputRoot).length, 0); });
  await test("missing profiles are reported without installing", (f) => { fs.rmSync(path.join(f.target, ".agents"), { recursive: true }); const plan = f.make(); assert.equal(plan.providers.cloudflare.state, "missing-profile"); assert.equal(evaluate(plan, {}).state, "BLOCKED"); });
  await test("unauthorized install performs no downloads", async (f) => { const plan = f.make(); let calls = 0; await assert.rejects(installProvider(plan, "cloudflare", undefined, async () => { calls++; }), /authorization/u); assert.equal(calls, 0); });
  await test("explicit Mantis is not a standard installer option", async (f) => { const plan = f.make(); await assert.rejects(installProvider(plan, "mantis", plan.integrity, f.fetch), /Mantis/u); });
  await test("install read-back, rerun and both surfaces", async (f) => { const plan = f.make({ surface: "both" }); await installProvider(plan, "cloudflare", plan.integrity, f.fetch); assert.equal(installed(f.target, "both", f.cloudflare), "ready"); await installProvider(plan, "cloudflare", plan.integrity, async () => { throw new Error("rerun downloaded"); }); });
  await test("bad downloaded digest is rejected without a completed install", async (f) => { const plan = f.make(); await assert.rejects(installProvider(plan, "osv", plan.integrity, async (entry) => Buffer.alloc(entry.size)), /SHA-256/u); assert.equal(installed(f.target, "codex", f.osv), "missing"); });
  await test("conflicting existing skill is preserved", async (f) => { put(f.target, ".agents/skills/security-audit/SKILL.md", "project-owned\n"); const plan = f.make(); await assert.rejects(installProvider(plan, "cloudflare", plan.integrity, f.fetch)); assert.equal(fs.readFileSync(path.join(f.target, ".agents/skills/security-audit/SKILL.md"), "utf8"), "project-owned\n"); });
  await test("source edits and untracked files invalidate approval", (f) => { const plan = f.make(); put(f.target, "src/new.js", "new\n"); assert.throws(() => validatePlan(plan, plan.integrity), /Stale/u); });
  await test("policy edits invalidate approval", (f) => { const plan = f.make(); const p = json(path.join(f.target, "docs/SECURITY_ASSURANCE.json")); p.owner = "Other"; put(f.target, "docs/SECURITY_ASSURANCE.json", p); assert.throws(() => validatePlan(plan), /Stale/u); });
  await test("adapter updates invalidate approval", (f) => { const plan = f.make({ scopes: ["src"] }); put(f.target, ".agents/skills/osv-dependency-adapter/provider-lock.json", { ...f.osv, version: "changed" }); assert.throws(() => validatePlan(plan), /Stale/u); });
  await test("plan forgery is rejected", (f) => { const plan = f.make(); plan.policy.maxSeconds = 999; assert.throws(() => validatePlan(plan), /integrity/u); });
  await test("future/expired mutation plans are rejected", (f) => { const plan = seal({ ...f.make(), createdAt: "2000-01-01T00:00:00Z" }); assert.throws(() => validatePlan(plan, plan.integrity), /Expired/u); });
  await test("source symlinks and hardlinks cannot become evidence", (f) => { fs.symlinkSync(path.join(f.target, "src/api.js"), path.join(f.target, "src/link.js")); assert.throws(() => f.make(), /symlink/u); fs.unlinkSync(path.join(f.target, "src/link.js")); fs.linkSync(path.join(f.target, "src/api.js"), path.join(f.target, "src/hard.js")); assert.throws(() => f.make(), /one link/u); });
  await test("output must be external and private", (f) => { assert.throws(() => f.make({ outputRoot: f.target }), /outside/u); if (process.platform !== "win32") { fs.chmodSync(f.outputRoot, 0o755); assert.throws(() => f.make(), /0700/u); } });
  await test("safe paths reject traversal", (f) => { assert.throws(() => safePath(f.target, "../elsewhere"), /relative/u); });
  await test("OSV clean inventory and affected dependency are distinct", (f) => { assert.equal(normalizeOsv(rawOsv(f.target), 0).packages, 1); const raw = rawOsv(f.target, [{ id: "OSV-fixture", database_specific: { severity: "HIGH" }, aliases: ["CVE-fixture"] }]); assert.equal(normalizeOsv(raw, 1).findings[0].severity, "high"); assert.throws(() => normalizeOsv(raw, 0), /disagree/u); });
  await test("OSV clean packages may omit vulnerabilities", (f) => { const raw = rawOsv(f.target); delete raw.results[0].packages[0].vulnerabilities; assert.equal(normalizeOsv(raw, 0).findings.length, 0); });
  await test("OSV errors and empty inventory are never clean", () => { for (const code of [127, 128, 129, 130, null]) assert.throws(() => normalizeOsv({ results: [] }, code)); assert.throws(() => normalizeOsv({ results: [] }, 0), /inventory/u); assert.throws(() => normalizeOsv({}, 0)); });
  await test("OSV imports must cover every planned lockfile", async (f) => { put(f.target, "package-lock.json", "{}\n"); const plan = f.make(); await installProvider(plan, "osv", plan.integrity, f.fetch); const dir = fs.mkdtempSync(path.join(f.outputRoot, "osv-")); put(dir, "osv.json", rawOsv(f.target)); put(dir, "osv-context.json", { planDigest: plan.integrity, network: plan.network, databaseAt: new Date().toISOString(), exitCode: 0, inputs: plan.inputs, toolVersion: f.osv.version, toolDigest: f.osv.assets[0].sha256 }); assert.equal(importOsv(plan, dir, plan.integrity).state, "complete"); put(dir, "osv.json", rawOsv("/other")); assert.throws(() => importOsv(plan, dir, plan.integrity), /every planned/u); });
  await test("dependency applicability is distinct from a fresh OSV scan", (f) => {
    const plan = f.make();
    const osv = noDependencies(plan, "Only built-in modules", plan.integrity);
    const { current } = diagnose(plan, plan, { osv });
    assert.equal(current.scan, "not_applicable");
    assert.equal(current.database, "not_applicable");
    assert.deepEqual(current.recheck, ["cloudflare"]);
    const expired = new Date(Date.now() + (plan.policy.dependencyMaxAgeHours + 1) * 3600000);
    assert(diagnose(plan, plan, { osv }, {}, expired).current.recheck.includes("osv"));
  });
  await test("dependency N/A needs explicit owner review and no manifests", (f) => { const plan = f.make(); const result = noDependencies(plan, "Only built-in runtime modules; reviewed inventory", plan.integrity); assert.equal(result.applicability, "not_applicable"); put(f.target, "package.json", "{}\n"); const next = f.make(); assert.throws(() => noDependencies(next, "none", next.integrity), /manifest/u); });
  await legacyImportTest("Cloudflare import runs validators and checks source/scope", async (f) => { const plan = f.make(); await installProvider(plan, "cloudflare", plan.integrity, f.fetch); const dir = cfReport(f, plan); assert.equal(importCloudflare(plan, dir, plan.integrity).state, "complete"); const metadata = json(path.join(dir, "run-metadata.json")); metadata.source_ref = "other"; put(dir, "run-metadata.json", metadata); assert.throws(() => importCloudflare(plan, dir, plan.integrity), /match/u); });
  await legacyImportTest("Cloudflare quick/incomplete/missing capability are rejected", async (f) => { const plan = f.make({ capabilities: {} }); await installProvider(plan, "cloudflare", plan.integrity, f.fetch); const dir = cfReport(f, plan); assert.throws(() => importCloudflare(plan, dir, plan.integrity), /capability/u); const metadata = json(path.join(dir, "run-metadata.json")); metadata.run_status = "incomplete"; put(dir, "run-metadata.json", metadata); assert.throws(() => importCloudflare(plan, dir, plan.integrity), /incomplete/u); });
  await legacyImportTest("all-excluded ledgers retain diagnostic counts and cannot pass", async (f) => {
    const plan = f.make();
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const dir = cfReport(f, plan, [], [
      { coverage_id: "one", status: "not_applicable" }, { coverage_id: "two", status: "out_of_scope" },
    ]);
    assert.throws(() => importCloudflare(plan, dir, plan.integrity), /empty_coverage/u);
    const name = fs.readdirSync(f.outputRoot).find((file) => file.startsWith("cloudflare-rejection-"));
    const gate = evaluate(plan, { osv: evidenceResult(f, plan, "osv") }, new Date(), [], json(path.join(f.outputRoot, name)));
    assert.equal(gate.state, "BLOCKED");
    assert.deepEqual(gate.coverage, { total: 2, covered: 0, candidate: 0, other: 0, out_of_scope: 1, not_applicable: 1 });
  });
  await legacyImportTest("coverage decisions are private, bounded, specific to a plan and never clear blockers", async (f) => {
    const policy = "docs/SECURITY_ASSURANCE.json";
    put(f.target, policy, { ...json(path.join(f.target, policy)), outOfScopeIds: ["private-out"] });
    const opts = { trigger: "change", scopes: ["src"] };
    const plan = f.make(opts);
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const ledger = [
      { status: "covered", coverage_id: "one" },
      { status: "out_of_scope", coverage_id: "private-out", unresolved: ["private-note"] },
      { status: "not_applicable", coverage_id: "private-na", unresolved: ["private-note"] },
    ];
    const dir = cfReport(f, plan, [], ledger);
    const original = readFile(path.join(dir, "coverage-ledger.json"));
    const result = importCloudflare(plan, dir, plan.integrity);
    assert.deepEqual(result.coverage, { total: 3, covered: 1, candidate: 0, other: 0, out_of_scope: 1, not_applicable: 1 });
    const decide = (coverageId, disposition) => ({
      kind: "coverage", coverageId, disposition, owner: plan.policy.owner, reason: "private-reason", boundaryPending: false,
      expiresAt: new Date(Date.now() + 3600000).toISOString(), planDigest: plan.integrity, resultDigest: result.integrity,
    });
    const out = decide("private-out", "outside_plan"), na = decide("private-na", "not_applicable");
    const gate = (rows, p = plan, cloudflare = result) => evaluate(p, { cloudflare, osv: evidenceResult(f, p, "osv") }, new Date(), rows);
    assert.equal(gate([]).state, "REVIEW_REQUIRED");
    assert.equal(gate([]).coverage.pending, 2);
    assert.equal(gate([out, na]).state, "READY");
    const cliGate = spawnSync(process.execPath, [
      path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs"), "gate",
      "--plan", put(f.outputRoot, "plan.json", plan),
      "--cloudflare-result", put(f.outputRoot, "cf.json", result),
      "--osv-result", put(f.outputRoot, "osv.json", evidenceResult(f, plan, "osv")),
      "--decisions", put(f.outputRoot, "decisions.json", [out, na]),
    ], { encoding: "utf8" });
    assert.equal(cliGate.status, 0);
    assert.equal(JSON.parse(cliGate.stdout).coverage.not_applicable, 1);
    assert(!cliGate.stdout.includes("private-"));
    assert(!JSON.stringify(gate([out, na])).includes("private-"));
    for (const change of [{ owner: "other" }, { reason: " " }, { expiresAt: "2000-01-01" }, { resultDigest: "other" }, { disposition: "outside_plan" }]) {
      assert.equal(gate([out, { ...na, ...change }]).state, "REVIEW_REQUIRED");
    }
    assert.equal(gate([out, na, na]).state, "REVIEW_REQUIRED");
    assert.equal(gate([out, na, { ...na, disposition: "required" }]).state, "BLOCKED");
    assert.equal(gate([out, { ...na, boundaryPending: true }]).state, "BLOCKED");
    const high = seal({ ...result, findings: [{ id: "high", severity: "high", verdict: "confirmed" }] });
    assert.equal(gate([out, na].map((r) => ({ ...r, resultDigest: high.integrity })), plan, high).state, "BLOCKED");
    const next = f.make(opts);
    const reused = reuseResult(next, plan, result, next.integrity);
    const summary = diagnose(next, plan, { cloudflare: reused, decisions: [out, na] }, { cloudflare: result, decisions: [out, na] });
    assert(summary.reviewScopeAgain && summary.linkedCode);
    assert.equal(summary.prior.scopeRecords, 2);
    assert.equal(summary.current.pendingExclusions, 2);
    assert.equal(summary.current.stopReasons.notRun, 1);
    assert.equal(gate([out, na], next, reused).state, "REVIEW_REQUIRED");
    const renewed = [out, na].map(r => ({ ...r, resultDigest: reused.integrity, planDigest: next.integrity }));
    assert.equal(gate(renewed, next, reused).state, "READY");
    assert.equal(diagnose(next, plan, { cloudflare: reused, decisions: renewed },
      { cloudflare: result, decisions: [out, na] }).reviewScopeAgain, false);
    const legacy = seal({ ...result, coverage: undefined });
    assert.equal(gate([], plan, legacy).coverage, null);
    assert.equal(gate([], plan, legacy).state, "REVIEW_REQUIRED");
    assert.throws(() => reuseResult(next, plan, legacy, next.integrity), /Reimport/u);
    assert.deepEqual(readFile(path.join(dir, "coverage-ledger.json")), original);
    put(dir, "coverage-ledger.json", ledger.slice(0, 1));
    assert.equal(gate([out, na]).state, "BLOCKED");
    assert.throws(() => reuseResult(next, plan, result, next.integrity), /Changed coverage/u);
  });
  await legacyImportTest("full coverage distinguishes unplanned exclusions from missing mandatory units", async (f) => {
    const policy = "docs/SECURITY_ASSURANCE.json";
    const base = json(path.join(f.target, policy));
    const first = f.make();
    await installProvider(first, "cloudflare", first.integrity, f.fetch);
    for (const requiredCoverageIds of [[], ["excluded"], ["absent"]]) {
      put(f.target, policy, { ...base, requiredCoverageIds });
      const plan = f.make();
      const dir = cfReport(f, plan, [], [{ coverage_id: "done", status: "covered" }, { coverage_id: "excluded", status: "out_of_scope" }]);
      const cloudflare = importCloudflare(plan, dir, plan.integrity);
      const gate = evaluate(plan, { cloudflare, osv: evidenceResult(f, plan, "osv") }, new Date(), [{
        kind: "coverage", coverageId: "excluded", disposition: "outside_plan", planDigest: plan.integrity, resultDigest: cloudflare.integrity,
        boundaryPending: false, owner: plan.policy.owner, reason: "unexpected", expiresAt: new Date(Date.now() + 3600000).toISOString(),
      }]);
      assert.equal(gate.coverage.out_of_scope, 1);
      assert.equal(gate.state, requiredCoverageIds.length ? "BLOCKED" : "REVIEW_REQUIRED");
    }
    put(f.target, policy, { ...base, requiredCoverageIds: ["x"], outOfScopeIds: ["x"] });
    assert.throws(() => f.make(), /Conflicting/u);
    put(f.target, policy, { ...base, requiredCoverageIds: ["x", "x"] });
    assert.throws(() => f.make(), /Invalid coverage/u);
  });
  await legacyImportTest("dangling/deferred coverage cannot pass", async (f) => { const plan = f.make(); await installProvider(plan, "cloudflare", plan.integrity, f.fetch); const dir = cfReport(f, plan, [], [{ status: "candidate", coverage_id: "one", result_fingerprints: ["missing"] }]); assert.equal(importCloudflare(plan, dir, plan.integrity).coverageGaps.length, 1); });
  await test("both current zero-finding results pass only with evidence", (f) => { const plan = f.make(); const runs = { cloudflare: evidenceResult(f, plan, "cloudflare"), osv: evidenceResult(f, plan, "osv") }; assert.equal(evaluate(plan, runs).state, "READY"); assert.equal(evaluate(plan, { osv: runs.osv }).state, "BLOCKED"); });
  await test("tampered or deleted evidence blocks readiness", (f) => { const plan = f.make(); const runs = { cloudflare: evidenceResult(f, plan, "cloudflare"), osv: evidenceResult(f, plan, "osv") }; fs.unlinkSync(runs.osv.evidence[0].path); assert.equal(evaluate(plan, runs).state, "BLOCKED"); });
  await test("high/critical and unvalidated boundaries block", (f) => { const plan = f.make(); for (const finding of [{ id: "one", verdict: "confirmed", severity: "high" }, { id: "two", verdict: "needs_validation", severity: null }]) assert.equal(evaluate(plan, { cloudflare: evidenceResult(f, plan, "cloudflare", [finding]), osv: evidenceResult(f, plan, "osv") }).state, "BLOCKED"); });
  await test("medium/unknown require explicit bounded acceptance", (f) => { const plan = f.make(); const runs = { cloudflare: evidenceResult(f, plan, "cloudflare", [{ id: "medium", verdict: "confirmed", severity: "medium" }]), osv: evidenceResult(f, plan, "osv") }; assert.equal(evaluate(plan, runs).state, "REVIEW_REQUIRED"); const decisions = acceptFindings(plan, "cloudflare", runs.cloudflare, ["medium"], "Mitigation applied; fix is scheduled", new Date(Date.now() + 3600000).toISOString(), plan.integrity, "Temporarily restrict the affected operation"); assert.equal(evaluate(plan, runs, new Date(), decisions).state, "READY"); decisions[0].expiresAt = "2000-01-01T00:00:00Z"; assert.equal(evaluate(plan, runs, new Date(), decisions).state, "REVIEW_REQUIRED"); });
  await test("stale DB and incomplete runs block", (f) => { const plan = f.make(); const runs = { cloudflare: evidenceResult(f, plan, "cloudflare"), osv: seal({ ...evidenceResult(f, plan, "osv"), databaseAt: "2000-01-01T00:00:00Z" }) }; assert.equal(evaluate(plan, runs).state, "BLOCKED"); runs.osv = seal({ ...runs.osv, state: "incomplete" }); assert.equal(evaluate(plan, runs).state, "BLOCKED"); });
  await test("scoped release cannot silently become a full baseline", (f) => { const plan = f.make({ scopes: ["src"] }); assert.equal(evaluate(plan, { cloudflare: evidenceResult(f, plan, "cloudflare"), osv: evidenceResult(f, plan, "osv") }).state, "BLOCKED"); });
  await test("prior same-source evidence can be reused without refreshing its date", (f) => { const previous = f.make(); const result = evidenceResult(f, previous, "cloudflare"); const current = f.make(); const reused = reuseResult(current, previous, result, current.integrity); assert.equal(reused.completedAt, result.completedAt); assert.equal(reused.planDigest, current.integrity); });
  await test("OSV group CVSS severity and local package coverage are preserved", (f) => { const raw = rawOsv(f.target, [{ id: "OSV-critical" }]); raw.results[0].packages[0].groups = [{ ids: ["OSV-critical"], max_severity: "9.8" }]; assert.equal(normalizeOsv(raw, 1).findings[0].severity, "critical"); const local = rawOsv(f.target); local.results[0].packages[0].package.purl = "pkg:npm/example@1.0.0?source=LOCAL"; assert.equal(normalizeOsv(local, 0).coverageGaps.length, 1); });
  await test("offline scan cannot use an unplanned database", async (f) => { put(f.target, "package-lock.json", "{}\n"); const plan = f.make({ network: "offline" }); await installProvider(plan, "osv", plan.integrity, f.fetch); assert.throws(() => runOsv(plan, plan.integrity), /database.*plan/u); });
  if (process.platform !== "win32") {
    for (const exitCode of [0, 1]) {
      const advisories = exitCode === 0 ? [] : [{ id: "OSV-fixture", database_specific: { severity: "HIGH" } }];
      await test(`OSV CLI round trip with scanner exit ${exitCode}`, async (f) => {
        put(f.target, "package-lock.json", "{}\n");
        const databaseRoot = fs.mkdtempSync(path.join(f.outputRoot, "db-"));
        put(databaseRoot, "osv-scalibr/npm/all.zip", "fixture database\n");
        const plan = f.make({ network: "offline", databaseRoot, databaseAt: new Date().toISOString() });
        await installProvider(plan, "osv", plan.integrity, f.fetch);
        const planPath = put(f.outputRoot, "plan.json", plan);
        const cloudflarePath = put(f.outputRoot, "cloudflare.json", evidenceResult(f, plan, "cloudflare"));
        const osvPath = path.join(f.outputRoot, "saved-osv.json");
        const cli = (...args) => spawnSync(process.execPath, [
          path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs"), ...args,
        ], { encoding: "utf8" });
        const scan = cli("run-osv", "--plan", planPath, "--approve-plan", plan.integrity, "--save", osvPath);
        assert.equal(scan.status, 0, scan.stderr);
        const saved = json(osvPath);
        const gate = (file) => cli("gate", "--plan", planPath, "--osv-result", file, "--cloudflare-result", cloudflarePath);
        const evaluation = gate(osvPath);
        const verdict = JSON.parse(evaluation.stdout);
        assert.deepEqual(verdict.blocked, exitCode === 0 ? [] : ["osv: npm:fixture-dependency@1.0.0:OSV-fixture"]);
        assert.deepEqual(verdict.review, []);
        assert.equal(evaluation.status, exitCode === 0 ? 0 : 2, evaluation.stderr);

        const directPath = put(f.outputRoot, "direct-osv.json", saved.result);
        assert.deepEqual(JSON.parse(gate(directPath).stdout), verdict);
        saved.result.packages += 1;
        const tampered = gate(put(f.outputRoot, "tampered-osv.json", saved));
        assert.equal(tampered.status, 2);
        assert.deepEqual(JSON.parse(tampered.stdout).blocked, ["osv: invalid result"]);
      }, (target) => `#!/bin/sh
[ -n "$OSV_SCALIBR_LOCAL_DB_CACHE_DIRECTORY" ] || exit 127
/bin/cat <<'FIXTURE_OSV_OUTPUT'
${JSON.stringify(rawOsv(target, advisories))}
FIXTURE_OSV_OUTPUT
exit ${exitCode}
`);
    }
  }
  await test("database updates invalidate dependency evidence without discarding code evidence", (f) => { const db = fs.mkdtempSync(path.join(f.outputRoot, "db-")); put(db, "osv-scalibr/npm/all.zip", "fixture-db-1"); const previous = f.make({ databaseRoot: db, databaseAt: new Date().toISOString() }); const result = evidenceResult(f, previous, "cloudflare"); put(db, "osv-scalibr/npm/all.zip", "fixture-db-2"); assert.throws(() => validatePlan(previous), /database/u); const current = f.make({ databaseRoot: db, databaseAt: new Date().toISOString() }); assert.equal(reuseResult(current, previous, result, current.integrity).completedAt, result.completedAt); });
  if (process.platform !== "win32") await test("OSV still times out at the shorter dependency limit", async f => {
    put(f.target, "package-lock.json", "{}");
    put(f.target, "docs/SECURITY_ASSURANCE.json", { ...f.make().policy, maxSeconds: 1, codeAuditMaxSeconds: 5400 });
    const plan = f.make();
    await installProvider(plan, "osv", plan.integrity, f.fetch);
    assert.throws(() => runOsv(plan, plan.integrity, {}), /interrupted/u);
  }, () => "#!/bin/sh\nexec /bin/sleep 3\n");
  await test("CLI binds an explicit estimate to the reviewed preflight", f => {
    const estimate = f.make().auditBudget.estimate;
    const cli = path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs");
    const file = path.join(f.outputRoot, "review.json");
    const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
    const out = run("plan", "--target", f.target, "--ai-surface", "codex", "--trigger", "release", "--output-root", f.outputRoot,
      "--estimate", put(f.outputRoot, "estimate.json", estimate), "--save", file);
    assert.equal(out.status, 0, out.stderr);
    const summary = JSON.parse(run("preflight", "--plan", file).stdout);
    assert.deepEqual(summary.auditBudget.estimate, estimate);
    assert.equal(summary.planDigest, json(file).integrity);
  });
  await legacyImportTest("full audit duration is inclusive and independent of the OSV timeout, scope and gate", async f => {
    const original = f.make();
    await installProvider(original, "cloudflare", original.integrity, f.fetch);
    const run = (plan, seconds, extra = {}, findings = []) => {
      const dir = cfReport(f, plan, findings);
      put(dir, "run-metadata.json", { ...json(path.join(dir, "run-metadata.json")), duration_seconds: seconds, ...extra });
      return importCloudflare(plan, dir, plan.integrity);
    };
    for (const seconds of [899, 900]) assert.equal(run(original, seconds).usage.seconds, seconds);
    for (const seconds of [901, 3676]) assert.throws(() => run(original, seconds), /budget_time/u);
    put(f.target, "docs/SECURITY_ASSURANCE.json", { ...original.policy, codeAuditMaxSeconds: 5400 });
    assert.throws(() => validatePlan(original), /Stale/u);
    const plan = f.make({ estimate: { ...original.auditBudget.estimate, profile: "deep", seconds: 5000 } });
    const summary = preflight(plan);
    assert.deepEqual(summary.auditBudget, plan.auditBudget);
    assert.equal(summary.maxSeconds, 5400);
    assert.equal(summary.osvMaxSeconds, 900);
    assert.equal(preflight(f.make({ scopes: ["src"] })).maxSeconds, 900);
    assert.throws(() => run(plan, 5401, { profile: "deep" }), /budget_time/u);
    for (const seconds of [3676, 5400]) assert.equal(run(plan, seconds, { profile: "deep" }).state, "complete");
    assert.throws(() => run(plan, 3676, { profile: "deep", target: "other" }), /target_mismatch/u);
    assert.throws(() => run(plan, 3676, { profile: "deep", audit_plan_digest: original.integrity }), /audit_plan_mismatch/u);
    assert.throws(() => run(plan, 3676, { profile: "deep", additional_cost_yen: 1 }), /budget_cost/u);
    const cloudflare = run(plan, 3676, { profile: "deep" }, [{ fingerprint: "pending", verdict: "needs_validation" }]);
    assert.equal(evaluate(plan, { cloudflare, osv: evidenceResult(f, plan, "osv") }).state, "BLOCKED");
  });
  await legacyImportTest("each sent call counts once, including retries and refused launches", async f => {
    const plan = f.make();
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const run = (calls, rows = attempts(calls)) => {
      const dir = cfReport(f, plan);
      put(dir, "run-metadata.json", { ...json(path.join(dir, "run-metadata.json")), agent_invocations: calls, attempts: rows });
      return importCloudflare(plan, dir, plan.integrity).usage;
    };
    for (const n of [31, 32]) assert.equal(run(n).counts.success, n);
    assert.throws(() => run(33), /budget_calls/u);
    const rows = [{ outcome: "failed", retry: false }, { outcome: "success", retry: true }];
    const usage = run(2, rows);
    assert.equal(usage.agentInvocations, 2);
    assert.deepEqual(usage.counts, { success: 1, failed: 1, interrupted: 0, unknown: 0, retries: 1, refused: 0 });
    assert.throws(() => run(3, rows), /invalid_attempts/u);
    assert.throws(() => run(2, []), /invalid_attempts/u);
    assert.throws(() => run(1, [rows[1]]), /invalid_attempts/u);
    assert.deepEqual(run(3, ["refused", "unknown", "interrupted"].map(outcome => ({ outcome, retry: false }))).counts,
      { success: 0, failed: 1, interrupted: 1, unknown: 1, retries: 0, refused: 1 });
  });
  await legacyImportTest("time and call changes never raise the authorized additional cost", async f => {
    const base = f.make(), estimate = base.auditBudget.estimate;
    const set = changes => put(f.target, "docs/SECURITY_ASSURANCE.json", { ...base.policy, ...changes });
    for (const value of [-1, 1.5, null, "10", 100001, 0]) {
      set({ codeAuditMaxSeconds: value });
      assert.throws(() => f.make(), /codeAuditMaxSeconds/u);
    }
    set({ maxAdditionalCostYen: -1 });
    assert.throws(() => f.make(), /maxAdditionalCostYen/u);
    set({ maxAgentInvocations: 40, codeAuditMaxSeconds: 5400 });
    const paid = { ...estimate, approvedAdditionalCostYen: 50, additionalCostYen: 40 };
    for (const bad of [paid, { ...estimate, seconds: 5401 }, { ...estimate, agentInvocations: 41 }, { ...estimate, additionalCostYen: 1 }]) {
      assert.throws(() => f.make({ estimate: bad }), /estimate/u);
    }
    set({ maxAdditionalCostYen: 100 });
    const plan = f.make({ estimate: paid });
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const run = (p, cost) => {
      const dir = cfReport(f, p);
      put(dir, "run-metadata.json", { ...json(path.join(dir, "run-metadata.json")), additional_cost_yen: cost });
      return importCloudflare(p, dir, p.integrity);
    };
    const result = run(plan, 50);
    assert.equal(result.usage.additionalCostYen, 50);
    assert.throws(() => run(plan, 51), /budget_cost/u);
    assert.throws(() => run(plan, undefined), /invalid_cost/u);
    assert.throws(() => run(f.make({ estimate: null }), 0), /missing_estimate/u);
    const updated = f.make();
    assert.equal(diagnose(updated, plan).changes.auditBudget, true);
    assert.throws(() => reuseResult(updated, plan, result, updated.integrity), /Changed audit budget/u);
    assert.throws(() => validatePlan(updated, plan.integrity), /approve-plan/u);
    assert.throws(() => validatePlan(seal({ ...updated, auditBudget: { ...updated.auditBudget, maxSeconds: 5400 } })), /Inconsistent/u);
  });
  await legacyImportTest("legacy attempts stay unknown and statistics group scale, limits and interruptions without paths", async f => {
    const policy = f.make().policy;
    delete policy.maxAdditionalCostYen;
    put(f.target, "docs/SECURITY_ASSURANCE.json", { ...policy, maxSeconds: 920 });
    const plan = f.make();
    assert.equal(plan.auditBudget.maxSeconds, 920);
    assert.equal(plan.auditBudget.maxAdditionalCostYen, 0);
    await installProvider(plan, "cloudflare", plan.integrity, f.fetch);
    const { auditBudget, ...body } = plan;
    const legacy = seal(body);
    const dir = cfReport(f, legacy);
    const metadata = json(path.join(dir, "run-metadata.json"));
    for (const key of ["attempts", "additional_cost_yen", "audit_plan_digest"]) delete metadata[key];
    put(dir, "run-metadata.json", metadata);
    const old = importCloudflare(legacy, dir, legacy.integrity);
    assert.equal(old.usage.counts, null);
    const good = importCloudflare(plan, cfReport(f, plan), plan.integrity);
    const stopped = cfReport(f, plan);
    put(stopped, "run-metadata.json", { ...json(path.join(stopped, "run-metadata.json")), run_status: "interrupted", stop_reason: "calls", agent_invocations: 32, attempts: attempts(32) });
    assert.throws(() => importCloudflare(plan, stopped, plan.integrity), /incomplete_run/u);
    const receipt = json(path.join(f.outputRoot, fs.readdirSync(f.outputRoot).find(name => name.startsWith("cloudflare-rejection-"))));
    put(f.target, "src/another", "more");
    const larger = f.make();
    const other = importCloudflare(larger, cfReport(f, larger, [], [{ status: "covered" }, { status: "covered" }]), larger.integrity);
    const records = [old, good, receipt, other, seal({ ...old, usage: undefined, reportDigest: undefined })];
    const summary = auditStats(records);
    assert.equal(summary.missingUsage, 1);
    assert.equal(summary.groups.length, 3);
    assert.deepEqual(summary.groups[0].retries, [null]);
    assert.deepEqual(summary.groups[1].calls, [8, 32]);
    assert.equal(summary.groups[1].completed, 1);
    assert.equal(summary.groups[1].interrupted, 1);
    assert.equal(summary.groups[1].limits.calls, 1);
    assert.equal(summary.groups[1].completionRate, 0.5);
    assert.equal(summary.groups[1].callLimitStopRate, 0.5);
    assert.equal(summary.groups[2].files, summary.groups[1].files + 1);
    assert.equal(summary.groups[2].units, 2);
    assert.throws(() => auditStats([good, good]), /Duplicate/u);
    const cli = path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs");
    const args = records.flatMap((r, i) => ["--record", put(f.outputRoot, i + ".json", r)]);
    const out = spawnSync(process.execPath, [cli, "audit-stats", ...args], { encoding: "utf8" });
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(JSON.parse(out.stdout), summary);
    for (const value of [plan.target, plan.integrity, "api.js"]) assert(!out.stdout.includes(value));
  });
  await legacyImportTest("Cloudflare refuses unbounded or over-budget campaign evidence", async (f) => { const plan = f.make(); await installProvider(plan, "cloudflare", plan.integrity, f.fetch); const dir = cfReport(f, plan); const metadata = json(path.join(dir, "run-metadata.json")); metadata.budget = null; put(dir, "run-metadata.json", metadata); assert.throws(() => importCloudflare(plan, dir, plan.integrity), /budget/u); });
  await test("CLI save cannot traverse an external symlink into the target", (f) => { const shortcut = path.join(f.outputRoot, "into-target"); fs.symlinkSync(f.target, shortcut, "dir"); const result = spawnSync(process.execPath, [path.join(kit, "boilerplate/skills/security-gate/scripts/security-gate.mjs"), "plan", "--target", f.target, "--ai-surface", "codex", "--trigger", "release", "--output-root", f.outputRoot, "--save", path.join(shortcut, "leaked-plan.json")], { encoding: "utf8" }); assert.equal(result.status, 1); assert(!fs.existsSync(path.join(f.target, "leaked-plan.json"))); });
  await legacyImportTest("Cloudflare reimport preserves audit age and rejects missing/future dates", async (f) => { const plan = f.make(); await installProvider(plan, "cloudflare", plan.integrity, f.fetch); const dir = cfReport(f, plan); const file = path.join(dir, "run-metadata.json"); const metadata = json(file); metadata.completed_at = "2000-01-01T00:00:00Z"; put(dir, "run-metadata.json", metadata); const result = importCloudflare(plan, dir, plan.integrity); assert.equal(result.completedAt, metadata.completed_at); assert(evaluate(plan, { cloudflare: result, osv: evidenceResult(f, plan, "osv") }).blocked.some((reason) => reason.includes("stale evidence"))); delete metadata.completed_at; put(dir, "run-metadata.json", metadata); assert.throws(() => importCloudflare(plan, dir, plan.integrity), /completion time/u); metadata.completed_at = "2999-01-01T00:00:00Z"; put(dir, "run-metadata.json", metadata); assert.throws(() => importCloudflare(plan, dir, plan.integrity), /completion time/u); });
  await test("legacy feature preserves custom content and reruns idempotently", (f) => {
    put(f.target, "AGENTS.md", "Project rules\n");
    put(f.target, "docs/BOOTSTRAP_ADOPTION.md", "# Adoption\n");
    put(f.target, "docs/SECURITY_ASSURANCE.md", "Project security\n");
    const reference = "references/execution-environments.md";
    const custom = "Project-owned execution environment\n";
    put(f.target, `.claude/skills/security-gate/${reference}`, custom);
    const ctx = { rootDir: kit, targetRoot: f.target, aiSurface: "both" };
    const log = console.log;
    try {
      console.log = () => {};
      dryRun(ctx); apply(ctx);
      const before = fs.readFileSync(path.join(f.target, "AGENTS.md"), "utf8");
      apply(ctx);
      assert.equal(fs.readFileSync(path.join(f.target, "AGENTS.md"), "utf8"), before);
    } finally { console.log = log; }
    assert.equal(fs.readFileSync(path.join(f.target, "docs/SECURITY_ASSURANCE.md"), "utf8"), "Project security\n");
    assert(fs.existsSync(path.join(f.target, ".claude/skills/security-gate/scripts/security-gate.mjs")));
    assert.equal(fs.readFileSync(path.join(f.target, `.claude/skills/security-gate/${reference}`), "utf8"), custom);
    assert.deepEqual(fs.readFileSync(path.join(f.target, `.agents/skills/security-gate/${reference}`)), fs.readFileSync(path.join(kit, `boilerplate/skills/security-gate/${reference}`)));
  });
  await test("the review routing guide covers short requests and asks only in the unknown case", () => {
    const directory = path.join(kit, "boilerplate/skills/security-gate");
    const skill = fs.readFileSync(path.join(directory, "SKILL.md"), "utf8");
    const guide = fs.readFileSync(path.join(directory, "references/commands.md"), "utf8");
    const question = "結果はこの担当内で完結しますか。それとも別の開発担当が正式に受け取りますか？";
    assert(skill.includes("コード監査お願いします") && skill.includes(question));
    const rows = guide.split("## Review routing")[1].split("## Delegating")[0].split("\n");
    for (const [context, expected] of [["Explicit standalone", 0], ["Recipient unknown", 1],
      ["Another developer receives it, current", 0], ["Another developer receives it, no current", 0],
      ["Developer receiving", 0], ["Estimate only", 0], ["Different source", 0]]) {
      const row = rows.find(line => line.startsWith("| " + context));
      assert(row, context);
      assert.equal(row.split(question).length - 1, expected);
    }
  });
  await test("fresh distribution includes common gate and optional profiles on all surfaces", (f) => {
    for (const surface of ["codex", "claude", "both", "rovo"]) {
      const target = path.join(temp, `fresh-${surface}`);
      fs.mkdirSync(target);
      assert.equal(spawnSync("git", ["init", "-q", target]).status, 0);
      const init = spawnSync(process.execPath, [path.join(kit, "scripts/init-project.mjs"), "--target", target, "--project-name", "Security Fixture", "--project-slug", "security-fixture", "--ai-surface", surface, "--technology-profile", "security-audit-cloudflare", "--technology-profile", "security-dependencies-osv", "--internal-snapshot", "--internal-applied-at", "2000-01-01 00:00:00Z"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
      assert.equal(init.status, 0, init.stderr || init.stdout);
      assert(fs.existsSync(path.join(target, "docs/SECURITY_ASSURANCE.json")));
      const roots = surface === "both" ? [".agents", ".claude"] : [surface === "claude" ? ".claude" : ".agents"];
      for (const root of roots) {
        assert(fs.existsSync(path.join(target, root, "skills/cloudflare-audit-adapter/provider-lock.json")));
        for (const file of ["SKILL.md", "references/execution-environments.md", "references/commands.md", "scripts/external-followup.mjs"]) {
          assert.deepEqual(fs.readFileSync(path.join(target, root, "skills/security-gate", file)), fs.readFileSync(path.join(kit, "boilerplate/skills/security-gate", file)));
        }
      }
      if (surface === "claude") assert(!fs.existsSync(path.join(target, ".agents/skills/security-gate")));
      if (surface === "codex" || surface === "rovo") assert(!fs.existsSync(path.join(target, ".claude/skills/security-gate")));
      assert(!fs.existsSync(path.join(target, ".security-tools")));
    }
  });
  console.log(`Security assurance: ${count} checks passed. Provider fixtures are mocks, not live audit evidence.`);
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
