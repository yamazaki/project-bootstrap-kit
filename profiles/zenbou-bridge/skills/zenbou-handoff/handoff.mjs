import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { alias, check, fields, identifier, validate } from "./events.mjs";

import { BridgeError, profiles, probe, send, lookup, status, uuid } from "./bridge-client.mjs";

const hash = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const env = { PATH: process.env.PATH, HOME: os.homedir(), GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_OPTIONAL_LOCKS: "0" };
function run(command, args, input = "") {
  const result = spawnSync(command, args, { input, env, encoding: "utf8", timeout: 15000, maxBuffer: 4096, killSignal: "SIGKILL" });
  check(result.status === 0 && !result.error);
  return result.stdout.trim();
}
const git = (...args) => run("git", ["-c", "core.fsmonitor=false", ...args]);
function privateEntry(file, directory = false) {
  const st = fs.lstatSync(file);
  check(fs.realpathSync(file) === file && st.uid === process.getuid() && !(st.mode & 0o077));
  check(directory ? st.isDirectory() : st.isFile() && st.nlink === 1 && st.size <= 8192);
}
function load(file) {
  privateEntry(file);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
function save(file, data) {
  const temp = file + "." + randomUUID();
  fs.writeFileSync(temp, JSON.stringify(data), { flag: "wx", mode: 0o600, flush: true });
  fs.renameSync(temp, file);
}
function input() {
  const buffer = Buffer.alloc(8193);
  let size = 0;
  while (size < buffer.length) {
    const n = fs.readSync(0, buffer, size, buffer.length - size);
    if (!n) break;
    size += n;
  }
  check(size <= 8192);
  return JSON.parse(buffer.toString("utf8", 0, size));
}

function folder(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 });
  privateEntry(dir, true);
  return dir;
}
function remove(file) {
  if (fs.existsSync(file)) fs.unlinkSync(file);
}
function revocation(kit, confirmed = false) {
  return { kit, zenbou: confirmed ? "invalidated" : "unconfirmed", home: "unconfirmed",
    notice: confirmed ? "対象の端末受付の失効を確認しました。ホーム共有は別に確認してください。" :
      "ZenBou側の失効は未確認です。元の登録で受付を照合してください。" };
}
function selection(c) {
  return { instance: c.instance, project: c.project, instanceId: c.instanceId, bindingId: c.bindingId,
    mode: c.mode, events: c.events, allowed: c.allowed };
}
function capabilities(c, live) {
  const available = c.allowed.filter(name => live.supported.includes(name));
  return { contractVersion: 2, source: "bridge", delivery: "local", paused: live.paused,
    bridgeRegistration: available, localRecordOnly: c.events.filter(name => !available.includes(name)),
    unsupported: profiles[c.mode].events.filter(name => !live.supported.includes(name)) };
}
function checkSelection(c) {
  check(alias(c.project) && alias(c.instance) && ["progress", "evidence"].includes(c.mode));
  check(Array.isArray(c.events) && c.events.length && new Set(c.events).size === c.events.length &&
    c.events.every(name => profiles[c.mode].events.includes(name)));
  if (c.mode === "evidence") check(fs.existsSync(new URL("../zenbou-evidence/verify.mjs", import.meta.url)));
}
function requireActive(live) {
  if (live.paused) throw new BridgeError("UNAVAILABLE");
}
function eventHash(e) {
  return hash([e.event, e.task, e.revision, Date.parse(e.observedAt),
    Object.keys(e.payload).sort().map(k => [k, e.payload[k]])]);
}
function result(entry, epoch) {
  const invalid = entry.generation !== epoch || entry.invalid;
  const delivery = entry.status === "registered" ? "bridge_registered" : entry.status === "unknown" ? "unknown" : "not_sent";
  return { status: invalid ? "invalidated" : entry.status, localRecord: invalid ? "invalidated" : "recorded",
    delivery, retryScheduled: false, receipt: entry.receipt, error: entry.error,
    ...((entry.invalidates || invalid) && { revocation: revocation(invalid ? "invalidated" : "original_invalidated", entry.confirmed) }) };
}

async function operate(root, dir, c, op, id) {
  const group = hash([root, c.instanceId, c.bindingId, c.project]);
  const scope = folder(path.join(dir, group));
  const epochFile = path.join(scope, "epoch");
  const epoch = fs.existsSync(epochFile) ? load(epochFile) : 0;
  check(Number.isSafeInteger(epoch) && epoch >= 0);
  const record = key => {
    check(identifier(key));
    return path.join(scope, hash(key) + ".json");
  };
  if (op === "invalidate") {
    save(epochFile, epoch + 1);
    return { status: "invalidated", revocation: revocation("invalidated_all") };
  }
  function reconcile(key, entry) {
    const r = lookup(c, key);
    if (!r) return "unknown";
    const message = { schema: 1, id: key, project: c.project, event: r.event, task: r.task, revision: r.revision,
      observedAt: new Date(r.observed).toISOString(), payload: r.payload };
    // Historical receipts need not be younger than the emission window.
    validate(message, r.observed);
    if (entry.eventHash !== eventHash(message) || (entry.receipt && entry.receipt !== r.id))
      throw new BridgeError("MISMATCH");
    if (entry.confirmed && r.status !== "invalidated") throw new BridgeError("MISMATCH");
    Object.assign(entry, { receipt: r.id, status: "registered", error: undefined });
    if (r.status === "invalidated") Object.assign(entry, { invalid: true, confirmed: true });
    save(record(key), entry);
    return r.status;
  }
  if (["lookup", "remote-lookup", "remote-status"].includes(op)) {
    const entry = load(record(id));
    if (op === "lookup") return result(entry, epoch);
    check(c.events.includes(entry.event) && ["unknown", "registered"].includes(entry.status));
    probe(c);
    if (op === "remote-status") {
      check(entry.event === "assurance.evaluated" && uuid(entry.receipt));
      return status(c, entry.receipt);
    }
    const receiver = reconcile(id, entry);
    return { ...result(entry, epoch), receiver };
  }
  check(op === "emit" && c.enabled === true);
  const data = input();
  const { event, task, revision, observedAt } = data;
  check(c.events.includes(event));
  const evaluated = event === "assurance.evaluated";
  fields(data, ["event", "id", "task", "revision", "observedAt", evaluated ? "files" : "payload"]);
  const destination = record(data.id);
  const head = git("rev-parse", "HEAD");
  let payload = data.payload;
  let digest;
  let original;
  if (event === "assurance.invalidated") {
    original = load(record(payload.original));
    check(original.event !== event && original.taskHash === hash(task) && c.events.includes(original.event));
    check(revision === head || original.revisionHash === hash(revision));
  } else check(head === revision);
  if (evaluated) {
    check(c.mode === "evidence" && !git("status", "--porcelain"));
    const { verified } = await import("../zenbou-evidence/verify.mjs");
    ({ payload, digest } = verified(root, revision, observedAt, data.files));
  }
  const message = validate({ schema: 1, event, id: data.id, project: c.project, task, revision, observedAt, payload });
  const content = eventHash(message);
  const fingerprint = hash([content, digest]);
  if (fs.existsSync(destination)) {
    const existing = load(destination);
    if (existing.fingerprint !== fingerprint) return { status: "conflict", localRecord: "unchanged", delivery: "not_sent", retryScheduled: false };
    return result(existing, epoch);
  }
  // A root-level tombstone also prevents replay into another binding after a switch.
  const reserved = path.join(dir, "reserved-" + hash(data.id));
  const prior = path.join(dir, "legacy-scope");
  const aliases = [[c.instance, c.project]];
  if (fs.existsSync(prior)) aliases.push(load(prior));
  const known = aliases.some(pair => fs.existsSync(path.join(dir, hash([...pair, data.id]) + ".json")));
  if (fs.existsSync(reserved) || known) throw new BridgeError("CONFLICT");

  const entry = { fingerprint, eventHash: content, event, taskHash: hash(task), revisionHash: hash(revision),
    generation: epoch, status: "unknown", invalidates: !!original };
  function finish() {
    save(destination, entry);
    return result(entry, epoch);
  }
  save(reserved, true);
  save(destination, entry);
  if (original) {
    original.invalid = true;
    save(record(payload.original), original);
  }
  let started = false;
  try {
    const live = probe(c);
    requireActive(live);
    if (!capabilities(c, live).bridgeRegistration.includes(event) ||
        (original && !["registered", "unknown"].includes(original.status))) {
      entry.status = "unsupported";
      return finish();
    }
    if (original && reconcile(payload.original, original) !== "registered") throw new BridgeError("MISMATCH");
    started = true;
    possibleDelivery = true;
    entry.receipt = send(c, message, data.files);
    entry.status = "registered";
  } catch (error) {
    const code = error instanceof BridgeError ? error.message : "UNKNOWN";
    entry.error = code;
    entry.status = started && code === "UNSUPPORTED" ? "unsupported" :
      started && code === "UNKNOWN" ? "unknown" : "rejected";
    return finish();
  }
  if (original) {
    try { entry.confirmed = reconcile(payload.original, original) === "invalidated"; }
    catch { entry.confirmed = false; }
  }
  return finish();
}

async function main(root, dir, op, id) {
  const file = path.join(dir, "consent.json");
  const pending = path.join(dir, "preview.json");
  const c = fs.existsSync(file) ? load(file) : null;
  if (c && c.contractVersion === undefined && ["stop", "remove", "enable"].includes(op)) {
    // Keep only the namespace required to recognize old hashed event IDs.
    check(alias(c.instance) && alias(c.project));
    save(path.join(dir, "legacy-scope"), [c.instance, c.project]);
  }
  if (op === "remove" || op === "stop") {
    remove(pending);
    if (op === "remove") remove(file);
    else if (c) save(file, { ...c, enabled: false });
    return op === "remove" ? { status: "removed", revocation: revocation("settings_removed") } :
      { status: "stopped", revocation: revocation("stopped") };
  }
  if (op === "preview-progress" || op === "preview-evidence") {
    check(!c || c.enabled === false);
    remove(pending);
    const next = input();
    fields(next, ["instance", "project", "node", "bridge", "events"]);
    next.mode = op === "preview-progress" ? "progress" : "evidence";
    checkSelection(next);
    const live = probe(next, true);
    requireActive(live);
    Object.assign(next, { contractVersion: 2, instanceId: live.instanceId, bindingId: live.bindingId,
      allowed: next.events.filter(name => live.supported.includes(name)) });
    const confirm = randomUUID();
    save(pending, { next, confirm, expires: Date.now() + 600000, root: hash(root) });
    return { status: "preview", root, previous: c?.contractVersion === 2 ? selection(c) : null,
      ...selection(next), capabilities: capabilities(next, live), confirm };
  }
  if (op === "enable") {
    check(!c || c.enabled === false);
    const preview = load(pending);
    check(uuid(id) && id === preview.confirm && preview.expires > Date.now() && preview.root === hash(root));
    const next = preview.next;
    checkSelection(next);
    const live = probe(next);
    requireActive(live);
    check(next.allowed.every(name => live.supported.includes(name)));
    remove(pending);
    save(file, { ...next, enabled: true });
    return { status: "enabled", ...selection(next), capabilities: capabilities(next, live) };
  }
  if (!c || c.contractVersion !== 2) {
    if (op === "status") return { enabled: false, status: c ? "consent_required" : "unconfigured" };
    throw new BridgeError("UNREGISTERED");
  }
  checkSelection(c);
  check(uuid(c.instanceId) && uuid(c.bindingId) && Array.isArray(c.allowed) &&
    c.allowed.every(name => c.events.includes(name)) && typeof c.enabled === "boolean");
  if (op === "status") return { enabled: c.enabled, ...selection(c), ...(!c.enabled && { revocation: revocation("stopped") }) };
  if (op === "capabilities") return capabilities(c, probe(c));
  return operate(root, dir, c, op, id);
}

let possibleDelivery = false;
const [op, id] = process.argv.slice(2);
try {
  process.umask(0o077);
  check(process.argv.length === (["lookup", "remote-lookup", "remote-status", "enable"].includes(op) ? 4 : 3));
  const root = fs.realpathSync(process.cwd());
  check(fs.realpathSync(git("rev-parse", "--show-toplevel")) === root);
  const base = path.join(fs.realpathSync(os.homedir()), ".kit-zenbou");
  check(!base.startsWith(root + "/") && base !== root);
  const dir = path.join(base, hash(root));
  if (op === "status" && !fs.existsSync(dir)) {
    console.log(JSON.stringify({ enabled: false, status: "unconfigured" }));
    process.exit(0);
  }
  if (op === "preview-progress" || op === "preview-evidence") {
    folder(base);
    folder(dir);
  }
  privateEntry(base, true);
  privateEntry(dir, true);
  // Serialize consent changes and all binding-specific operations on this Git root.
  const lock = path.join(dir, "busy");
  fs.mkdirSync(lock);
  try {
    const out = await main(root, dir, op, id);
    console.log(JSON.stringify(out));
    if (["unknown", "rejected", "conflict"].includes(out.status)) process.exitCode = 1;
  } finally { fs.rmdirSync(lock); }
} catch (error) {
  const out = { status: "unavailable", error: error instanceof BridgeError ? error.message : "INVALID", retryScheduled: false };
  if (op === "emit" || op === "lookup") {
    Object.assign(out, { localRecord: "unknown", delivery: possibleDelivery || op === "lookup" ? "unknown" : "not_sent" });
  }
  if (["stop", "invalidate", "remove", "remote-status", "remote-lookup"].includes(op)) out.zenbou = "unconfirmed";
  console.log(JSON.stringify(out));
  process.exitCode = 1;
}
