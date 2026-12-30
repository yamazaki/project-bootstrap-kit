import { contentNames, validateContent, verifyAuditRun } from "./audit-run.mjs";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { preflight, checkSeal, coverageSummary, digest, fail, installed, installGroups, inside, json, mkdirSafe, readFile, relative, requireApproval, safePath, seal, snapshot, validatePlan, writeExclusive } from "./security-lib.mjs";

function resultBase(plan, provider, evidence, state = "complete") {
  return { schemaVersion: 1, kind: "security-result", provider, planDigest: plan.integrity, sourceFingerprint: plan.sourceFingerprint, completedAt: new Date().toISOString(), state, findings: [], coverageGaps: [], evidence };
}
function evidence(root, names) {
  return names.map((name) => { const file = safePath(root, name); return { path: file, digest: digest(readFile(file)) }; });
}
function privateDirectory(plan, dir) {
  const root = fs.realpathSync(dir);
  if (!inside(plan.outputRoot, root) || inside(plan.target, root)) fail("Reports must be inside the selected external output root.");
  return root;
}
export function normalizeOsv(raw, exitCode) {
  if (![0, 1].includes(exitCode) || !raw || !Array.isArray(raw.results)) fail("OSV failed or returned malformed JSON; this is not zero findings.");
  const findings = new Map(); const coverageGaps = []; let packages = 0;
  for (const group of raw.results) {
    if (!group.source?.path || !Array.isArray(group.packages)) fail("OSV inventory/source is missing.");
    for (const item of group.packages) {
      if (!item.package?.name || !item.package.version || !item.package.ecosystem || (item.vulnerabilities != null && !Array.isArray(item.vulnerabilities))) fail("OSV package inventory is incomplete.");
      packages += 1;
      if (/[?&]source=LOCAL(?:&|$)/u.test(item.package.purl ?? "")) coverageGaps.push(`${item.package.name}: OSV classifies this package as local and does not match it against advisories; review whether it is first-party.`);
      for (const advisory of item.vulnerabilities ?? []) {
        if (typeof advisory.id !== "string" || !advisory.id) fail("OSV advisory ID missing.");
        const named = String(advisory.database_specific?.severity ?? "unknown").toLowerCase();
        const rank = ["informational", "low", "medium", "high", "critical"];
        const declared = named === "moderate" ? "medium" : named;
        const scores = (item.groups ?? []).filter((group) => group.ids?.includes(advisory.id)).map((group) => Number(group.max_severity)).filter((score) => Number.isFinite(score) && score >= 0 && score <= 10);
        const score = scores.length ? Math.max(...scores) : null;
        const scored = score === null ? "unknown" : score === 0 ? "informational" : score < 4 ? "low" : score < 7 ? "medium" : score < 9 ? "high" : "critical";
        const severity = rank[Math.max(rank.indexOf(declared), rank.indexOf(scored))] ?? "unknown";
        const id = `${item.package.ecosystem}:${item.package.name}@${item.package.version}:${advisory.id}`;
        findings.set(id, { id, verdict: "affected_dependency", severity, reportedSeverity: declared, reportedGroupScore: score, advisory, package: item.package, source: group.source });
      }
    }
  }
  if (!packages) fail("No dependency inventory found. Review missing/unsupported lockfiles; do not claim a clean scan.");
  if ((findings.size > 0) !== (exitCode === 1)) fail("OSV exit code and advisory results disagree.");
  return { findings: [...findings.values()], packages, coverageGaps, sources: raw.results.map((group) => group.source.path) };
}
export function importOsv(plan, dir, approval) {
  requireApproval(plan, approval);
  const lock = plan.providers.osv.lock;
  if (!lock || installed(plan.target, plan.surface, lock) !== "ready") fail("OSV provider is not installed and verified.");
  const root = privateDirectory(plan, dir);
  const context = json(safePath(root, "osv-context.json"));
  if (context.failed || context.planDigest !== plan.integrity || context.network !== plan.network || !Number.isFinite(Date.parse(context.databaseAt)) || !Array.isArray(context.inputs) || digest(context.inputs) !== digest(plan.inputs)) fail("OSV context does not match the plan.");
  if (plan.network === "offline" && (!plan.database || context.databaseFingerprint !== plan.database.fingerprint || context.databaseAt !== plan.database.acquiredAt)) fail("Offline database identity/freshness does not match the plan.");
  const asset = lock.assets.find((entry) => entry.platform === process.platform && entry.arch === process.arch);
  if (context.toolVersion !== lock.version || context.toolDigest !== asset?.sha256) fail("OSV tool identity does not match the pinned binary.");
  const normalized = normalizeOsv(json(safePath(root, "osv.json")), context.exitCode);
  const covered = normalized.sources.map((file) => {
    try { return fs.realpathSync(path.resolve(plan.target, file)); } catch { return null; }
  });
  if (plan.inputs.some((input) => !covered.includes(path.join(plan.target, input)))) fail("OSV did not cover every planned dependency input.");
  return seal({ ...resultBase(plan, "osv", evidence(root, ["osv.json", "osv-context.json"])), ...normalized, databaseAt: context.databaseAt, toolVersion: plan.providers.osv.lock?.version });
}
export function noDependencies(plan, reason, approval) {
  requireApproval(plan, approval);
  const entries = snapshot(plan.target, plan.scopes).entries;
  if (plan.inputs.length || !plan.policy.owner?.trim() || !reason?.trim() || entries.some((entry) => /(?:package\.json|pyproject\.toml|pom\.xml|build\.gradle|Cargo\.toml|Gemfile|\.csproj)$/u.test(entry.path))) fail("Dependency applicability needs owner review and no unresolved package manifests/inputs.");
  const directory = mkdirSafe(plan.outputRoot, `dependency-applicability-${crypto.randomUUID()}`);
  writeExclusive(directory, "inventory.json", { sourceFingerprint: plan.sourceFingerprint, paths: entries.map((entry) => entry.path), owner: plan.policy.owner, reason });
  return seal({ ...resultBase(plan, "osv", evidence(directory, ["inventory.json"])), applicability: "not_applicable", databaseAt: new Date().toISOString() });
}
export function runOsv(plan, approval, { databaseRoot, databaseAt } = {}) {
  requireApproval(plan, approval);
  const lock = plan.providers.osv.lock;
  if (!lock || installed(plan.target, plan.surface, lock) !== "ready") fail("OSV is not installed and verified.");
  if (!plan.inputs.length) fail("No dependency inputs. Review applicability instead of running a zero-input scan.");
  const directory = mkdirSafe(plan.outputRoot, `osv-${crypto.randomUUID()}`);
  const binary = path.join(installGroups(plan.target, plan.surface, lock)[0].destination, process.platform === "win32" ? "osv-scanner.exe" : "osv-scanner");
  const args = ["scan", "source", "--format=json", "--all-packages", "--no-resolve", "--config", path.join(directory, "config.toml")];
  writeExclusive(directory, "config.toml", "# Empty global override: project ignores cannot silently suppress advisories.\n");
  const env = { PATH: path.dirname(binary), TMPDIR: directory, TMP: directory, TEMP: directory };
  if (process.platform === "win32") env.SystemRoot = process.env.SystemRoot;
  if (plan.network === "offline") {
    if (!plan.database || !Number.isFinite(Date.parse(plan.database.acquiredAt))) fail("Offline scan needs a reviewed database directory and acquisition time in the plan; no automatic online fallback.");
    if (databaseRoot && fs.realpathSync(databaseRoot) !== plan.database.root || databaseAt && databaseAt !== plan.database.acquiredAt) fail("Database arguments differ from the approved plan.");
    env.OSV_SCALIBR_LOCAL_DB_CACHE_DIRECTORY = plan.database.root;
    args.push("--offline");
  }
  for (const input of plan.inputs) args.push(/(?:\.spdx\.json|\.cdx\.json|bom\.json)$/u.test(input) ? "--sbom" : "--lockfile", safePath(plan.target, relative(input)));
  const execution = spawnSync(binary, args, { cwd: directory, env, encoding: "utf8", timeout: plan.policy.maxSeconds * 1000, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
  writeExclusive(directory, "osv.json", execution.stdout ?? "");
  writeExclusive(directory, "osv.stderr.log", execution.stderr ?? "");
  writeExclusive(directory, "osv-context.json", { planDigest: plan.integrity, inputs: plan.inputs, network: plan.network, databaseAt: plan.network === "online" ? new Date().toISOString() : plan.database.acquiredAt, databaseFingerprint: plan.database?.fingerprint ?? null, toolVersion: lock.version, toolDigest: digest(readFile(binary, 128 * 1024 * 1024)), exitCode: execution.status, failed: Boolean(execution.error || execution.signal) });
  validatePlan(plan);
  if (execution.error || execution.signal) fail("OSV was interrupted or failed. Private artifacts were retained; regenerate/retry safely.");
  return { directory, result: importOsv(plan, directory, approval) };
}
// The remote plan is private. Its preflight is bound to the original run metadata.
function compareRemoteSource(plan, metadata, remote, reasons) {
  if (metadata.target_execution_performed !== false) reasons.push("source_only_required");
  try { checkSeal(remote); } catch { reasons.push("missing_or_invalid_preflight"); return; }
  if (typeof metadata.target !== "string" || !path.isAbsolute(metadata.target) ||
      !Array.isArray(metadata.scope_paths) || !/^[0-9a-f]{64}$/u.test(metadata.source_ref) ||
      remote.kind !== "source-preflight-v1" || remote.integrity !== metadata.source_identity_digest ||
      remote.targetDigest !== digest(metadata.target) || remote.sourceFingerprint !== metadata.source_ref ||
      !Array.isArray(remote.scopes) || digest(remote.scopes) !== digest(metadata.scope_paths)) reasons.push("preflight_report_mismatch");
  if (remote.maxSeconds !== (plan.auditBudget?.maxSeconds ?? plan.policy.maxSeconds) ||
      remote.maxAgentInvocations !== (plan.auditBudget?.maxAgentInvocations ?? plan.policy.maxAgentInvocations) ||
      digest(remote.auditBudget ?? null) !== digest(plan.auditBudget ?? null) ||
      (plan.auditBudget && (remote.osvMaxSeconds !== plan.policy.maxSeconds || !remote.planDigest ||
        remote.planDigest !== metadata.audit_plan_digest))) reasons.push("preflight_budget_mismatch");
  if (remote.toolVersion !== plan.providers.cloudflare.lock.version) reasons.push("tool_version_mismatch");
  if (remote.independentAgents !== true || remote.skillRecognized !== true) reasons.push("remote_capability_mismatch");
  for (const key of ["commit", "files", "contents"]) {
    if (!plan.sourceIdentity?.[key] || plan.sourceIdentity[key] !== remote.sourceIdentity?.[key]) reasons.push(key + "_mismatch");
  }
}

function attemptCounts(attempts, total) {
  if (!Array.isArray(attempts) || !attempts.length || attempts.length !== total) return null;
  const counts = { success: 0, failed: 0, interrupted: 0, unknown: 0, retries: 0, refused: 0 };
  for (const [index, attempt] of attempts.entries()) {
    if (!["success", "failed", "interrupted", "unknown", "refused"].includes(attempt?.outcome) ||
        typeof attempt.retry !== "boolean" || (!index && attempt.retry)) return null;
    if (attempt.retry) counts.retries++;
    if (attempt.outcome === "refused") { counts.failed++; counts.refused++; }
    else counts[attempt.outcome]++;
  }
  return counts;
}

function auditUsage(plan, metadata, units, reasons) {
  const budget = plan.auditBudget;
  const estimate = budget?.estimate;
  const calls = metadata.agent_invocations, duration = metadata.duration_seconds, yen = metadata.additional_cost_yen;
  const counts = attemptCounts(metadata.attempts, calls);
  const validTime = Number.isFinite(duration) && duration >= 0;
  const validCalls = Number.isSafeInteger(calls) && calls >= 1;
  const validCost = Number.isSafeInteger(yen) && yen >= 0;
  const validLimit = Number.isSafeInteger(metadata.budget) && metadata.budget >= 1 && metadata.budget <= (plan.auditBudget?.maxAgentInvocations ?? plan.policy.maxAgentInvocations);
  if (budget && !estimate) reasons.push("missing_estimate");
  if (estimate && metadata.profile !== estimate.profile) reasons.push("estimate_profile_mismatch");
  if (!validLimit || !validCalls) reasons.push("invalid_budget_or_count");
  if (validCalls && (calls > (plan.auditBudget?.maxAgentInvocations ?? plan.policy.maxAgentInvocations) || (validLimit && calls > metadata.budget))) reasons.push("budget_calls");
  if (!validTime) reasons.push("invalid_duration");
  else if (duration > (budget?.maxSeconds ?? plan.policy.maxSeconds)) reasons.push("budget_time");
  if ((budget || metadata.attempts !== undefined) && !counts) reasons.push("invalid_attempts");
  if (!validCost && (budget || yen !== undefined)) reasons.push("invalid_cost");
  if (validCost && yen > (estimate?.approvedAdditionalCostYen ?? 0)) reasons.push("budget_cost");
  const stopped = ["time", "calls", "cost", "other"].includes(metadata.stop_reason) ? metadata.stop_reason : null;
  if (metadata.stop_reason !== undefined && !stopped) reasons.push("invalid_stop_reason");
  if (stopped && metadata.run_status === "complete") reasons.push("conflicting_stop_reason");
  return {
    profile: ["standard", "deep"].includes(metadata.profile) ? metadata.profile : null,
    fileCount: budget?.fileCount ?? plan.sourceEntries?.length ?? null, units,
    callLimit: validLimit ? metadata.budget : null,
    seconds: validTime ? duration : null, agentInvocations: validCalls ? calls : null,
    additionalCostYen: validCost ? yen : null, counts, stopped,
  };
}

export function importCloudflare(plan, dir, approval, runDigest) {
  return inspectCloudflare(plan, dir, approval, runDigest, false);
}
export function checkCloudflare(plan, dir, approval, runDigest) {
  if (plan.auditRunVersion !== 1) fail("Use a new audit plan for submission checks.");
  const result = inspectCloudflare(plan, dir, approval, runDigest, true);
  return { checked: true, reportDigest: result.reportDigest, runDigest: result.runDigest, validators: result.validators };
}
function inspectCloudflare(plan, dir, approval, runDigest, checkOnly) {
  requireApproval(plan, approval);
  const lock = plan.providers.cloudflare.lock;
  if (!lock || installed(plan.target, plan.surface, lock) !== "ready") fail("Cloudflare skill is not installed and verified.");
  const receipt = {
    auditBudget: plan.auditBudget ?? null, kind: "cloudflare-rejection", schemaVersion: 1, planDigest: plan.integrity,
    execution: "unknown", validators: { findings: "not_checked", coverage: "not_checked" },
    reasons: [], receivedAt: new Date().toISOString(),
  };
  function reject(status) {
    if (checkOnly) fail("Cloudflare " + status + ": " + receipt.reasons.join(", "));
    const name = `cloudflare-rejection-${crypto.randomUUID()}.json`;
    const record = seal({ ...receipt, status });
    writeExclusive(plan.outputRoot, name, record);
    fail(`Cloudflare ${status}: ${receipt.reasons.join(", ")}. Receipt: ${name}`);
  }
  let root;
  try { root = privateDirectory(plan, dir); } catch { receipt.reasons.push("report_unavailable"); reject("verification_failed"); }
  const names = ["run-metadata.json", ...contentNames];
  if (plan.auditRunVersion) names.push("audit-ticket.json", "audit-run.json", "source-identity.json");
  const retained = [];
  for (const name of names) {
    try { retained.push(...evidence(root, [name])); } catch { receipt.reasons.push("missing_or_unsafe_" + name); }
  }
  const read = (name) => {
    try { return json(safePath(root, name)); } catch { return null; }
  };
  const metadata = read("run-metadata.json");
  const execution = plan.auditRunVersion || metadata?.source_identity_digest !== undefined ? read("source-identity.json") : null;
  const portable = plan.auditRunVersion ? execution?.planDigest !== plan.integrity : metadata?.source_identity_digest !== undefined;
  if (portable && !plan.auditRunVersion) {
    names.push("source-identity.json");
    try { retained.push(...evidence(root, ["source-identity.json"])); }
    catch { receipt.reasons.push("missing_or_unsafe_source_identity"); }
  }
  receipt.reportDigest = digest(retained.map((item) => item.digest));
  receipt.validators = validateContent(plan, root, retained.map(item => path.basename(item.path)), receipt.reasons);
  const raw = read("findings.json"), ledger = read("coverage-ledger.json");
  receipt.coverage = receipt.validators.coverage === "passed" && Array.isArray(ledger) &&
    ledger.every((unit) => typeof unit?.status === "string") ? coverageSummary(ledger) : null;
  const reasons = receipt.reasons;
  if (!Array.isArray(raw) || !receipt.coverage || !ledger.some((unit) => ["covered", "candidate"].includes(unit?.status))) reasons.push("invalid_findings_or_empty_coverage");
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    reasons.push("invalid_metadata");
    reject("invalid_format");
  }
  const completion = typeof metadata.completed_at === "string" && /^\d{4}-\d{2}-\d{2}T/u.test(metadata.completed_at) ? Date.parse(metadata.completed_at) : NaN;
  if (!Number.isFinite(completion) || completion > Date.now() + 60000) reasons.push("invalid completion time");
  const scopes = metadata.scope_paths;
  const validScopes = Array.isArray(scopes) && scopes.every((scope) => typeof scope === "string");
  if (!validScopes) reasons.push("invalid_scope");
  if (typeof metadata.target !== "string" || typeof metadata.source_ref !== "string") reasons.push("invalid_identity");
  const invalid = reasons.length > 0;
  // Preserve what the auditor declared even if the receiver cannot verify its binding.
  receipt.reportedStatus = ["complete", "incomplete", "interrupted"].includes(metadata.run_status)
    ? metadata.run_status : "unknown";
  receipt.execution = metadata.run_status === "complete" ? "reported_complete" : "incomplete_or_unknown";
  if (metadata.run_status !== "complete") reasons.push("incomplete_run");
  if (!plan.auditRunVersion && metadata.audit_ticket_digest !== undefined) reasons.push("legacy_plan_for_new_run");
  if (portable) {
    compareRemoteSource(plan, metadata, execution, reasons);
  } else {
    if (plan.auditBudget && metadata.audit_plan_digest !== plan.integrity) reasons.push("audit_plan_mismatch");
    if (metadata.target !== plan.target) reasons.push("target_mismatch", "source_identity_required");
    if (metadata.source_ref !== plan.sourceFingerprint) reasons.push("source_ref_mismatch");
  }
  if (!["standard", "deep"].includes(metadata.profile)) reasons.push("profile_mismatch");
  const orderOnly = validScopes && digest(scopes) !== digest(plan.scopes) && digest([...scopes].sort()) === digest([...plan.scopes].sort());
  if (!(portable && orderOnly) && validScopes && digest(scopes) !== digest(plan.scopes)) {
    const expected = new Set(plan.scopes), received = new Set(scopes);
    if (plan.scopes.some((scope) => !received.has(scope))) reasons.push("scope_missing");
    if (scopes.some((scope) => !expected.has(scope))) reasons.push("scope_extra");
    reasons.push(orderOnly ? "scope_order_only" : "scope_membership_mismatch");
  }
  receipt.usage = auditUsage(plan, metadata, receipt.coverage?.total ?? null, reasons);
  if (plan.auditRunVersion) {
    const parent = read("audit-run.json");
    const measured = verifyAuditRun(plan, metadata, preflight(plan), execution, read("audit-ticket.json"),
      parent, runDigest, root, reasons);
    if (parent?.resources && measured !== null) Object.assign(receipt.usage, {
      elapsedSeconds: parent.elapsedMs / 1000, waitSeconds: parent.resources.waitMs / 1000,
      tokens: parent.resources.tokens ?? null, remainingQuota: parent.resources.remainingQuota ?? null,
    });
    receipt.usage.declaredSeconds = receipt.usage.seconds;
    receipt.usage.seconds = measured;
    if (reasons.some(reason => ["incomplete_parent_run", "unconfirmed_parent_record", "measurement_unverified",
      "clock_mismatch", "missing_or_invalid_run_evidence", "run_binding_mismatch"].includes(reason))) {
      receipt.execution = "incomplete_or_unknown";
    }
  }
  const receiver = plan.auditRole === "receive-static" && portable && !checkOnly;
  if ((plan.auditRole === "receive-static" && !receiver) || (plan.auditRole === "execute-static" && !checkOnly)) reasons.push("wrong_audit_role");
  if (!receiver && plan.capabilities.independentAgents !== true) reasons.push("independent_agent_capability");
  if (!receiver && plan.capabilities.skillRecognized !== true) reasons.push("skill_recognition_capability");
  if (metadata.execution_policy !== "sandboxed-source-and-local-only") reasons.push("execution_policy");
  if (metadata.target_execution_performed !== false && plan.capabilities.sandbox !== true) reasons.push("sandbox_capability");
  if (invalid) reject(Object.values(receipt.validators).includes("error") ? "verification_failed" : "invalid_format");
  if (reasons.length) reject("plan_mismatch");
  try {
    if (digest(evidence(root, names)) !== digest(retained)) reasons.push("changed_report");
    validatePlan(plan);
  } catch { reasons.push("report_or_plan_unavailable"); }
  if (reasons.length) reject("verification_failed");
  const fingerprints = new Set(raw.map((item) => item.fingerprint));
  const gaps = ledger.filter((unit) => !["covered", "candidate", "not_applicable", "out_of_scope"].includes(unit.status) || (unit.status === "candidate" && unit.result_fingerprints?.some((id) => !fingerprints.has(id))));
  const findings = raw.map((item) => ({ id: item.fingerprint, verdict: item.verdict, severity: item.verdict === "confirmed" ? item.severity.overall_severity : null }));
  return seal({ ...resultBase(plan, "cloudflare", retained),
    ...(plan.auditRunVersion ? { runDigest } : {}),
    ...(portable ? { crossEnvironment: { commit: plan.sourceIdentity.commit, scopeOrderChanged: orderOnly } } : {}),
    auditBudget: receipt.auditBudget, usage: receipt.usage, reportDigest: receipt.reportDigest,
    coverage: receipt.coverage, execution: receipt.execution, validators: receipt.validators, completedAt: metadata.completed_at, findings, coverageGaps: gaps.map((unit) => unit.coverage_id), profile: metadata.profile });
}
