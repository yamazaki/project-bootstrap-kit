// Keep clocks outside the message protocol. Only the live parent can create intervals.
import crypto from "node:crypto";

const positive = n => Number.isSafeInteger(n) && n > 0 && n <= 604800;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
const label = s => typeof s === "string" && s.trim() && s.length <= 512;
const fields = ["fullSeconds", "fullCalls", "followUpSeconds", "followUpCalls", "maxWaitSeconds",
  "maxElapsedSeconds", "checkAfterSeconds", "finishReserveSeconds", "maxTokens"];

export function validateResources(r, fail) {
  if (r === undefined) return;
  if (!r || typeof r !== "object" || Array.isArray(r) || Object.entries(r).some(([k, v]) =>
    !fields.includes(k) || !(k === "maxTokens" ? Number.isSafeInteger(v) && v > 0 : positive(v))))
    fail("Invalid auditResources setting.");
}

// A live parent is mandatory for external review. Token reservations are
// currently serial, so fail before either side consumes a one-use slot.
export function externalBudgetIssue(settings) {
  return settings?.maxTokens != null ? "external_max_tokens_unsupported" : null;
}

export function controls(policy, seconds) {
  const r = policy.auditResources ?? {};
  return { maxElapsedSeconds: Math.min(r.maxElapsedSeconds ?? 604800, seconds + (r.maxWaitSeconds ?? 0)),
    maxWaitSeconds: r.maxWaitSeconds ?? 0, checkAfterSeconds: r.checkAfterSeconds ?? 900,
    finishReserveSeconds: r.finishReserveSeconds ?? 0, maxTokens: r.maxTokens ?? null };
}

export const planDeadline = plan => Date.parse(plan.createdAt) + 86400000;

export function deadlines(plan, baseline, authorization) {
  return { plan: planDeadline(plan),
    ...(plan.requestExpiresAt !== undefined ? { receiver: Date.parse(plan.requestExpiresAt) } : {}),
    ...(baseline !== undefined ? { baseline } : {}),
    ...(authorization ? { approval: Date.parse(authorization.expiresAt) } : {}) };
}

const remedies = {
  qualification: "renew_follow_up_qualification",
  plan: "renew_plan_and_reapprove", receiver: "renew_receiver_request_and_replan",
  baseline: "obtain_full_audit", approval: "renew_follow_up_approval",
  active: "review_active_budget", elapsed: "review_elapsed_budget",
};

// Estimates include final checks. A separate dispatch reservation protects
// those checks without charging them a second time against the estimate.
export function timeWindow(budget, limits, now, active = 0, total = 0, remainingSeconds = 0) {
  const rules = budget.controls ?? controls({}, budget.maxSeconds);
  const left = { ...Object.fromEntries(Object.entries(limits).map(([k, end]) =>
    [k, Number.isFinite(end) ? end - now : 0])),
    active: budget.maxSeconds * 1000 - active, elapsed: rules.maxElapsedSeconds * 1000 - total };
  const limiting = Object.keys(left).reduce((a, b) => left[b] < left[a] ? b : a);
  const requiredMs = Math.max((budget.estimate?.seconds ?? 0) * 1000 - active,
    rules.finishReserveSeconds * 1000, remainingSeconds * 1000);
  const remainingMs = Math.max(0, Math.floor(left[limiting]));
  const fits = left[limiting] >= requiredMs && Object.keys(limits).every(k => left[k] > requiredMs);
  return { remainingMs, requiredMs, limiting, fits, action: fits ? null : remedies[limiting] };
}

export function resourceClock(budget, fail, checkpoint, approve, clock, limits = {}) {
  const rules = budget.controls ?? controls({}, budget.maxSeconds);
  const waits = [], notes = [];
  let waiting = null, excluded = 0, last = 0, tokens = null, quota = null;
  const started = clock.wall(), origin = clock.mono();
  const total = () => clock.mono() - origin;
  const active = () => (waiting?.fromMs ?? total()) - excluded;
  const window = seconds => {
    const elapsed = total();
    return timeWindow(budget, limits, clock.wall(), (waiting?.fromMs ?? elapsed) - excluded, elapsed, seconds);
  };
  const remaining = () => window().remainingMs;
  function stop() {
    const wall = clock.wall() - started;
    if (waiting && total() - waiting.fromMs + excluded > rules.maxWaitSeconds * 1000) return "approval_expired";
    for (const [kind, end] of Object.entries(limits)) if (!(clock.wall() < end)) return kind + "_expired";
    if (active() > budget.maxSeconds * 1000 || total() > rules.maxElapsedSeconds * 1000) return "time";
    if (Math.abs(wall - total()) > 1000 || wall < 0) return "clock";
    return null;
  }
  function event(row, pending) {
    const reason = stop();
    if (reason) fail(reason);
    if (row.event === "service") {
      if (!["429", "RESOURCE_EXHAUSTED", "quota", "network", "agent_failed", "parent_lost"].includes(row.reason)) fail("invalid_service");
      fail("service_" + row.reason);
    }
    if (waiting) {
      if (row.event !== "resume" || Object.keys(row).some(k => !["event","decision","remainingSeconds"].includes(k))) fail("work_during_wait");
      const end = total(), resumedAt = new Date(clock.wall()).toISOString();
      const decision = approve(row.decision);
      if (!decision || decision.approved !== true || decision.challenge !== waiting.challenge ||
          !label(decision.owner) || !label(decision.reference) ||
          !(Date.parse(waiting.pausedAt) <= Date.parse(decision.decidedAt) && Date.parse(decision.decidedAt) <= Date.parse(resumedAt)))
        fail("approval_denied_or_missing");
      if (row.remainingSeconds !== undefined && !positive(row.remainingSeconds)) fail("invalid_remaining_estimate");
      if (checkpoint() !== waiting.checkpoint) fail("changed_during_wait");
      // Validation itself consumes active time.
      waits.push({ ...waiting, toMs: end, resumedAt, decision });
      excluded += end - waiting.fromMs;
      waiting = null;
      if (stop()) fail(stop());
      const forecast = window(row.remainingSeconds);
      if (!forecast.requiredMs) fail("remaining_estimate_required");
      if (!forecast.fits) fail(forecast.action);
      Object.assign(waits.at(-1), { forecast });
      last = active();
      return { resumed: true };
    }
    if (row.event === "pause") {
      if (!rules.maxWaitSeconds || pending || !label(row.reason) || !label(row.scope) || row.stopped !== true ||
          Object.keys(row).some(k => !["event","reason","scope","stopped"].includes(k))) fail("unsafe_pause");
      const state = checkpoint();
      if (stop()) fail(stop());
      waiting = { reason: row.reason, scope: row.scope, checkpoint: state, challenge: crypto.randomUUID(),
        fromMs: total(), pausedAt: new Date(clock.wall()).toISOString() };
      return { waiting: true, challenge: waiting.challenge };
    }
    if (row.event === "metrics") {
      if (!nonnegative(row.tokens) || row.tokens < (tokens ?? 0) ||
          (row.remainingQuota !== undefined && !nonnegative(row.remainingQuota))) fail("invalid_metrics");
      tokens = row.tokens;
      quota = row.remainingQuota ?? null;
      if (rules.maxTokens && tokens > rules.maxTokens) fail("tokens");
      return { tokens, quota };
    }
    if (row.event === "assessment") {
      if (!label(row.reason) || !label(row.remaining) || !label(row.forecast) || notes.length >= 100) fail("invalid_assessment");
      notes.push({ reason: row.reason, remaining: row.remaining, forecast: row.forecast, activeMs: active() });
      return { recorded: true };
    }
    return null;
  }
  function view(calls, yen) {
    const e = budget.estimate;
    const ratio = Math.max(active() / 1000 / (e.seconds || Infinity), calls / (e.agentInvocations || Infinity),
      yen === 0 ? 0 : yen / (e.additionalCostYen || Number.EPSILON));
    const idleMs = Math.max(0, active() - last);
    const dispatchMs = Math.max(0, remaining() - rules.finishReserveSeconds * 1000);
    return { timeWindow: window(), activeMs: active(), totalMs: total(), waitMs: excluded + (waiting ? total() - waiting.fromMs : 0),
      waiting: !!waiting, dispatchMs: waiting ? 0 : dispatchMs,
      preserveEvidence: dispatchMs <= 0 || calls >= budget.maxAgentInvocations,
      remainingWaitMs: Math.max(0, rules.maxWaitSeconds * 1000 - excluded - (waiting ? total() - waiting.fromMs : 0)),
      remainingElapsedMs: Math.max(0, rules.maxElapsedSeconds * 1000 - total()), remainingMs: Math.max(0, remaining()), remainingCalls: budget.maxAgentInvocations - calls,
      remainingYen: e.approvedAdditionalCostYen - yen, tokens, remainingQuota: quota,
      estimateStatus: ratio > 1.5 ? "reassess" : ratio > 1 ? "record_overrun" : "within",
      idleMs, checkPending: !waiting && idleMs >= rules.checkAfterSeconds * 1000 };
  }
  return { event, stop, view, window, remaining, active, total, rules, mark: () => { last = active(); },
    get waiting() { return waiting; }, get tokens() { return tokens; },
    record: () => ({ waits, notes, tokens, remainingQuota: quota, waitMs: excluded, pendingWait: waiting }) };
}

// Reconcile both clocks and disallow any interval overlapping dispatched work.
export function verifiedWait(run, start, budget, fail, owner) {
  const log = run.resources;
  if (!log && !budget.controls) return 0;
  const rules = budget.controls ?? controls({}, budget.maxSeconds);
  if (!log || !Array.isArray(log.waits) || log.pendingWait || !Array.isArray(run.attempts) ||
      (rules.maxTokens && (!nonnegative(log.tokens) || log.tokens > rules.maxTokens))) fail("invalid_resource_log");
  let last = 0, sum = 0;
  const challenges = new Set();
  for (const w of log.waits) {
    const from = Date.parse(w.pausedAt), to = Date.parse(w.resumedAt);
    const d = w.decision;
    if (!rules.maxWaitSeconds || !label(w.scope) || !label(w.reason) || !label(w.challenge) ||
        !/^[a-f0-9]{64}$/u.test(w.checkpoint) || challenges.has(w.challenge) ||
        (owner !== undefined && d?.owner !== owner) || d?.challenge !== w.challenge || d.approved !== true || !label(d.owner) || !label(d.reference) ||
        !(from <= Date.parse(d.decidedAt) && Date.parse(d.decidedAt) <= to) ||
        !(last <= w.fromMs && w.fromMs <= w.toMs && w.toMs <= run.elapsedMs) ||
        Math.abs(from - start - w.fromMs) > 1000 || Math.abs(to - start - w.toMs) > 1000 ||
        run.attempts.some(a => Date.parse(a.startedAt) < to && Date.parse(a.endedAt) > from)) fail("invalid_wait");
    challenges.add(w.challenge);
    last = w.toMs;
    sum += w.toMs - w.fromMs;
  }
  if (sum !== log.waitMs || sum > rules.maxWaitSeconds * 1000 ||
      Math.max(run.elapsedMs, Date.parse(run.completedAt) - start) > rules.maxElapsedSeconds * 1000) fail("invalid_wait_total");
  return sum;
}

// A spending constraint is never an observation of actual cost.
export function spendingCheck(plan, record, now) {
  const owner = record?.role === "owner";
  const limit = plan.auditBudget?.estimate?.approvedAdditionalCostYen;
  const time = value => typeof value === "string" && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value ? Date.parse(value) : NaN;
  if (!record || !(owner ? plan.policy.allowOwnerCostConfirmation === true : record.role === "executor") ||
      !label(record.checkedBy) || !label(record.ref) || record.planDigest !== plan.integrity ||
      record.surface !== plan.surface || !nonnegative(limit) || record.limitYen !== limit ||
      !(Date.parse(plan.createdAt) <= time(record.checkedAt) && time(record.checkedAt) <= now && now < time(record.expiresAt)))
    return "unverified";
  const conditions = [record.contractCovered, record.meteredBlocked, record.autoPurchaseBlocked];
  return conditions.includes(false) ? "failed" : conditions.every(v => v === true) ? "passed" : "unverified";
}
