import { delegationIssue, verifyExternalRound } from "./external-followup.mjs";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { controls, deadlines, planDeadline, timeWindow, verifiedWait, validateResources } from "./resource-control.mjs";
import { contentNames, validRetries, verifyAuditRun } from "./audit-run.mjs";

export const ROLES = Object.freeze({
  cloudflare: { role: "code-audit", profile: "security-audit-cloudflare", adapter: "cloudflare-audit-adapter" },
  osv: { role: "dependency-scan", profile: "security-dependencies-osv", adapter: "osv-dependency-adapter" },
});
export const TRIGGERS = ["start", "change", "dependencies", "milestone", "release", "incident"];
const OMIT = new Set([".git", "node_modules", ".security-tools", ".bootstrap-upgrade-diff", ".DS_Store"]);
const INPUTS = new Set(["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "go.mod", "go.sum", "Cargo.lock", "poetry.lock", "uv.lock", "Pipfile.lock", "requirements.txt", "composer.lock", "Gemfile.lock", "packages.lock.json"]);
export class WorkflowError extends Error {}
export function fail(message) { throw new WorkflowError(message); }
export function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}
export function digest(value) { return crypto.createHash("sha256").update(typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(canonical(value))).digest("hex"); }
export function seal(value) { const { integrity: _ignored, ...body } = value; return { ...body, integrity: digest(body) }; }
export function checkSeal(value) { if (!value || value.integrity !== seal(value).integrity) fail("Invalid plan/result integrity; regenerate it."); }
export function inside(root, file) { const rel = path.relative(root, file); return rel === "" || (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel)); }
export function relative(value) {
  if (typeof value !== "string" || !value || /[\\<>:"|?*\u0000-\u001f]/u.test(value) || path.isAbsolute(value) || value.split("/").some((part) => !part || part === "." || part === ".." || /[. ]$/u.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part))) fail("Expected a safe relative path.");
  return value;
}
// All paths below a selected root are no-follow; never open report/device/link entries.
export function safePath(root, rel, { missing = false } = {}) {
  relative(rel);
  let current = root;
  for (const part of rel.split("/")) {
    current = path.join(current, part);
    let st;
    try { st = fs.lstatSync(current); } catch (error) { if (error.code === "ENOENT" && missing) continue; throw error; }
    if (st.isSymbolicLink()) fail("Symlink path is not allowed.");
    if (current !== path.join(root, rel) && !st.isDirectory()) fail("Non-directory path component.");
  }
  return current;
}
export function readFile(file, limit = 16 * 1024 * 1024) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1 || st.size > limit) fail("Expected a bounded regular file with one link.");
    const bytes = fs.readFileSync(fd);
    const after = fs.fstatSync(fd);
    if (bytes.length > limit || after.size !== st.size || after.mtimeMs !== st.mtimeMs) fail("File changed while reading.");
    return bytes;
  } finally { fs.closeSync(fd); }
}
export function json(file) { return JSON.parse(readFile(file).toString("utf8")); }
export function mkdirSafe(root, rel) {
  relative(rel);
  let current = root;
  for (const part of rel.split("/")) {
    current = path.join(current, part);
    try { fs.mkdirSync(current, { mode: 0o700 }); } catch (error) { if (error.code !== "EEXIST") throw error; }
    if (!fs.lstatSync(current).isDirectory() || fs.lstatSync(current).isSymbolicLink()) fail("Unsafe output directory.");
  }
  return current;
}
export function writeExclusive(root, rel, value, mode = 0o600) {
  relative(rel);
  if (rel.includes("/")) mkdirSafe(root, rel.slice(0, rel.lastIndexOf("/")));
  const file = safePath(root, rel, { missing: true });
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, mode);
  try { fs.writeFileSync(fd, typeof value === "string" || Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`); } finally { fs.closeSync(fd); }
  return file;
}
const placements = { agents: [".agents/skills"], claude: [".claude/skills"], dual: [".agents/skills", ".claude/skills"] };
const requiredChecks = ["recognition", "independence", "parentMeasurement", "originalPreservation"];
// Trusted kit data only. No discovery, target overrides or dynamically loaded probes.
const registry = [
  { id: "codex", placement: "agents", method: "synthetic-v1", checks: requiredChecks },
  { id: "claude", placement: "claude", method: "synthetic-v1", checks: requiredChecks },
  { id: "rovo", placement: "agents", method: "synthetic-v1", checks: requiredChecks },
  { id: "antigravity", placement: "agents", method: "synthetic-v1", checks: requiredChecks },
  { id: "both", placement: "dual", method: "placement-only", checks: [] },
];

export function resolveSurface(surface, definitions = registry) {
  const seen = new Set();
  for (const row of definitions) {
    const dual = row?.id === "both";
    if (typeof row?.id !== "string" || !/^[a-z][a-z0-9-]*$/u.test(row.id) || seen.has(row.id) ||
        Object.keys(row).some(k => !["id", "placement", "method", "checks"].includes(k)) ||
        !(dual ? row.placement === "dual" : ["agents", "claude"].includes(row.placement)) ||
        row.method !== (dual ? "placement-only" : "synthetic-v1") ||
        !Array.isArray(row.checks) || digest(row.checks) !== digest(dual ? [] : requiredChecks)) fail("Invalid surface registry.");
    seen.add(row.id);
  }
  const row = definitions.find(r => r.id === surface);
  if (!row) fail("unregistered_surface: executor must select a registered product or request kit review and replan");
  return { ...row, checks: [...row.checks], roots: [...placements[row.placement]], registryDigest: digest({ definitions, placements }) };
}
export function skillRoots(target, surface) {
  return resolveSurface(surface).roots.map(dir => safePath(target, dir, { missing: true }));
}
export function loadPolicy(target) {
  const policy = json(safePath(target, "docs/SECURITY_ASSURANCE.json"));
  if (policy.schemaVersion !== 1 || policy.providers?.codeAudit !== "cloudflare" || policy.providers?.dependencies !== "osv" || policy.mantis !== "explicit-request-only") fail("Unsupported security policy/providers.");
  for (const key of ["baselineMaxAgeHours", "dependencyMaxAgeHours", "maxSeconds", "maxAgentInvocations"]) if (!Number.isSafeInteger(policy[key]) || policy[key] < 1 || policy[key] > 100000) fail(`Invalid policy ${key}.`);
  validateResources(policy.auditResources, fail);
  if (policy.codeAuditMaxSeconds !== undefined && (!Number.isSafeInteger(policy.codeAuditMaxSeconds) ||
      policy.codeAuditMaxSeconds < 1 || policy.codeAuditMaxSeconds > 100000)) fail("Invalid policy codeAuditMaxSeconds.");
  if (policy.maxAdditionalCostYen !== undefined && !nonnegative(policy.maxAdditionalCostYen)) fail("Invalid policy maxAdditionalCostYen.");
  for (const key of ["requiredCoverageIds", "outOfScopeIds"]) {
    if (policy[key] !== undefined && (!Array.isArray(policy[key]) ||
        new Set(policy[key]).size !== policy[key].length || policy[key].some((id) => typeof id !== "string" || !id.trim()))) fail("Invalid coverage policy.");
  }
  const required = new Set(policy.requiredCoverageIds);
  if (policy.outOfScopeIds?.some((id) => required.has(id))) fail("Conflicting coverage policy.");
  const stages = ["planning", "test", "real-data", "release"];
  const requirements = policy.evidenceStages ?? [];
  if (!Array.isArray(requirements)) fail("Invalid evidenceStages.");
  const conflicts = [];
  for (const [index, rule] of requirements.entries()) {
    const available = stages.indexOf(rule?.availableAt), required = stages.indexOf(rule?.requiredAt);
    if (available < 0 || required < 0) fail("Invalid evidence stage.");
    if (available > required) conflicts.push(index + 1);
  }
  if (conflicts.length) fail(`Owner review required: circular evidence prerequisites at rows ${conflicts.join(", ")}.`);
  return policy;
}
export function gitHead(target) {
  // A copied source tree must not inherit an unrelated enclosing repository's HEAD.
  if (!fs.existsSync(path.join(target, ".git"))) return null;
  const run = spawnSync("git", ["rev-parse", "--verify", "HEAD^{commit}"], {
    cwd: target, encoding: "utf8", timeout: 5000, maxBuffer: 4096,
    env: { PATH: process.env.PATH, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" },
  });
  const commit = run.stdout?.trim();
  return run.status === 0 && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(commit) ? commit : null;
}
function sourceIdentity(target, source) {
  return {
    commit: gitHead(target),
    files: digest(source.entries.map((entry) => entry.path)),
    contents: digest(source.entries.map(({ path, hash }) => [path, hash])),
  };
}
export function snapshot(target, scopes) {
  const entries = [];
  let total = 0;
  function visit(rel) {
    if (rel.split("/").some((part) => OMIT.has(part)) || /^(?:\.agents|\.claude)\/skills\/security-audit(?:\/|$)/u.test(rel)) return;
    const file = path.join(target, rel);
    const st = fs.lstatSync(file);
    if (st.isSymbolicLink()) fail("Source scope contains a symlink; specify a reviewed narrower scope.");
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(file).sort()) visit(rel ? `${rel}/${name}` : name);
    } else {
      if (!st.isFile() || st.size > 64 * 1024 * 1024 || entries.length >= 100000 || (total += st.size) > 512 * 1024 * 1024) fail("Source exceeds snapshot bounds or contains a special file; narrow the scope.");
      entries.push({ path: rel, mode: st.mode & 0o777, hash: digest(readFile(file, 64 * 1024 * 1024)) });
    }
  }
  try {
    // Plans bind the canonical root. Check every starting path before walking any scope.
    if (fs.realpathSync(target) !== target || !fs.lstatSync(target).isDirectory()) fail("Source root changed.");
    for (const scope of scopes) if (scope !== ".") safePath(target, scope);
    for (const scope of scopes) visit(scope === "." ? "" : scope);
  } catch (error) {
    if (error instanceof WorkflowError) throw error;
    fail("Cannot verify source scope. Check path availability and permissions.");
  }
  const unique = [...new Map(entries.map((entry) => [entry.path, entry])).values()].sort((a, b) => a.path < b.path ? -1 : 1);
  if (!unique.length) fail("Empty source scope is not an audit.");
  return { entries: unique, fingerprint: digest(unique) };
}
export function providerLock(target, surface, provider) {
  const role = ROLES[provider];
  if (!role) fail("Only Cloudflare and OSV are standard providers. Mantis requires an explicit separate request.");
  const locks = skillRoots(target, surface).map((root) => path.join(root, role.adapter, "provider-lock.json"));
  if (locks.some((file) => !fs.existsSync(file))) return null;
  const values = locks.map((file) => json(safePath(target, path.relative(target, file).split(path.sep).join("/"))));
  if (values.some((value) => digest(value) !== digest(values[0])) || values[0].provider !== provider || values[0].schemaVersion !== 1) fail("Conflicting provider adapters; review profile files.");
  const lock = values[0];
  const files = provider === "cloudflare" ? lock.files : [...(lock.assets ?? []), ...(lock.provenance ?? [])];
  if (typeof lock.version !== "string" || !lock.version || !Array.isArray(files) || !files.length) fail("Empty or invalid provider pin.");
  for (const entry of files) {
    relative(entry.path);
    if (!Number.isSafeInteger(entry.size) || entry.size < 1 || entry.size > 128 * 1024 * 1024 || !(typeof entry.sha256 === "string" && /^[a-f0-9]{64}$/u.test(entry.sha256)) && !(typeof entry.gitBlob === "string" && /^[a-f0-9]{40}$/u.test(entry.gitBlob))) fail("Invalid provider file pin.");
  }
  return values[0];
}
export function installGroups(target, surface, lock) {
  if (lock.provider === "cloudflare") return skillRoots(target, surface).map((root) => ({ destination: path.join(root, "security-audit"), files: lock.files }));
  const asset = lock.assets.find((item) => item.platform === process.platform && item.arch === process.arch);
  if (!asset) fail("No pinned OSV binary for this OS/CPU; use a reviewed supported environment.");
  return [{ destination: path.join(target, ".security-tools", "osv", lock.version), files: [asset, ...lock.provenance] }];
}
export function verifyBytes(bytes, entry) {
  if (bytes.length !== entry.size) fail("Provider size mismatch.");
  if (entry.sha256) { if (digest(bytes) !== entry.sha256) fail("Provider SHA-256 mismatch."); }
  else if (entry.gitBlob) {
    const hash = crypto.createHash("sha1").update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest("hex");
    if (hash !== entry.gitBlob) fail("Provider git blob digest mismatch.");
  } else fail("Provider has no pinned digest.");
}
export function installed(target, surface, lock) {
  if (!lock) return "missing-profile";
  try {
    for (const group of installGroups(target, surface, lock)) {
      const allowed = new Set(group.files.map((entry) => entry.path));
      function checkDirectory(dir, prefix = "") {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          const rel = prefix ? `${prefix}/${item.name}` : item.name;
          if (item.isDirectory()) checkDirectory(safePath(group.destination, rel), rel);
          else if (!allowed.has(rel) || !item.isFile()) fail("Unexpected provider file.");
        }
      }
      safePath(target, path.relative(target, group.destination).split(path.sep).join("/"));
      checkDirectory(group.destination);
      for (const entry of group.files) {
        const rel = path.relative(target, path.join(group.destination, relative(entry.path))).split(path.sep).join("/");
        verifyBytes(readFile(safePath(target, rel), 128 * 1024 * 1024), entry);
      }
    }
    return "ready";
  } catch (error) { return error.code === "ENOENT" ? "missing" : "invalid"; }
}
export function databaseSnapshot(root) {
  root = fs.realpathSync(root);
  const entries = []; let total = 0;
  function visit(rel) {
    const file = safePath(root, rel); const st = fs.lstatSync(file);
    if (st.isDirectory()) { for (const name of fs.readdirSync(file).sort()) visit(`${rel}/${name}`); return; }
    if (!st.isFile() || st.nlink !== 1 || st.size > 512 * 1024 * 1024 || (total += st.size) > 1024 * 1024 * 1024 || entries.length > 1000) fail("Offline database exceeds bounds or contains an unsafe file.");
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW); const hash = crypto.createHash("sha256"); const buffer = Buffer.alloc(65536);
    try { let bytes; while ((bytes = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, bytes)); if (fs.fstatSync(fd).mtimeMs !== st.mtimeMs || fs.fstatSync(fd).size !== st.size) fail("Database changed during hashing."); } finally { fs.closeSync(fd); }
    entries.push({ path: rel, size: st.size, hash: hash.digest("hex") });
  }
  visit("osv-scalibr");
  if (!entries.some((entry) => entry.path.endsWith("/all.zip"))) fail("Offline database has no ecosystem/all.zip files.");
  return { root, fingerprint: digest(entries) };
}
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
function auditBudget(policy, scopes, fileCount, estimate = null) {
  const full = scopes.length === 1 && scopes[0] === ".";
  const maxSeconds = full ? policy.auditResources?.fullSeconds ?? policy.codeAuditMaxSeconds ?? policy.maxSeconds : policy.maxSeconds;
  const maxAgentInvocations = full ? policy.auditResources?.fullCalls ?? policy.maxAgentInvocations : policy.maxAgentInvocations;
  const maxAdditionalCostYen = policy.maxAdditionalCostYen ?? 0;
  if (estimate !== null) {
    const fields = ["profile", "seconds", "agentInvocations", "additionalCostYen", "approvedAdditionalCostYen"];
    if (Object.keys(estimate).some(key => !fields.includes(key)) || !["standard", "deep"].includes(estimate.profile) ||
        !Number.isSafeInteger(estimate.seconds) || estimate.seconds < 1 || estimate.seconds > maxSeconds ||
        !Number.isSafeInteger(estimate.agentInvocations) || estimate.agentInvocations < 1 || estimate.agentInvocations > maxAgentInvocations ||
        !nonnegative(estimate.additionalCostYen) || !nonnegative(estimate.approvedAdditionalCostYen) ||
        estimate.additionalCostYen > estimate.approvedAdditionalCostYen || estimate.approvedAdditionalCostYen > maxAdditionalCostYen) {
      fail("Invalid audit estimate or budget exceeded. Review time, calls and separate spending authorization.");
    }
  }
  const extra = full && policy.auditResources ? { controls: controls(policy, maxSeconds) } : {};
  if (extra.controls && (extra.controls.maxElapsedSeconds < maxSeconds || extra.controls.finishReserveSeconds >= maxSeconds))
    fail("Invalid elapsed or finalization limit.");
  return { full, fileCount, maxSeconds, maxAgentInvocations, maxAdditionalCostYen, estimate, ...extra };
}

export function createPlan({ target, surface, trigger, scopes = ["."], outputRoot, network = "offline", inputs, capabilities = {}, estimate, auditRole, request, databaseRoot, databaseAt }, now = new Date()) {
  if (request !== undefined) {
    checkSeal(request);
    if (auditRole || estimate || request.kind !== "source-preflight-v1" || request.auditRole !== "receive-static" ||
        request.auditRunVersion !== 1 || !request.auditBudget?.estimate || !Array.isArray(request.scopes)) fail("Invalid static request or conflicting plan options.");
    auditRole = "execute-static";
    estimate = request.auditBudget.estimate;
    scopes = request.scopes;
  } else if (auditRole !== undefined && auditRole !== "receive-static") fail("Use receive-static or supply a reviewed --request.");
  target = fs.realpathSync(target);
  outputRoot = fs.realpathSync(outputRoot);
  if (inside(target, outputRoot) || inside(outputRoot, target)) fail("Choose a separate existing private output directory outside the target (not its ancestor).");
  if (process.platform !== "win32" && (fs.statSync(outputRoot).mode & 0o077)) fail("Output root must be private (mode 0700).");
  if (!TRIGGERS.includes(trigger) || !["offline", "online"].includes(network)) fail("Invalid trigger or network mode.");
  skillRoots(target, surface);
  const policy = loadPolicy(target);
  const source = snapshot(target, scopes);
  const locks = Object.fromEntries(Object.keys(ROLES).map((id) => [id, providerLock(target, surface, id)]));
  const dependencies = inputs ?? source.entries.filter((entry) => INPUTS.has(path.basename(entry.path))).map((entry) => entry.path);
  for (const input of dependencies) if (!source.entries.some((entry) => entry.path === relative(input))) fail("Dependency input must be inside the reviewed snapshot.");
  const plan = {
    schemaVersion: 1, kind: "security-plan", id: crypto.randomUUID(), createdAt: now.toISOString(),
    target, surface, surfaceBinding: resolveSurface(surface), trigger, scopes, outputRoot, network, policy, policyDigest: digest(policy), sourceFingerprint: source.fingerprint,
    sourceIdentity: sourceIdentity(target, source),
    auditRunVersion: 1, deadlineVersion: 1,
    ...(request?.planExpiresAt ? { requestExpiresAt: request.planExpiresAt } : {}),
    ...(auditRole ? { auditRole, ...(request ? { requestDigest: request.integrity } : {}) } : {}),
    auditBudget: auditBudget(policy, scopes, source.entries.length, estimate),
    inputs: [...new Set(dependencies)].sort(), inputHashes: Object.fromEntries(dependencies.map((file) => [file, digest(readFile(safePath(target, file)))])),
    providers: Object.fromEntries(Object.keys(ROLES).map((id) => [id, { lock: locks[id], state: installed(target, surface, locks[id]), profile: ROLES[id].profile }])),
    capabilities, database: databaseRoot ? { ...databaseSnapshot(databaseRoot), acquiredAt: databaseAt } : null, required: ["cloudflare", "osv"], optional: [],
    next: !estimate ? "For code audits supply --estimate, review the new plan and obtain authorization before starting." :
      "Review profiles, source/scope, install destinations, network, budget and output. Ask for install-and-audit approval if not already authorized. Mantis is explicit-request-only.",
  };
  if (auditRole === "receive-static" && scopes.length === 1 && scopes[0] === ".")
    plan.followUpEligibility = deploymentInventory(plan, source.entries);
  // Keep large plans readable by the existing bounded JSON reader.
  const detailed = seal({ ...plan, sourceEntries: source.entries });
  return Buffer.byteLength(JSON.stringify(detailed, null, 2)) < 16 * 1024 * 1024 ? detailed : seal(plan);
}
export function preflight(plan) {
  validatePlan(plan);
  return requestFor(plan);
}

function requestFor(plan) {
  const { independentAgents, skillRecognized, sandbox } = plan.capabilities;
  return seal({
    ...(plan.auditRunVersion === 1 ? { auditRunVersion: 1, policyDigest: plan.policyDigest,
      toolDigest: digest(plan.providers.cloudflare.lock) } : {}),
    ...(plan.auditRole ? { auditRole: plan.auditRole, ...(plan.requestDigest ? { requestDigest: plan.requestDigest } : {}) } : {}),
    ...(plan.deadlineVersion === 1 ? { planExpiresAt: new Date(planDeadline(plan)).toISOString() } : {}),
    kind: "source-preflight-v1", sourceIdentity: plan.sourceIdentity ?? null,
    scopes: plan.scopes, excludedSegments: [...OMIT], excludedSkills: [".agents/skills/security-audit", ".claude/skills/security-audit"],
    method: "sha256-canonical-sorted-path-mode-sha256-v1", sourceFingerprint: plan.sourceFingerprint,
    targetDigest: digest(plan.target), toolVersion: plan.providers.cloudflare.lock?.version ?? null,
    independentAgents: independentAgents === true, skillRecognized: skillRecognized === true, sandbox: sandbox === true,
    planDigest: plan.integrity, auditBudget: plan.auditBudget ?? null,
    maxSeconds: plan.auditBudget?.maxSeconds ?? plan.policy.maxSeconds, maxAgentInvocations: plan.auditBudget?.maxAgentInvocations ?? plan.policy.maxAgentInvocations,
    osvMaxSeconds: plan.policy.maxSeconds,
  });
}
export function validatePlan(plan, approval, now = new Date(), verifyDatabase = true) {
  validateSource(plan, approval, now, verifyDatabase);
  return plan;
}
function validateSource(plan, approval, now, verifyDatabase) {
  checkSeal(plan);
  if (plan.schemaVersion !== 1 || plan.kind !== "security-plan" || !Object.keys(ROLES).every((key) => plan.required.includes(key)) || plan.required.length !== 2 || plan.optional.length) fail("Unsupported plan.");
  if (approval !== undefined && approval !== plan.integrity) fail("Pass the exact reviewed plan digest with --approve-plan after authorization.");
  if ((plan.surfaceBinding || plan.auditRole === "execute-static") &&
      digest(plan.surfaceBinding ?? null) !== digest(resolveSurface(plan.surface))) fail("Stale surface registry. Replan.");
  const age = now.getTime() - Date.parse(plan.createdAt);
  if (!Number.isFinite(age) || age < -60000 || (approval !== undefined && age > 24 * 3600000)) fail("Expired plan; regenerate and review.");
  const source = snapshot(plan.target, plan.scopes);
  if (digest(plan.policy) !== plan.policyDigest || digest(loadPolicy(plan.target)) !== plan.policyDigest || source.fingerprint !== plan.sourceFingerprint ||
      (plan.sourceIdentity && digest(sourceIdentity(plan.target, source)) !== digest(plan.sourceIdentity))) fail("Stale source/policy; regenerate the plan.");
  if (plan.auditRole !== undefined && (plan.auditRunVersion !== 1 ||
      !["receive-static", "execute-static"].includes(plan.auditRole) ||
      (plan.auditRole === "execute-static" ? !/^[a-f0-9]{64}$/u.test(plan.requestDigest ?? "") : plan.requestDigest !== undefined))) fail("Invalid audit role binding.");
  if (plan.auditRunVersion !== undefined && (plan.auditRunVersion !== 1 || !plan.auditBudget)) fail("Unsupported audit run contract.");
  if (plan.auditBudget !== undefined &&
      digest(plan.auditBudget) !== digest(auditBudget(plan.policy, plan.scopes, source.entries.length, plan.auditBudget?.estimate))) {
    fail("Inconsistent audit budget. Regenerate the plan.");
  }
  if (verifyDatabase && plan.database && databaseSnapshot(plan.database.root).fingerprint !== plan.database.fingerprint) fail("Stale offline database; regenerate the plan.");
  for (const id of Object.keys(ROLES)) if (digest(providerLock(plan.target, plan.surface, id)) !== digest(plan.providers[id].lock)) fail("Stale provider adapter.");
  return source;
}
export function requireApproval(plan, approval) { if (!approval) fail("Human authorization is required; preview the plan first."); return validatePlan(plan, approval); }
export function elapsedHours(date, now) { const age = (now.getTime() - Date.parse(date)) / 3600000; if (!Number.isFinite(age) || age < -1 / 60) return Infinity; return Math.max(0, age); }
export function coverageSummary(ledger) {
  const counts = { total: ledger.length, covered: 0, candidate: 0, out_of_scope: 0, not_applicable: 0, other: 0 };
  for (const { status } of ledger) {
    if (["covered", "candidate", "out_of_scope", "not_applicable"].includes(status)) counts[status]++;
    else counts.other++;
  }
  return counts;
}

function verifiedLedger(plan, result, archive = plan.outputRoot) {
  const entries = result.evidence.filter((e) => path.basename(e.path) === "coverage-ledger.json");
  if (entries.length !== 1) fail("Expected one coverage ledger.");
  const [entry] = entries;
  const rel = path.relative(plan.outputRoot, entry.path).split(path.sep).join("/");
  const bytes = readFile(safePath(archive, rel));
  if (digest(bytes) !== entry.digest) fail("Changed coverage ledger.");
  const ledger = JSON.parse(bytes.toString("utf8"));
  if (!Array.isArray(ledger) || !result.coverage || digest(coverageSummary(ledger)) !== digest(result.coverage)) {
    fail("Missing or inconsistent coverage breakdown. Reimport the original report.");
  }
  return ledger;
}

function assessCoverage(plan, result, decisions, now, blocked, review, archive) {
  const ledger = verifiedLedger(plan, result, archive);
  const required = new Set(plan.policy.requiredCoverageIds);
  const outside = new Set(plan.policy.outOfScopeIds);
  const byUnit = new Map();
  for (const row of decisions) {
    if (row?.kind !== "coverage" || row.planDigest !== plan.integrity || row.resultDigest !== result.integrity) continue;
    if (!byUnit.has(row.coverageId)) byUnit.set(row.coverageId, []);
    byUnit.get(row.coverageId).push(row);
  }
  let pending = 0, missing = 0;
  for (const unit of ledger) {
    const id = unit.coverage_id;
    if (["covered", "candidate"].includes(unit.status)) required.delete(id);
    if (!["out_of_scope", "not_applicable"].includes(unit.status) || required.has(id)) continue;
    const rows = byUnit.get(id) ?? [];
    if (rows.some((row) => row.disposition === "required" || row.boundaryPending === true)) {
      missing++;
      continue;
    }
    const [row] = rows;
    const expected = unit.status === "out_of_scope" ? "outside_plan" : "not_applicable";
    const expires = typeof row?.expiresAt === "string" ? Date.parse(row.expiresAt) : NaN;
    if (rows.length !== 1 || row.disposition !== expected || row.boundaryPending !== false ||
        !plan.policy.owner?.trim() || row.owner !== plan.policy.owner ||
        typeof row.reason !== "string" || !row.reason.trim() ||
        !(expires > now.getTime() && expires <= Date.parse(result.completedAt) + plan.policy.baselineMaxAgeHours * 3600000) ||
        (expected === "outside_plan" && !outside.has(id))) pending++;
  }
  if (missing || required.size) blocked.push(`cloudflare: required coverage missing (${missing + required.size})`);
  if (pending) review.push(`cloudflare: exclusions require review (${pending})`);
  return { ...result.coverage, pending, missingRequired: missing + required.size };
}

export function evaluate(plan, runs, now = new Date(), decisions = runs.decisions ?? [], receipt) {
  validatePlan(plan, undefined, now);
  const report = assessEvidence(plan, runs, now, decisions, receipt);
  if (plan.auditRole === "receive-static") {
    const consider = report.staticAudit?.testReadyForReview && report.blocked.length > 0 &&
      report.blocked.every(r => ["static: supplement_required", "static: runtime_evidence_required"].includes(r)) &&
      !report.review.length && !(plan.policy.evidenceStages ?? []).some(r => ["planning", "test"].includes(r.requiredAt));
    report.stages = {
      isolatedTest: consider ? "consider_isolation_and_rollback" : "review_prerequisites",
      testAuthorization: consider && report.staticAudit.testPermission ? "owner_only_synthetic" : "blocked",
      realData: "separate_owner_permission_required", release: report.state, publishAuthorized: false };
  }
  const code = ["accepted", "pending_validation"].includes(report.cloudflareStatus) ? runs.cloudflare : null;
  const external = report.staticAudit ?? report.externalAudit;
  const satisfied = external?.state === "satisfied";
  const unresolved = code?.findings.filter(item => item.verdict === "needs_validation").length ?? external?.unresolved ?? null;
  const reasons = new Set(Array.isArray(receipt?.reasons) ? receipt.reasons : []);
  const reported = external?.reported ?? (code || receipt?.execution === "reported_complete" ? "complete"
    : ["complete", "incomplete", "interrupted"].includes(receipt?.reportedStatus) ? receipt.reportedStatus : "unknown");
  const progress = {
    reported, intake: receipt ? "rejected" : code || external?.binding ? "accepted" : report.cloudflareStatus,
    overall: report.state,
  };
  const budgetIssues = ["budget_time", "budget_calls", "budget_cost", "measurement_unverified", "clock_mismatch",
    "duration_mismatch", "parent_cost_mismatch", "parent_attempt_mismatch", "missing_estimate"]
    .filter(reason => reasons.has(reason));
  if (report.staticAudit?.reasons.includes("budget")) budgetIssues.push("supplement_budget");
  const actions = [];
  const handoffIssues = [];
  function issue(keys, category, owner, action) {
    if (!keys.some(key => reasons.has(key))) return;
    handoffIssues.push(category);
    actions.push({ owner, action });
  }
  issue(["static_role_or_request_mismatch", "wrong_audit_role", "audit_plan_mismatch"],
    "request_or_role", "receiver", "check_original_request_and_roles");
  issue(["commit_mismatch", "files_mismatch", "contents_mismatch", "source_ref_mismatch", "target_mismatch",
    "scope_missing", "scope_extra", "scope_membership_mismatch"], "source_or_scope", "executor", "compare_target_and_scope");
  issue(["missing_estimate"], "missing_estimate", "coordinator", "prepare_estimated_plan");
  if (external?.reasons.includes("owner_decision")) actions.push({ owner: "owner", action: "review_external_decision" });
  if (external && !satisfied) actions.push({ owner: "developer", action: "review_external_audit" });
  if (!code && !external) actions.push({ owner: "coordinator", action: receipt ? "inspect_rejection" : "obtain_valid_audit" });
  if (report.blocked.some(r => r.startsWith("osv:"))) actions.push({ owner: "developer", action: "resolve_dependency_check" });
  if (report.coverage?.missingRequired || code?.coverageGaps?.length) actions.push({ owner: "auditor", action: "complete_coverage" });
  if (unresolved) actions.push({ owner: "developer", action: "validate_findings" });
  if (budgetIssues.length) actions.push({ owner: "coordinator", action: "review_limits_and_measurements" });
  if (report.review.length) actions.push({ owner: "owner", action: "review_decisions" });
  if (report.blocked.some(r => r.startsWith("Release requires"))) actions.push({ owner: "auditor", action: "audit_full_target" });
  if (report.blocked.some(r => r.startsWith("cloudflare:") && code)) actions.push({ owner: "developer", action: "resolve_code_blockers" });
  return { ...report, actions, assessment: {
    progress, handoffIssues, audit: report.staticAudit ? (satisfied ? "static_satisfied" : "static_blocked") : external ? (satisfied ? "external_satisfied" : "external_blocked") : report.cloudflareStatus, coverage: report.coverage, needsValidation: unresolved,
    runtimeValidation: report.staticAudit?.runtime ? (satisfied ? "verified" : "pending") : "unknown", evidence: reasonCounts(report.blocked),
    environment: { role: plan.auditRole ?? "combined", independentAgents: plan.capabilities?.independentAgents === true,
      skillRecognized: plan.capabilities?.skillRecognized === true, sandbox: plan.capabilities?.sandbox === true },
    budgetIssues, usage: code?.usage ?? report.staticAudit?.usage ?? null,
    ownerReviewItems: report.review.length,
  } };
}

function validFindingDecision(plan, result, owner, expiresAt, now) {
  const hours = result.provider === "osv" ? plan.policy.dependencyMaxAgeHours : plan.policy.baselineMaxAgeHours;
  const expires = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
  const completed = Date.parse(result.completedAt);
  return plan.policy.owner?.trim() && owner === plan.policy.owner && expires > now &&
    completed <= now + 60000 && expires <= completed + hours * 3600000;
}

// Historical evidence uses its own plan and the same evaluation time.
function assessEvidence(plan, runs, now, decisions, receipt, redactFindings = false) {
  const blocked = [], review = [];
  const staticAudit = runs.staticBase !== undefined ? assessStatic(plan, runs.staticBase, runs.supplement, decisions, now, false) : null;
  if (staticAudit) {
    if (runs.cloudflare !== undefined || receipt !== undefined || runs.externalAudit !== undefined) blocked.push("static: conflicting_code_evidence");
    blocked.push(...staticAudit.reasons.map(reason => "static: " + reason));
  }
  const externalAudit = runs.externalAudit !== undefined ? assessExternalAudit(plan, runs.externalAudit, now, false, decisions, runs) : null;
  if (externalAudit) {
    if (runs.cloudflare !== undefined || receipt !== undefined) blocked.push("external: conflicting_code_evidence");
    blocked.push(...externalAudit.reasons.map(reason => "external: " + reason));
  }
  let coverage = null;
  let cloudflareStatus = "not_submitted";
  if (receipt !== undefined) {
    checkSeal(receipt);
    if (runs.cloudflare || receipt.kind !== "cloudflare-rejection" || receipt.planDigest !== plan.integrity ||
        !["invalid_format", "plan_mismatch", "verification_failed"].includes(receipt.status)) fail("Invalid or conflicting Cloudflare receipt.");
    cloudflareStatus = receipt.status;
    const fields = ["total", "covered", "candidate", "out_of_scope", "not_applicable", "other"];
    if (fields.every((key) => Number.isSafeInteger(receipt.coverage?.[key]) && receipt.coverage[key] >= 0)) {
      coverage = Object.fromEntries(fields.map((key) => [key, receipt.coverage[key]]));
    }
  }
  if (plan.trigger === "release" && plan.followUpEligibility && !staticAudit && !externalAudit &&
      !deploymentInventory(plan, plan.sourceEntries).eligible) blocked.push("static: verify_distribution_inventory");
  if (plan.trigger === "release" && (plan.scopes.length !== 1 || plan.scopes[0] !== ".")) blocked.push("Release requires a full-target baseline; a scoped audit alone cannot pass this gate.");
  for (const id of Object.keys(ROLES)) {
    const result = runs[id];
    if (id === "cloudflare" && (externalAudit || staticAudit) && !result && !receipt) continue;
    if (id === "cloudflare" && receipt) { blocked.push("cloudflare: " + cloudflareStatus); continue; }
    if (id === "cloudflare" && result) cloudflareStatus = "invalid_result";
    if (!result) { blocked.push(`${id}: not_run`); continue; }
    try { checkSeal(result); } catch { blocked.push(`${id}: invalid result`); continue; }
    if (result.kind !== "security-result" || result.schemaVersion !== 1 || result.provider !== id || result.planDigest !== plan.integrity || result.sourceFingerprint !== plan.sourceFingerprint || result.state !== "complete") { blocked.push(`${id}: incomplete or mismatched result`); continue; }
    if (id === "osv" && (runs.origin || staticAudit?.runtime) && (result.reusedFromPlan ||
        (plan.network === "offline" && plan.inputs.length && (!plan.database || plan.database.acquiredAt !== result.databaseAt))))
      blocked.push("osv: new scan required");
    const maxAge = id === "osv" ? plan.policy.dependencyMaxAgeHours : plan.policy.baselineMaxAgeHours;
    if (elapsedHours(result.completedAt, now) > maxAge || (id === "osv" && elapsedHours(result.databaseAt, now) > maxAge)) blocked.push(`${id}: stale evidence`);
    if (!Array.isArray(result.findings) || !result.evidence?.length) { blocked.push(`${id}: missing evidence`); continue; }
    if (id === "cloudflare") cloudflareStatus = result.coverageGaps?.length || result.findings.some((item) => item.verdict === "needs_validation") ? "pending_validation" : "accepted";
    let runVerified = false;
    for (const evidence of result.evidence) {
      try {
        if (!inside(plan.outputRoot, evidence.path)) fail("Invalid evidence path.");
        const bytes = readFile(safePath(plan.outputRoot, path.relative(plan.outputRoot, evidence.path).split(path.sep).join("/")));
        if (digest(bytes) !== evidence.digest) blocked.push(`${id}: changed evidence`);
        if (id === "cloudflare" && plan.auditRunVersion && path.basename(evidence.path) === "audit-run.json") {
          const proof = JSON.parse(bytes.toString("utf8"));
          checkSeal(proof);
          runVerified = proof.kind === "audit-run-v1" && proof.status === "complete" && proof.integrity === result.runDigest;
        }
      }
      catch { blocked.push(`${id}: unavailable evidence`); }
    }
    if (id === "cloudflare") {
      if (plan.auditRunVersion && !runVerified) blocked.push("cloudflare: missing run evidence");
      if (!result.coverage) review.push("cloudflare: unknown coverage breakdown; reimport the original report");
      else {
        try { coverage = assessCoverage(plan, result, decisions, now, blocked, review); }
        catch { blocked.push("cloudflare: invalid coverage evidence"); }
      }
    }
    for (const finding of result.findings) {
      if (finding.verdict === "rejected") continue;
      if (["high", "critical"].includes(finding.severity) || finding.verdict === "needs_validation") blocked.push(`${id}: ${redactFindings ? "finding" : finding.id}`);
      else {
        const accepted = decisions.some((decision) => decision && !["coverage", "external_coverage", "external_links"].includes(decision.kind) && decision.provider === id && decision.finding === finding.id && decision.resultDigest === result.integrity && decision.planDigest === plan.integrity && typeof decision.reason === "string" && decision.reason.trim() && typeof decision.mitigation === "string" && decision.mitigation.trim() && validFindingDecision(plan, result, decision.owner, decision.expiresAt, now.getTime()));
        if (!accepted) review.push(`${id}: ${redactFindings ? "finding" : finding.id}`);
      }
    }
    if (result.coverageGaps?.length) blocked.push(`${id}: incomplete coverage`);
  }
  if (externalAudit) checkScanAction(externalAudit, blocked);
  if (!plan.policy.owner?.trim()) review.push("Configure and review the project security owner.");
  return { schemaVersion: 1, ...(externalAudit ? { externalAudit } : {}), ...(staticAudit ? { staticAudit } : {}), cloudflareStatus, coverage, state: blocked.length ? "BLOCKED" : review.length ? "REVIEW_REQUIRED" : "READY", blocked, review, planDigest: plan.integrity, note: "Evidence validation is not proof of the reviewer identity, absence of vulnerabilities, or approval to publish." };
}
export function acceptFindings(plan, provider, result, ids, reason, expiresAt, approval, mitigation) {
  requireApproval(plan, approval); checkSeal(result);
  if (!ROLES[provider] || result.provider !== provider || result.planDigest !== plan.integrity || result.state !== "complete" || !plan.policy.owner?.trim() || !reason?.trim() || !mitigation?.trim() || !Array.isArray(ids) || !ids.length || !validFindingDecision(plan, result, plan.policy.owner, expiresAt, Date.now())) fail("Acceptance needs current results, owner, reason, mitigation, finding IDs and a bounded future expiry.");
  return ids.map((id) => {
    const finding = result.findings.find((item) => item.id === id);
    if (!finding || finding.verdict === "needs_validation" || ["high", "critical"].includes(finding.severity)) fail("High/critical or unresolved boundary findings cannot be waived by this command.");
    return { provider, finding: id, resultDigest: result.integrity, planDigest: plan.integrity, owner: plan.policy.owner, reason, mitigation, expiresAt };
  });
}
export function reuseResult(plan, previousPlan, result, approval) {
  requireApproval(plan, approval); validatePlan(previousPlan, undefined, new Date(), result.provider !== "cloudflare"); checkSeal(result);
  if (result.kind !== "security-result" || result.schemaVersion !== 1 || result.state !== "complete" ||
      !plan.required.includes(result.provider) || result.sourceFingerprint !== previousPlan.sourceFingerprint ||
      plan.target !== previousPlan.target || result.planDigest !== previousPlan.integrity || plan.sourceFingerprint !== previousPlan.sourceFingerprint || plan.policyDigest !== previousPlan.policyDigest || digest(plan.scopes) !== digest(previousPlan.scopes) || digest(plan.providers[result.provider]?.lock) !== digest(previousPlan.providers[result.provider]?.lock) || plan.outputRoot !== previousPlan.outputRoot) fail("Prior evidence is not compatible with this plan.");
  if (result.provider === "cloudflare") {
    if (plan.auditRole !== previousPlan.auditRole || plan.requestDigest !== previousPlan.requestDigest) fail("Incompatible audit roles.");
    if (plan.auditRunVersion !== previousPlan.auditRunVersion || (plan.auditRunVersion && !result.runDigest)) fail("Incompatible audit run evidence.");
    if (digest(plan.auditBudget ?? null) !== digest(previousPlan.auditBudget ?? null)) fail("Changed audit budget. Plan and review a new audit.");
    verifiedLedger(previousPlan, result);
  }
  if (result.provider === "cloudflare" && result.crossEnvironment &&
      (!plan.sourceIdentity?.commit || plan.sourceIdentity.commit !== result.crossEnvironment.commit)) fail("Cross-environment commit mismatch.");
  if (result.provider === "osv") {
    const now = new Date(), maxAge = plan.policy.dependencyMaxAgeHours;
    const fresh = (date) => typeof date === "string" && /^\d{4}-\d{2}-\d{2}T/u.test(date) && elapsedHours(date, now) <= maxAge;
    const validInputs = (candidate) => Array.isArray(candidate.inputs) && candidate.inputs.length > 0 &&
      candidate.inputs.every((file) => candidate.inputHashes?.[file] === digest(readFile(safePath(candidate.target, file))));
    // Older rebindings did not verify the original scan conditions.
    if ((result.reusedFromPlan && result.osvReuseVersion !== 1) || !validInputs(plan) || !validInputs(previousPlan) || digest(plan.inputs) !== digest(previousPlan.inputs) ||
        digest(plan.inputHashes) !== digest(previousPlan.inputHashes) || !["online", "offline"].includes(plan.network) ||
        plan.network !== previousPlan.network || !fresh(result.completedAt) || !fresh(result.databaseAt) ||
        (plan.network === "offline" && (!plan.database?.fingerprint || plan.database.fingerprint !== previousPlan.database?.fingerprint ||
          plan.database.acquiredAt !== result.databaseAt || previousPlan.database.acquiredAt !== result.databaseAt))) {
      fail("OSV inputs, network or database evidence differ, are unknown or stale. Run OSV again.");
    }
    return seal({ ...result, osvReuseVersion: 1, planDigest: plan.integrity, reusedFromPlan: previousPlan.integrity });
  }
  return seal({ ...result, planDigest: plan.integrity, reusedFromPlan: previousPlan.integrity });
}

export function localChanges(plan) {
  checkSeal(plan);
  const counts = fileChanges(plan, snapshot(plan.target, plan.scopes));
  if (!counts) return null;
  const { added, removed, content } = counts;
  return { added, removed, content };
}

function fileChanges(previous, current) {
  if (!previous.sourceEntries || digest(previous.sourceEntries) !== previous.sourceFingerprint) return null;
  const before = new Map(previous.sourceEntries.map(row => [row.path, row]));
  const after = new Map(current.entries.map(row => [row.path, row]));
  const counts = { added: 0, removed: 0, content: 0, mode: 0, record: 0, generated: 0, config: 0, rules: 0, artifact: 0, unknown: 0 };
  const roles = previous.policy.diagnosticPaths ?? {};
  for (const file of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(file), b = after.get(file);
    if (!a) counts.added++;
    else if (!b) counts.removed++;
    else {
      if (a.hash === b.hash && a.mode === b.mode) continue;
      if (a.hash !== b.hash) counts.content++;
      if (a.mode !== b.mode) counts.mode++;
    }
    // Roles describe the prior owner's mapping, never an exemption.
    const role = file === "docs/SECURITY_ASSURANCE.json" ? "rules" : roles[file];
    if (["record", "generated", "config", "rules", "artifact"].includes(role)) counts[role]++;
    else counts.unknown++;
  }
  return counts;
}

// Gate messages can include arbitrary finding IDs. Emit only fixed categories.
function reasonCounts(messages) {
  const counts = {};
  for (const message of messages) {
    const reason = message.replace(/^(?:cloudflare|osv): /u, "");
    let key = "findingOrOther";
    if (message.startsWith("external:")) key = "externalAudit";
    else if (reason === "not_run") key = "notRun";
    else if (reason === "stale evidence") key = "expiredEvidence";
    else if (["changed evidence", "unavailable evidence", "missing evidence"].includes(reason)) key = "originalEvidence";
    else if (["invalid result", "incomplete or mismatched result", "invalid_format", "plan_mismatch", "verification_failed"].includes(reason)) key = "invalidResult";
    else if (reason.includes("coverage") || reason.startsWith("exclusions require review")) key = "coverage";
    else if (message.startsWith("Release requires")) key = "fullScope";
    else if (message.startsWith("Configure and review")) key = "owner";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function evidenceSummary(plan, evidence, now) {
  const { cloudflare, osv, decisions = [], receipt } = evidence;
  const report = assessEvidence(plan, { cloudflare, osv, externalAudit: evidence.externalAudit, origin: evidence.origin }, now, decisions, receipt, true);
  const { baselineMaxAgeHours, dependencyMaxAgeHours } = plan.policy;
  function freshness(result, provider, field, hours) {
    if (!result) return "unknown";
    try { checkSeal(result); } catch { return "unknown"; }
    if (result.kind !== "security-result" || result.schemaVersion !== 1 || result.provider !== provider ||
        result.planDigest !== plan.integrity || result.state !== "complete" ||
        result.sourceFingerprint !== plan.sourceFingerprint || typeof result[field] !== "string" ||
        !Number.isFinite(elapsedHours(result[field], now))) return "unknown";
    if (provider === "osv" && result.applicability === "not_applicable") return "not_applicable";
    return elapsedHours(result[field], now) > hours ? "expired" : "fresh";
  }
  const code = report.externalAudit?.state === "satisfied" ? "fresh" : freshness(cloudflare, "cloudflare", "completedAt", baselineMaxAgeHours);
  const scan = freshness(osv, "osv", "completedAt", dependencyMaxAgeHours);
  const database = freshness(osv, "osv", "databaseAt", dependencyMaxAgeHours);
  const recheck = ["cloudflare", "osv"].filter(id =>
    [...report.blocked, ...report.review].some(reason => reason.startsWith(id + ":")) ||
    (id === "cloudflare" ? code !== "fresh" : [scan, database].some(value => !["fresh", "not_applicable"].includes(value))));
  return {
    ...(report.externalAudit ? { externalAudit: report.externalAudit.state, followUp: report.externalAudit.followUp, reasons: report.externalAudit.reasons } : {}), code, scan, database, recheck, blocked: report.blocked.length, review: report.review.length,
    stopReasons: reasonCounts(report.blocked), reviewReasons: reasonCounts(report.review),
    cloudflareStatus: report.cloudflareStatus,
    pendingExclusions: report.coverage?.pending ?? null, missingRequired: report.coverage?.missingRequired ?? null,
    scopeRecords: decisions.filter(row => cloudflare?.integrity && row?.kind === "coverage" && row.planDigest === plan.integrity &&
      row.resultDigest === cloudflare?.integrity).length,
  };
}

export function diagnose(plan, previous, currentEvidence = {}, previousEvidence = {}, now = new Date()) {
  checkSeal(previous);
  if (previous.kind !== "security-plan" || previous.schemaVersion !== 1 ||
      digest(previous.policy) !== previous.policyDigest) fail("Invalid previous plan.");
  const source = validateSource(plan, undefined, now, true);
  const changed = (a, b) => digest(a ?? null) !== digest(b ?? null);
  const changes = {
    commit: previous.sourceIdentity?.commit && plan.sourceIdentity?.commit
      ? previous.sourceIdentity.commit !== plan.sourceIdentity.commit : null,
    source: previous.sourceFingerprint !== plan.sourceFingerprint,
    files: fileChanges(previous, source),
    target: previous.target !== plan.target, output: previous.outputRoot !== plan.outputRoot,
    scopes: changed(previous.scopes, plan.scopes), policy: previous.policyDigest !== plan.policyDigest,
    auditBudget: changed(previous.auditBudget, plan.auditBudget), auditRunVersion: changed(previous.auditRunVersion, plan.auditRunVersion),
    auditRole: changed(previous.auditRole, plan.auditRole),
    requiredCoverage: changed(previous.policy.requiredCoverageIds, plan.policy.requiredCoverageIds),
    exclusions: changed(previous.policy.outOfScopeIds, plan.policy.outOfScopeIds),
    configuration: changed([previous.surface, previous.trigger, previous.capabilities], [plan.surface, plan.trigger, plan.capabilities]),
    cloudflareLock: changed(previous.providers.cloudflare.lock, plan.providers.cloudflare.lock),
    osvLock: changed(previous.providers.osv.lock, plan.providers.osv.lock),
    inputs: changed(previous.inputs, plan.inputs), inputContents: changed(previous.inputHashes, plan.inputHashes),
    network: previous.network !== plan.network,
    database: changed(previous.database?.fingerprint, plan.database?.fingerprint),
    acquiredAt: changed(previous.database?.acquiredAt, plan.database?.acquiredAt),
  };
  const prior = evidenceSummary(previous, previousEvidence, now);
  const current = evidenceSummary(plan, currentEvidence, now);
  const code = currentEvidence.cloudflare;
  const priorCode = previousEvidence.cloudflare;
  const linkedCode = code?.provider === "cloudflare" && priorCode?.provider === "cloudflare" &&
    code.reusedFromPlan === previous.integrity &&
    priorCode.planDigest === previous.integrity && code.planDigest === plan.integrity &&
    seal({ ...priorCode, planDigest: plan.integrity, reusedFromPlan: previous.integrity }).integrity === code.integrity &&
    seal(code).integrity === code.integrity && seal(priorCode).integrity === priorCode.integrity;
  const reviewReasons = Object.keys(changes).filter(k => changes[k] === true);
  if (plan.integrity !== previous.integrity && prior.scopeRecords) reviewReasons.push("decisions_bound_to_previous_plan");
  return { diagnosticOnly: true, changes, prior, current, linkedCode, reviewReasons,
    reviewScopeAgain: plan.integrity !== previous.integrity && prior.scopeRecords > 0 &&
      (current.pendingExclusions !== 0 || current.missingRequired !== 0) };
}

// Compare only normalized, sealed records. A rejected import may still describe a completed run.
export function auditStats(records) {
  if (!records.length) fail("Pass one --record per audit.");
  const groups = new Map(), seen = new Set();
  let missingUsage = 0;
  for (const record of records) {
    checkSeal(record);
    const rejected = record.kind === "cloudflare-rejection";
    if (!rejected && !(record.kind === "security-result" && record.provider === "cloudflare")) fail("Expected a Cloudflare record.");
    const id = record.reportDigest ?? record.integrity;
    if (seen.has(id)) fail("Duplicate audit report.");
    seen.add(id);
    const usage = record.usage;
    if (!usage) { missingUsage++; continue; }
    const metric = value => nonnegative(value) ? value : null;
    const size = { profile: ["standard", "deep"].includes(usage.profile) ? usage.profile : null,
      full: typeof record.auditBudget?.full === "boolean" ? record.auditBudget.full : null,
      files: metric(usage.fileCount), units: metric(usage.units),
      maxSeconds: metric(record.auditBudget?.maxSeconds), callLimit: metric(usage.callLimit),
      approvedAdditionalCostYen: metric(record.auditBudget?.estimate?.approvedAdditionalCostYen) };
    const key = JSON.stringify(size);
    if (!groups.has(key)) groups.set(key, { ...size, runs: 0, completed: 0, interrupted: 0, unknown: 0,
      rejected: 0, limits: { time: 0, calls: 0, cost: 0 }, seconds: [], calls: [], retries: [], additionalCostYen: [] });
    const group = groups.get(key);
    group.runs++;
    if (rejected) group.rejected++;
    let limited = false;
    for (const reason of Object.keys(group.limits)) {
      if (usage.stopped === reason || record.reasons?.includes("budget_" + reason)) {
        group.limits[reason]++;
        limited = true;
      }
    }
    if (limited || usage.stopped === "other") group.interrupted++;
    else if (record.execution === "reported_complete") group.completed++;
    else group.unknown++;
    group.seconds.push(Number.isFinite(usage.seconds) && usage.seconds >= 0 ? usage.seconds : null);
    group.calls.push(usage.counts ? metric(usage.agentInvocations) : null);
    group.retries.push(metric(usage.counts?.retries));
    group.additionalCostYen.push(metric(usage.additionalCostYen));
  }
  for (const group of groups.values()) {
    const known = group.runs - group.unknown;
    group.completionRate = known ? group.completed / known : null;
    group.callLimitStopRate = known ? group.limits.calls / known : null;
  }
  return { missingUsage, groups: [...groups.values()] };
}

// Independent documentary evidence. Never convert it to a provider result.
const documented = value => typeof value === "string" && !!value.trim() &&
  !/^(?:unknown|unverified|不明|未確認)$/iu.test(value.trim());
const sha256 = value => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);

function compareExternalFiles(plan, files) {
  const local = new Map(snapshot(plan.target, plan.scopes).entries.map(e => [e.path, e.hash]));
  const remote = new Map();
  for (const entry of files ?? []) {
    const name = relative(entry.path);
    if (remote.has(name) || !sha256(entry.hash)) fail("Invalid or duplicate external manifest entry.");
    remote.set(name, entry);
  }
  const git = spawnSync("git", ["ls-tree", "-rz", "--name-only", "HEAD"], {
    cwd: plan.target, timeout: 5000, maxBuffer: 16777216,
    env: { PATH: process.env.PATH, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" },
  });
  const tracked = plan.sourceIdentity?.commit && git.status === 0
    ? new Set(new TextDecoder("utf-8", { fatal: true }).decode(git.stdout).split("\0").filter(Boolean)) : null;
  const diff = { trackedKnown: !!tracked, missingTracked: [], changedTracked: [], unknown: [],
    expanded: [], reduced: [], generated: [], distributionImpact: [] };
  if (!remote.size) return { ...diff, manifest: "unknown" };
  for (const name of new Set([...(tracked ?? []), ...local.keys(), ...remote.keys()])) {
    const entry = remote.get(name);
    if (tracked?.has(name)) {
      if (!entry) diff.missingTracked.push(name);
      else if (!local.has(name)) diff.unknown.push(name);
      else if (local.get(name) !== entry.hash) diff.changedTracked.push(name);
    }
    if (!entry) diff.reduced.push(name);
    else if (!local.has(name)) {
      diff.expanded.push(name);
      if (!tracked || tracked.has(name) || entry.generated !== true || !documented(entry.basis)) diff.unknown.push(name);
      else diff.generated.push(name);
      if (entry.distributed === true) diff.distributionImpact.push(name);
      else if (entry.distributed !== false || !documented(entry.basis)) diff.unknown.push(name);
    } else if (!tracked?.has(name) && local.get(name) !== entry.hash) diff.unknown.push(name);
  }
  diff.unknown = [...new Set(diff.unknown)];
  return { ...diff, manifest: "compared" };
}

// Read both committed trees, including executable bits. Never use paths from a report as Git arguments.
function committedFiles(target, commit) {
  const options = { cwd: target, timeout: 15000, maxBuffer: 540 * 1024 * 1024,
    env: { PATH: process.env.PATH, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" } };
  const run = (args, input) => {
    const result = spawnSync("git", args, { ...options, input });
    if (result.status !== 0) fail("Unavailable Git history.");
    return result.stdout;
  };
  const tree = new TextDecoder("utf-8", { fatal: true }).decode(run(["ls-tree", "-rz", "-l", commit]));
  const rows = tree.split("\0").filter(Boolean).map(line => {
    const match = /^(100644|100755) blob ([a-f0-9]+) +(\d+)\t(.+)$/u.exec(line);
    if (!match) fail("Unsupported tree entry.");
    return { mode: match[1], oid: match[2], size: Number(match[3]), name: relative(match[4]) };
  });
  if (rows.length > 100000 || rows.some(r => r.size > 64 * 1024 * 1024) ||
      rows.reduce((n, r) => n + r.size, 0) > 512 * 1024 * 1024) fail("Tree exceeds snapshot bounds.");
  const bytes = run(["cat-file", "--batch"], rows.map(r => r.oid + "\n").join(""));
  let offset = 0;
  const files = new Map();
  for (const row of rows) {
    const header = row.oid + " blob " + row.size + "\n";
    if (bytes.toString("ascii", offset, offset + header.length) !== header) fail("Missing blob.");
    offset += header.length;
    files.set(row.name, { mode: row.mode, hash: digest(bytes.subarray(offset, offset + row.size)) });
    offset += row.size;
    if (bytes[offset++] !== 10) fail("Invalid blob.");
  }
  return files;
}

function externalDelta(plan, review, reportDigest, diff, checkModes = false) {
  const stop = (reason, path) => ({ state: "full_review", reason, path });
  const commit = plan.sourceIdentity?.commit;
  if (!commit || typeof review.commit !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(review.commit) ||
      !diff.trackedKnown || diff.manifest !== "compared") return stop("missing_history_or_inventory");
  try {
    if (spawnSync("git", ["merge-base", "--is-ancestor", review.commit, commit], {
      cwd: plan.target, timeout: 5000, env: { PATH: process.env.PATH, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" },
    }).status !== 0) return stop("history");
    const old = committedFiles(plan.target, review.commit);
    const head = commit === review.commit ? old : committedFiles(plan.target, commit);
    const prior = new Map(review.files.map(r => [r.path, r]));
    const current = new Map(snapshot(plan.target, plan.scopes).entries.map(r => [r.path, r]));
    const files = [];
    if (checkModes) {
      for (const [name, entry] of prior) {
        if (current.has(name) && current.get(name).mode !== entry.mode) return stop("mode_changed", name);
      }
    }
    for (const [name, entry] of old) {
      if (entry.hash !== prior.get(name)?.hash || (checkModes &&
          ((entry.mode === "100755") !== !!(prior.get(name).mode & 0o100) || prior.get(name).generated === true)))
        return stop("original_inventory", name);
      if (entry.mode !== head.get(name)?.mode) return stop("deletion_rename_or_mode", name);
    }
    for (const [name, entry] of head) {
      const local = current.get(name);
      if (entry.hash !== local?.hash || (entry.mode === "100755") !== !!(local.mode & 0o100)) return stop("uncommitted", name);
      if (!old.has(name) && prior.has(name)) return stop("tracking_changed", name);
      if (entry.hash !== old.get(name)?.hash) files.push({ path: name, kind: old.has(name) ? "tracked" : "added",
        before: old.get(name)?.hash ?? null, after: entry.hash });
    }
    for (const [name, local] of current) {
      if (head.has(name)) continue;
      const entry = prior.get(name);
      if (!entry) return stop("unknown_origin", name);
      if (entry.hash === local.hash) continue;
      if (entry.generated !== true || !documented(entry.basis)) return stop("unknown_output", name);
      files.push({ path: name, kind: "generated", before: entry.hash, after: local.hash });
    }
    if (diff.distributionImpact.length || diff.unknown.some(name => !current.has(name))) return stop("missing_output");
    if (!files.length) return stop("no_verifiable_change");
    const kinds = new Map(files.map(row => [row.path, row.kind]));
    for (const [reason, kind] of Object.entries({ missingTracked: "added", reduced: "added",
      changedTracked: "tracked", unknown: "generated" })) {
      if (diff[reason].some(name => kinds.get(name) !== kind)) return stop("unaccounted_difference");
    }
    const binding = { commit, sourceFingerprint: plan.sourceFingerprint, reportDigest, files };
    return { state: files.some(r => r.kind === "generated") ? "build_evidence_required" : "supplementable",
      ...binding, deltaDigest: digest([plan.integrity, review.commit, review.files, binding]) };
  } catch { return stop("unsupported_or_unavailable_tree"); }
}

export function reviewExternal(plan, report, review, acceptDigest, now = new Date()) {
  validatePlan(plan, undefined, now);
  return reproduceMaterial(plan, report, review, acceptDigest, now);
}

function reproduceMaterial(plan, report, review, acceptDigest, now) {
  if (!review || typeof review !== "object" || Array.isArray(review) ||
      (review.files != null && !Array.isArray(review.files)) ||
      (review.findings != null && !Array.isArray(review.findings))) fail("Expected a separate local review record.");
  const reportDigest = digest(readFile(report));
  const reviewDigest = digest(review);
  const binding = digest([plan.integrity, reportDigest, reviewDigest]);
  if (acceptDigest !== undefined && acceptDigest !== binding) fail("Review the current external material first.");
  const verified = sha256(review.reportDigest) && reportDigest === review.reportDigest;
  const gaps = [];
  for (const key of ["channel", "ownerConfirmation", "auditor", "independence", "method",
    "toolVersion", "scope", "exclusions", "scopeReview", "findingReview"]) {
    if (!documented(review[key])) gaps.push(key);
  }
  if (!documented(plan.policy.owner) || review.owner !== plan.policy.owner) gaps.push("owner");
  const reported = review.completed === true ? "complete" : review.completed === false ? "incomplete" : "unknown";
  if (reported !== "complete") gaps.push("completion");
  if (!plan.sourceIdentity?.commit || review.commit !== plan.sourceIdentity.commit) gaps.push("commit");
  if (review.fullCoverage !== true || digest(plan.scopes) !== digest(["."])) gaps.push("coverage");
  const completedAt = review.completedAt;
  const day = typeof completedAt === "string" ? completedAt.slice(0, 10) : "";
  if (!documented(completedAt) || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/u.test(completedAt) ||
      !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day ||
      Date.parse(completedAt) > now.getTime() || elapsedHours(completedAt, now) > plan.policy.baselineMaxAgeHours) gaps.push("freshness");
  const differences = compareExternalFiles(plan, review.files);
  if (!differences.trackedKnown || differences.manifest !== "compared") gaps.push("file_identity");
  for (const key of ["missingTracked", "changedTracked", "reduced", "distributionImpact", "unknown"]) {
    if (differences[key].length) gaps.push(key);
  }
  if (gaps.includes("commit") || differences.changedTracked.length || differences.unknown.length ||
      differences.reduced.length || differences.distributionImpact.length) {
    differences.delta = externalDelta(plan, review, reportDigest, differences);
  }
  if (!Array.isArray(review.unverified) || review.unverified.length) gaps.push("unverified");
  if (!Array.isArray(review.findings)) gaps.push("findings");
  const ids = new Set();
  const findings = (review.findings ?? []).map(row => {
    if (!documented(row.id) || ids.has(row.id)) fail("Expected distinct original finding IDs.");
    ids.add(row.id);
    const linked = sha256(row.previousReport) && row.previousReport !== reportDigest && documented(row.previousId) && documented(row.basis);
    const relation = row.relation === "new" && !row.previousId && !row.previousReport ? "new"
      : linked && ["continuing", "improved", "recheck"].includes(row.relation) ? row.relation : "unknown";
    const resolved = row.resolved === true && documented(row.verification) && row.needsValidation !== true && !["unknown", "recheck"].includes(relation);
    if (!resolved) gaps.push("unresolved_finding");
    return { id: row.id, relation, severity: row.severity, needsValidation: row.needsValidation, previousReport: row.previousReport, previousId: row.previousId,
      basis: row.basis, resolved, verification: row.verification, decisionInherited: false };
  });
  const admissible = verified && !["channel", "ownerConfirmation", "owner", "auditor", "independence"].some(k => gaps.includes(k));
  const accepted = admissible && acceptDigest === binding;
  if (!verified) gaps.push("report_digest");
  if (!accepted) gaps.push("material_not_accepted");
  return seal({ kind: "external-material-v1", planDigest: plan.integrity, reportDigest, reviewDigest, binding,
    reviewedAt: now.toISOString(), completedAt, priorRequest: "absent", priorAuthorization: "unverified",
    reported, received: true, integrityCheck: verified ? "matched" : review.reportDigest ? "mismatch" : "unknown",
    material: accepted ? "accepted" : admissible ? "pending" : "held",
    differences, findings, blockers: [...new Set(gaps)], unresolved: findings.filter(row => !row.resolved).length,
    externalTest: "not_granted", release: "not_granted", continueWork: ["independent_local_work", "remediation", "regression"] });
}

export function includeExternal(gate, plan, materials, now = new Date()) {
  for (const item of materials) {
    checkSeal(item);
    if (item.kind !== "external-material-v1" || item.planDigest !== plan.integrity ||
        item.binding !== digest([plan.integrity, item.reportDigest, item.reviewDigest]) ||
        !Array.isArray(item.blockers)) fail("Invalid external material or different plan.");
    const issues = new Set(item.blockers);
    if (item.material !== "accepted" || item.integrityCheck !== "matched") issues.add("material_not_accepted");
    if (item.findings.some(row => row.resolved !== true)) issues.add("unresolved_finding");
    if (elapsedHours(item.completedAt, now) > plan.policy.baselineMaxAgeHours) issues.add("freshness");
    (gate.externalMaterials ??= []).push({ binding: item.binding, material: item.material,
      integrityCheck: item.integrityCheck, unresolvedIds: item.findings.filter(row => !row.resolved).map(row => row.id),
      reasons: [...issues] });
    if (issues.size) {
      gate.blocked.push(...[...issues].map(reason => "external: " + reason));
      gate.actions.push({ owner: "developer", action: "review_external_material", binding: item.binding });
      gate.state = gate.assessment.progress.overall = "BLOCKED";
      if (gate.stages) Object.assign(gate.stages, { release: "BLOCKED", testAuthorization: "blocked",
        isolatedTest: "review_prerequisites" });
    }
  }
  return gate;
}

// Copy observed facts only. Never infer a successful check from file presence.
export function externalIndex(plan, review) {
  validatePlan(plan);
  const a = review.assurance;
  const index = { reportDigest: review.reportDigest, commit: review.commit, completedAt: review.completedAt,
    toolVersion: review.toolVersion, filesDigest: digest(review.files), coverageDigest: digest(a.coverage),
    findingsDigest: digest(a.findingIds) };
  for (const key of ["profile", "phasesCompleted", "staticOnly", "seconds", "agentInvocations",
    "additionalCostYen", "formatPassed", "coveragePassed"]) index[key] = a[key];
  for (const key of ["execution", "ledger", "inventory", "provenance", "formatCheck", "coverageCheck"]) {
    const ref = a[key];
    const bytes = readFile(safePath(plan.outputRoot, ref.path));
    if (!bytes.length || digest(bytes) !== ref.sha256) fail("Missing or changed external evidence: " + key);
    index[key] = ref.sha256;
  }
  return index;
}

// Only the trusted receiver supplies this decision. A receipt alone never qualifies.
// Rebuild it from the original bytes at intake time, then check expiry at gate time.
export function inspectExternal(plan, candidate, runs, materials, now = new Date()) {
  // Keep the actual gate independent of the hypothetical choice of code evidence.
  const gate = includeExternal(evaluate(plan, runs, now, runs.decisions, runs.receipt), plan, materials, now);
  const audit = assessExternalAudit(plan, candidate, now, true, runs.decisions, runs);
  checkScanAction(audit, gate.blocked);
  const other = gate.blocked.filter(reason => reason !== "cloudflare: not_run");
  if (runs.cloudflare !== undefined || runs.receipt !== undefined || runs.externalAudit !== undefined)
    other.push("conflicting_code_evidence");
  const runtimeOnly = audit.runtimeMatched === true && !other.length && !gate.review.length &&
    audit.reasons.every(reason => ["unresolved_finding", "findings", "pending_validation_coverage"].includes(reason));
  return { gate, candidate: audit, runtimeOnly,
    blockers: [...gate.blocked, ...gate.review, ...audit.reasons.map(reason => "candidate: " + reason)], externalTest: "not_granted", release: "not_granted" };
}

// Separate private records bind the unchanged ledger to this exact receipt.
function assessExternalCoverage(plan, item, a, decisions, inspect, proof, current, result, issues) {
  const required = new Set(plan.policy.requiredCoverageIds);
  const outside = new Set(plan.policy.outOfScopeIds);
  const findings = new Map(item.findings.map(f => [f.id, f.resolved]));
  const pending = new Set(), seen = new Set(), linked = new Set();
  const scopes = new Map(), links = new Map();
  for (const record of decisions) {
    const map = record?.kind === "external_coverage" ? scopes : record?.kind === "external_links" ? links : null;
    if (!map) continue;
    if (record.planDigest !== plan.integrity || record.receiptDigest !== item.integrity ||
        !documented(record.coverageId) || map.has(record.coverageId)) {
      issues.add("coverage_record");
      continue;
    }
    map.set(record.coverageId, record);
  }
  if (!Array.isArray(a.coverage) || !a.coverage.length || !Array.isArray(a.gaps) || a.gaps.length)
    issues.add("coverage");
  let checked = 0, followUps = 0, awaiting = 0;
  for (const row of a.coverage ?? []) {
    const id = row.coverage_id;
    if (!documented(id) || seen.has(id)) issues.add("coverage");
    seen.add(id);
    if (row.status === "out_of_scope") {
      const choice = scopes.get(id);
      scopes.delete(id);
      if (!outside.has(id) || required.has(id)) issues.add("coverage");
      else if (!choice) {
        awaiting++;
        issues.add("scope_decision_pending");
      } else if (choice.disposition !== "outside_plan" || choice.boundaryPending !== false ||
          !current(choice) || !documented(choice.followUp)) issues.add("scope_decision_invalid");
      else followUps++;
      continue;
    }
    if (row.status === "candidate") {
      const link = links.get(id);
      links.delete(id);
      const ids = link ? link.findingIds : row.findingIds ?? [row.findingId];
      const exact = values => Array.isArray(values) && values.length === ids.length &&
        new Set(values).size === ids.length && values.every(value => ids.includes(value));
      if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
          ids.some(key => !findings.has(key)) || (link && !proof(link.evidence)) ||
          (Object.hasOwn(row, "findingId") && !ids.includes(row.findingId)) ||
          (Object.hasOwn(row, "findingIds") && !exact(row.findingIds)) ||
          (Object.hasOwn(row, "result_fingerprints") && !exact(row.result_fingerprints))) {
        issues.add("coverage");
        continue;
      }
      for (const key of ids) {
        linked.add(key);
        if (!findings.get(key)) {
          if (inspect) pending.add(key);
          else issues.add("coverage");
        }
      }
    } else if (row.status !== "covered") {
      issues.add("coverage");
      continue;
    }
    checked++;
    required.delete(id);
  }
  if (scopes.size || links.size) issues.add("coverage_record");
  if (!checked) issues.add("coverage");
  if (required.size) issues.add("required_coverage");
  if (linked.size && item.findings.some(f => !f.resolved && !linked.has(f.id))) issues.add("coverage");
  if (pending.size) {
    result.pendingCoverageFindingIds = [...pending];
    issues.add("pending_validation_coverage");
  }
  result.units = seen.size;
  result.pendingScopeDecisions = awaiting;
  result.followUpUnits = followUps;
}

function checkScanAction(audit, blocked) {
  if (["complete", "owner_decision"].includes(audit.followUp) && blocked.some(r => r.startsWith("osv:")))
    audit.followUp = "refresh_osv";
}

// Only issuance, private storage and dependency database may vary. Keep unknown
// fields in the comparison. v0.30 predates the deadline marker for planned runs.
function codeIdentity(plan) {
  const { integrity, id, createdAt, outputRoot, database, deadlineVersion = 1, ...contract } = plan;
  return digest({ ...contract, deadlineVersion });
}

// A trusted receiver must verify the owner's separate confirmation out of band.
// Never infer a location from a missing directory or classify free text by keywords.
function externalRefresh(plan, origin, item, file, current) {
  const record = json(file(origin.refresh));
  const { confirmation, ...approved } = record;
  if (record.kind !== "external-refresh-v1" || !current(record) ||
      record.previousPlan !== origin.plan.integrity || record.planDigest !== plan.integrity ||
      record.receiptDigest !== item.integrity || !sha256(record.originalReceipt) ||
      !Array.isArray(record.rows) || json(file(confirmation.path)).approvedDigest !== digest(approved))
    fail("Invalid refresh approval.");
  privateArchive(plan, record.archiveRoot);
  return record;
}

function reassessRows(refresh, review, decision, proof, result) {
  const rows = review.unverified;
  if (!Array.isArray(rows) || rows.length !== refresh.rows.length) return false;
  const remaining = new Set(rows.keys());
  for (const row of refresh.rows) {
    if (!remaining.delete(row.index) || !documented(rows[row.index]) ||
        row.rowDigest !== digest(rows[row.index]) || !documented(row.reviewer) ||
        !documented(row.basis) || !documented(row.impact) || row.impactKnown !== true ||
        row.noOtherGap !== true || !proof(row.evidence)) return false;
    if (row.status === "runtime_duplicate") {
      if (!result.runtimeMatched || refresh.runtimeDigest !== digest(decision.runtime) || !Array.isArray(row.findingIds) || !row.findingIds.length ||
          new Set(row.findingIds).size !== row.findingIds.length ||
          !row.findingIds.every(id => decision.runtime.items.some(entry => entry.id === id))) return false;
    } else if (row.status === "resolved") {
      if (!documented(row.verification)) return false;
    } else if (row.status === "approved_step") {
      if (!documented(row.procedure) || !proof(row.authorization) || row.completed !== true ||
          !documented(row.verification)) return false;
    } else return false; // independent_gap, unknown or missing
  }
  return !remaining.size;
}

function originalSupplement(plan, origin, decision, review, item, received, file, refresh) {
  const old = origin.plan;
  if (old.integrity === plan.integrity || !old.sourceEntries || !plan.sourceEntries ||
      codeIdentity(old) !== codeIdentity(plan) || old.auditRunVersion !== 1 ||
      !review.assurance?.supplement?.deltaDigest) fail("Different audit context.");
  const root = refresh ? refresh.archiveRoot : old.outputRoot;
  privateArchive(plan, root);
  const priorFile = name => safePath(root, name);
  const prior = json(priorFile(origin.receipt));
  checkSeal(prior);
  if (refresh && prior.integrity !== refresh.originalReceipt) fail("Wrong first receipt.");
  const at = new Date(prior.reviewedAt);
  // Revalidate all source and policy constraints. The old DB is never used for readiness.
  const source = validateSource(old, undefined, at, false);
  if (digest(source.entries) !== digest(old.sourceEntries) || !(at <= received) ||
      prior.material !== "accepted" || prior.reviewDigest !== item.reviewDigest ||
      !readFile(priorFile(decision.review)).equals(readFile(file(decision.review))) ||
      prior.integrity !== reproduceMaterial(old, priorFile(decision.report), review, prior.binding, at).integrity)
    fail("Invalid original receipt.");
  const { deltaDigest, ...before } = prior.differences.delta;
  const { deltaDigest: current, ...after } = item.differences.delta;
  if (!current || !deltaDigest || digest(before) !== digest(after)) fail("Different delta.");
  // Recompute the old plan-bound digest without editing either independent record.
  const proof = ref => {
    const bytes = readFile(priorFile(ref.path));
    return bytes.length > 0 && digest(bytes) === ref.sha256 && bytes.equals(readFile(file(ref.path)));
  };
  const a = review.assurance;
  for (const key of ["execution", "ledger", "inventory", "provenance", "formatCheck", "coverageCheck", "validation"])
    if (!proof(a[key])) fail("Changed audit evidence.");
  for (const finding of review.findings) if (finding.verificationEvidence && !proof(finding.verificationEvidence))
    fail("Changed finding evidence.");
  if (!verifiedSupplement(old, review, prior, proof, at, priorFile)) fail("Invalid independent records.");
  return { codeDigest: digest([codeIdentity(plan), item.reviewDigest, before]), originalReceipt: prior.integrity,
    completedAt: prior.completedAt, verifiedAt: a.supplement.completedAt };
}

function assessExternalAudit(plan, decisionFile, now, inspect, decisions = [], runs = {}) {
  const issues = new Set();
  const result = { state: "BLOCKED", reasons: [] };
  const file = name => safePath(plan.outputRoot, name);
  const proof = ref => {
    try {
      if (!sha256(ref?.sha256)) return false;
      const bytes = readFile(file(ref.path));
      return bytes.length > 0 && digest(bytes) === ref.sha256;
    } catch { return false; }
  };
  try {
    if (plan.auditRole || plan.requestDigest) issues.add("planned_role_conflict");
    const decision = json(file(decisionFile));
    const item = json(file(decision.receipt));
    const review = json(file(decision.review));
    checkSeal(item);
    const received = new Date(item.reviewedAt);
    if (item.material !== "accepted" || item.kind !== "external-material-v1" ||
        item.planDigest !== plan.integrity || !Number.isFinite(received.getTime()) || received > now ||
        item.integrity !== reviewExternal(plan, file(decision.report), review, item.binding, received).integrity) {
      fail("External receipt could not be reproduced.");
    }
    result.binding = item.binding;
    result.reported = item.reported;
    result.unresolved = item.unresolved;
    const deadline = Date.parse(item.completedAt) + plan.policy.baselineMaxAgeHours * 3600000;
    const pending = inspect && Object.keys(decision).every(k => ["report", "receipt", "review", "runtime"].includes(k));
    if (inspect) result.ownerDecision = pending ? "pending" : "submitted";
    const current = row => {
      const approved = Date.parse(row.decidedAt), expires = Date.parse(row.expiresAt);
      return row.owner === plan.policy.owner && documented(row.reason) && proof(row.confirmation) &&
        [row.decidedAt, row.expiresAt].every(t => typeof t === "string" && Number.isFinite(Date.parse(t)) && new Date(t).toISOString() === t) &&
        received.getTime() <= approved && (pending || approved <= Date.parse(decision.decidedAt)) &&
        approved <= now.getTime() && now.getTime() < expires && expires <= deadline;
    };
    if (!pending && (decision.decision !== "accept_code_audit" || decision.receiptDigest !== item.integrity || !current(decision))) {
      issues.add("owner_decision");
    }
    if (!(now.getTime() < deadline)) issues.add("freshness");
    for (const reason of item.blockers) issues.add(reason);
    const a = review.assurance ?? {};
    if (item.reportDigest === digest("") || !documented(review.owner) || review.auditor.trim() === review.owner.trim()) issues.add("provenance");
    const limit = plan.policy.codeAuditMaxSeconds ?? plan.policy.maxSeconds;
    const secondsStatus = a.seconds == null ? "missing" : !Number.isSafeInteger(a.seconds) || a.seconds < 1
      ? "invalid" : a.seconds > limit ? "exceeded" : "within_limit";
    result.duration = { secondsStatus, limit, seconds: Number.isSafeInteger(a.seconds) ? a.seconds : null };
    if (secondsStatus === "missing") result.duration.requirement = "cannot_qualify_without_original_measurement";
    if (secondsStatus !== "within_limit") issues.add("usage");
    if (inspect) {
      result.material = item.material;
      result.integrityCheck = item.integrityCheck;
      result.unresolvedIds = item.findings.filter(row => !row.resolved).map(row => row.id);
      result.missingEvidence = ["execution", "ledger", "inventory", "provenance", "formatCheck", "coverageCheck", "validation"]
        .filter(key => !proof(a[key]));
      if (result.missingEvidence.length) issues.add("missing_evidence");
      result.delta = item.differences.delta;
      if (Array.isArray(review.unverified)) result.unverifiedRows = review.unverified.map((value, index) =>
        ({ index, rowDigest: digest(value) }));
    }
    if (proof(a.validation)) {
      try {
        const record = json(file(a.validation.path));
        // Receiver's normalized index binds separate source records without modifying them.
        if (record.formatPassed !== true || record.coveragePassed !== true ||
            digest(record) !== digest(externalIndex(plan, review)) ||
            a.formatCheck.sha256 === a.coverageCheck.sha256) issues.add("validation_binding");
        if (!proof(a.ledger) || digest(json(file(a.ledger.path))) !== record.coverageDigest ||
            !proof(a.inventory) || digest(json(file(a.inventory.path))) !== record.filesDigest) issues.add("inventory_or_ledger");
      } catch { issues.add("invalid_or_unavailable_evidence"); }
    }
    if (a.independent !== true || a.authentic !== true || !proof(a.provenance)) issues.add("provenance");
    if (!["standard", "deep"].includes(a.profile) || a.phasesCompleted !== 6 ||
        a.staticOnly !== true || a.validatorsPassed !== 2 || !proof(a.validation) ||
        !proof(a.execution) || a.execution.sha256 === a.validation.sha256) issues.add("execution");
    if (!Number.isSafeInteger(a.agentInvocations) || a.agentInvocations < 1 ||
        a.agentInvocations > plan.policy.maxAgentInvocations ||
        !nonnegative(a.additionalCostYen) || a.additionalCostYen > plan.policy.maxAdditionalCostYen) issues.add("usage");
    assessExternalCoverage(plan, item, a, decisions, inspect, proof, current, result, issues);
    if (!Array.isArray(a.findingIds) || digest([...a.findingIds].sort()) !== digest(item.findings.map(f => f.id).sort()) ||
        !Array.isArray(review.findings) || review.findings.some(row => row.needsValidation !== false ||
          !["fixed", "dismissed"].includes(row.disposition) || !proof(row.verificationEvidence))) issues.add("findings");
    if (inspect && (item.unresolved || decision.runtime !== undefined)) {
      const runtime = decision.runtime;
      const waiting = new Set(result.unresolvedIds);
      // Every unresolved item needs an explicit, receipt-bound runtime justification.
      result.runtimeMatched = waiting.size > 0 && runtime?.receiptDigest === item.integrity &&
        Array.isArray(runtime.items) && runtime.items.length === waiting.size &&
        runtime.items.every(row => waiting.delete(row.id) && row.isolatedRequired === true &&
          row.impactKnown === true && documented(row.impact) && documented(row.basis) && proof(row.evidence)) &&
        review.findings.every((row, i) => item.findings[i].resolved
          ? row.needsValidation === false && ["fixed", "dismissed"].includes(row.disposition) && proof(row.verificationEvidence)
          : row.needsValidation === true && row.resolved === false && !row.disposition &&
            ["new", "continuing", "improved"].includes(item.findings[i].relation)) &&
        Array.isArray(a.findingIds) && digest([...a.findingIds].sort()) === digest(item.findings.map(f => f.id).sort());
      if (!result.runtimeMatched) issues.add("runtime_mapping");
    }
    if (item.differences.delta) {
      let valid = false;
      if (runs.origin) {
        try {
          const refresh = runs.origin.refresh === undefined ? null : externalRefresh(plan, runs.origin, item, file, current);
          const original = originalSupplement(plan, runs.origin, decision, review, item, received, file, refresh);
          if (refresh) {
            original.refreshDigest = digest(refresh);
            result.rowsVerified = reassessRows(refresh, review, decision, proof, result);
            if (result.rowsVerified) issues.delete("unverified");
            else issues.add("refresh_rows");
          }
          result.reconciliation = seal({ ...original, planDigest: plan.integrity, receiptDigest: item.integrity,
            osvDigest: runs.osv?.integrity ?? null, decisionsDigest: digest([decision, decisions]) });
          valid = true;
        } catch { issues.add("original_evidence_mismatch"); }
      } else valid = verifiedSupplement(plan, review, item, proof, received, file);
      if (valid) {
        // The reproduced list accounts for every path in these categories.
        for (const reason of ["commit", "changedTracked", "missingTracked", "reduced", "unknown"]) issues.delete(reason);
        result.supplement = true;
      } else issues.add(item.differences.delta.files ? "supplement_required" : "full_review_required");
    } else if (a.supplement !== undefined || runs.origin) issues.add("unexpected_supplement");
  } catch { issues.add("invalid_or_unavailable_evidence"); }
  result.reasons = [...issues];
  const scan = runs.osv;
  if (issues.has("freshness") || issues.has("full_review_required") || issues.has("invalid_or_unavailable_evidence"))
    result.followUp = "full_review";
  else if (issues.has("supplement_required")) result.followUp = "delta_review";
  else if ([...issues].some(r => r !== "owner_decision" && !r.startsWith("scope_decision_") &&
      !["unresolved_finding", "findings", "pending_validation_coverage"].includes(r))) result.followUp = "review_evidence";
  else if (Array.isArray(scan?.findings) && scan.findings.some(row => row?.verdict !== "rejected")) result.followUp = "review_dependency_impact_on_code";
  else if (result.ownerDecision === "pending" || [...issues].some(r => r === "owner_decision" || r.startsWith("scope_decision_")))
    result.followUp = "owner_decision";
  else result.followUp = issues.size ? "review_evidence" : "complete";
  if (inspect) {
    result.state = "diagnostic";
    result.actions = result.reasons.map(reason => {
      if (reason === "usage") return { owner: "auditor", action: "locate_original_duration_calls_and_cost", reason };
      if (reason.startsWith("scope_decision_")) return { owner: "owner", action: "review_static_scope_and_follow_up", reason };
      if (reason === "owner_decision") return { owner: "owner", action: "check_current_confirmation_and_expiry", reason };
      return { owner: "receiver", action: "check_original_and_review", reason };
    });
  } else if (!issues.size) result.state = "satisfied";
  return result;
}

function verifiedSupplement(plan, review, item, proof, received, file) {
  const delta = review.assurance?.supplement;
  const expected = item.differences.delta;
  if (!expected?.files || !delta || delta.sourceFingerprint !== expected.sourceFingerprint ||
      delta.commit !== expected.commit || delta.reportDigest !== item.reportDigest ||
      delta.independent !== true || !documented(delta.reviewer) || !documented(delta.impact) ||
      delta.reviewer.trim() === review.owner.trim() || !proof(delta.verification) || !proof(delta.regression) ||
      delta.verification.sha256 === delta.regression.sha256 || delta.noGaps !== true ||
      typeof delta.completedAt !== "string" || new Date(delta.completedAt).toISOString() !== delta.completedAt ||
      !(Date.parse(review.completedAt) <= Date.parse(delta.completedAt) && Date.parse(delta.completedAt) <= received.getTime())) return false;
  if (!Object.hasOwn(delta, "deltaDigest")) {
    // Preserve the original tracked-only evidence format.
    const pending = new Map(expected.files.map(row => [row.path, row]));
    return expected.files.every(row => row.kind === "tracked") && Array.isArray(delta.files) && delta.files.every(row => {
      const match = pending.get(row.path);
      return pending.delete(row.path) && row.before === match.before && row.after === match.after && row.covered === true;
    }) && !pending.size;
  }
  if (delta.deltaDigest !== expected.deltaDigest || digest(delta.files) !== digest(expected.files)) return false;
  const verification = json(file(delta.verification.path)), regression = json(file(delta.regression.path));
  if (verification.reviewer !== delta.reviewer || verification.completedAt !== delta.completedAt ||
      verification.impact !== delta.impact || verification.independent !== true ||
      !Array.isArray(verification.gaps) || verification.gaps.length) return false;
  const hashes = new Map(snapshot(plan.target, plan.scopes).entries.map(r => [r.path, r.hash]));
  const affected = verification.affected;
  if (!Array.isArray(affected) || !affected.length || new Set(affected).size !== affected.length ||
      affected.some(name => !hashes.has(name)) || digest(affected) !== digest(regression.affected)) return false;
  for (const record of [verification, regression]) {
    if (record.deltaDigest !== expected.deltaDigest || record.passed !== true || !documented(record.results)) return false;
  }
  const outputs = new Map(expected.files.filter(r => r.kind === "generated").map(r => [r.path, r.after]));
  if (!Array.isArray(verification.outputs ?? [])) return false;
  for (const row of verification.outputs ?? []) {
    if (!outputs.has(row.path) || outputs.get(row.path) !== row.hash || !outputs.delete(row.path) ||
        !proof(row.evidence) || !documented(row.conditions) || !documented(row.basis) || typeof row.distributed !== "boolean" ||
        !Array.isArray(row.inputs) || !row.inputs.length ||
        !row.inputs.every(input => input.path !== row.path && sha256(input.hash) && hashes.get(input.path) === input.hash) ||
        (row.distributed && (!documented(row.destination) || !affected.includes(row.path)))) return false;
  }
  return !outputs.size;
}

// No filesystem access to historical absolute paths in the relocation route.
// The operator supplies the current root and an independently reconciled tip.
export function privateArchive(plan, root) {
  if (!path.isAbsolute(root) || path.resolve(root) !== root || fs.realpathSync(root) !== root ||
      !fs.lstatSync(root).isDirectory() || inside(plan.target, root) || inside(root, plan.target) ||
      (process.platform !== "win32" && (fs.statSync(root).mode & 0o077))) fail("unsafe_archive");
}

function relocationChain(plan, base, file, old, result, now, move) {
  const prefix = "static-move-" + result.integrity + "-";
  const entries = fs.readdirSync(plan.outputRoot).filter(n => n.startsWith(prefix));
  if (!entries.length && !move && base.relocation === undefined) return;
  privateArchive(plan, plan.outputRoot);
  const history = base.history ?? [];
  if (!Array.isArray(history) || history.length > 1000 || entries.length > 1000) fail("invalid_archive_chain");
  const records = [];
  let previous = "none", after = Date.parse(result.completedAt), rounds = 0;
  const identity = { originalRoot: old.outputRoot, planDigest: old.integrity, resultDigest: result.integrity,
    runDigest: base.runDigest, reportDigest: result.reportDigest, owner: plan.policy.owner };
  for (let i = 1; i <= entries.length; i++) {
    const record = json(file(prefix + i + ".json"));
    checkSeal(record);
    if (record.kind !== "static-move-v1" || !documented(record.reason) || record.confirmation !== "authorized-single-ledger" ||
        record.previous !== previous || record.status !== "verified" ||
        Object.keys(identity).some(k => identity[k] !== record[k]) ||
        !(after <= Date.parse(record.verifiedAt) && Date.parse(record.verifiedAt) <= now.getTime()) ||
        !Number.isInteger(record.rounds) || record.rounds < rounds || record.rounds > history.length ||
        record.head !== (record.rounds ? history[record.rounds - 1].runDigest : result.integrity) ||
        record.historyDigest !== digest(history.slice(0, record.rounds))) fail("invalid_archive_chain");
    records.push(record);
    previous = record.integrity;
    after = Date.parse(record.verifiedAt);
    rounds = record.rounds;
  }
  if ((records.length ? base.relocation !== previous : base.relocation !== undefined) || (!move && !records.length)) fail("confirm_latest_relocation");
  const last = records.at(-1);
  if (move) {
    if (move.confirm !== "authorized-single-ledger" || !documented(move.reason) || !documented(move.owner) ||
        move.owner !== identity.owner || move["result-digest"] !== result.integrity || move["run-digest"] !== base.runDigest ||
        move["previous-move"] !== previous || move["history-head"] !== (history.at(-1)?.runDigest ?? result.integrity) ||
        !documented(move.request) || entries.length >= 1000) fail("confirm_archive_authority_and_head");
  } else if (last.outputRoot !== plan.outputRoot) fail("confirm_latest_relocation");
  const root = move ? move["archive-root"] : last.archiveRoot;
  privateArchive(plan, root);
  const request = move ? move.request : last.request;
  const issued = json(file(request));
  checkSeal(issued);
  if (issued.integrity !== requestFor(old).integrity) fail("wrong_original_request");
  const copies = [base.plan, base.result, request].map(n => digest(readFile(file(n))));
  for (const record of records) if (digest(record.copies) !== digest(copies)) fail("changed_original_copies");
  const pending = move && { kind: "static-move-v1", ...identity, previous, archiveRoot: root, outputRoot: plan.outputRoot,
    request, copies, reason: move.reason, confirmation: move.confirm, verifiedAt: now.toISOString(),
    rounds: history.length, head: move["history-head"], historyDigest: digest(history), status: "verified" };
  return { root, records, pending, name: prefix + (entries.length + 1) + ".json", tip: previous };
}

export function relocateStatic(plan, args, decisions = []) {
  requireApproval(plan, args["approve-plan"]);
  const check = assessStatic(plan, args["static-base"], undefined, decisions, new Date(), true, undefined, args);
  if (!check.pendingMove || check.reasons.join() !== "supplement_required")
    fail("Relocation blocked: " + check.reasons.join(", "));
  const { name, record } = check.pendingMove;
  writeExclusive(plan.outputRoot, name, record);
  return { status: "verified", name, relocation: record.integrity, head: record.head, rounds: record.rounds,
    cumulative: check.resources.cumulative, expiresAt: check.resources.expiresAt };
}

// Historical plans must never authorize execution. Reconstruct their request only
// to check the retained, already imported parent run against its original binding.
function staticBaseline(plan, base, file, decisions, now, move) {
  const old = json(file(base.plan)), result = json(file(base.result));
  checkSeal(old);
  checkSeal(result);
  const budget = old.auditBudget;
  if (!Array.isArray(old.sourceEntries)) fail("restore_original_inventory");
  if (securityBoundary(old.policy) !== securityBoundary(plan.policy) ||
      digest(old.providers.osv.lock) !== digest(plan.providers.osv.lock) ||
      digest(old.providers.cloudflare.lock) !== digest(plan.providers.cloudflare.lock)) fail("incompatible_policy_or_tools");
  if ([old, plan].some(p => p.auditRole !== "receive-static" || p.requestDigest !== undefined ||
      p.auditRunVersion !== 1 || p.kind !== "security-plan" || p.schemaVersion !== 1 ||
      p.scopes.length !== 1 || p.scopes[0] !== "." || !p.auditBudget.estimate) ||
      digest(old.policy) !== old.policyDigest ||
      !Array.isArray(old.sourceEntries) || digest(old.sourceEntries) !== old.sourceFingerprint ||
      digest(old.sourceEntries.map(e => e.path)) !== old.sourceIdentity.files ||
      digest(old.sourceEntries.map(e => [e.path, e.hash])) !== old.sourceIdentity.contents ||
      !path.isAbsolute(old.outputRoot) || path.resolve(old.outputRoot) !== old.outputRoot ||
      digest(budget) !== digest(auditBudget(old.policy, old.scopes, old.sourceEntries.length, budget.estimate)) ||
      result.kind !== "security-result" || result.schemaVersion !== 1 || result.provider !== "cloudflare" ||
      result.planDigest !== old.integrity || result.sourceFingerprint !== old.sourceFingerprint ||
      result.crossEnvironment?.commit !== old.sourceIdentity.commit || result.state !== "complete" ||
      result.execution !== "reported_complete" || result.validators.findings !== "passed" ||
      result.validators.coverage !== "passed" || result.coverageGaps.length ||
      digest(result.auditBudget) !== digest(budget) || result.runDigest !== base.runDigest ||
      digest(result.evidence.map(e => e.digest)) !== result.reportDigest) fail("Invalid static baseline.");
  const relocation = relocationChain(plan, base, file, old, result, now, move);
  const archive = relocation?.root ?? old.outputRoot;
  if (!relocation && (inside(plan.target, archive) || fs.realpathSync(archive) !== archive)) fail("invalid_original");
  const original = path.dirname(result.evidence[0].path);
  const subdir = path.relative(old.outputRoot, original).split(path.sep).join("/");
  const root = subdir ? safePath(archive, subdir) : archive;
  const names = ["run-metadata.json", ...contentNames, "audit-ticket.json", "audit-run.json", "source-identity.json"];
  if (result.evidence.length !== names.length || original !== path.join(old.outputRoot, subdir)) fail("Incomplete original.");
  const bytes = new Map();
  const read = name => JSON.parse(bytes.get(name));
  for (const [index, name] of names.entries()) {
    const entry = result.evidence[index];
    try {
      if (entry.path !== path.join(original, name)) fail("changed");
      const data = readFile(safePath(root, name));
      if (digest(data) !== entry.digest) fail("changed");
      bytes.set(name, data);
    } catch { fail("restore_original:" + name); }
  }
  const metadata = read("run-metadata.json"), run = read("audit-run.json"), ticket = read("audit-ticket.json");
  const reasons = [];
  const execution = read("source-identity.json");
  const seconds = verifyAuditRun(old, metadata, requestFor(old), execution, ticket,
    run, base.runDigest, root, reasons);
  if (reasons.includes("retry_not_authorized")) fail("retry_not_authorized");
  const findings = read("findings.json").map(row => ({ id: row.fingerprint, verdict: row.verdict,
    severity: row.verdict === "confirmed" ? row.severity.overall_severity : null }));
  if (execution.independentAgents !== true || execution.skillRecognized !== true ||
      metadata.execution_policy !== "sandboxed-source-and-local-only" ||
      !Number.isSafeInteger(metadata.budget) || metadata.budget < 1 || metadata.budget > budget.maxAgentInvocations ||
      reasons.length || metadata.run_status !== "complete" || metadata.completed_at !== result.completedAt ||
      digest(findings) !== digest(result.findings) || new Set(findings.map(f => f.id)).size !== findings.length ||
      findings.some(f => !documented(f.id)) || seconds !== result.usage.seconds ||
      metadata.agent_invocations !== result.usage.agentInvocations || metadata.additional_cost_yen !== result.usage.additionalCostYen)
    fail("Invalid retained run.");
  if (seconds > budget.maxSeconds || metadata.agent_invocations > metadata.budget ||
      metadata.additional_cost_yen > budget.estimate.approvedAdditionalCostYen) fail("original_budget_exceeded");
  const pending = [];
  assessCoverage(old, result, decisions, now, reasons, pending, archive);
  return { old, result, relocation, reasons: [...reasons, ...pending], callLimit: metadata.budget };
}

export function inspectStatic(plan, base, supplement, decisions = [], now = new Date(), requested, active) {
  validatePlan(plan, undefined, now);
  return assessStatic(plan, base, supplement, decisions, now, true, requested, undefined, active);
}

function staticBinding(old, result, plan, tip) {
  const binding = digest([old.integrity, result.integrity, plan.integrity]);
  return tip ? digest([binding, tip]) : binding;
}

function assessStatic(plan, baseName, supplement, decisions, now, inspect, requested, move, active) {
  const out = { state: "BLOCKED", reasons: [] };
  const stop = reason => { out.reasons.push(reason); return out; };
  const file = name => safePath(plan.outputRoot, name);
  const proof = ref => {
    const bytes = readFile(file(ref.path));
    return bytes.length > 0 && digest(bytes) === ref.sha256;
  };
  let failure = "invalid_original";
  try {
    if (fs.realpathSync(plan.outputRoot) !== plan.outputRoot || inside(plan.target, plan.outputRoot) ||
        (process.platform !== "win32" && (fs.statSync(plan.outputRoot).mode & 0o077))) return stop("unsafe_output_root");
    const base = json(file(baseName));
    const { old, result, relocation, reasons, callLimit } = staticBaseline(plan, base, file, decisions, now, move);
    out.reported = "complete";
    out.binding = staticBinding(old, result, plan, relocation?.tip);
    if (relocation) out.relocation = relocation.tip;
    out.reasons.push(...reasons);
    const expires = Date.parse(result.completedAt) + old.policy.baselineMaxAgeHours * 3600000;
    if (now.getTime() >= expires || Date.parse(result.completedAt) > Date.parse(plan.createdAt)) return stop("stale_baseline");
    const review = { commit: old.sourceIdentity.commit, files: old.sourceEntries, owner: plan.policy.owner, completedAt: result.completedAt };
    const expected = followUpTree(plan, old, { ...base, reportDigest: result.reportDigest }, proof);
    const runtime = Object.hasOwn(base, "runtime");
    let scope;
    if (runtime) {
      out.remaining = result.findings.filter(f => f.verdict !== "rejected").map(f => f.id);
      out.missingConditions = [];
      out.action = "verify_all_runtime_conditions_and_obtain_independent_review";
      if (expected.reason !== "no_verifiable_change" || old.sourceIdentity.commit !== plan.sourceIdentity.commit ||
          old.sourceFingerprint !== plan.sourceFingerprint || !deploymentInventory(plan, old.sourceEntries).eligible)
        return stop(expected.reason === "no_verifiable_change" ? "runtime_inventory_mismatch" : expected.reason ?? "use_change_review");
      failure = "invalid_runtime_scope";
      if (!proof(base.runtime)) return stop(failure);
      scope = json(file(base.runtime.path));
      if (!runtimeScope(plan, old, result, scope)) return stop(failure);
      Object.assign(expected, { state: "runtime", files: [], commit: old.sourceIdentity.commit,
        reportDigest: result.reportDigest, sourceFingerprint: old.sourceFingerprint,
        deltaDigest: digest(["runtime-v1", base.runtime.sha256, result.runDigest]) });
      delete expected.reason;
      out.runtime = true;
      out.unresolved = out.remaining.length;
      out.testReadyForReview = scope.findings.every(f => f.conditions.every(c =>
        ["real-data", "release"].includes(c.requiredAt) && ["planning", "test"].includes(c.availableAt)));
      if (base.testPermission && proof(base.testPermission)) {
        const permit = json(file(base.testPermission.path));
        out.testPermission = permit.owner === plan.policy.owner && permit.planDigest === plan.integrity &&
          permit.scopeDigest === base.runtime.sha256 && permit.isolated === true && permit.ownerOnly === true &&
          permit.syntheticOnly === true && documented(permit.rollback) && documented(permit.reference) &&
          Date.parse(plan.createdAt) <= Date.parse(permit.approvedAt) && Date.parse(permit.approvedAt) <= now.getTime() &&
          now.getTime() < Date.parse(permit.expiresAt) && Date.parse(permit.expiresAt) <= expires;
      }
    }
    if (inspect) {
      out.delta = expected;
      if (!expected.files) out.action = expected.state === "recover" ? "restore_history_or_clean_candidate_and_reinspect" : "obtain_full_audit";
    }
    if (!expected.files) return stop(expected.state === "recover" ? "recover_evidence" : "full_review_required");
    expected.deltaDigest = digest([out.binding, expected.deltaDigest]);
    failure = "invalid_follow_up_history";
    const { ledger, consume, reservation } = followUpLedger(plan, base, file, result, old, callLimit, expires, expected, now, requested, relocation);
    if (relocation) {
      const next = reservation();
      if (active && (next?.runId !== active.runId || next.directory !== active.directory)) fail("lost_reservation");
      if (!active && !supplement && next) fail("unaccounted_successor");
      if (move) {
        if (ledger.after > now.getTime()) fail("future_history");
        out.pendingMove = { name: relocation.name, record: seal({ ...relocation.pending,
          cumulative: { ...ledger.cumulative }, expiresAt: ledger.expiresAt }) };
      }
    }
    if (runtime && ledger.findingIds.length) out.reasons.push("additional_findings_require_review");
    if (inspect) {
      out.resources = ledger;
      out.resources.crossCheckout = old.target !== plan.target;
      out.resources.changedFiles = expected.files.length;
      out.resources.reviewScale = expected.files.length * 2 >= old.sourceEntries.length ? "reassess_full_scope" : "review_impact";
      if (out.reasons.length) Object.assign(ledger, { canStart: false, action: "resolve_coverage" });
      if (out.resources.reviewScale === "reassess_full_scope" && !documented(ledger.authorization?.scopeRationale))
        Object.assign(ledger, { canStart: false, action: "justify_bounded_impact_or_full_audit" });
    }
    const ids = [...new Set([...result.findings.filter(f => f.verdict !== "rejected").map(f => f.id), ...ledger.findingIds])];
    out.unresolved = ids.length;
    if (inspect) out.findingIds = ids;
    if (!supplement) return stop("supplement_required");
    failure = "invalid_supplement";
    const decision = json(file(supplement)), delta = decision.supplement;
    review.assurance = { supplement: delta };
    if (delta.deltaDigest !== expected.deltaDigest || Date.parse(delta.completedAt) < Date.parse(plan.createdAt) ||
        !verifiedSupplement(plan, review, { differences: { delta: expected }, reportDigest: result.reportDigest }, proof, now, file))
      return stop(failure);
    const check = json(file(delta.verification.path));
    const people = [check.developer, check.receiver, plan.policy.owner];
    if (!people.every(documented) || people.some(id => id.trim().toLowerCase() === delta.reviewer.trim().toLowerCase()) ||
        !proof(check.independence) || [delta.verification.sha256, delta.regression.sha256].includes(check.independence.sha256))
      return stop("independence");
    const sessions = json(file(check.independence.path));
    if (sessions.deltaDigest !== expected.deltaDigest || sessions.reviewer !== delta.reviewer ||
        sessions.developer !== check.developer || sessions.receiver !== check.receiver ||
        !documented(sessions.basis)) return stop("independence");
    const changed = new Set(expected.files.map(f => f.path));
    const affected = new Set(check.affected);
    if (affected.size <= changed.size || expected.files.some(f => !affected.has(f.path))) return stop("impact");
    const remaining = new Set(ids);
    if (runtime && ledger.findingIds.length) return out;
    if (!Array.isArray(check.resolutions) || !Array.isArray(check.newFindings)) return stop("finding_inventory");
    failure = "budget_or_measurement";
    const { record, actual } = consume(delta.run, true);
    if ((expected.files.length * 2 >= old.sourceEntries.length && !documented(record.authorization.scopeRationale)) ||
        record.reviewer !== delta.reviewer || record.verification !== delta.verification.sha256 ||
        record.regression !== delta.regression.sha256 || Date.parse(delta.completedAt) < Date.parse(record.startedAt) ||
        Date.parse(delta.completedAt) > Date.parse(record.completedAt) ||
        digest(record.findingIds) !== digest(check.newFindings.map(row => row.id)) ||
        (check.usage !== undefined && digest(check.usage) !== digest(actual))) return stop(failure);
    out.usage = ledger.cumulative;
    if (inspect) Object.assign(ledger, { canStart: false, action: "review_measured_result", actual, budget: record.budget,
      totalMs: record.elapsedMs, waitMs: record.resources.waitMs, tokens: record.resources.tokens ?? null,
      authorization: record.authorization, available: allowance(plan, ledger.original, ledger.cumulative) });
    if (runtime) {
      failure = "invalid_runtime_observation";
      if (!proof(base.runtime)) return stop("invalid_runtime_scope");
      const issue = runtimePending(scope, check, proof, file, result, now, out);
      if (issue) return stop(issue);
      remaining.clear();
      delete out.action;
    } else for (const row of check.resolutions) {
      if (!remaining.delete(row.id) || row.resolved !== true || !documented(row.results) ||
          !changed.has(row.path)) return stop("unresolved_finding");
    }
    const seen = new Set([...ids, ...result.findings.map(f => f.id)]);
    for (const row of check.newFindings) {
      if (!documented(row.id) || seen.has(row.id) || !documented(row.severity) ||
          !affected.has(row.path) || row.resolved !== true || !documented(row.results) ||
          !proof(row.evidence)) return stop("unresolved_finding");
      seen.add(row.id);
    }
    out.unresolved = remaining.size;
    if (out.unresolved) return stop("unresolved_finding");
    if (out.reasons.length) return out;
    failure = "owner_decision";
    const approvalDigest = digest([out.binding, delta, decisions]);
    if (inspect) out.approvalDigest = approvalDigest;
    const approval = decision.approval;
    if (!approval || approval.digest !== approvalDigest || approval.owner !== plan.policy.owner || approval.accept !== true ||
        !documented(approval.reason) || !proof(approval.confirmation) ||
        [delta.verification.sha256, delta.regression.sha256, check.independence.sha256].includes(approval.confirmation.sha256) ||
        !(Date.parse(record.completedAt) <= Date.parse(approval.decidedAt) && Date.parse(approval.decidedAt) <= now.getTime() &&
          now.getTime() < Date.parse(approval.expiresAt) && Date.parse(approval.expiresAt) <= expires)) return stop(failure);
    const { confirmation, ...statement } = approval;
    if (digest(json(file(confirmation.path))) !== digest(statement)) return stop(failure);
    out.state = "satisfied";
    return out;
  } catch (error) {
    if (inspect && error.message?.startsWith("restore_original:")) out.missingOrChanged = error.message.slice(17);
    if (["restore_original_inventory", "incompatible_policy_or_tools", "original_budget_exceeded"].includes(error.message))
      return stop(error.message);
    if (error.message === "retry_not_authorized") return stop(error.message);
    if (inspect && failure === "invalid_original") out.action = "restore_original_or_verify_with_relocate_static";
    if (["unsafe_archive", "invalid_archive_chain", "confirm_latest_relocation", "confirm_archive_authority_and_head",
      "wrong_original_request", "changed_original_copies"].includes(error.message)) return stop(error.message);
    return stop(failure);
  }
}

// Execution limits can change prospectively. Never reinterpret the original ticket.
function securityBoundary({ auditResources, codeAuditMaxSeconds, maxSeconds, maxAgentInvocations, maxAdditionalCostYen, ...rest }) {
  return digest(rest);
}

// A clean index alone says nothing about files omitted from a deployment copy.
export function deploymentInventory(plan, entries) {
  const report = { eligible: false, missing: [], changed: [], modeChanged: [], candidateOnly: [],
    action: "prepare_full_clean_checkout_and_commit_all_distribution_inputs_before_audit" };
  const commit = plan.sourceIdentity.commit;
  if (!entries) return { ...report, reason: "restore_original_inventory" };
  if (!commit) return { ...report, reason: "missing_commit" };
  try {
    const tree = committedFiles(plan.target, commit);
    const local = new Map(entries.map(row => [row.path, row]));
    for (const [name, entry] of tree) {
      const item = local.get(name);
      if (!item) report.missing.push(name);
      else {
        if (entry.hash !== item.hash) report.changed.push(name);
        if ((entry.mode === "100755") !== !!(item.mode & 0o100)) report.modeChanged.push(name);
      }
    }
    report.candidateOnly = entries.filter(row => !tree.has(row.path)).map(row => row.path);
    report.generated = report.candidateOnly.filter(name => plan.policy.diagnosticPaths?.[name] === "generated");
    const index = spawnSync("git", ["diff-index", "--cached", "--quiet", commit, "--"], {
      cwd: plan.target, timeout: 10000, env: { PATH: process.env.PATH, GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1" } });
    if (index.status !== 0) return { ...report, reason: "resolve_index_changes" };
    if (report.missing.length || report.changed.length || report.modeChanged.length || report.candidateOnly.length)
      return { ...report, reason: "inventory_mismatch_or_unknown_output" };
    return { ...report, eligible: true, action: "confirm_complete_distribution_and_permissions" };
  } catch { return { ...report, reason: "restore_history" }; }
}

function runtimeScope(plan, old, result, scope) {
  const ids = new Set(result.findings.filter(f => f.verdict !== "rejected").map(f => f.id));
  if (digest(plan.inputs) !== digest(old.inputs) || digest(plan.inputHashes) !== digest(old.inputHashes) ||
      !ids.size || result.findings.some(f => !["needs_validation", "rejected"].includes(f.verdict)) ||
      !documented(scope.environment) || !documented(scope.version) || !documented(scope.distribution) ||
      scope.owner !== plan.policy.owner || scope.resultDigest !== result.integrity ||
      scope.sourceFingerprint !== old.sourceFingerprint || !Array.isArray(scope.findings)) return false;
  const paths = new Set(old.sourceEntries.map(e => e.path));
  return scope.findings.every(f => ids.delete(f.id) && f.runtimeOnly === true && documented(f.basis) &&
    paths.has(f.path) && Array.isArray(f.conditions) && f.conditions.length &&
    new Set(f.conditions.map(c => c.key)).size === f.conditions.length &&
    f.conditions.every(c => {
      const stages = ["planning", "test", "real-data", "release"];
      const first = stages.indexOf(c.availableAt);
      return documented(c.key) && documented(c.expected) && first >= 0 && first <= stages.indexOf(c.requiredAt);
    })) && !ids.size;
}

function runtimePending(scope, check, proof, file, result, now, out) {
  const pending = new Map(scope.findings.map(f => [f.id, f]));
  const seen = new Set();
  const used = new Set();
  const roles = [scope.owner, check.reviewer, check.developer, check.receiver].map(x => x.trim().toLowerCase());
  out.remaining = [...pending.keys()];
  if (check.completeDistribution !== true || check.runtimeOnly !== true || check.newFindings.length ||
      roles[0] === roles[2] || roles[0] === roles[3]) return "runtime_scope_unverified";
  for (const row of check.resolutions) {
    const item = pending.get(row.id);
    if (seen.has(row.id) || !item || item.path !== row.path || !check.affected.includes(row.path) || !documented(row.results) ||
        !Array.isArray(row.observations)) return "invalid_runtime_resolution";
    seen.add(row.id);
    const conditions = new Map(item.conditions.map(c => [c.key, c.expected]));
    for (const ref of row.observations) {
      if (!proof(ref) || used.has(ref.sha256)) return "duplicate_or_changed_observation";
      used.add(ref.sha256);
      const obs = json(file(ref.path));
      if (obs.id !== row.id || !conditions.has(obs.key) || obs.expected !== conditions.get(obs.key) ||
          obs.observed !== obs.expected || obs.kind !== "direct" || !documented(obs.method) ||
          !documented(obs.collector) || roles.slice(0, 2).includes(obs.collector.trim().toLowerCase()) ||
          obs.environment !== scope.environment || obs.version !== scope.version ||
          obs.sourceFingerprint !== scope.sourceFingerprint ||
          !(Date.parse(result.completedAt) <= Date.parse(obs.observedAt) &&
            Date.parse(obs.observedAt) <= Date.parse(check.completedAt) && now.getTime() < Date.parse(obs.expiresAt)))
        return "invalid_runtime_observation";
      conditions.delete(obs.key);
    }
    if (row.resolved === true && !conditions.size) pending.delete(row.id);
    else out.missingConditions.push({ id: row.id, keys: [...conditions.keys()] });
    out.remaining = [...pending.keys()];
  }
  out.unresolved = pending.size;
  return pending.size ? "runtime_evidence_required" : null;
}

function followUpTree(plan, old, base, proof) {
  const commit = old.sourceIdentity.commit;
  const git = args => spawnSync("git", args, { cwd: plan.target, timeout: 10000, encoding: "utf8",
    env: { PATH: process.env.PATH, GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" } });
  const stop = (reason, recovery = false) => ({ state: recovery ? "recover" : "full_review", reason });
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(commit) || !plan.sourceIdentity?.commit) return stop("missing_commit");
  if (fs.lstatSync(path.join(plan.target, ".git")).isSymbolicLink()) return stop("unsafe_git_path");
  if (git(["cat-file", "-t", commit]).stdout?.trim() !== "commit") return stop("restore_original_commit", true);
  if (git(["merge-base", "--is-ancestor", commit, plan.sourceIdentity.commit]).status !== 0)
    return git(["rev-parse", "--is-shallow-repository"]).stdout?.trim() === "true"
      ? stop("deepen_candidate_history", true) : stop("unrelated_history");
  if (git(["diff-index", "--cached", "--quiet", "HEAD", "--"]).status !== 0) return stop("resolve_index_changes", true);
  const files = old.sourceEntries.map(row => ({ ...row }));
  const byPath = new Map(files.map(row => [row.path, row]));
  const outputs = new Set();
  for (const entry of base.outputs ?? []) {
    const original = byPath.get(entry.path);
    if (!original || original.hash !== entry.hash || outputs.has(entry.path) || !documented(entry.basis) ||
        !proof(entry.evidence)) return stop("unknown_output");
    outputs.add(entry.path);
    Object.assign(original, { generated: true, basis: entry.basis, evidence: entry.evidence });
  }
  const review = { commit, files };
  const delta = externalDelta(plan, review, base.reportDigest, compareExternalFiles(plan, files), true);
  if (["unsupported_or_unavailable_tree","uncommitted","missing_history_or_inventory"].includes(delta.reason)) delta.state = "recover";
  return delta;
}

const units = ["seconds", "agentInvocations", "additionalCostYen"];
const amounts = fn => Object.fromEntries(units.map(k => [k, fn(k)]));
const validAmounts = a => a && units.every(k => Number.isSafeInteger(a[k]) && a[k] >= (k === "additionalCostYen" ? 0 : 1));
const within = (usage, limits) => units.every(k => usage[k] <= limits[k]);
function caps(b) {
  return { seconds: b.maxSeconds, agentInvocations: b.maxAgentInvocations, additionalCostYen: b.estimate.approvedAdditionalCostYen };
}
function allowance(plan, original, used) {
  const r = plan.policy.auditResources ?? {};
  const current = caps(plan.auditBudget);
  const shared = amounts(k => Math.max(0, Math.floor(Math.min(current[k], original[k]) - used[k])));
  const separate = { seconds: r.followUpSeconds ?? current.seconds, agentInvocations: r.followUpCalls ?? current.agentInvocations,
    additionalCostYen: plan.auditBudget.maxAdditionalCostYen };
  return { shared, separate };
}

function approvedBudget(auth, context, policy, now) {
  if (!auth || !["shared","separate"].includes(auth.mode) || auth.approved !== true || !documented(auth.purpose) ||
      !documented(auth.reference) || !documented(policy.owner) || auth.owner !== policy.owner ||
      auth.previous !== context.previous || auth.deltaDigest !== context.deltaDigest ||
      !validAmounts(auth.estimate) || !validAmounts(auth.limits) || !within(auth.estimate, auth.limits) ||
      !within(auth.limits, context.available[auth.mode]) ||
      !(context.after <= Date.parse(auth.approvedAt) && Date.parse(auth.approvedAt) <= now &&
        now < Date.parse(auth.expiresAt) && Date.parse(auth.expiresAt) <= context.expires)) fail("invalid_budget_approval");
  const limits = auth.limits, settings = controls(policy, limits.seconds);
  if (settings.finishReserveSeconds >= limits.seconds || settings.maxElapsedSeconds < limits.seconds) fail("invalid_reserve");
  return { maxSeconds: limits.seconds, maxAgentInvocations: limits.agentInvocations, controls: settings,
    estimate: { ...auth.estimate, approvedAdditionalCostYen: limits.additionalCostYen } };
}

// A relocated ledger is dedicated to one baseline. Reject extra reservations
// and orphaned round directories even when the base file omits their names.
function checkRoundInventory(plan, reservations, directories) {
  for (const entry of fs.readdirSync(plan.outputRoot, { withFileTypes: true })) {
    if (/^follow-up-[a-f0-9]{64}\.json$/iu.test(entry.name) && !reservations.has(entry.name)) fail("forked_reservation");
    if (entry.isSymbolicLink()) fail("unsafe_ledger_link");
    if (entry.isDirectory() && !directories.has(entry.name) &&
        fs.readdirSync(path.join(plan.outputRoot, entry.name)).some(n => /^follow-up-(ticket|run)\.json$/iu.test(n)))
      fail("unaccounted_round");
  }
}

// Retain decisions as historical evidence only. They never authorize a new plan.
function retainedRound(ref, file, record, historical, directory, binding) {
  const review = json(file(directory + "/review.json")), tests = json(file(directory + "/tests.json"));
  const proof = evidence => {
    if (!sha256(evidence?.sha256) || digest(readFile(file(evidence.path))) !== evidence.sha256) fail("missing_round_proof");
  };
  if (review.deltaDigest !== record.deltaDigest || tests.deltaDigest !== record.deltaDigest ||
      review.reviewer !== record.reviewer || digest(review.newFindings.map(r => r.id)) !== digest(record.findingIds))
    fail("changed_round_review");
  proof(review.independence);
  for (const row of [...review.newFindings, ...(review.outputs ?? [])]) if (row.evidence) proof(row.evidence);
  if (ref.decision === null) return null;
  const bytes = readFile(file(ref.decision));
  const { supplement, approval } = JSON.parse(bytes);
  if (supplement.run.runDigest !== record.integrity || supplement.run.path !== ref.path ||
      supplement.deltaDigest !== record.deltaDigest || supplement.verification.sha256 !== record.verification ||
      supplement.regression.sha256 !== record.regression || supplement.reviewer !== record.reviewer)
    fail("wrong_round_decision");
  proof(supplement.verification);
  proof(supplement.regression);
  if (approval) {
    const { confirmation, ...statement } = approval;
    proof(confirmation);
    const choices = ref.decisions === undefined ? [] : json(file(ref.decisions));
    if (!Array.isArray(choices) || approval.digest !== digest([binding, supplement, choices]) ||
        approval.owner !== historical.policy.owner || digest(json(file(confirmation.path))) !== digest(statement) ||
        !(Date.parse(record.completedAt) <= Date.parse(approval.decidedAt)))
      fail("wrong_historical_owner");
  }
  return digest(bytes);
}

function followUpLedger(plan, base, file, result, old, callLimit, expires, expected, now, requested, relocation) {
  const original = { ...caps(old.auditBudget), agentInvocations: callLimit };
  const used = amounts(k => result.usage[k]);
  const ledger = { originalDigest: result.integrity, original, originalUsage: { ...used }, cumulative: used, previous: result.integrity,
    after: Date.parse(result.completedAt), expires, expiresAt: new Date(expires).toISOString(), rounds: 0, findingIds: [] };
  ledger.runs = [];
  const history = base.history ?? [];
  if (!Array.isArray(history) || history.length > 1000) fail("invalid_history");
  const reservations = new Set(), directories = new Set(), runIds = new Set(), decisions = [];
  function reservation() {
    const name = safePath(plan.outputRoot, "follow-up-" + ledger.previous + ".json", { missing: true });
    if (!fs.existsSync(name)) return null;
    const entry = json(name);
    if (relocation) {
      if (relative(entry.directory).includes("/") || !documented(entry.runId)) fail("invalid_reservation");
      reservations.add(path.basename(name));
      directories.add(entry.directory);
    }
    return entry;
  }
  const consume = (ref, latest) => {
    const record = json(file(ref.path));
    checkSeal(record);
    const reserved = reservation();
    if (!reserved || !documented(record.runId) || record.runId !== reserved.runId ||
        ref.path !== reserved.directory + "/follow-up-run.json") fail("conflicting_follow_up");
    if (relocation && runIds.has(record.runId)) fail("duplicate_round");
    runIds.add(record.runId);
    const ticket = json(file(reserved.directory + "/follow-up-ticket.json"));
    checkSeal(ticket);
    const fields = ["kind", "runId", "planDigest", "original", "deltaDigest", "authorization", "budget", "startedAt"];
    if (fields.some(k => digest(record[k]) !== digest(ticket[k])) ||
        digest(readFile(file(reserved.directory + "/review.json"))) !== record.verification ||
        digest(readFile(file(reserved.directory + "/tests.json"))) !== record.regression)
      fail("changed_round_evidence");
    const { authorization: auth, budget, attempts, startedAt, completedAt } = record;
    const start = Date.parse(startedAt), end = Date.parse(completedAt);
    // Older gates must not accept an external receipt without replaying its observer evidence.
    const kind = reserved.request ? "static-external-follow-up-v1" : "static-follow-up-v1";
    if (!sha256(record.deltaDigest) || record.kind !== kind || ref.runDigest !== record.integrity ||
        record.status !== "complete" || record.stopReason !== null || record.original !== result.integrity ||
        !(ledger.after <= start && start <= end && end <= now.getTime() && end <= Date.parse(auth.expiresAt)) ||
        !Number.isFinite(record.elapsedMs) || record.elapsedMs < 0 || Math.abs(end - start - record.elapsedMs) > 1000 ||
        !Array.isArray(attempts) || !attempts.length || !validRetries(attempts) || !Array.isArray(record.findingIds) ||
        !record.findingIds.every(documented)) fail("invalid_history");
    const historical = latest ? plan : json(file(ref.plan));
    checkSeal(historical);
    if (end >= planDeadline(historical) || end >= expires || end >= Date.parse(auth.expiresAt) ||
        historical.integrity !== record.planDigest || digest(historical.policy) !== historical.policyDigest ||
        digest(historical.providers.cloudflare.lock) !== digest(old.providers.cloudflare.lock) ||
        digest(historical.providers.osv.lock) !== digest(old.providers.osv.lock) ||
        securityBoundary(historical.policy) !== securityBoundary(old.policy) ||
        historical.auditRole !== "receive-static" || !historical.auditBudget.full ||
        digest(historical.auditBudget) !== digest(auditBudget(historical.policy, historical.scopes,
          historical.auditBudget.fileCount, historical.auditBudget.estimate))) fail("invalid_history_plan");
    verifyExternalRound(reserved, ticket, record, historical, file, now);
    if (!latest) {
      const priorReview = json(file(reserved.directory + "/review.json"));
      if (priorReview.runtimeOnly === true) {
        const binding = staticBinding(old, result, historical, record.relocation);
        if (digest([binding, digest(["runtime-v1", base.runtime?.sha256, result.runDigest])]) !== record.deltaDigest)
          fail("changed_runtime_scope");
        for (const row of priorReview.resolutions) for (const ref of row.observations)
          if (digest(readFile(file(ref.path))) !== ref.sha256) fail("changed_runtime_history");
      }
    }
    const prior = relocation?.records.findLast(r => r.rounds <= ledger.rounds);
    if (record.relocation !== prior?.integrity || ticket.relocation !== record.relocation) fail("wrong_round_archive");
    if (relocation && !latest) {
      if (prior && (start < Date.parse(prior.verifiedAt) || prior.outputRoot !== historical.outputRoot))
        fail("wrong_round_location");
      const binding = staticBinding(old, result, historical, prior?.integrity);
      decisions.push(retainedRound(ref, file, record, historical, reserved.directory, binding));
    }
    const context = { ...ledger, available: allowance(historical, original, used),
      after: Math.max(ledger.after, Date.parse(historical.createdAt)), deltaDigest: latest ? expected.deltaDigest : record.deltaDigest };
    if (digest(budget) !== digest(approvedBudget(auth, context, historical.policy, start)) ||
        record.deltaDigest !== context.deltaDigest) fail("invalid_history_budget");
    const wait = verifiedWait(record, start, budget, fail, historical.policy.owner);
    const seen = new Set();
    let cost = 0;
    for (const a of attempts) {
      if (!documented(a.id) || seen.has(a.id) || !nonnegative(a.costYen) ||
          !(start <= Date.parse(a.startedAt) && Date.parse(a.startedAt) <= Date.parse(a.endedAt) && Date.parse(a.endedAt) <= end))
        fail("invalid_measurement");
      seen.add(a.id);
      cost += a.costYen;
    }
    const actual = { seconds: Math.ceil((Math.max(end - start, record.elapsedMs) - wait) / 1000),
      agentInvocations: attempts.length, additionalCostYen: cost };
    if (!within(actual, auth.limits) || !documented(record.reviewer) ||
        record.reviewer.trim().toLowerCase() === historical.policy.owner.trim().toLowerCase() ||
        !attempts.some(a => a.outcome === "success" && a.agentId === record.reviewer))
      fail("budget_or_reviewer");
    for (const key of units) {
      used[key] += actual[key];
      if (used[key] > Number.MAX_SAFE_INTEGER) fail("invalid_history_total");
    }
    ledger.runs.push({ digest: record.integrity, mode: auth.mode, estimate: auth.estimate, limits: auth.limits,
      actual, totalMs: record.elapsedMs, waitMs: wait, tokens: record.resources.tokens ?? null });
    ledger.rounds++;
    ledger.previous = record.integrity;
    if (latest && reservation()) fail("superseded_measurement");
    ledger.after = end;
    ledger.findingIds = [...new Set([...ledger.findingIds, ...record.findingIds])];
    return { record, actual };
  };
  function verifyPrefix() {
    for (const record of relocation?.records ?? []) {
      if (record.rounds === ledger.rounds && (record.expiresAt !== ledger.expiresAt ||
          digest(record.cumulative) !== digest(used) || digest(record.decisions) !== digest(decisions) ||
          Date.parse(record.verifiedAt) < ledger.after)) fail("changed_history_prefix");
    }
  }
  verifyPrefix();
  for (const ref of history) {
    consume(ref, false);
    verifyPrefix();
  }
  if (relocation?.pending) relocation.pending.decisions = decisions;
  if ((history.length || base.historyHead !== undefined) && base.historyHead !== ledger.previous) fail("invalid_history_head");
  ledger.after = Math.max(ledger.after, Date.parse(plan.createdAt));
  ledger.deltaDigest = expected.deltaDigest;
  ledger.available = allowance(plan, original, used);
  ledger.policy = plan.auditBudget;
  ledger.originalElapsedSeconds = result.usage.elapsedSeconds ?? result.usage.seconds;
  ledger.originalWaitSeconds = result.usage.waitSeconds ?? 0;
  ledger.planExpiresAt = new Date(planDeadline(plan)).toISOString();
  ledger.canStart = false;
  ledger.action = "obtain_bound_budget_approval";
  ledger.originalEstimate = old.auditBudget.estimate;
  ledger.policyCeilings = { full: caps(plan.auditBudget), separate: ledger.available.separate,
    maxAdditionalCostYen: plan.auditBudget.maxAdditionalCostYen };
  if (requested) {
    try {
      const auth = json(file(requested));
      ledger.authorization = auth;
      ledger.budget = approvedBudget(auth, ledger, plan.policy, now.getTime());
      const limits = deadlines(plan, expires, auth);
      if (auth.delegation && auth.qualification) limits.qualification = Date.parse(auth.qualification.expiresAt);
      ledger.timeWindow = timeWindow(ledger.budget, limits, now.getTime());
      const issue = delegationIssue(plan, auth, now.getTime());
      ledger.canStart = !issue && ledger.timeWindow.fits;
      ledger.action = issue ?? ledger.timeWindow.action ?? "confirm_scope_and_start";
    } catch { ledger.action = "check_approval_binding_limits_and_expiry"; }
  }
  if (reservation()) Object.assign(ledger, { canStart: false, action: "retain_prior_run_and_extend_history" });
  if (relocation) checkRoundInventory(plan, reservations, directories);
  return { ledger, consume, reservation };
}
