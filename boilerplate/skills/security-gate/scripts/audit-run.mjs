import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { WorkflowError, checkSeal, digest, fail, installed, installGroups, localChanges, preflight, readFile, relative, requireApproval, safePath, seal, writeExclusive } from "./security-lib.mjs";

export const contentNames = ["architecture.md", "coverage-ledger.json", "findings.json", "REPORT.md", "FINDINGS-DETAIL.md", "NEEDS-VALIDATION.md"];
const label = s => typeof s === "string" && s.trim() === s && s.length > 0 && s.length <= 256;
const money = n => Number.isSafeInteger(n) && n >= 0;
const hash = s => typeof s === "string" && /^[a-f0-9]{64}$/u.test(s);
const outcomes = ["success", "failed", "refused", "interrupted", "unknown"];
function utc(s) {
  const ms = typeof s === "string" ? Date.parse(s) : NaN;
  return Number.isFinite(ms) && new Date(ms).toISOString() === s ? ms : NaN;
}
function contents(root) {
  return digest(contentNames.map(name => digest(readFile(safePath(root, name)))));
}
export function validateContent(plan, root, available, reasons) {
  const lock = plan.providers.cloudflare.lock;
  const skill = installGroups(plan.target, plan.surface, lock)[0].destination;
  const checks = { findings: "not_checked", coverage: "not_checked" };
  for (const [key, name] of [["findings", "findings"], ["coverage", "coverage-ledger"]]) {
    const file = name + ".json";
    if (!available.includes(file)) continue;
    const run = spawnSync(process.execPath, [safePath(skill, "validate-" + name + ".cjs"), safePath(root, file)],
      { cwd: root, env: {}, encoding: "utf8", timeout: 30000, maxBuffer: 1024 * 1024 });
    checks[key] = run.status === 0 ? "passed" : run.status === null ? "error" : "failed";
    if (run.status !== 0) reasons.push(key + "_validator_" + checks[key]);
  }
  return checks;
}
function compatible(a, b) {
  const fields = ["method", "sourceIdentity", "excludedSegments", "excludedSkills", "toolVersion", "toolDigest",
    "policyDigest", "auditBudget", "maxSeconds", "maxAgentInvocations", "osvMaxSeconds", "auditRunVersion"];
  return fields.every(k => digest(a[k] ?? null) === digest(b[k] ?? null)) &&
    Array.isArray(a.scopes) && digest([...a.scopes].sort()) === digest([...b.scopes].sort());
}

// Advisory only. Never infer consent or dispatch work from a readiness result.
export function readiness(plan, request, external = false) {
  const delegated = external || plan?.auditRole === "execute-static";
  if (!plan && external) return { advisoryOnly: true, externalReady: false,
    issues: [request ? { owner: "executor", action: "plan_from_receiver_request" }
      : { owner: "receiver", action: "provide_request" }], next: "resolve_issues" };
  let local;
  try { local = preflight(plan); }
  catch (error) {
    if (!delegated || !(error instanceof WorkflowError) || !error.message.startsWith("Stale source/policy")) throw error;
    return { advisoryOnly: true, externalReady: false, localChanges: localChanges(plan),
      issues: [{ owner: "executor", action: "review_local_drift_and_replan" }], next: "resolve_issues" };
  }
  const issues = [];
  const receiving = plan.auditRole === "receive-static";
  const actor = receiving ? "receiver" : "executor";
  const need = (owner, action) => issues.push({ owner, action });
  if (Date.now() - Date.parse(plan.createdAt) > 24 * 3600000) need(actor, "renew_expired_plan");
  if (!local.sourceIdentity?.commit) need(actor, "pin_git_commit");
  if (!plan.auditBudget?.estimate || plan.auditRunVersion !== 1) need("coordinator", "create_estimated_plan");
  if (!receiving && !local.independentAgents) need(actor, "verify_independent_sessions");
  if (!receiving && !local.skillRecognized) need(actor, "verify_skill_recognition");
  if (installed(plan.target, plan.surface, plan.providers.cloudflare.lock) !== "ready") need(actor, "verify_pinned_bundle");
  let comparison = null;
  if (delegated) {
    if (plan.auditRole !== "execute-static") need("executor", "plan_from_receiver_request");
    if (!request) need("receiver", "provide_request");
    else {
      let valid = true;
      try { checkSeal(request); } catch { valid = false; }
      if (!valid || request.kind !== local.kind || request.auditRole !== "receive-static" || !hash(request.planDigest) ||
          !request.sourceIdentity?.commit) need("receiver", "provide_valid_receiver_request");
      else {
        // Independent blockers can coexist. Never infer a new binding from a matching checkout.
        if (!request.auditBudget?.estimate) need("receiver", "provide_estimated_request");
        if (plan.auditRole === "execute-static" && request.integrity !== plan.requestDigest) need("executor", "use_original_request");
        const sameFiles = request.sourceIdentity.files === local.sourceIdentity?.files;
        const sameContents = request.sourceIdentity.contents === local.sourceIdentity?.contents;
        const sameCommit = request.sourceIdentity.commit === local.sourceIdentity?.commit;
        comparison = { sameCommit, sameFiles, sameContents, added: sameFiles ? 0 : null,
          removed: sameFiles ? 0 : null, content: sameFiles && sameContents ? 0 : null,
          breakdown: sameFiles && sameContents ? "identical" : "unavailable_from_digests" };
        if (!sameCommit) need("executor", "align_git_commit");
        if (!sameFiles || !sameContents) need("executor", "compare_local_snapshots_including_untracked");
        if (sameCommit && sameFiles && sameContents && !compatible(request, local)) need("coordinator", "align_scope_policy_tool_and_budget");
      }
    }
  } else if (request) need("executor", "plan_from_receiver_request");
  return { advisoryOnly: true, role: plan.auditRole ?? "combined", issues, comparison,
    externalReady: delegated && issues.length === 0,
    next: issues.length ? "resolve_issues" : receiving ? "review_and_share_preflight" : "verify_authorization_before_start" };
}

// The trusted coordinator supplies references to independently reviewed records.
// They stay outside the report. A digest alone cannot authenticate an operator.
export function startAudit(plan, approval, expectedCommit, request, authorization) {
  requireApproval(plan, approval);
  if (plan.auditRunVersion !== 1 || !plan.auditBudget?.estimate) fail("missing_audit_plan_or_estimate");
  const local = preflight(plan);
  if (!expectedCommit || expectedCommit !== local.sourceIdentity?.commit) fail("expected_commit_mismatch");
  checkSeal(request);
  const delegated = request.auditRole === "receive-static" && local.auditRole === "execute-static" &&
    request.integrity === local.requestDigest && authorization?.mode === "static";
  if ((local.auditRole || request.auditRole) && !delegated) fail("static_role_or_request_mismatch");
  if (request.kind !== local.kind || !compatible(request, local) || !hash(request.planDigest) ||
      (!delegated && (request.independentAgents !== true || request.skillRecognized !== true))) fail("request_preflight_mismatch");
  if (!local.independentAgents || !local.skillRecognized ||
      installed(plan.target, plan.surface, plan.providers.cloudflare.lock) !== "ready") fail("missing_capability_or_tool");
  if (authorization?.planDigest !== plan.integrity || authorization.requestDigest !== request.integrity ||
      !["coordinatorId", "approvalRef", "independenceRef", "recognitionRef"].every(k => label(authorization[k])) ||
      !["static", "sandbox"].includes(authorization.mode)) fail("missing_authorization_or_capability_evidence");
  if (authorization.mode === "sandbox" && (!local.sandbox || !label(authorization.sandboxRef) ||
      request.integrity !== local.integrity)) fail("sandbox_capability_required");
  const start = process.hrtime.bigint();
  const ticket = seal({ kind: "audit-ticket-v1", runId: crypto.randomUUID(), expectedCommit,
    sourceFingerprint: local.sourceFingerprint, planDigest: local.planDigest, preflightDigest: local.integrity,
    requestDigest: request.integrity, authorizationDigest: digest(authorization), mode: authorization.mode,
    coordinatorId: authorization.coordinatorId, startedAt: new Date().toISOString() });
  const budget = plan.auditBudget;
  const tracker = trackAttempts(budget, start);
  const { attempts, elapsed, progress, canFinish } = tracker;
  let closed = false;
  function event(row) {
    if (closed) fail("run_closed");
    return tracker.event(row);
  }
  function finish(root, stopReason = null) {
    if (closed) fail("run_closed");
    closed = true;
    let contentDigest = null, endPreflight = null;
    const pending = ["validate_reports", "recheck_source"];
    if (!stopReason && elapsed() > budget.maxSeconds * 1000) stopReason = "time";
    try {
      if (installed(plan.target, plan.surface, plan.providers.cloudflare.lock) !== "ready") fail("tool_changed");
      if (!stopReason) {
        contentDigest = contents(root);
        const reasons = [];
        validateContent(plan, root, contentNames, reasons);
        if (reasons.length || contents(root) !== contentDigest) stopReason = "content_validation_failed";
        pending.shift();
        if (!stopReason && elapsed() > budget.maxSeconds * 1000) stopReason = "time";
        if (!stopReason) {
          endPreflight = preflight(plan).integrity;
          if (endPreflight !== local.integrity || installed(plan.target, plan.surface, plan.providers.cloudflare.lock) !== "ready") stopReason = "source_or_tool_changed";
          pending.shift();
        }
      }
    } catch { stopReason ??= "report_or_source_unavailable"; }
    const completedAt = new Date().toISOString(), elapsedMs = elapsed();
    if (tracker.committed > budget.estimate.approvedAdditionalCostYen) stopReason ??= "cost";
    if (elapsedMs > budget.maxSeconds * 1000 || utc(completedAt) - utc(ticket.startedAt) > budget.maxSeconds * 1000) stopReason = "time";
    if (Math.abs(utc(completedAt) - utc(ticket.startedAt) - elapsedMs) > 1000) stopReason ??= "clock";
    if (!attempts.length || attempts.some(a => !a.endedAt)) stopReason ??= "unfinished_attempt";
    if (!separated(attempts, ticket)) stopReason ??= "independence_unverified";
    return seal({ kind: "audit-run-v1", ticketDigest: ticket.integrity, completedAt, elapsedMs, attempts,
      contentDigest, endPreflight, pending, status: stopReason ? "incomplete" : "complete", stopReason });
  }
  return { local, ticket, event, finish, canFinish, progress };
}

function trackAttempts(budget, start) {
  const attempts = [], byId = new Map(), pending = new Set();
  let committed = 0, lastAccepted = null;
  const elapsed = () => Number(process.hrtime.bigint() - start) / 1e6;
  function event(row) {
    const now = new Date().toISOString();
    if (!label(row?.id)) fail("invalid_attempt_id");
    const found = byId.get(row.id);
    if (row.event === "send") {
      if (found || !label(row.role) || typeof row.retry !== "boolean" || (!attempts.length && row.retry) ||
          !money(row.reserveYen) || !Number.isFinite(row.reserveSeconds) || row.reserveSeconds <= 0) fail("invalid_reservation");
      if (attempts.length >= budget.maxAgentInvocations) fail("calls");
      if (committed + row.reserveYen > budget.estimate.approvedAdditionalCostYen) fail("cost");
      if (elapsed() + row.reserveSeconds * 1000 > budget.maxSeconds * 1000) fail("time");
      committed += row.reserveYen;
      attempts.push({ id: row.id, role: row.role, retry: row.retry, startedAt: now, reserveYen: row.reserveYen });
      byId.set(row.id, attempts.at(-1));
      pending.add(row.id);
    } else if (row.event === "end") {
      if (!found || found.endedAt || !outcomes.includes(row.outcome) || !money(row.costYen) ||
          (row.outcome !== "refused" && !label(row.agentId))) fail("invalid_attempt_end");
      Object.assign(found, { endedAt: now, outcome: row.outcome, agentId: row.agentId ?? null, costYen: row.costYen });
      committed += row.costYen - found.reserveYen;
      if (committed > budget.estimate.approvedAdditionalCostYen) fail("cost");
      pending.delete(row.id);
    } else fail("unknown_event");
    lastAccepted = elapsed();
    return { attempts: attempts.length, committedYen: committed, remainingMs: budget.maxSeconds * 1000 - elapsed() };
  }
  function progress() {
    const pendingIds = [...pending];
    return { status: "progress", ended: attempts.length - pendingIds.length, pendingIds,
      sinceLastAcceptedMs: lastAccepted === null ? null : Math.floor(elapsed() - lastAccepted) };
  }
  const canFinish = seconds => elapsed() + seconds * 1000 <= budget.maxSeconds * 1000;
  return { attempts, elapsed, event, canFinish, progress, get committed() { return committed; } };
}

function separated(rows, ticket) {
  const successes = rows.filter(row => row?.outcome === "success" && label(row.agentId) && row.agentId !== ticket.coordinatorId);
  return new Set(successes.map(row => row.agentId)).size >= 2;
}

export function verifyAuditRun(plan, metadata, local, execution, ticket, run, trustedDigest, root, reasons) {
  try { checkSeal(execution); checkSeal(ticket); checkSeal(run); }
  catch { reasons.push("missing_or_invalid_run_evidence"); return null; }
  if (local.auditRole || execution.auditRole) {
    const validRequest = local.auditRole === "receive-static" ? local.integrity : local.requestDigest;
    if (execution.auditRole !== "execute-static" || execution.requestDigest !== validRequest ||
        ticket.requestDigest !== validRequest || ticket.mode !== "static" ||
        (local.auditRole === "receive-static") === (execution.planDigest === local.planDigest) ||
        !local.auditRole) reasons.push("static_role_or_request_mismatch");
  }
  const trusted = hash(trustedDigest) && trustedDigest === run.integrity;
  if (!trusted) reasons.push("unconfirmed_parent_record");
  if (ticket.kind !== "audit-ticket-v1" || run.kind !== "audit-run-v1" || !label(ticket.runId) ||
      !label(ticket.coordinatorId) || !hash(ticket.authorizationDigest) || !hash(ticket.requestDigest) ||
      ticket.integrity !== run.ticketDigest || metadata.audit_ticket_digest !== ticket.integrity ||
      !ticket.expectedCommit || ticket.expectedCommit !== local.sourceIdentity?.commit ||
      ticket.planDigest !== execution.planDigest || ticket.planDigest !== metadata.audit_plan_digest ||
      ticket.sourceFingerprint !== execution.sourceFingerprint || ticket.sourceFingerprint !== metadata.source_ref ||
      ticket.preflightDigest !== execution.integrity || metadata.source_identity_digest !== execution.integrity ||
      run.endPreflight !== execution.integrity || !compatible(execution, local) ||
      (ticket.requestDigest !== local.integrity && execution.integrity !== local.integrity)) reasons.push("run_binding_mismatch");
  if (execution.planDigest === local.planDigest && execution.integrity !== local.integrity) reasons.push("execution_preflight_mismatch");
  if (!["static", "sandbox"].includes(ticket.mode) ||
      (ticket.mode === "static" && metadata.target_execution_performed !== false)) reasons.push("run_mode_mismatch");
  try { if (contents(root) !== run.contentDigest) reasons.push("content_mismatch"); }
  catch { reasons.push("content_unavailable"); }
  if (run.status !== "complete" || run.stopReason !== null || (run.pending !== undefined && (!Array.isArray(run.pending) || run.pending.length))) reasons.push("incomplete_parent_run");
  if (["calls", "time", "cost"].includes(run.stopReason) && !reasons.includes("budget_" + run.stopReason)) reasons.push("budget_" + run.stopReason);
  const start = utc(ticket.startedAt), end = utc(run.completedAt), wall = end - start;
  const validWall = Number.isFinite(wall) && wall >= 0 && end <= Date.now() + 60000 &&
    (execution.planDigest !== plan.integrity || start >= Date.parse(plan.createdAt));
  const validMono = Number.isFinite(run.elapsedMs) && run.elapsedMs >= 0;
  if (!validWall || !validMono) reasons.push("measurement_unverified");
  if (metadata.completed_at !== run.completedAt || (validWall && validMono && Math.abs(wall - run.elapsedMs) > 1000)) reasons.push("clock_mismatch");
  const ms = Math.max(Number.isFinite(wall) ? wall : 0, validMono ? run.elapsedMs : 0);
  if (ms > plan.auditBudget.maxSeconds * 1000 && !reasons.includes("budget_time")) reasons.push("budget_time");
  if ((validWall || validMono) && (!Number.isInteger(metadata.duration_seconds) ||
      (validWall && Math.abs(metadata.duration_seconds * 1000 - wall) > 1000) ||
      (validMono && Math.abs(metadata.duration_seconds * 1000 - run.elapsedMs) > 1000))) reasons.push("duration_mismatch");
  const rows = run.attempts, ids = new Set();
  if (!Array.isArray(rows) || !rows.length || rows.length !== metadata.agent_invocations ||
      !Array.isArray(metadata.attempts) || rows.length !== metadata.attempts.length) reasons.push("parent_attempt_mismatch");
  else {
    let total = 0;
    for (const [i, row] of rows.entries()) {
      const original = metadata.attempts[i];
      if (!label(row?.id) || ids.has(row.id) || !label(row.role) || !outcomes.includes(row.outcome) ||
          row.outcome !== original?.outcome || row.retry !== original?.retry || !money(row.costYen) ||
          (row.outcome !== "refused" && !label(row.agentId)) ||
          !(start <= utc(row.startedAt) && utc(row.startedAt) <= utc(row.endedAt) && utc(row.endedAt) <= end)) {
        reasons.push("parent_attempt_mismatch");
        break;
      }
      ids.add(row.id);
      total += row.costYen;
    }
    if (total !== metadata.additional_cost_yen) reasons.push("parent_cost_mismatch");
    if (!separated(rows, ticket)) reasons.push("independence_unverified");
  }
  return trusted && validWall && validMono ? ms / 1000 : null;
}

// Only an explicit observation at finish permits generating static metadata.
export function staticMetadata(plan, ticket, run) {
  if (ticket.mode !== "static" || run.status !== "complete" || ticket.planDigest !== plan.integrity ||
      run.ticketDigest !== ticket.integrity) fail("Cannot finalize static metadata.");
  return { run_status: run.status, completed_at: run.completedAt, source_ref: ticket.sourceFingerprint,
    target: plan.target, profile: plan.auditBudget.estimate.profile, scope_paths: plan.scopes,
    execution_policy: "sandboxed-source-and-local-only", target_execution_performed: false,
    budget: plan.auditBudget.maxAgentInvocations, agent_invocations: run.attempts.length,
    duration_seconds: Math.ceil(run.elapsedMs / 1000), audit_plan_digest: ticket.planDigest,
    source_identity_digest: ticket.preflightDigest, audit_ticket_digest: ticket.integrity,
    additional_cost_yen: run.attempts.reduce((sum, a) => sum + a.costYen, 0),
    attempts: run.attempts.map(({ outcome, retry }) => ({ outcome, retry })) };
}

// A single process owns the monotonic clock. EOF and interruption cannot resume a ticket.
export function monitorAudit(plan, approval, expected, request, authorization, directory) {
  const session = startAudit(plan, approval, expected, request, authorization);
  if (!directory || relative(directory).includes("/")) fail("Choose a new report directory name.");
  const root = path.join(plan.outputRoot, directory);
  fs.mkdirSync(root, { mode: 0o700 });
  writeExclusive(root, "source-identity.json", session.local);
  writeExclusive(root, "audit-ticket.json", session.ticket);
  const remaining = plan.auditBudget.maxSeconds * 1000 - (Date.now() - utc(session.ticket.startedAt));
  listen(session, remaining, { status: "started", ticket: session.ticket }, (reason, row, emit) => {
    reason ??= metadataError(row, session.ticket);
    const generate = row?.generateMetadata === true, details = row?.details ?? {};
    const run = session.finish(root, reason);
    writeExclusive(root, "audit-run.json", run);
    if (generate && run.status === "complete") {
      try { writeExclusive(root, "run-metadata.json", { ...details, ...staticMetadata(plan, session.ticket, run) }); }
      catch { process.exitCode = 1; emit({ status: "metadata_write_failed" }); return; }
    }
    emit({ status: run.status, pending: run.pending, stopReason: run.stopReason, runDigest: run.integrity,
      completed_at: run.completedAt, duration_seconds: Math.ceil(run.elapsedMs / 1000) });
    if (run.status !== "complete") process.exitCode = 2;
  });
}

function metadataError(row, ticket) {
  if (row.generateMetadata === true && (ticket.mode !== "static" || row.target_execution_performed !== false ||
      row.execution_policy !== "sandboxed-source-and-local-only")) return "missing_static_observation";
  if (row.generateMetadata === true && row.details !== undefined &&
      (!row.details || typeof row.details !== "object" || Array.isArray(row.details) ||
       Object.keys(row.details).some(key => !["commit", "dirty"].includes(key)) ||
       (row.details.commit !== undefined && row.details.commit !== ticket.expectedCommit))) return "invalid_details";
  return null;
}

export function rehearseAudit() {
  const budget = { maxSeconds: 120, maxAgentInvocations: 2, estimate: { approvedAdditionalCostYen: 0 } };
  const tracker = trackAttempts(budget, process.hrtime.bigint());
  listen(tracker, budget.maxSeconds * 1000, { status: "started", rehearsal: true }, (reason, row, emit) => {
    const progress = tracker.progress();
    if (!reason && (progress.ended !== 2 || progress.pendingIds.length)) reason = "unfinished_attempt";
    emit({ ...progress, status: reason ? "rehearsal_stopped" : "rehearsed", stopReason: reason });
    if (reason) process.exitCode = 2;
  });
}

function listen(session, remaining, started, finalize) {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
  const emit = value => console.log(JSON.stringify(started.rehearsal ? { rehearsal: true, ...value } : value));
  let closed = false;
  const interrupt = () => close("interrupted");
  const timer = setTimeout(() => close("time"), Math.max(0, remaining));
  function close(reason, row) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    process.off("SIGINT", interrupt); process.off("SIGTERM", interrupt);
    input.close();
    finalize(reason, row, emit);
  }
  process.once("SIGINT", interrupt); process.once("SIGTERM", interrupt);
  input.on("close", () => close("input_closed"));
  input.on("line", line => {
    if (closed) return;
    let row;
    try { row = JSON.parse(line); } catch { close("invalid_event"); return; }
    if (row?.event === "progress" && Object.keys(row).length === 1) return emit(session.progress());
    if (row?.event === "finish") {
      if (row.reserveSeconds !== undefined) {
        if (!Number.isFinite(row.reserveSeconds) || row.reserveSeconds <= 0) return close("invalid_reservation");
        if (!session.canFinish(row.reserveSeconds)) return close("time");
      }
      return close(null, row);
    }
    if (row?.event === "stop") return close(["time", "calls", "cost"].includes(row.reason) ? row.reason : "other");
    try { emit({ accepted: true, ...session.event(row) }); }
    catch (error) { close(error instanceof WorkflowError ? error.message : "invalid_event"); }
  });
  emit(started);
}
