// Receiver and controller share only the request, sanitized context and return
// bundle. The independent dispatch observer holds the signing key outside both.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { canonical, checkSeal, digest, fail, gitHead, inside, inspectStatic, json, loadPolicy,
  privateArchive, readFile, relative, requireApproval, safePath, seal, snapshot, writeExclusive } from "./security-lib.mjs";
import { listen, trackAttempts, validRetries } from "./audit-run.mjs";
import { externalBudgetIssue, planDeadline, spendingCheck, timeWindow, verifiedWait } from "./resource-control.mjs";

const hash = x => typeof x === "string" && /^[a-f0-9]{64}$/u.test(x);
const id = x => typeof x === "string" && /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/u.test(x);
const money = n => Number.isSafeInteger(n) && n >= 0;
const text = s => typeof s === "string" && !!s.trim();
const same = (a,b) => digest(a) === digest(b);
function ensure(ok, reason) { if (!ok) fail(reason); }
function publicKey(value) {
  const key = crypto.createPublicKey({ key: Buffer.from(value, "base64"), format: "der", type: "spki" });
  ensure(key.asymmetricKeyType === "ed25519" && key.export({ type: "spki", format: "der" }).toString("base64") === value,
    "invalid_observer_key");
  return key;
}
function verifySignature(key, envelope, kind, reason) {
  const { signature, ...body } = envelope;
  ensure(body.kind === kind && crypto.verify(null, Buffer.from(JSON.stringify(canonical(body))),
    publicKey(key), Buffer.from(signature, "base64")), reason);
  return body;
}
function signed(request, envelope, kind) {
  const body = verifySignature(request.scope.observerKey, envelope, kind, "untrusted_observation");
  ensure(body.requestDigest === request.integrity, "untrusted_observation");
  return body;
}
const checks = ["recognition", "independence", "parentMeasurement", "originalPreservation",
  "allDispatches", "failClosed", "singleLedger", "isolatedRegression", "noReceiverAccess"];
function checkQualification(plan, auth, at) {
  try {
    const q = verifySignature(auth.delegation.observerKey, auth.qualification,
      "external-followup-qualification-v1", "qualification_unverified");
    ensure(q.planDigest === plan.integrity && q.previous === auth.previous && q.deltaDigest === auth.deltaDigest &&
      q.scopeDigest === digest(auth.delegation) && hash(q.environmentDigest) &&
      q.eligible === true && checks.every(k => hash(q[k])) &&
      Date.parse(plan.createdAt) <= Date.parse(q.verifiedAt) && Date.parse(q.verifiedAt) <= at &&
      at < Date.parse(q.expiresAt), "qualification_unverified");
    return q;
  } catch { fail("qualification_unverified"); }
}
export function delegationIssue(plan, auth, at) {
  if (!auth.delegation) return null;
  const issue = externalBudgetIssue(plan.policy.auditResources);
  if (issue) return issue;
  try { checkQualification(plan, auth, at); } catch { return "qualification_unverified"; }
  return null;
}
function checkRefs(body) {
  return digest(Object.fromEntries(checks.map(k => [k, body[k]])));
}
function scopeFor(auth) {
  // Never forward free-form receiver-side annotations inside an estimate.
  ensure(Object.keys(auth.estimate).every(k => ["seconds", "agentInvocations", "additionalCostYen"].includes(k)),
    "unexpected_estimate_field");
  const { service, coordinator, developer, receiver, observerKey, suiteDigest, contextDigest } = auth.delegation;
  const scope = { service, coordinator, developer, receiver, observerKey, suiteDigest, contextDigest };
  ensure(same(scope, auth.delegation) && [service, coordinator, developer, receiver].every(id) &&
    hash(suiteDigest) && hash(contextDigest) && ![developer, receiver, auth.owner].some(x =>
      x.trim().toLowerCase() === coordinator.toLowerCase()), "invalid_delegation");
  publicKey(observerKey);
  return scope;
}
function requestFor(plan, view, directory, runId, issuedAt) {
  const l = view.resources, auth = l.authorization;
  ensure(id(directory) && !directory.endsWith(".") && !directory.startsWith("static-move-") &&
    !directory.startsWith("follow-up-") && relative(directory), "invalid_round_name");
  const q = checkQualification(plan, auth, Date.parse(issuedAt));
  return seal({ kind: "external-followup-request-v1", checksDigest: checkRefs(q), environmentDigest: q.environmentDigest, runId, directory, issuedAt,
    expires: Math.min(planDeadline(plan), l.expires, Date.parse(auth.expiresAt), Date.parse(q.expiresAt)),
    planDigest: plan.integrity, policyDigest: plan.policyDigest, original: l.originalDigest,
    previous: l.previous, relocation: view.relocation ?? null, approvalDigest: digest(auth),
    scope: scopeFor(auth), budget: l.budget, delta: view.delta, findingIds: view.findingIds });
}

function receiver(args, importing) {
  const plan = json(path.resolve(args.plan));
  requireApproval(plan, args["approve-plan"]);
  privateArchive(plan, plan.outputRoot);
  const file = name => safePath(plan.outputRoot, name);
  const choices = args.decisions ? json(path.resolve(args.decisions)) : [];
  const auth = json(file(args.budget));
  ensure(hash(auth.previous), "invalid_parent");
  if (!importing) {
    const issue = delegationIssue(plan, auth, Date.now());
    if (issue) fail(issue);
    ensure(auth.delegation, "qualification_unverified");
  }
  const reservation = "follow-up-" + auth.previous + ".json";
  const active = importing ? json(file(reservation)) : undefined;
  if (importing) ensure(active?.request && active.request.integrity === args["request-digest"], "wrong_external_reservation");
  const view = inspectStatic(plan, args["static-base"], undefined, choices, new Date(), args.budget, active);
  const ledger = view.resources;
  ensure(view.reasons.join() === "supplement_required" && ledger?.budget && same(auth, ledger.authorization) &&
    (!ledger.reviewScale?.startsWith("reassess") || text(auth.scopeRationale)), "follow_up_not_eligible");
  if (!importing) {
    ensure(ledger.canStart, "follow_up_not_authorized");
    ensure(ledger.budget.maxAgentInvocations >= 2 && ledger.budget.estimate.agentInvocations >= 2,
      "reserve_coordinator_and_reviewer");
    const runId = crypto.randomUUID(), directory = args.directory;
    const request = requestFor(plan, view, directory, runId, new Date().toISOString());
    ensure(timeWindow(request.budget, { plan: request.expires }, Date.now()).fits, "insufficient_followup_window");
    ensure(!fs.existsSync(safePath(plan.outputRoot, directory, { missing: true })), "round_already_exists");
    writeExclusive(plan.outputRoot, reservation, { directory, runId, request });
    return request;
  }
  const { directory, runId, request } = active;
  ensure(request && request.integrity === args["request-digest"] &&
    same(request, requestFor(plan, view, directory, runId, request.issuedAt)), "stale_external_reservation");
  const bundle = json(file(args.bundle));
  ensure(bundle.run.integrity === args["run-digest"], "unconfirmed_external_run");
  const { ticket, record, files, supplement } = projectRound(active, auth, bundle, plan, new Date());
  // A failed or interrupted import never reopens the reservation. Only the
  // receiver writes the ledger. The last file is the completion marker.
  const root = path.join(plan.outputRoot, directory);
  fs.mkdirSync(root, { mode: 0o700 });
  writeExclusive(root, "external.json", JSON.stringify(bundle));
  for (const [name, data] of Object.entries(files)) writeExclusive(root, name, data);
  writeExclusive(root, "follow-up-ticket.json", ticket);
  writeExclusive(root, "decision.json", { supplement });
  writeExclusive(root, "follow-up-run.json", record);
  const decision = directory + "/decision.json";
  const inspected = inspectStatic(plan, args["static-base"], decision, choices);
  return { status: "measurement_received", decision, run: supplement.run, inspection: inspected };
}

function permitFor(request, envelope, at) {
  const grant = signed(request, envelope, "external-followup-permit-v1");
  ensure(checkRefs(grant) === request.checksDigest, "invalid_external_permit");
  const cost = grant.costConfirmation;
  const policy = { allowOwnerCostConfirmation: false };
  const binding = { policy, surface: request.scope.service, integrity: request.integrity,
    createdAt: request.issuedAt, auditBudget: request.budget };
  ensure(hash(grant.rootDigest) && checks.every(k => hash(grant[k])) &&
    spendingCheck(binding, cost, at) === "passed" && Date.parse(request.issuedAt) <= at &&
    at < request.expires, "invalid_external_permit");
  return grant;
}

function externalInput(args) {
  const request = json(path.resolve(args.request));
  checkSeal(request);
  ensure(request.kind === "external-followup-request-v1" && request.integrity === args["request-digest"] &&
    id(request.runId) && id(request.directory) && hash(request.delta.deltaDigest), "wrong_followup_request");
  const issue = externalBudgetIssue(request.budget.controls);
  if (issue) fail(issue);
  const root = args["output-root"], target = args.target;
  privateArchive({ target }, root);
  ensure(fs.realpathSync(target) === target && !inside(root, target) &&
    digest(readFile(path.resolve(args.context))) === request.scope.contextDigest &&
    fs.lstatSync(path.join(target, ".git")).isDirectory() && gitHead(target) === request.delta.commit,
  "wrong_followup_source");
  const source = snapshot(target, ["."]), policy = loadPolicy(target);
  ensure(source.fingerprint === request.delta.sourceFingerprint && digest(policy) === request.policyDigest,
    "wrong_followup_source");
  return { request, root, sourceEntries: source.entries, policy };
}

// Dispatch IDs refer to attempts, not conversations. The controller process
// is not an AI. Its first dispatch is the coordinating agent.
function evidence(request, run, source) {
  const { scope, delta, directory, findingIds, budget } = request;
  const { attempts, files } = run;
  const start = Date.parse(run.startedAt), end = Date.parse(run.completedAt);
  ensure(run.resources.waitMs === 0, "external_wait_disallowed");
  ensure(Array.isArray(attempts) && validRetries(attempts) && attempts.length >= 2 && attempts.length <= budget.maxAgentInvocations &&
    Number.isFinite(run.elapsedMs) && run.elapsedMs >= 0 && start <= end && end < request.expires &&
    Math.abs(end - start - run.elapsedMs) <= 1000 && Math.max(end - start, run.elapsedMs) <= budget.maxSeconds * 1000 &&
    verifiedWait(run, start, budget, fail) === 0 && !run.resources.waits.length, "invalid_external_time");
  const seen = new Map();
  let cost = 0;
  const excluded = [scope.developer, scope.receiver, source.policy.owner.trim()].map(x => x.toLowerCase());
  for (const a of attempts) {
    const parent = seen.get(a.parentId), from = Date.parse(a.startedAt), to = Date.parse(a.endedAt);
    ensure(id(a.id) && !seen.has(a.id) && id(a.role) && typeof a.retry === "boolean" &&
      ["success","failed","refused","interrupted"].includes(a.outcome) &&
      (a.outcome === "refused" && a.agentId === null || id(a.agentId) && !excluded.includes(a.agentId.toLowerCase())) &&
      start <= from && from <= to && to <= end && money(a.costYen) && money(a.reserveYen) && a.costYen <= a.reserveYen &&
      (!seen.size ? a.parentId === null && a.role === "coordinator" && a.agentId === scope.coordinator &&
        a.outcome === "success" && !a.retry :
        parent && Date.parse(parent.startedAt) <= from && Date.parse(parent.endedAt) >= to),
    "invalid_external_dispatch");
    seen.set(a.id, a);
    cost += a.costYen;
  }
  ensure(cost <= budget.estimate.approvedAdditionalCostYen, "external_cost_exceeded");
  const review = JSON.parse(files["review.json"]), tests = JSON.parse(files["tests.json"]);
  const sessions = JSON.parse(files["independence.json"]);
  const expected = new Set(["review.json", "tests.json", "independence.json"]);
  const proof = ref => {
    const name = relative(ref.path).split("/");
    ensure(name.length === 2 && name[0] === directory && /^proof-[a-z0-9_-]+\.txt$/u.test(name[1]) &&
      Object.hasOwn(files, name[1]) && text(files[name[1]]) && digest(files[name[1]]) === ref.sha256, "invalid_external_proof");
    expected.add(name[1]);
  };
  const reviewer = review.reviewer;
  ensure(id(reviewer) && reviewer.toLowerCase() !== scope.coordinator.toLowerCase() &&
    attempts.some(a => a.agentId === reviewer && a.role === "review" && a.outcome === "success") &&
    review.independent === true && review.developer === scope.developer && review.receiver === scope.receiver &&
    sessions.developer === scope.developer && sessions.receiver === scope.receiver && sessions.reviewer === reviewer &&
    text(sessions.basis) && review.independence.path === directory + "/independence.json" &&
    review.independence.sha256 === digest(files["independence.json"]) &&
    [sessions, review, tests].every(x => x.deltaDigest === delta.deltaDigest), "invalid_external_independence");
  ensure(start <= Date.parse(review.completedAt) && Date.parse(review.completedAt) <= end &&
    tests.suiteDigest === scope.suiteDigest && tests.isolated === true && hash(tests.logDigest) &&
    tests.passed === true && review.passed === true && text(review.results) && text(tests.results) &&
    text(review.impact) && Array.isArray(review.gaps) && !review.gaps.length &&
    Array.isArray(review.affected) && same(review.affected, tests.affected) &&
    new Set(review.affected).size === review.affected.length && review.affected.length > delta.files.length &&
    delta.files.every(f => review.affected.includes(f.path)), "invalid_external_regression");
  const inventory = new Set(source.sourceEntries.map(e => e.path));
  ensure(review.affected.every(name => inventory.has(name)), "wrong_affected_files");
  const remaining = new Set(findingIds), ids = new Set(findingIds);
  ensure(Array.isArray(review.resolutions) && Array.isArray(review.newFindings), "invalid_external_inventory");
  for (const row of review.resolutions) ensure(remaining.delete(row.id) && text(row.results) &&
    typeof row.resolved === "boolean" && (delta.state === "runtime" ? review.affected.includes(row.path) : delta.files.some(f => f.path === row.path)), "invalid_external_resolution");
  ensure(!remaining.size, "missing_external_resolution");
  for (const row of review.newFindings) {
    ensure(text(row.id) && !ids.has(row.id) && text(row.severity) && review.affected.includes(row.path) &&
      text(row.results) && typeof row.resolved === "boolean", "invalid_external_finding");
    ids.add(row.id);
    proof(row.evidence);
  }
  if (delta.state === "runtime") for (const row of review.resolutions)
    for (const ref of row.observations ?? []) proof(ref);
  for (const row of review.outputs ?? []) proof(row.evidence);
  ensure(Object.keys(files).length === expected.size && Object.keys(files).every(n => expected.has(n) && text(files[n])),
    "unexpected_external_file");
  return review;
}

function monitor(args) {
  const { request, root } = externalInput(args);
  const permit = json(path.resolve(args.permit));
  const grant = permitFor(request, permit, Date.now());
  ensure(grant.rootDigest === digest(root), "wrong_controller_root");
  const limits = { plan: Math.min(request.expires, Date.parse(grant.costConfirmation.expiresAt)) };
  ensure(timeWindow(request.budget, limits, Date.now()).fits, "insufficient_followup_window");
  const dir = path.join(root, request.runId);
  // The protected runner also consumes the grant in a durable single-host
  // ledger. Keep a local tombstone independent of the movable round files.
  writeExclusive(root, "used-" + request.runId + ".json", { requestDigest: request.integrity });
  fs.mkdirSync(dir, { mode: 0o700 });
  const ticket = seal({ kind: "external-followup-ticket-v1", requestDigest: request.integrity,
    permit, startedAt: new Date().toISOString() });
  const start = process.hrtime.bigint();
  writeExclusive(dir, "ticket.json", ticket);
  const tracker = trackAttempts(request.budget, start, null, () => fail("external_pause_unsupported"), limits);
  tracker.bind(dir);
  const original = tracker.event;
  tracker.event = row => {
    if (row.event === "send") {
      const list = tracker.attempts;
      ensure(id(row.id) && id(row.role) && (list.length ?
        list.some(a => a.id === row.parentId && !a.endedAt) :
        row.parentId === null && row.role === "coordinator"), "invalid_dispatch_parent");
      if (!list.length) ensure(timeWindow(request.budget, limits, Date.now(), tracker.elapsed(),
        tracker.time.total()).fits, "insufficient_followup_window");
      const response = original(row);
      list.at(-1).parentId = row.parentId;
      return response;
    }
    if (row.event === "end") {
      ensure(!tracker.attempts.some(a => a.parentId === row.id && !a.endedAt), "unfinished_child");
      const a = tracker.attempts.find(x => x.id === row.id);
      ensure(a && row.costYen <= a.reserveYen, "unreserved_cost");
    }
    if (row.event === "pause" || row.event === "resume") fail("external_pause_unsupported");
    return original(row);
  };
  listen(tracker, { status: "started", ticket }, (reason, row, emit) => {
    const attempts = tracker.attempts;
    const finish = () => ({ kind: "external-followup-run-v1", ticket, startedAt: ticket.startedAt,
      completedAt: new Date().toISOString(), elapsedMs: tracker.time.total(), attempts, resources: tracker.time.record() });
    let run;
    try {
      if (!reason) {
        const current = externalInput(args);
        ensure(same(json(safePath(dir,"ticket.json")), ticket) && current.root === root &&
          same(permit, json(path.resolve(args.permit))), "changed_external_input");
        const files = Object.create(null);
        let remaining = 8 * 1024 * 1024;
        for (const name of fs.readdirSync(dir)) {
          if (name === "ticket.json") continue;
          const bytes = readFile(safePath(dir, name), remaining);
          remaining -= bytes.length;
          files[name] = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
        }
        ensure(Buffer.byteLength(JSON.stringify(files)) <= 12 * 1024 * 1024, "oversize_external_files");
        evidence(request, { ...finish(), files }, current);
        reason = tracker.stopReason();
        if (!reason) run = seal({ ...finish(), status: "complete", files });
      }
    } catch { reason = "external_evidence_invalid"; }
    run ??= seal({ ...finish(), status: "incomplete", stopReason: reason });
    writeExclusive(dir, "run.json", run);
    emit({ status: run.status, runDigest: run.integrity, stopReason: reason });
    if (reason) process.exitCode = 2;
  });
}

function verifiedReturn(request, bundle, now, source) {
  const { run, observation } = bundle;
  checkSeal(request);
  checkSeal(run);
  checkSeal(run.ticket);
  const grant = permitFor(request, run.ticket.permit, Date.parse(run.startedAt));
  ensure(run.kind === "external-followup-run-v1" && run.status === "complete" &&
    run.ticket.kind === "external-followup-ticket-v1" && run.ticket.requestDigest === request.integrity &&
    run.ticket.startedAt === run.startedAt && Date.parse(run.completedAt) <= now.getTime() &&
    Date.parse(run.completedAt) < Date.parse(grant.costConfirmation.expiresAt), "invalid_external_run");
  const review = evidence(request, run, source);
  const observed = signed(request, observation, "external-followup-observation-v1");
  const trace = run.attempts.map(({ id, parentId, role, retry, outcome, agentId, costYen }) =>
    ({ id, parentId, role, retry, outcome, agentId, costYen }));
  ensure(observed.runDigest === run.integrity && observed.complete === true &&
    observed.singleUse === true && same(observed.dispatches, trace) &&
    observed.isolated === true && observed.suiteDigest === request.scope.suiteDigest &&
    observed.logDigest === JSON.parse(run.files["tests.json"]).logDigest, "unreconciled_dispatches");
  return review;
}

// Deterministic conversion only. The signed original travels with every
// measurement and is replayed whenever it contributes to the ledger.
function projectRound(reserved, auth, bundle, plan, now) {
  const { directory, runId, request } = reserved;
  const { run } = bundle;
  const q = checkQualification(plan, auth, Date.parse(request.issuedAt));
  ensure(request.environmentDigest === q.environmentDigest && request.checksDigest === checkRefs(q) &&
    request.expires <= Date.parse(q.expiresAt) && !externalBudgetIssue(request.budget.controls), "invalid_external_binding");
  const review = verifiedReturn(request, bundle, now, plan);
  ensure(request.directory === directory && request.runId === runId && request.planDigest === plan.integrity &&
    request.approvalDigest === digest(auth) && request.previous === auth.previous &&
    request.delta.deltaDigest === auth.deltaDigest && same(scopeFor(auth), request.scope), "wrong_external_binding");
  const { files, startedAt, completedAt, attempts, elapsedMs, resources } = run;
  const common = { kind: "static-external-follow-up-v1", runId, planDigest: plan.integrity, original: request.original,
    ...(request.relocation ? { relocation: request.relocation } : {}), deltaDigest: auth.deltaDigest,
    authorization: auth, budget: request.budget, startedAt, externalDigest: digest(bundle) };
  const ref = name => ({ path: directory + "/" + name, sha256: digest(files[name]) });
  const verification = ref("review.json"), regression = ref("tests.json");
  const record = seal({ ...common, status: "complete", stopReason: null, completedAt, attempts, elapsedMs, resources,
    reviewer: review.reviewer, verification: verification.sha256, regression: regression.sha256,
    findingIds: review.newFindings.map(f => f.id) });
  const supplement = { ...request.delta, reviewer: review.reviewer, completedAt: review.completedAt,
    independent: true, impact: review.impact, noGaps: true, verification, regression,
    run: { path: directory + "/follow-up-run.json", runDigest: record.integrity } };
  return { ticket: seal(common), record, files, supplement, runDigest: run.integrity };
}

export function verifyExternalRound(reserved, ticket, record, plan, file, now) {
  if (![reserved.request, record.externalDigest, ticket.externalDigest, record.authorization?.delegation]
    .some(v => v !== undefined)) return;
  const read = name => file(reserved.directory + "/" + name);
  const expected = projectRound(reserved, record.authorization, json(read("external.json")), plan, now);
  ensure(same(expected.ticket, ticket) && same(expected.record, record) &&
    Object.entries(expected.files).every(([n,data]) => readFile(read(n)).equals(Buffer.from(data))), "changed_external_receipt");
  return expected;
}

// Historical, read-only recovery. A lost response is not permission to import
// again. Never interpret a missing file as evidence that dispatch did not occur.
function lookup(args) {
  const root = args["output-root"], previous = args.previous;
  const Q = args["request-digest"], R = args["run-digest"], H = args["receipt-digest"];
  ensure(hash(previous) && hash(Q) && hash(R) && (H === undefined || hash(H)), "invalid_lookup");
  try {
    ensure(path.isAbsolute(root) && fs.realpathSync(root) === root && fs.lstatSync(root).isDirectory() &&
      (process.platform === "win32" || !(fs.statSync(root).mode & 0o077)), "unsafe_archive");
    const file = name => safePath(root, name);
    const plan = json(file(args.plan));
    checkSeal(plan);
    privateArchive(plan, root);
    const reserved = json(file("follow-up-" + previous + ".json"));
    const { request, directory } = reserved;
    checkSeal(request);
    ensure(request.kind === "external-followup-request-v1" && request.integrity === Q &&
      request.previous === previous && request.planDigest === plan.integrity && id(directory) &&
      directory === request.directory && relative(directory), "receipt_mismatch");
    const read = name => json(file(directory + "/" + name));
    const record = read("follow-up-run.json");
    const result = verifyExternalRound(reserved, read("follow-up-ticket.json"), record, plan, file, new Date());
    ensure(result.runDigest === R && (H === undefined || H === record.integrity) &&
      same(read("decision.json"), { supplement: result.supplement }), "receipt_mismatch");
    return { status: "receipt_verified", requestDigest: Q, runDigest: R, receiptDigest: record.integrity,
      runId: reserved.runId, historicalOnly: true, retryAllowed: false };
  } catch (err) {
    fail(err.code === "ENOENT" ? "receipt_unknown" : "receipt_mismatch");
  }
}

export function externalFollowup(command, args) {
  if (command === "lookup-followup") return lookup(args);
  if (command === "issue-followup" || command === "import-followup") return receiver(args, command === "import-followup");
  if (command === "start-external-followup") return monitor(args);
  const source = externalInput(args);
  const { request, root } = source;
  const run = json(safePath(root, request.runId + "/run.json"));
  const bundle = { run, observation: json(path.resolve(args.observation)) };
  verifiedReturn(request, bundle, new Date(), source);
  ensure(json(safePath(root, "used-" + request.runId + ".json")).requestDigest === request.integrity &&
    run.ticket.permit.rootDigest === digest(root) &&
    same(run.ticket, json(safePath(root, request.runId + "/ticket.json"))) &&
    Object.entries(run.files).every(([n,data]) => readFile(safePath(root, request.runId + "/" + n)).equals(Buffer.from(data))),
  "changed_external_files");
  ensure(Buffer.byteLength(JSON.stringify(bundle)) <= 16 * 1024 * 1024 - 1, "oversize_external_bundle");
  return bundle;
}
