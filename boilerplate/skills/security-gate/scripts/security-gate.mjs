#!/usr/bin/env node
import { externalFollowup } from "./external-followup.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { relocateStatic, inspectStatic, inspectExternal, externalIndex, reviewExternal, includeExternal, acceptFindings, auditStats, createPlan, diagnose, preflight, evaluate, fail, inside, json, reuseResult, WorkflowError, writeExclusive } from "./security-lib.mjs";
import { installProvider } from "./install.mjs";
import { monitorFollowUp, monitorAudit, rehearseAudit, readiness } from "./audit-run.mjs";
import { checkCloudflare, importCloudflare, importOsv, noDependencies, runOsv } from "./providers.mjs";

export async function main(argv) {
  if (!argv.length || ["help", "--help"].includes(argv[0])) {
    console.log("Commands: lookup-followup, issue-followup, start-external-followup, check-followup, import-followup, relocate-static, start-followup, inspect-static, inspect-external, external-index, review-external, plan, readiness, preflight, rehearse-audit, start-audit, check-cloudflare, audit-stats, diagnose, install, run-osv, import-osv, import-cloudflare, no-dependencies, accept-findings, reuse, gate. Read references/commands.md; all writes require real authorization and the exact plan digest. Mantis is explicit-request-only.");
    return;
  }
  const command = argv.shift(); const args = {}; const repeated = new Set(["scope", "input", "finding", "record", "external-material"]);
  const evidenceKeys = ["external-audit", "cloudflare-receipt", "cloudflare-result", "osv-result", "decisions"];
  const receiverKeys = ["plan", "approve-plan", "static-base", "budget", "decisions"];
  const executorKeys = ["request", "request-digest", "target", "output-root", "context"];
  const delegated = {
    "lookup-followup": ["output-root", "plan", "previous", "request-digest", "run-digest", "receipt-digest"],
    "issue-followup": [...receiverKeys, "directory"],
    "start-external-followup": [...executorKeys, "permit"],
    "check-followup": [...executorKeys, "observation"],
    "import-followup": [...receiverKeys, "request-digest", "bundle", "run-digest"],
  };
  const options = {
    ...delegated,
    "rehearse-audit": [],
    "audit-stats": ["record"],
    readiness: ["authorization", "plan", "request", "intent"],
    plan: ["intent", "audit-role", "request", "estimate", "target", "ai-surface", "trigger", "output-root", "network", "scope", "input", "capabilities", "database-root", "database-at"],
    preflight: ["plan"],
    install: ["plan", "approve-plan", "provider"],
    "run-osv": ["plan", "approve-plan", "database-root", "database-at"],
    "import-osv": ["plan", "approve-plan", "report"],
    "start-audit": ["intent", "plan", "approve-plan", "expected-commit", "request", "authorization", "directory"],
    "check-cloudflare": ["plan", "approve-plan", "report", "run-digest"],
    "import-cloudflare": ["plan", "approve-plan", "report", "run-digest"],
    "no-dependencies": ["plan", "approve-plan", "reason"],
    "accept-findings": ["plan", "approve-plan", "provider", "result", "finding", "reason", "expires", "mitigation"],
    reuse: ["plan", "approve-plan", "previous-plan", "result"],
    "external-index": ["plan", "review"],
    "review-external": ["plan", "report", "review", "accept-digest"],
    "inspect-external": ["previous-plan", "previous-receipt", "external-refresh", "plan", "candidate", "external-material", "osv-result", "decisions"],
    "relocate-static": ["plan", "approve-plan", "static-base", "archive-root", "request", "result-digest",
      "run-digest", "history-head", "previous-move", "owner", "reason", "confirm", "decisions"],
    "inspect-static": ["plan", "static-base", "supplement", "decisions", "budget"],
    "start-followup": ["plan", "approve-plan", "static-base", "budget", "directory", "decisions"],
    gate: ["previous-plan", "previous-receipt", "external-refresh", "plan", "static-base", "supplement", "external-material", ...evidenceKeys],
    diagnose: ["previous-receipt", "external-refresh", "plan", "previous-plan", ...evidenceKeys, ...evidenceKeys.map(key => "previous-" + key)],
  };
  if (!options[command]) fail("Unknown security command; use --help.");
  const allowed = new Set([...Object.keys(delegated), "relocate-static", "start-followup", "inspect-static", "inspect-external", "readiness", "diagnose", "audit-stats", "rehearse-audit", "start-audit", "check-cloudflare"].includes(command) ? options[command] : [...options[command], "save"]);
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/u, "");
    if (!argv[i]?.startsWith("--") || !allowed.has(key) || argv[i + 1] === undefined || argv[i + 1].startsWith("--") || (args[key] !== undefined && !repeated.has(key))) fail("Unknown, duplicate, or missing option.");
    if (repeated.has(key)) (args[key] ??= []).push(argv[i + 1]); else args[key] = argv[i + 1];
  }
  if (Object.hasOwn(delegated, command)) {
    if (delegated[command].some(k => k !== "decisions" && k !== "receipt-digest" && !args[k])) fail("Missing external follow-up option.");
    const result = externalFollowup(command, args);
    if (result) console.log(JSON.stringify(result));
    return;
  }
  if (args.intent !== undefined && args.intent !== "external-static") fail("Expected --intent external-static.");
  const external = args.intent === "external-static";
  if (command === "rehearse-audit") return rehearseAudit();
  let value;
  if (command === "audit-stats") value = auditStats((args.record ?? []).map(file => json(path.resolve(file))));
  else if (command === "plan") {
    if (external && !args.request) fail("receiver: provide_request. Use readiness --intent external-static while waiting.");
    if (args.request && (args.scope || args.estimate || args["audit-role"])) fail("The request supplies scope, estimate and execution role.");
    value = createPlan({ auditRole: args["audit-role"], request: args.request ? json(path.resolve(args.request)) : undefined, estimate: args.estimate ? json(path.resolve(args.estimate)) : null, target: args.target, surface: args["ai-surface"], trigger: args.trigger, scopes: args.scope, outputRoot: args["output-root"], network: args.network, inputs: args.input, capabilities: args.capabilities ? json(path.resolve(args.capabilities)) : {}, databaseRoot: args["database-root"], databaseAt: args["database-at"] });
  } else if (command === "readiness" && external && !args.plan) {
    value = readiness(null, args.request ? json(path.resolve(args.request)) : undefined, true);
  } else {
    if (!args.plan) fail("Missing --plan.");
    const plan = json(path.resolve(args.plan)); const approval = args["approve-plan"];
    if (command === "relocate-static") {
      value = relocateStatic(plan, args, args.decisions ? json(path.resolve(args.decisions)) : []);
    } else if (command === "inspect-static" || command === "start-followup") {
      if (!args["static-base"]) fail("Supply --static-base.");
      const inspect = active => inspectStatic(plan, args["static-base"], args.supplement,
        args.decisions ? json(path.resolve(args.decisions)) : [], new Date(), args.budget, active);
      if (command === "start-followup") return monitorFollowUp(plan, approval, args.directory, inspect);
      value = inspect();
    } else if (command === "external-index") {
      if (!args.review) fail("Supply the local review.");
      value = externalIndex(plan, json(path.resolve(args.review)));
    } else if (command === "review-external") {
      if (!args.report || !args.review) fail("Supply the original report and a separate local review.");
      value = reviewExternal(plan, path.resolve(args.report), json(path.resolve(args.review)), args["accept-digest"]);
      if (value.material === "held") process.exitCode = 2;
    } else if (command === "readiness") value = readiness(plan, args.request ? json(path.resolve(args.request)) : undefined, external,
      args.authorization ? json(path.resolve(args.authorization)) : undefined);
    else if (command === "preflight") value = preflight(plan);
    else if (command === "install") value = await installProvider(plan, args.provider, approval);
    else if (command === "run-osv") value = runOsv(plan, approval, { databaseRoot: args["database-root"], databaseAt: args["database-at"] });
    else if (command === "import-osv") value = importOsv(plan, args.report, approval);
    else if (command === "start-audit") {
      if (external && plan.auditRole !== "execute-static") fail("executor: plan_from_receiver_request");
      if (external && !args.request) fail("receiver: provide_request");
      if (!args.request || !args.authorization) fail("Missing --request or --authorization. No audit started.");
      const request = json(path.resolve(args.request));
      const authorization = json(path.resolve(args.authorization));
      if (external || plan.auditRole === "execute-static") {
        const check = readiness(plan, request, true, authorization);
        if (!check.externalReady) fail(check.issues.map(i => i.owner + ": " + i.action).join(", "));
      }
      return monitorAudit(plan, approval, args["expected-commit"], request,
        authorization, args.directory);
    }
    else if (command === "check-cloudflare") value = checkCloudflare(plan, args.report, approval, args["run-digest"]);
    else if (command === "import-cloudflare") value = importCloudflare(plan, args.report, approval, args["run-digest"]);
    else if (command === "no-dependencies") value = noDependencies(plan, args.reason, approval);
    else if (command === "accept-findings") value = acceptFindings(plan, args.provider, json(path.resolve(args.result)), args.finding, args.reason, args.expires, approval, args.mitigation);
    else if (command === "reuse") value = reuseResult(plan, json(path.resolve(args["previous-plan"])), json(path.resolve(args.result)), approval);
    else if (command === "gate" || command === "diagnose" || command === "inspect-external") {
      function evidence(prefix) {
        const read = key => args[prefix + key] ? json(path.resolve(args[prefix + key])) : undefined;
        const saved = read("osv-result");
        const osv = typeof saved?.directory === "string" && Object.keys(saved).length === 2 ? saved.result ?? saved : saved;
        return { externalAudit: args[prefix + "external-audit"], cloudflare: read("cloudflare-result"), osv, decisions: read("decisions"), receipt: read("cloudflare-receipt") };
      }
      const current = evidence("");
      if (args["external-refresh"] && !args["previous-receipt"]) fail("Supply --previous-receipt.");
      if (args["previous-receipt"]) {
        if (!args["previous-plan"] || !(current.externalAudit || args.candidate)) fail("Supply the original plan and current external audit or candidate.");
        current.origin = { plan: json(path.resolve(args["previous-plan"])), receipt: args["previous-receipt"], refresh: args["external-refresh"] };
      } else if (args["previous-plan"] && command !== "diagnose") fail("Supply --previous-receipt.");
      if (args.supplement && !args["static-base"]) fail("Supply --static-base.");
      if (args["static-base"]) Object.assign(current, { staticBase: args["static-base"], supplement: args.supplement });
      if (command === "inspect-external" && !args.candidate) fail("Supply --candidate.");
      value = command === "inspect-external"
        ? inspectExternal(plan, args.candidate, current, (args["external-material"] ?? []).map(file => json(path.resolve(file))))
        : command === "diagnose"
        ? diagnose(plan, json(path.resolve(args["previous-plan"] ?? "")), current, evidence("previous-"))
        : includeExternal(evaluate(plan, current, new Date(), current.decisions, current.receipt), plan,
          (args["external-material"] ?? []).map(file => json(path.resolve(file))));
    }
    else fail("Commands: lookup-followup, issue-followup, start-external-followup, check-followup, import-followup, relocate-static, start-followup, inspect-static, inspect-external, external-index, review-external, plan, readiness, preflight, rehearse-audit, start-audit, check-cloudflare, audit-stats, diagnose, install, run-osv, import-osv, import-cloudflare, gate. Read the security-gate skill before execution.");
  }
  if (args.save) {
    const destination = path.resolve(args.save); const parent = fs.realpathSync(path.dirname(destination));
    const projectPlan = command === "plan" ? value : json(path.resolve(args.plan));
    const actualDestination = path.join(parent, path.basename(destination));
    if (inside(projectPlan.target, actualDestination) || !inside(projectPlan.outputRoot, actualDestination)) fail("Save plans/results inside the selected private external output root.");
    writeExclusive(parent, path.basename(destination), value);
  }
  console.log(JSON.stringify(value, null, 2));
  if (command === "readiness" && external && !value.externalReady) process.exitCode = 2;
  if (command === "gate" && value.state !== "READY") process.exitCode = 2;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch(error => {
  if (["lookup-followup","issue-followup","start-external-followup","check-followup","import-followup"].includes(process.argv[2])) {
    console.error(JSON.stringify({ status: "BLOCKED", reason: error instanceof WorkflowError ? error.message : "invalid_input_or_storage" }));
  } else {
    console.error(error instanceof WorkflowError ? error.message : "Security workflow stopped. Review paths, plan freshness, authorization, tool integrity, capabilities and private evidence; no publish action was performed.");
  }
  process.exitCode = 1;
});
