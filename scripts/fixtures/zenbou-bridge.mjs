// Offline test double, copied to the test's private temporary home.
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
const dir = os.homedir();
const input = process.argv.slice(2);
const [flag, instance] = input.splice(0, 2);
assert.equal(flag, "--instance");
const mock = JSON.parse(fs.readFileSync(path.join(dir, "mock.json")));
const instanceId = instance === "company" ? mock.company : mock.personal;
const bindingId = instance === "company" ? mock.a : mock.c;
if (input[0] === "--expect-instance") assert.deepEqual(input.splice(0, 2), ["--expect-instance", instanceId]);
else assert.equal(input[0], "capabilities");
if (input[0] === "--expect-binding") assert.deepEqual(input.splice(0, 2), ["--expect-binding", bindingId]);
else assert(["capabilities", "binding"].includes(input[0]));
const [op, project, key] = input;
const ids = { instanceId, bindingId, project };
const file = id => path.join(dir, bindingId + "-" + id);
const read = id => JSON.parse(fs.readFileSync(file(id)));
const write = (id, data) => fs.writeFileSync(file(id), JSON.stringify(data));
const out = value => console.log(JSON.stringify(value));
if (op === "capabilities") {
  out({ schema: 1, contractVersion: mock.version, source: "bridge", delivery: "local",
    bridgeRegistration: mock.events, localRecordOnly: [], unsupported: [], multiplePlans: true,
    releaseAllowed: false, expectInstance: true, expectBinding: true, paused: false, instance, instanceId });
} else if (op === "binding") {
  out({ ...ids, matches: true, paused: false });
} else if (op === "event") {
  const e = JSON.parse(fs.readFileSync(0, "utf8"));
  assert.equal(input.length, e.event === "assurance.evaluated" ? 4 : 2);
  fs.appendFileSync(path.join(dir, "calls"), JSON.stringify(e) + "\n");
  if (e.id === "race") {
    console.error(JSON.stringify({ error: "MISMATCH", retryScheduled: false }));
    process.exit(4);
  }
  const id = randomUUID();
  write(e.id, { ...ids, id, event: e.event, revision: e.revision, task: e.task, observed: Date.parse(e.observedAt),
    payload: e.payload, status: "registered", delivery: "local", releaseAllowed: false });
  if (e.event === "assurance.invalidated") {
    const original = read(e.payload.original);
    write(e.payload.original, { ...original, status: "invalidated" });
  }
  console.log(e.id === "offline" ? "PRIVATE_TEXT" : id);
} else if (op === "lookup") {
  const value = read(key);
  if (mock.wrong && value.status === "invalidated") value.id = randomUUID();
  out(value);
} else if (op === "status") {
  out({ ...ids, id: key, reportedGate: "READY", automation: null, receipt: "QUEUED", current: false, releaseAllowed: false });
} else throw Error();
