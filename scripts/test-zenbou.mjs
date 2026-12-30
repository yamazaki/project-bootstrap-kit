import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validate } from "../profiles/zenbou-bridge/skills/zenbou-handoff/events.mjs";
import { createPlan, digest, evaluate, seal, coverageSummary } from "../boilerplate/skills/security-gate/scripts/security-lib.mjs";

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "handoff-")));
const node = fs.realpathSync(process.execPath);
const env = { PATH: process.env.PATH, HOME: home };
const target = path.join(home, "合成案件");
const outputRoot = path.join(home, "private");
const bridge = path.join(home, "fixture.mts");
const log = path.join(home, "calls");
const events = ["progress.changed", "assurance.required", "assurance.received", "assurance.evaluated", "assurance.invalidated"];
const config = { project: "demo", instance: "company", node, bridge, events };
const actual = process.argv[2];
const mock = { version: 2, events, company: crypto.randomUUID(), personal: crypto.randomUUID(), a: crypto.randomUUID(), c: crypto.randomUUID() };
function change(settings) { fs.writeFileSync(path.join(home, "mock.json"), JSON.stringify({ ...mock, ...settings })); }
const cli = ".agents/skills/zenbou-handoff/handoff.mjs";
function run(command, args, cwd = target, input = "", code = 0) {
  const r = spawnSync(command, args, { cwd, input, encoding: "utf8", env });
  assert.equal(r.status, code, args[0] + " " + r.stderr.slice(-300) + r.stdout.slice(-120));
  return r.stdout.trim();
}
const git = (...args) => run("git", args);
function init(dir, ids, model = "development", code = 0) {
  run("git", ["init", "-q", dir], home);
  const snapshot = process.env.PUBLIC_DOC_TEST_REAL_INIT === "1" ? [] :
    ["--internal-snapshot", "--internal-applied-at", "2000-01-01 00:00:00Z"];
  const output = run(node, [path.join(kit, "scripts/init-project.mjs"), ...snapshot, "--target", dir, "--project-model", model,
    "--project-name", "合成案件", "--project-slug", "fixture", "--ai-surface", "both",
    ...ids.flatMap(id => ["--technology-profile", id])], home, "", code);
  if (code !== 0) return;
  if (!ids.length) return assert.doesNotMatch(output, /ZenBou/);
  assert.match(output, /CLI契約2/);
  assert.equal(output.includes("assurance.evaluated"), ids.includes("zenbou-assurance"));
}
function call(op, data, code = 0, cwd = target) {
  const argument = ["enable", "lookup", "remote-lookup", "remote-status"].includes(op);
  const script = cwd === target ? cli : cli.replace(".agents", ".claude");
  const out = run(node, [script, op, ...(argument ? [data] : [])], cwd, argument ? "" : JSON.stringify(data), code);
  if (!op.startsWith("preview")) assert(!out.includes(home));
  assert(!out.includes("PRIVATE_TEXT"));
  return JSON.parse(out);
}
function put(name, data) {
  const file = path.join(outputRoot, name);
  fs.writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
  return file;
}
function evidence(plan, provider, findings) {
  const ledger = [{ status: "covered", coverage_id: "fixture" }];
  const proof = seal({ kind: "audit-run-v1", status: "complete" });
  const extra = provider === "osv" ? {} : { coverage: coverageSummary(ledger), runDigest: proof.integrity };
  const paths = provider === "osv" ? [put("osv-data", {})] : [put("coverage-ledger.json", ledger), put("audit-run.json", proof)];
  const completedAt = new Date().toISOString();
  return seal({ ...extra, provider, kind: "security-result", schemaVersion: 1, planDigest: plan.integrity, sourceFingerprint: plan.sourceFingerprint,
    state: "complete", completedAt, databaseAt: completedAt, findings, coverageGaps: [], evidence: paths.map(file => ({ path: file, digest: digest(fs.readFileSync(file)) })) });
}
try {
  const base = ["zenbou-bridge"];
  const both = [...base, "zenbou-assurance"];
  const off = path.join(home, "off");
  init(off, []);
  assert(!fs.existsSync(path.join(off, cli)));
  const legacy = path.join(home, "legacy");
  run("git", ["init", "-q", legacy], home);
  run(node, [path.join(kit, "scripts/upgrade-project.mjs"), "--target", legacy, "--feature", "technology-profiles",
    "--technology-profile", "zenbou-bridge", "--ai-surface", "both", "--apply"], home, "", 1);
  assert.deepEqual(fs.readdirSync(legacy), [".git"]);
  init(path.join(home, "unsupported"), both, "task-workspace", 1);
  init(path.join(home, "missing"), ["zenbou-assurance"], "development", 1);
  const other = path.join(home, "other");
  init(other, base);
  init(target, both);
  assert.equal(call("status").status, "unconfigured");
  assert(!fs.existsSync(path.join(home, ".kit-zenbou")));
  fs.mkdirSync(outputRoot, { mode: 0o700 });
  const policy = "docs/SECURITY_ASSURANCE.json";
  const policyPath = path.join(target, policy);
  fs.writeFileSync(policyPath, JSON.stringify({ ...JSON.parse(fs.readFileSync(policyPath)), owner: "fixture" }));
  for (const dir of [target, other]) {
    run("git", ["add", "."], dir);
    run("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture", "-c", "commit.gpgsign=false", "commit", "-qm", "fixture"], dir);
  }
  const personal = path.join(home, "personal");
  run("git", ["clone", "-q", "--no-local", target, personal], home);
  const stateDir = path.join(home, ".kit-zenbou", digest(JSON.stringify(target)));
  const admin = (cwd, args, data) => JSON.parse(run(node, [bridge, ...args], cwd, JSON.stringify(data)));
  function register(tenant) {
    const prefix = ["--instance", tenant];
    const r = admin(target, [...prefix, "register"], { origin: "https://" + tenant + ".invalid",
      tenant, account: "fixture", device: "unit", credentialRef: "ref-" + tenant });
    return [...prefix, "--expect-instance", r.instanceId];
  }
  function bind(cwd, prefix, project = "demo") {
    const r = admin(cwd, [...prefix, "init", project]);
    return [...prefix, "--expect-binding", r.bindingId];
  }
  fs.copyFileSync(actual || path.join(kit, "scripts/fixtures/zenbou-bridge.mjs"), bridge);
  change({});
  let company, a, b, c;
  if (actual) {
    company = register("company");
    a = bind(target, company);
    b = bind(other, company, "second");
    c = bind(personal, register("personal"));
  }
  assert(!fs.existsSync(path.join(home, ".kit-zenbou")));
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const old = { project: "demo", instance: "old", evidence: true, node, bridge, enabled: true };
  fs.writeFileSync(path.join(stateDir, "consent.json"), JSON.stringify(old), { mode: 0o600 });
  const legacyId = digest(["old", "demo", "past"]) + ".json";
  fs.writeFileSync(path.join(stateDir, legacyId), '{"status":"unknown"}', { mode: 0o600 });
  assert.equal(call("status").status, "consent_required");
  call("emit", {}, 1);
  call("stop");
  if (process.argv[3]) {
    const oldBridge = path.join(home, "legacy.mts");
    fs.copyFileSync(process.argv[3], oldBridge);
    call("preview-evidence", { ...config, bridge: oldBridge }, 1);
    assert.equal(call("status").enabled, false);
    assert(!fs.existsSync(path.join(home, ".zenbou-assurance")));
  }
  if (!actual) {
    change({ version: 1 });
    assert.equal(call("preview-evidence", config, 1).error, "UNSUPPORTED");
    change({});
  }
  function enable(dir, mode, setup) {
    const preview = call("preview-" + mode, setup, 0, dir);
    assert.equal(preview.root, dir);
    assert.equal(preview.instance, setup.instance);
    assert.equal(preview.project, setup.project);
    assert.deepEqual(preview.events, setup.events);
    call("enable", crypto.randomUUID(), 1, dir);
    const active = call("enable", preview.confirm, 0, dir);
    assert.equal(active.instanceId, preview.instanceId);
    assert.equal(active.bindingId, preview.bindingId);
    return active;
  }
  if (!actual) {
    change({ events: ["progress.changed"] });
    const partial = enable(target, "evidence", config);
    assert.deepEqual(partial.allowed, ["progress.changed"]);
    change({});
    assert.deepEqual(call("capabilities").bridgeRegistration, ["progress.changed"]);
    call("stop");
  }
  const active = enable(target, "evidence", config);
  assert.deepEqual(active.allowed, events);
  const limited = { ...config, instance: "personal", events: ["progress.changed"] };
  const privateActive = enable(personal, "progress", limited);
  assert.notEqual(active.instanceId, privateActive.instanceId);
  if (actual) {
    const second = enable(other, "progress", { ...config, project: "second", events: ["progress.changed"] });
    assert.equal(second.instanceId, active.instanceId);
    assert.notEqual(second.bindingId, active.bindingId);
  }
  const revision = git("rev-parse", "HEAD");
  const event = { event: "progress.changed", id: "step", task: "開発/1.02.3-A", revision, observedAt: new Date().toISOString(), payload: { state: "done" } };
  // Exercise the wire contract independently of the selected receiver.
  const synthetic = new Map();
  for (const [name, payload] of [
    ["progress.changed", event.payload],
    ["assurance.required", { trigger: "milestone", role: "cloudflare", pending: false }],
    ["assurance.received", { receipt: "fixture", match: "matched" }],
    ["assurance.evaluated", { trigger: "milestone", state: "BLOCKED", blocked: 2, review: 0 }],
    ["assurance.invalidated", { original: "previous", reason: "revision" }],
  ]) {
    const wire = { ...event, schema: 1, project: config.project, id: "e" + synthetic.size, event: name, payload };
    synthetic.set(name, validate(JSON.parse(JSON.stringify(wire))));
    assert.throws(() => validate({ ...wire, payload: { ...payload, extra: "PRIVATE_TEXT" } }));
  }
  assert.equal(synthetic.size, 5);
  if (actual) {
    function simultaneous(cwd) {
      return new Promise((resolve, reject) => {
        const child = spawn(node, [cli, "emit"], { cwd, env });
        let data = "";
        child.stdout.on("data", chunk => { data += chunk; });
        child.on("error", reject);
        child.on("close", code => code === 0 ? resolve(data) : reject(Error("parallel emit failed")));
        child.stdin.end(JSON.stringify({ ...event, id: "parallel" }));
      });
    }
    const responses = (await Promise.all([target, personal].map(simultaneous))).map(raw => JSON.parse(raw));
    assert(responses.every(r => r.status === "registered"));
    assert.notEqual(responses[0].receipt, responses[1].receipt);
  }
  fs.chmodSync(target, 0o555);
  try {
    const received = call("emit", event);
    assert.equal(received.status, "registered");
    assert.deepEqual(call("lookup", "step"), received);
    const across = call("emit", event, 0, personal);
    assert.equal(across.status, "registered");
    assert.notEqual(received.receipt, across.receipt);
    if (actual) {
      assert.equal(admin(target, [...a, "lookup", "demo", "step"]).id, received.receipt);
      assert.equal(admin(personal, [...c, "lookup", "demo", "step"]).id, across.receipt);
    }
  } finally { fs.chmodSync(target, 0o755); }
  fs.chmodSync(stateDir, 0o500);
  try {
    if (process.getuid() !== 0) call("emit", { ...event, id: "readonly" }, 1);
  } finally { fs.chmodSync(stateDir, 0o700); }
  assert.equal(call("emit", { ...event, id: "past" }, 1).error, "CONFLICT");
  assert.equal(call("emit", { ...event, task: "other" }, 1).status, "conflict");
  for (const change of [{ task: "/PRIVATE_TEXT" }, { note: "PRIVATE_TEXT" }, { observedAt: "2000-01-01T00:00:00Z" },
    { revision: "a".repeat(40) }, { payload: { state: "done", body: "PRIVATE_TEXT" } }, { task: "x".repeat(9000) }]) {
    call("emit", { ...event, ...change }, 1);
  }
  const { payload, ...common } = event;
  const evaluated = { ...common, event: "assurance.evaluated" };
  call("emit", { ...evaluated, files: {} }, 1, personal);
  if (!actual) {
    change({ version: 1 });
    assert.equal(call("emit", { ...event, id: "old-contract" }, 1).status, "rejected");
    change({ events: events.slice(1) });
    const unsupported = { ...event, id: "not-supported" };
    assert.deepEqual(call("emit", unsupported), { status: "unsupported", localRecord: "recorded", delivery: "not_sent", retryScheduled: false });
    change({});
    assert.equal(call("emit", unsupported).status, "unsupported");
    assert.equal(call("emit", { ...event, id: "race" }, 1).error, "MISMATCH");
  }
  for (const [name, payload] of [["required", { trigger: "release", role: "osv", pending: true }],
    ["received", { receipt: "fixture", match: "pending" }]]) {
    const message = { ...common, id: name, event: "assurance." + name, payload };
    assert.equal(call("emit", message).status, "registered");
    assert.equal(call("remote-lookup", name).receiver, "registered");
  }
  const externalPlan = createPlan({ target, surface: "codex", trigger: "milestone", outputRoot });
  put("external.json", { state: "READY" });
  const externalGate = evaluate(externalPlan, { externalAudit: "external.json" });
  assert.equal(externalGate.state, "BLOCKED");
  const externalFiles = { plan: put("ex-plan", externalPlan), gate: put("ex-gate", externalGate), externalAudit: "external.json" };
  const external = { ...evaluated, id: "external", files: externalFiles };
  call("emit", { ...external, files: { ...externalFiles, externalAudit: "../external.json" } }, 1);
  assert.equal(call("emit", external).status, "registered");
  for (const state of ["BLOCKED", "REVIEW_REQUIRED", "READY"]) {
    const plan = createPlan({ target, surface: "codex", trigger: "milestone", outputRoot });
    const runs = state === "BLOCKED" ? {} : { cloudflare: evidence(plan, "cloudflare", []), osv: evidence(plan, "osv",
      state === "READY" ? [] : [{ severity: "low", id: "PRIVATE_TEXT" }]) };
    const gate = evaluate(plan, runs);
    assert.equal(gate.state, state);
    const files = { plan: put("plan", plan), gate: path.join(outputRoot, state + ".json") };
    const args = [".agents/skills/security-gate/scripts/security-gate.mjs", "gate", "--plan", files.plan, "--save", files.gate];
    for (const key of Object.keys(runs)) {
      files[key] = put(key, runs[key]);
      args.push("--" + key + "-result", files[key]);
    }
    run(node, args, target, "", state === "READY" ? 0 : 2);
    const saved = fs.readFileSync(files.gate);
    assert.deepEqual(JSON.parse(saved), gate);
    const request = { ...evaluated, id: state, files };
    if (state === "BLOCKED" && !actual) {
      const lost = { ...request, id: "offline" };
      assert.equal(call("emit", lost, 1).delivery, "unknown");
      assert.equal(call("emit", lost, 1).status, "unknown");
      assert.equal(call("remote-lookup", "offline").receiver, "registered");
    }
    const response = call("emit", request);
    assert.equal(response.status, "registered");
    assert.equal(response.delivery, "bridge_registered");
    assert.equal(response.retryScheduled, false);
    assert.deepEqual(call("emit", request), response);
    assert.deepEqual(call("lookup", state), response);
    assert.deepEqual(fs.readFileSync(files.gate), saved);
    assert.equal(call("remote-status", state).receipt, response.receipt);
    for (const patch of [{ gate: put("wrong", { ...gate, planDigest: "wrong" }) }, { gate: put("receipt", { state: "READY" }) },
      { plan: put("scope", { ...plan, scopes: ["docs"] }) }, { gate: path.join(outputRoot, "absent") }]) {
      call("emit", { ...request, id: "bad", files: { ...files, ...patch } }, 1);
    }
    if (state === "READY") {
      const { osv, ...incomplete } = files;
      call("emit", { ...request, files: incomplete }, 1);
      const stale = seal({ ...runs.osv, databaseAt: "2000-01-01T00:00:00Z" });
      call("emit", { ...request, files: { ...files, osv: put("old-db", stale) } }, 1);
      fs.utimesSync(files.gate, 1, 1);
      call("emit", request, 1);
    }
  }
  const cancel = { ...common, event: "assurance.invalidated", id: "cancel", payload: { original: "READY", reason: "cancelled" } };
  call("emit", { ...cancel, task: "wrong" }, 1);
  if (!actual) change({ wrong: true });
  const cancelled = call("emit", cancel);
  assert.equal(cancelled.revocation.zenbou, actual ? "invalidated" : "unconfirmed");
  assert.deepEqual(call("emit", cancel), cancelled);
  change({});
  assert.equal(call("remote-lookup", "READY").receiver, "invalidated");
  assert.equal(call("remote-status", "BLOCKED").zenbou, "open");
  assert.equal(call("remote-lookup", "step", 0, personal).receiver, "registered");
  if (actual) {
    assert.equal(call("remote-status", "READY").zenbou, "unconfirmed");
    admin(target, [...company, "pause"]);
    assert.equal(call("emit", { ...event, id: "paused" }, 1).delivery, "not_sent");
    assert.equal(call("emit", { ...event, id: "isolated" }, 0, personal).status, "registered");
    admin(target, [...company, "resume"]);
    assert.equal(call("emit", { ...event, id: "paused" }, 1).status, "rejected");
    assert.equal(admin(target, [...a, "lookup", "demo", "paused"]).state, "unknown");
  } else {
    const sent = fs.readFileSync(log, "utf8");
    assert(!sent.includes(home) && !sent.includes("PRIVATE_TEXT"));
    const ids = sent.trim().split("\n").map(line => JSON.parse(line).id);
    assert.equal(ids.filter(id => id === "offline").length, 1);
    assert(!ids.includes("not-supported") && !ids.includes("old-contract"));
  }
  assert.equal(call("stop").revocation.zenbou, "unconfirmed");
  call("emit", event, 1);
  assert.equal(call("remote-status", "BLOCKED").zenbou, "open");
  assert.equal(call("invalidate").revocation.zenbou, "unconfirmed");
  assert.equal(call("remove").revocation.zenbou, "unconfirmed");
  assert.equal(call("status").enabled, false);
  enable(target, "evidence", config);
  assert.equal(call("emit", event).status, "invalidated");
  assert.equal(call("lookup", "step", 0, personal).status, "registered");
  if (actual) {
    admin(target, [...a, "detach", "demo"]);
    const next = bind(target, company);
    assert.notEqual(next.at(-1), active.bindingId);
    assert.equal(call("emit", { ...event, id: "after-detach" }, 1).delivery, "not_sent");
    assert.equal(admin(target, [...next, "lookup", "demo", "after-detach"]).state, "unknown");
    assert.equal(call("status").bindingId, active.bindingId);
    assert.equal(call("emit", { ...event, revision: run("git", ["rev-parse", "HEAD"], other) }, 0, other).status, "registered");
    call("stop");
    const pending = call("preview-evidence", config);
    const retirement = admin(target, [...company, "preview-retire"]);
    admin(target, [...company, "retire", "--confirm", retirement.confirm]);
    const replacement = register("company");
    bind(target, replacement);
    call("enable", pending.confirm, 1);
    call("emit", { ...event, id: "after-retire" }, 1, other);
    assert.equal(call("status", undefined, 0, other).bindingId, b.at(-1));
    enable(target, "evidence", config);
    assert.equal(call("emit", event, 1).error, "CONFLICT");
    assert.equal(call("remote-lookup", "step", 0, personal).receiver, "registered");
  }
  assert.equal(git("status", "--porcelain"), "");
  console.log("[OK] CLI v2, explicit consent, binding checks, five events, three gates, scoped revocation", actual ? "local bridge" : "offline fixture");
} finally { fs.rmSync(home, { recursive: true, force: true }); }
