export function check(condition) {
  if (!condition) throw new Error("invalid");
}
export function fields(value, keys) {
  check(value && typeof value === "object" && !Array.isArray(value));
  check(Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
}
export const alias = value => typeof value === "string" && /^[a-z][a-z0-9-]{1,31}$/u.test(value);
export const identifier = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,96}$/u.test(value);
const trigger = value => ["start", "change", "dependencies", "milestone", "release", "incident"].includes(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
export function validate(e, now = Date.now()) {
  fields(e, ["schema", "event", "id", "project", "task", "revision", "observedAt", "payload"]);
  check(Buffer.byteLength(JSON.stringify(e)) <= 4096 && e.schema === 1 && identifier(e.id) && alias(e.project));
  check(typeof e.task === "string" && e.task.length <= 128 && /^[\p{L}\p{N}_-]+(?:[./][\p{L}\p{N}_-]+)*$/u.test(e.task));
  check(typeof e.revision === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(e.revision));
  check(typeof e.observedAt === "string");
  const age = now - Date.parse(e.observedAt);
  check(age >= 0 && age < 3600000 && new Date(e.observedAt).toISOString() === e.observedAt.replace(/(T\d\d:\d\d:\d\d)Z$/u, "$1.000Z"));
  const p = e.payload;
  switch (e.event) {
    case "progress.changed":
      fields(p, ["state"]);
      check(["planned", "active", "blocked", "done", "applied"].includes(p.state));
      break;
    case "assurance.required":
      fields(p, ["trigger", "role", "pending"]);
      check(trigger(p.trigger) && ["cloudflare", "osv"].includes(p.role) && typeof p.pending === "boolean");
      break;
    case "assurance.received":
      fields(p, ["receipt", "match"]);
      check(identifier(p.receipt) && ["pending", "matched", "mismatch"].includes(p.match));
      break;
    case "assurance.evaluated":
      fields(p, ["trigger", "state", "blocked", "review"]);
      check(trigger(p.trigger) && count(p.blocked) && count(p.review) &&
        p.state === (p.blocked ? "BLOCKED" : p.review ? "REVIEW_REQUIRED" : "READY"));
      break;
    case "assurance.invalidated":
      fields(p, ["original", "reason"]);
      check(identifier(p.original) && p.original !== e.id && ["cancelled", "revision", "expired"].includes(p.reason));
      break;
    default: check(false);
  }
  return e;
}
