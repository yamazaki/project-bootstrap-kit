import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { check, fields, identifier } from "./events.mjs";

export const profiles = JSON.parse(fs.readFileSync(new URL("./capabilities.json", import.meta.url), "utf8"));
export const uuid = s => typeof s === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(s);
const errors = [null, null, "INVALID", "UNREGISTERED", "MISMATCH", "UNSUPPORTED", "UNAVAILABLE", "UNKNOWN", "CONFLICT"];
export class BridgeError extends Error {}
function requireMatch(ok) {
  if (!ok) throw new BridgeError("MISMATCH");
}
function trusted(file) {
  check(typeof file === "string" && path.isAbsolute(file) && fs.realpathSync(file) === file &&
    !file.startsWith(process.cwd() + path.sep));
  const st = fs.statSync(file);
  check(st.isFile() && [0, process.getuid()].includes(st.uid) && !(st.mode & 0o022));
}

// Only capabilities and initial binding discovery may omit an expected ID.
function invoke(c, op, args = [], input = "") {
  trusted(c.node);
  trusted(c.bridge);
  const argv = [c.bridge, "--instance", c.instance];
  if (op !== "capabilities" || c.instanceId !== undefined) {
    check(uuid(c.instanceId));
    argv.push("--expect-instance", c.instanceId);
  }
  if (op !== "capabilities" && (op !== "binding" || c.bindingId !== undefined)) {
    check(uuid(c.bindingId));
    argv.push("--expect-binding", c.bindingId);
  }
  argv.push(op);
  if (op !== "capabilities") argv.push(c.project, ...args);
  const r = spawnSync(c.node, argv, {
    input, encoding: "utf8", timeout: 15000, maxBuffer: 8192, killSignal: "SIGKILL",
    env: { PATH: process.env.PATH, HOME: os.homedir(), GIT_NO_LAZY_FETCH: "1", GIT_OPTIONAL_LOCKS: "0", GIT_NO_REPLACE_OBJECTS: "1" }
  });
  if (r.error || r.status !== 0 || !r.stdout.trim()) {
    let diagnostic;
    try { diagnostic = JSON.parse(r.stderr.trim().split("\n").at(-1)); } catch {}
    const code = errors[r.status];
    if (code && !r.error && !r.stdout && diagnostic?.error === code && diagnostic.retryScheduled === false) throw new BridgeError(code);
    throw new BridgeError("UNKNOWN");
  }
  if (op === "event") {
    const receipt = r.stdout.trim();
    if (!uuid(receipt)) throw new BridgeError("UNKNOWN");
    return receipt;
  }
  try { return JSON.parse(r.stdout); } catch { throw new BridgeError("UNKNOWN"); }
}

function identity(c, r) {
  requireMatch(r.project === c.project && r.instanceId === c.instanceId && r.bindingId === c.bindingId);
}

export function probe(c, discovery = false) {
  if (!discovery) check(uuid(c.instanceId) && uuid(c.bindingId));
  const a = invoke(c, "capabilities");
  if (a.schema !== 1 || a.contractVersion !== 2 || a.source !== "bridge" || a.delivery !== "local" ||
      a.expectInstance !== true || a.expectBinding !== true || a.releaseAllowed !== false || a.multiplePlans !== true)
    throw new BridgeError("UNSUPPORTED");
  fields(a, ["schema", "contractVersion", "source", "delivery", "bridgeRegistration", "localRecordOnly",
    "unsupported", "multiplePlans", "releaseAllowed", "expectInstance", "expectBinding", "paused", "instance", "instanceId"]);
  requireMatch(a.instance === c.instance && uuid(a.instanceId) && (discovery || a.instanceId === c.instanceId));
  const lists = [a.bridgeRegistration, a.localRecordOnly, a.unsupported];
  check(lists.every(Array.isArray) && lists.flat().every(id => profiles.evidence.events.includes(id)) &&
    new Set(lists.flat()).size === lists.flat().length && typeof a.paused === "boolean");
  const bound = { ...c, instanceId: a.instanceId };
  const b = invoke(bound, "binding");
  fields(b, ["instanceId", "bindingId", "project", "matches", "paused"]);
  if (discovery) bound.bindingId = b.bindingId;
  identity(bound, b);
  requireMatch(b.matches === true && uuid(b.bindingId) && b.bindingId !== a.instanceId && typeof b.paused === "boolean");
  return { instanceId: a.instanceId, bindingId: b.bindingId, paused: a.paused || b.paused, supported: a.bridgeRegistration };
}

export function send(c, message, files) {
  const args = message.event === "assurance.evaluated" ? [files.plan, files.gate] : [];
  return invoke(c, "event", args, JSON.stringify(message));
}

export function lookup(c, id) {
  check(identifier(id));
  const r = invoke(c, "lookup", [id]);
  identity(c, r);
  if (r.state === "unknown") {
    fields(r, ["instanceId", "bindingId", "project", "state"]);
    return null;
  }
  fields(r, ["instanceId", "bindingId", "project", "id", "event", "revision", "task", "observed", "payload", "status", "delivery", "releaseAllowed"]);
  check(uuid(r.id) && r.delivery === "local" && r.releaseAllowed === false &&
    ["registered", "invalidated"].includes(r.status) && Number.isSafeInteger(r.observed));
  return r;
}

export function status(c, receipt) {
  check(uuid(receipt));
  const r = invoke(c, "status", [receipt]);
  if (r.state === "empty") {
    fields(r, ["state"]);
    return { status: "empty", zenbou: "unconfirmed" };
  }
  identity(c, r);
  fields(r, ["instanceId", "bindingId", "project", "id", "reportedGate", "automation", "receipt", "current", "releaseAllowed"]);
  requireMatch(r.id === receipt);
  check(typeof r.current === "boolean" && r.releaseAllowed === false &&
    ["BLOCKED", "REVIEW_REQUIRED", "READY"].includes(r.reportedGate) &&
    ["QUEUED", "WAITING", "UNCONFIRMED", "CHECKED", "MISSING", "UNCLEAR"].includes(r.receipt));
  return { status: "local", zenbou: "open", receipt, current: r.current, response: r.receipt };
}
