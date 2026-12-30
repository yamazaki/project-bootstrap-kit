import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { evaluate, includeExternal, relative, inside } from "../security-gate/scripts/security-lib.mjs";
import { check } from "../zenbou-handoff/events.mjs";

function privateFile(file, root) {
  check(typeof file === "string" && path.isAbsolute(file) && fs.realpathSync(file) === file && !file.startsWith(root + path.sep));
  const st = fs.lstatSync(file);
  check(st.uid === process.getuid() && st.isFile() && st.nlink === 1 && st.size < 16777216 &&
    !(fs.statSync(path.dirname(file)).mode & 0o077) && !(st.mode & 0o077));
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function verified(root, revision, observedAt, files) {
  const allowed = ["plan", "gate", "cloudflare", "osv", "decisions", "receipt", "externalAudit", "staticBase", "supplement", "materials"];
  check(Object.keys(files).every(k => allowed.includes(k)));
  const read = file => privateFile(file, root);
  const plan = read(files.plan);
  const gate = read(files.gate);
  const saved = fs.statSync(files.gate).mtimeMs;
  const now = Date.now();
  check(saved <= now + 1 && now - saved < 3600000 && Math.abs(saved - Date.parse(observedAt)) < 3600000);
  check(plan.target === root && plan.sourceIdentity.commit === revision && gate.planDigest === plan.integrity);
  check(now - Date.parse(plan.createdAt) < 86400000 && (!plan.requestExpiresAt || Date.parse(plan.requestExpiresAt) > now));
  check(path.isAbsolute(plan.outputRoot) && fs.realpathSync(plan.outputRoot) === plan.outputRoot &&
    !inside(root, plan.outputRoot) && !inside(plan.outputRoot, root) &&
    inside(plan.outputRoot, files.plan) && inside(plan.outputRoot, files.gate));
  const runs = {};
  for (const key of ["cloudflare", "osv", "decisions", "receipt"]) {
    if (Object.hasOwn(files, key)) runs[key] = read(files[key]);
  }
  if (typeof runs.osv?.directory === "string" && Object.keys(runs.osv).length === 2) runs.osv = runs.osv.result ?? runs.osv;
  for (const key of ["externalAudit", "staticBase", "supplement"]) {
    if (!Object.hasOwn(files, key)) continue;
    runs[key] = relative(files[key]);
  }
  check(!runs.supplement || runs.staticBase);
  const date = new Date(now);
  const current = includeExternal(evaluate(plan, runs, date, runs.decisions, runs.receipt), plan, (files.materials ?? []).map(read), date);
  check(isDeepStrictEqual(gate, current));
  return { digest: plan.integrity, payload: { trigger: plan.trigger, state: gate.state, blocked: gate.blocked.length, review: gate.review.length } };
}
