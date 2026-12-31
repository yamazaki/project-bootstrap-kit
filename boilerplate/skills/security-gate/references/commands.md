# Commands and evidence contract

Run Node.js 22+ using the scripts directory adjacent to this skill. Paths below are examples; select real project and private output locations first. All commands are usable from the generated project without a kit checkout.

```text
node <skill>/scripts/security-gate.mjs plan --estimate <private-estimate.json> --capabilities <verified-capabilities.json> --target <project> --ai-surface codex --trigger release --output-root <existing-private-directory> --network offline --database-root <reviewed-cache> --database-at <ISO-time> --save <external-plan.json>
node <skill>/scripts/security-gate.mjs install --plan <external-plan.json> --provider cloudflare --approve-plan <reviewed-digest>
node <skill>/scripts/security-gate.mjs install --plan <external-plan.json> --provider osv --approve-plan <reviewed-digest>
node <skill>/scripts/security-gate.mjs run-osv --plan <external-plan.json> --approve-plan <reviewed-digest> --database-root <reviewed-cache> --database-at <ISO-time> --save <external-osv-result.json>
# Complete the code audit and import below before running gate.
node <skill>/scripts/security-gate.mjs gate --plan <external-plan.json> --osv-result <external-osv-result.json> --cloudflare-result <external-cloudflare-result.json>
```

## Review routing

For the same message 「コード監査お願いします」 use the current assignment before asking a question. These are examples of replies to the user.

| Known context | Reply and stopping point |
| --- | --- |
| Explicit standalone or authorized automation | 「この担当内で完結します。対象と実行条件を確認します。」 Follow the existing workflow. |
| Recipient unknown | 「結果はこの担当内で完結しますか。それとも別の開発担当が正式に受け取りますか？」 Ask once and wait. |
| Another developer receives it, current request available | 「開発担当の依頼票と手元の対象を照合します。」 Check readiness and authorization before dispatch. |
| Another developer receives it, no current request or only an old one | 「開発担当に今回の依頼票を用意してもらってください。届くまで開始しません。」 Wait. |
| Developer receiving, auditor estimate missing | 「監査担当の見積もりを受け取ってから、今回の依頼票を作ります。」 Wait for the estimate. |
| Estimate only or preflight only | 「見積もりだけを回答します。」 or 「事前確認の結果だけをお伝えします。」 Give the requested information and stop. |
| Different source or request | 「依頼票と対象が一致しないため、開始していません。」 Show each applicable action and stop. |

A prior preference can guide the conversation. Only a current assignment establishes this case. Never assume another session saw the same conversation. Do not ask users to transcribe internal identifiers.

For example, a completed submission may produce 「担当側は完了と報告。開発側は未受領。総合判定は保留。依頼の不一致、対象差、見積もり不足を確認してください。」 Use gate assessment.progress.reported (a declaration), intake and overall. Report all handoffIssues alongside the existing actions, receipt reasons and gate blockers. Unknown is not success. A passing check-cloudflare is not receipt. Extending time or retrying cannot resolve these differences. Keep originals unchanged.

## Delegating a static audit

| Actor | Input and action | Hand off |
| --- | --- | --- |
| Receiver | Pin the revision, agree on scope and estimate, plan with --audit-role receive-static | Approved preflight and expected commit through a private channel |
| Executor waiting for the request | Run readiness --intent external-static alone. Exit 2 means wait. This writes nothing. | Ask the receiver for the original request. Do not start a combined campaign. |
| Executor with request | Use --intent external-static on plan, readiness and start-audit with the same --request. Check externalReady, authorization and expected commit. | After check-cloudflare send untouched originals privately. Supply the parent digest separately. |
| Receiver | Import under the original receiving plan, check findings and OSV with gate | Give the owner unresolved decisions only |

Explicit external readiness exits 0 only for a compatible execution plan. Exit 2 reports issues with owner/action. Exit 1 indicates an operation error. Without explicit intent a standalone plan cannot know a remote receiver exists. No readiness result grants permission.

For a mismatch, comparison uses aggregate file and content digests. A null count means unknown. On each checkout run `git status --short --untracked-files=all` and compare the private plan with a fresh local snapshot using `diagnose --plan <new-local-plan> --previous-plan <prior-local-plan>`. Check changes.files.added, removed and content. An outdated execution plan can also report localChanges directly in readiness. Missing details stay unknown. Review generated and ignored outputs explicitly. Do not transfer plans, ignore all untracked files or edit digests.

Use this optional workflow when a developer receives a separate auditor's work. Both sides need the updated gate, matching source and policy, and the verified pinned bundle for validation. The receiver needs no reviewer sessions or skill recognition. The executor needs both. Neither role permits running target code. Keep the original combined workflow below for other cases.

1. The auditor estimates the campaign including final checks. The owner reviews scope, recipient, transfer conditions and spending. The developer enters the agreed estimate once. Keep all local paths private. Use the actual surface and trigger on each side.
2. The receiver runs the following commands. Install missing tools with approval as above and repeat readiness. Resolve all issues before handoff.

```text
node <skill>/scripts/security-gate.mjs plan --audit-role receive-static --target <project> --ai-surface codex --trigger release --output-root <private> --estimate <estimate.json> --save <private>/receive.json
node <skill>/scripts/security-gate.mjs readiness --plan <private>/receive.json
node <skill>/scripts/security-gate.mjs preflight --plan <private>/receive.json --save <private>/request.json
```

3. Transfer only the reviewed request through the authorized private channel alongside access to the approved revision. Both parties review required and excluded IDs in the matching policy. The executor checks the request against the actual authorization before reading the requested scope. The request supplies the estimate and scope. The local plan recomputes the snapshot, policy and tool identity.

```text
node <skill>/scripts/security-gate.mjs plan --intent external-static --request <request.json> --target <checkout> --ai-surface codex --trigger release --output-root <private> --capabilities <observed.json> --save <private>/execute.json
node <skill>/scripts/security-gate.mjs readiness --intent external-static --plan <private>/execute.json --request <request.json>
```

4. Continue at step 3 below with mode static. Add `--intent external-static` to the start-audit example and use the same request. The executor runs check-cloudflare. Only the receiver imports against the original receiving plan. Obtain the parent digest independently. Never send either entire plan. An extra manifest or ZIP is optional.
5. To avoid retyping measurements, after finishing all review phases and observing the stated policy and absence of target execution, the parent can replace the ordinary finish event with this one.

```json
{"event":"finish","generateMetadata":true,"target_execution_performed":false,"execution_policy":"sandboxed-source-and-local-only"}
```

This writes run-metadata.json once after a complete static run. An optional details object accepts commit and dirty observations. Preserve further provider details privately or use the ordinary manual finish for additional metadata. Keep the parent digest separately. A failed write or incomplete run requires investigation. Never overwrite an original.

Readiness is advisory. Review owner/action pairs, then verify authority and provenance separately. The gate includes assessment and actions alongside the original blocking reasons. Unknown runtime validation requires direct review. Use diagnose.reviewReasons to group changed conditions and plan-bound decisions for the owner. No approval transfers automatically.

## Executor qualification

For a Codex receiver and an Antigravity executor, use `--ai-surface antigravity` on the execution **security-gate plan**. Use the trusted kit copy and verify the checkout before running any script. The workspace placement is .agents/skills, shared with codex and rovo. claude uses .claude/skills. both selects two placements for installation only. Select the actual product for external execution.

1. Within read permission, compare the request and local checkout, policy, pinned tools, Node runtime and private output directory (0700). Run the readiness command above without authorization. Exit 2 is expected until qualified. An unknown surface requires registry review. A failed check needs correction and a repeat test. An unverified check needs the permission and owner in issues. Never dispatch work from readiness.
2. Only with separate permission for synthetic material, have the executor demonstrate loading the pinned skill, distinct reviewer sessions, uninterrupted timing and attempt tracking with rehearse-audit, and preservation of the synthetic originals (compare hashes after transfer). Keep observations and permission records privately. A rehearsal alone cannot establish session separation. If capabilities changed, recreate the execution plan with the observed flags and use its new digest. Do not count these checks as audit work.
3. Extend the private authorization object below with these two members. Replace every example value with reviewed evidence. executorId matches coordinatorId. recognition and independence references match recognitionRef and independenceRef. Use passed, failed or unverified. A reference is a pointer for human verification, never authentication.

```json
{
  "qualification": {
    "executorId": "<parent-session>", "surface": "antigravity", "method": "synthetic-v1",
    "permissionRef": "<limited-permission>",
    "recognition": { "status": "passed", "ref": "<skill-recognition-record>" },
    "independence": { "status": "passed", "ref": "<session-allocation-record>" },
    "parentMeasurement": { "status": "passed", "ref": "<timing-record>" },
    "originalPreservation": { "status": "passed", "ref": "<transfer-record>" }
  },
  "costConfirmation": {
    "role": "executor", "checkedBy": "<reviewer>", "ref": "<billing-controls-record>",
    "planDigest": "<execution-plan-integrity>", "surface": "antigravity", "limitYen": 0,
    "checkedAt": "<UTC ISO with milliseconds>", "expiresAt": "<UTC ISO with milliseconds>",
    "contractCovered": true, "meteredBlocked": true, "autoPurchaseBlocked": true
  }
}
```

4. Use the approved additional cost limit. Confirm contract coverage and prevention of metered charges and automatic purchases. If the executor lacks access, role owner requires explicit allowOwnerCostConfirmation in the matching policy. Reuse only while the same plan, operator environment, controls and limit remain valid. Stop on changes or expiry. Never infer actual cost from the limit.
5. Repeat `readiness --intent external-static --plan <private>/execute.json --request <request.json> --authorization <private>/authorization.json`. Require externalReady, verify the separate approval and use the same file for start-audit. Keep original records for review. The parent repeats checks before launch and checks spending controls before each send.

## Starting and checking a code audit

Use a trusted coordinator outside the target. It must verify human approval, separate reviewer sessions and actual skill recognition against private records. Neither a statement in the report nor a digest authenticates those records. A count of working directories is insufficient.

1. Use a full Git worktree with a committed HEAD. Obtain the expected full commit ID from the approved request before inspecting the executing checkout. A clean working tree alone is insufficient. Check any dirty or untracked files explicitly. For the combined workflow generate a plan with `--estimate` and `--capabilities` on each side. Install the verified tool before starting.
2. On the requesting side run `preflight --plan <receiving-plan> --save <private-request.json>`. Review the actual snapshot, scope, exclusions, policy, approved budget and provider pin. Use the same plan and its preflight for a single checkout. For remote static review, transfer only the reviewed request through an authorized private channel and use a separate execution plan. Both sides must agree on commit, files, contents, scope members, exclusions, policy, tool and budget. Paths, modes, scope order and local plan IDs may differ.
3. Prepare the coordinator's private authorization JSON. Use the executing plan's integrity for planDigest and the reviewed request's integrity for requestDigest. Reference actual approvals and capability observations. For local target execution use mode sandbox with sandboxRef and verified sandbox capabilities. A reference cannot replace verification.

```json
{
  "planDigest": "<execution-plan-integrity>", "requestDigest": "<request-integrity>",
  "coordinatorId": "<parent-session>", "mode": "static",
  "approvalRef": "<authorized-operation>", "independenceRef": "<session-allocation-record>",
  "recognitionRef": "<skill-recognition-record>"
}
```

Start one long-lived process on the execution side before dispatching anyone. Choose a new directory name under the executing plan's private output root. Keep its standard input open.

```text
node <skill>/scripts/security-gate.mjs start-audit --plan <execution-plan> --approve-plan <execution-plan-integrity> --expected-commit <requested-full-commit> --request <private-request.json> --authorization <private-authorization.json> --directory run-01
```

Wait for the started line. On failure retain the error and dispatch nobody. The process writes source-identity.json and audit-ticket.json. Use the ticket's sourceFingerprint as source_ref, planDigest as audit_plan_digest, preflightDigest as source_identity_digest and integrity as audit_ticket_digest. Keep target and scope_paths from the execution plan. Never substitute a commit ID for a fingerprint.

The parent sends one JSON object per line. The process records times and reservations and never launches an agent itself. For example, the first two rows below precede dispatch and the last two follow actual returns. Use the complete workflow and record every attempt, including failed launches and retries.

```jsonl
{"event":"send","id":"1","role":"review","retry":false,"reserveYen":0,"reserveSeconds":45}
{"event":"send","id":"2","role":"verify","retry":false,"reserveYen":0,"reserveSeconds":40}
{"event":"end","id":"2","agentId":"session-b","outcome":"success","costYen":0}
{"event":"end","id":"1","agentId":"session-a","outcome":"success","costYen":0}
```

**Optional live check (v0.28.0 or later).** Only the coordinator controlling this private stream may query it. Use a single writer. Terminate each line with a newline, flush and wait for its reply. If acceptance is uncertain, stop dispatch and investigate without resending. Confirm actual returns with the execution platform before reporting an end.

After the third row above, send `{"event":"progress"}` on its own line. Expect one synchronous reply such as `{"status":"progress","ended":1,"pendingIds":["1"],"sinceLastAcceptedMs":120}`. After the fourth row, expect 2 and an empty list. The elapsed time starts at the last accepted send or end and is null before the first. Queries leave reservations, counts, evidence and the deadline unchanged. Time continues to pass. An accepted end includes failed attempts and does not prove success or independence.

**Optional transport rehearsal.** Run `node <skill>/scripts/security-gate.mjs rehearse-audit` with no options. Wait for started, use the same writer with the four synthetic rows and queries above, then send `{"event":"finish"}`. Expect rehearsal=true on every reply and a final rehearsed status. Use two attempts within 120 seconds at zero cost. Try a duplicate end in a separate run to see rehearsal_stopped. Never dispatch real agents during practice. No plan, ticket, report or run digest is created. Discard the replies and start a separate authorized process for the audit.

Use unique request IDs. Wait for accepted before each send. Reserve the remaining wall time needed for all concurrent work and finalization, and the maximum extra cost for this attempt. Outstanding cost reservations count toward the limit. Record the actual agent ID at end (optional only for refused). Two distinct successful non-parent sessions are the minimum observable separation. Check assignment and independence against the parent log separately. The coordinator must cancel outstanding work on refusal, timeout or interruption. To stop explicitly send `{"event":"stop","reason":"other"}` using time, calls, cost or other. EOF, termination and unfinished calls prevent completion. A lost process cannot be resumed or reconstructed from estimates.

If the remaining time cannot cover final validation, send `{"event":"stop","reason":"time"}`. Optionally supply a positive reserveSeconds estimate on finish to check remaining time before finalization. An insufficient reservation stops the run. Read status, stopReason and pending in audit-run.json. The latter lists unfinished report validation and source recheck steps. An incomplete run is distinct from an import rejection. Preserve it and do not retry automatically, splice attempts or extend the deadline. Missing pending in older records means unknown.

After the last content review, place architecture.md, coverage-ledger.json, findings.json, REPORT.md, FINDINGS-DETAIL.md and NEEDS-VALIDATION.md in run-01 and send `{"event":"finish"}`. The process includes both pinned validators, source recheck and report hashing in the interval, writes audit-run.json and emits runDigest, completed_at and duration_seconds. Preserve the digest in the trusted parent log separately from the report. Finalize the original run-metadata.json once, using those times, the ticket fields above and the actual attempts in send order. Only a complete parent record permits complete metadata. On interruption keep incomplete status and the reason.

The total interval runs from ticket issuance through final validation. Only verified operator holds may be excluded from active time as described below. Use UTC ISO timestamps with milliseconds and a single monotonic elapsedMs. Round seconds upward for display. Differences over one second between clocks or from the declaration fail verification. Both unrounded measurements must fit the limit. Missing or discontinuous clocks require a new run.

```text
node <skill>/scripts/security-gate.mjs check-cloudflare --plan <execution-plan> --approve-plan <execution-plan-integrity> --report <private-root>/run-01 --run-digest <trusted-parent-digest>
node <skill>/scripts/security-gate.mjs import-cloudflare --plan <receiving-plan> --approve-plan <receiving-plan-integrity> --report <receiving-private-root>/run-01 --run-digest <trusted-parent-digest> --save <external-cloudflare-result.json>
```

Check the original on the execution side before transfer. This read-only check uses the import checks without writing results or rejection receipts. Transfer the whole untouched directory privately for remote review. Obtain the trusted digest from the parent through a separate trusted channel, never from the submitted directory alone. Equivalent coordinators may supply the same sealed records if they observe the full interval and maintain the same bindings. Review the actual records before accepting the digest. Only import creates a gate result. Keep old plans and originals together for historical review. Never remove auditRunVersion or backfill missing evidence.

## Code audit estimates and usage

Before a new code audit pass a private JSON file with `--estimate` to `plan`. A plan without an estimate can be used for setup or OSV only. It cannot accept a new code audit. Example for an existing 900-second limit:

```json
{ "profile": "standard", "seconds": 750, "agentInvocations": 24, "additionalCostYen": 0, "approvedAdditionalCostYen": 0 }
```

Use positive integer seconds and calls. Use nonnegative whole yen rounded up for charges. The estimate must fit the separately authorized amount, which must fit policy `maxAdditionalCostYen` (default zero). A number in JSON cannot confer approval. Review `preflight.auditBudget` including the estimate. For whole-project standard/deep only, optional `codeAuditMaxSeconds` overrides `maxSeconds`. The latter still controls OSV and narrower scopes. After changes get fresh authorization and preflight. Preserve old decisions.

Include `audit_plan_digest` (the executing plan's integrity, also in preflight.planDigest), `additional_cost_yen` (actual), and `attempts` in the original run-metadata.json. Keep `budget` as the campaign call ceiling within policy. Record elapsed wall time including waits. Count each submitted request once, even if refused before launch. Each attempts entry has an outcome of success, failed, refused (subset of failed), interrupted or unknown, and a boolean retry. The first attempt cannot be a retry. Example fragment for two calls with one retry:

```json
{
  "agent_invocations": 2, "additional_cost_yen": 0,
  "attempts": [{"outcome":"failed","retry":false},{"outcome":"success","retry":true}]
}
```

Before each dispatch check remaining time, calls and authorized spend including in-flight work. Stop before exceeding any limit. If stopped, retain incomplete status and `stop_reason` (time, calls, cost or other) with available metadata even if final reports are missing. Import will reject incomplete evidence and retain a private receipt. Never edit earlier metadata to fit a new plan. Legacy plans without auditBudget retain their old limits and may have missing breakdowns.

```text
node <skill>/scripts/security-gate.mjs audit-stats --record <accepted-result.json> --record <rejection.json>
```

Select one trusted sealed Cloudflare record per run. Duplicate report digests fail. Exclude misattributed records before comparing projects. This read-only summary emits counts and aligned arrays per scale and budget. Null means missing, including calls and retries without a breakdown. Records without usage contribute to missingUsage only. Completion and call-limit stop rates use known outcomes. More than one limit can apply. A reported complete run may fail import for other reasons. Use gate for readiness.

## Plan and evidence requirements

Triggers: `start / change / dependencies / milestone / release / incident`. Repeat `--scope <relative-path>` for a bounded audit; default is the whole project. Scope cannot contain symlinks/special files. Snapshot excludes `.git`, `node_modules`, `.security-tools`, `.bootstrap-upgrade-diff`, `.DS_Store`, and the installed upstream `security-audit` directories. Code, settings, lockfiles, dirty/untracked content and the policy in scope are hashed. Unrelated docs may be excluded with an explained scope; release review must still cover the full release target and its baseline.

Dependency inputs are discovered from common lockfile names. Repeat `--input <relative-file>` to select supported SBOMs or additional files explicitly. Inputs must be in the snapshot. OSV emits JSON with all packages under an empty config override to avoid silently inheriting project ignores. Version 2.7.0: exit 0 clean, 1 vulnerabilities, 127 generic error, 128 no packages, 129 API failure, 130 invalid config. Only 0/1 and consistent valid nonempty inventory are accepted. An unsupported dependency/no input is not a clean scan: document applicability or an alternate reviewed check outside this automatic gate; it stays blocked here.

For Cloudflare execution, pass `--capabilities <external-json>` to `plan` after verifying actual capabilities. Its object uses `skillRecognized`, `independentAgents`, and `sandbox` booleans. These are recorded observations by the coordinator, never an implementation of isolation or proof of independence. A source-only run can use `sandbox=false`, provided metadata explicitly declares no target execution. Otherwise missing sandbox blocks import.

The `--save` path must also be inside the selected private output root, including after resolving its parent. The output directory must exist, be separate from the repository and its ancestors, and have private permissions (0700 on POSIX). Outputs are exclusively created, not overwritten. Plan flags authorize nothing by themselves: the calling agent must have actual human consent. A mutation plan expires after 24 hours; changed source/policy/adapter always requires regeneration. Obtain fresh approval and repeat preflight after changing a code audit plan.

Cloudflare import requires `run-metadata.json`, architecture, coverage ledger, findings and all three final reports; metadata must match source/scope/target and complete standard/deep mode. Both exact pinned upstream validators run before normalization. Planned/deferred/blocked coverage and dangling candidates remain gaps. `quick` is not accepted as the standard baseline. Metadata must also retain finite `budget`, observed `agent_invocations` and `duration_seconds` within the plan limits. `completed_at` is the actual ISO audit completion time; the importer preserves it as `completedAt` and rejects missing/invalid values or timestamps more than one minute in the future. Importing an old report never refreshes its age. Counts, timestamps and capability observations still require trusted coordinator review.

`import-osv` accepts an external `osv.json` plus `osv-context.json` containing `planDigest`, exact `inputs`, `network`, `databaseAt` and the observed `exitCode`. Prefer `run-osv`, which records these from the pinned binary. Importing owner-supplied records is a review boundary: do not assume a file proves execution. `gate` returns exit 2 for BLOCKED / REVIEW_REQUIRED, 0 for READY; operational/validation errors return 1. Tool messages are retained privately rather than printed with secrets. Read the error's conditions and the source reference instead of bypassing the gate.

Plans and results have `schemaVersion=1`, `kind`, a canonical SHA-256 `integrity`, source/policy/plan binding, role-specific evidence and state. The executable contract is `scripts/security-lib.mjs`; `providers.mjs` enforces raw provider-specific contracts. An integrity digest binds bytes, not authorship. Do not accept PR-provided READY files in CI without a trusted runner and artifact binding.

Pass the file from `run-osv --save` directly to `gate --osv-result`, including files saved by earlier kit versions. The gate validates the sealed result inside `{ directory, result }` and resolves evidence from that result. It also accepts direct result files, such as those saved by `import-osv`.

## Owner decisions and reuse

- `no-dependencies --plan <plan> --reason <reviewed-reason> --approve-plan <digest> --save <private-result>` records an owner-reviewed inventory only when no planned inputs or unresolved common package manifests exist. It is distinct from a zero-package OSV scan.
- `accept-findings --plan <plan> --provider <cloudflare|osv> --result <result> --finding <id> --reason <reason> --mitigation <control> --expires <ISO-time> --approve-plan <digest> --save <private-decisions>` accepts only identified non-high/critical findings with owner, mitigation and a bounded expiry. At creation and gate evaluation the owner must match the policy exactly. Expiry must be in the future and no later than result.completedAt plus baselineMaxAgeHours for code or dependencyMaxAgeHours for OSV. Database freshness is also checked separately. Rebinding evidence never transfers a decision. Pass the saved array to `gate --decisions <path>`. This is an explicit human decision, not an automatic suppression rule; it cannot waive execution/coverage failure or needs-validation boundaries.
- `reuse --plan <new-plan> --previous-plan <prior-plan> --result <prior-result> --approve-plan <new-digest> --save <private-result>` rebinds compatible same-source evidence without refreshing its completion/DB date. Code evidence can survive a DB-only update; dependency evidence cannot silently do so. Review actual prior execution and source equivalence before authorizing reuse.
- Local packages classified by OSV with `source=LOCAL` are a coverage gap until reviewed; OSV does not match those packages against advisories. Severity preserves named provider values (including MODERATE) and matching numeric group CVSS classifications. Missing severity stays unknown.

## Cross-environment handoff and rejected reports

For a source-only audit on a different checkout, use the updated gate on both sides.

1. Use each Git worktree root as the target (narrow the audit with --scope if needed). Generate a separate plan in each checkout and run `node <skill>/scripts/security-gate.mjs preflight --plan <private-plan.json>`. Compare the full Git HEAD commit, sorted relative file names and file bytes (sourceIdentity.commit, files and contents), scope members, exclusions, pinned version, capabilities and budgets. The two file digests include untracked files in scope. Different absolute roots, permission bits and scope order are allowed for this static comparison. Review environment-specific behavior and executable permissions separately.
2. Use the execution-side source-identity.json created by start-audit. Do not overwrite it. Set `source_identity_digest` to its `integrity` in the original run-metadata.json. Use the auditing checkout's real target, sourceFingerprint as source_ref and original scope_paths. Record target_execution_performed=false only when true. Re-run preflight against the same plan after the audit and check the digest again. Stop on drift.
3. Use an authorized private channel for the original report including source-identity.json. Relative paths, commit IDs, fingerprints and raw metadata can identify projects. Do not transfer the whole plan. Verify provenance separately. The digest binds records together but cannot authenticate the operator. Import against the receiving plan. The attached summary remains part of the checked evidence. Missing Git history or missing original binding requires a new aligned audit. Never edit earlier reports. Dynamic execution evidence and OSV reuse do not gain this exception.

Keep the original report directory intact under the private output root. After plan authorization and provider verification, a rejected import exits nonzero and prints a unique receipt filename under that root. No result is saved. The receipt records declared execution, both validator outcomes, reasons and plan binding without raw validator text. Inspect it and run:

```text
node <skill>/scripts/security-gate.mjs gate --plan <private-plan.json> --cloudflare-receipt <private-rejection.json> --osv-result <private-osv.json>
```

Choose exactly one receipt or accepted result for the plan. No automatic lookup occurs. Without either, cloudflareStatus is not_submitted. invalid_format, verification_failed and plan_mismatch block the gate even if execution was reported complete. Check all reasons, preserve originals and request corrected evidence from a new aligned run. On success, use --cloudflare-result as usual. pending_validation blocks on remaining coverage or validation work. accepted describes import only. Check the final gate separately for age, evidence integrity, findings and OSV.

OSV reuse requires the same target, nonempty input list and current hashes, network mode, fresh completion and DB dates, and matching offline DB content and acquisition time. Run a fresh check on unknown or changed inputs. Repeat the owner applicability review for zero inputs.

## Coverage exclusions

Before planning, set optional string arrays `requiredCoverageIds` and `outOfScopeIds` in docs/SECURITY_ASSURANCE.json using exact coverage_id values. Use disjoint sets. For example, a scoped change audit may explicitly exclude a separate component. A full audit with an unexpected out_of_scope row needs review. A scoped release still fails the full-baseline requirement.

Compare coverage.total with the original ledger. covered, candidate, out_of_scope, not_applicable and other are separate counts. coverageGaps is a separate blocking check. An all-excluded report still fails import. A validated rejection ledger can supply diagnostic counts only. A null breakdown means unknown. Reimport legacy originals against a valid matching plan or repeat the audit. Do not edit old evidence.

For each exclusion review the original unresolved entries. In the private array for `gate --decisions <file>`, include one owner record per unit alongside any finding decisions. Substitute actual values locally. Keep the file under restricted access outside the repository.

```json
[{
  "kind": "coverage",
  "planDigest": "<plan integrity>",
  "resultDigest": "<Cloudflare result integrity>",
  "coverageId": "<original coverage_id>",
  "disposition": "outside_plan",
  "owner": "<exact policy owner>",
  "reason": "<specific scope or applicability evidence>",
  "boundaryPending": false,
  "expiresAt": "<future ISO timestamp within the audit lifetime>"
}]
```

Use outside_plan only for out_of_scope IDs listed in the plan policy. Use not_applicable only for a corresponding unit with an evidenced unmet condition. Record required or set boundaryPending to true for an unverified required boundary. These block even with conflicting approvals. Missing, expired or ambiguous decisions require review. Set expiry no later than completedAt plus baselineMaxAgeHours. Reuse checks the ledger digest and counts, then requires fresh decisions for the new plan and result. Never transfer decisions automatically or include individual reasons in shared diagnostics.

## Read-only evidence diagnosis

Pin a candidate checkout and keep plans, receipts, owner decisions and later review notes in separate private files outside it. Review the build and deployment inputs before planning. Optionally declare exact project-relative paths in the policy, for example

```json
{
  "diagnosticPaths": {
    "notes/review.md": "record",
    "src/help.md": "artifact",
    "dist/app.js": "generated",
    "deploy.json": "config",
    "tools/check.js": "rules"
  }
}
```

The earlier plan supplies the mapping. A role describes intended use only. Unmapped paths count as unknown. A record count cannot prove append-only history or absence of build effects. Changing this map changes policy. Compare the old plan with a newly generated plan for the live target.

```text
node <skill>/scripts/security-gate.mjs diagnose --previous-plan <old> --plan <new> --previous-cloudflare-result <old-code> --previous-osv-result <old-scan> --previous-decisions <old-decisions> --cloudflare-result <reused-code> --osv-result <new-scan> --decisions <new-decisions>
```

Only the two plans are required. Use --cloudflare-receipt or --previous-cloudflare-receipt instead of the corresponding result for a rejection. Missing evidence remains unverified. No --save or approval flag is accepted. Exit zero means diagnosis ran. Use gate separately for readiness.

- changes compares commits, snapshot, scope, policy, provider locks, inputs, network and offline database content and acquisition time. File counts include additions, removals, content and permission changes. Categories can overlap. A null commit comparison or file breakdown is unknown. Old plans and plans that would exceed the 16 MiB JSON limit may lack the inventory.
- prior and current assess evidence at the same time. Inspect recheck, stopReasons, reviewReasons, pendingExclusions and missingRequired. Consult the private originals for individual findings. The historical view does not validate a live old checkout. For an owner-reviewed inventory with no dependencies, not_applicable indicates that no scan ran. Recheck expired applicability evidence. Fresh timestamps alone cannot establish acceptance.
- For a database refresh, run OSV again with the new plan. If authorized, use reuse for compatible code evidence. linkedCode compares the supplied code results including their original completion time. Review historical scopeRecords privately and issue new decisions only for the new plan and result. For example, an audit completed Monday at noon with a 72-hour lifetime still expires Thursday at noon after a Tuesday refresh. Verify the owner independently.

## Completed reports without a prior request

Use a trusted local plan for the current comparison target, never a supplier's plan. Keep the original report and a separate reviewer-authored JSON file in private storage. Do not execute supplied content. A plan here identifies the present target only. No estimate, request, audit permission, provider installation or network access is needed for review.

```text
node <skill>/scripts/security-gate.mjs plan --target <project> --ai-surface codex --trigger release --output-root <private-directory> --save <local-plan>
node <skill>/scripts/security-gate.mjs review-external --plan <local-plan> --report <original> --review <local-review>
node <skill>/scripts/security-gate.mjs review-external --plan <local-plan> --report <original> --review <local-review> --accept-digest <preview.binding> --save <new-private-receipt>
node <skill>/scripts/security-gate.mjs gate --plan <local-plan> --external-material <new-private-receipt> --osv-result <osv-result> --cloudflare-result <code-result>
```

Build the local review from existing evidence. Use references instead of copying sensitive details. Omit unknown fields. This partial example intentionally stays held.

```json
{
  "completed": true,
  "method": "static review",
  "scope": "source inventory in appendix A",
  "findings": [{"id":"R-7","relation":"new"}],
  "unverified": ["distribution inventory"]
}
```

- Verify reportDigest (lowercase SHA-256 of original bytes) against a trusted independent record. Document channel, configured owner, ownerConfirmation (dated reference covering this digest), auditor and independence with evidence references. Do not take the review or approval from the supplier. Missing provenance holds acceptance. A hash or seal cannot authenticate a person. Verify signatures or delivery records separately.
- Record completedAt with seconds and timezone, toolVersion, method, scope, exclusions, scopeReview and commit. Set fullCoverage only after checking actual coverage. Use explicit “none” only when confirmed. Preserve validator results and parent record checks by reference in scopeReview. Check freshness from completion, never receipt time.
- Populate files from the actual audited inventory, each with path and hash (SHA-256 of bytes). Never reconstruct it from today's checkout. Compare HEAD membership and local snapshot bytes in a reviewed clean checkout. Missing, changed, reduced and unknown paths require review. For extras, supply generated and distributed booleans with basis referencing build and package inventories. Only evidenced non-shipped generated extras avoid a blocker. Inspect modes, submodules and excluded paths separately. Keep unresolved differences in unverified.
- Record findingReview and arrays unverified and findings, using empty arrays only after reconciliation. Keep original id, severity and needsValidation. Use relation new, continuing, improved, recheck or unknown. Link prior rows with previousReport (original digest), previousId and basis. For prior-only issues retain their original receipt until reconciled. Never infer closure from omission. Set resolved only with current verification evidence after remediation or confirmed dismissal. Deferral and risk acceptance do not count. Never inherit decisions.
- Check preview details before accepting. A held review exits 2. A pending preview or accepted record exits 0 even with blockers. A mismatched binding fails. Keep inputs and receipts immutable and restricted to trusted reviewers. Recheck originals before relying on them. A changed target needs a fresh comparison and new receipt, preserving history.
- Repeat --external-material for each applicable current receipt. The gate reads only explicit inputs. Check the private task references for omissions. Supplementary materials can add blockers only. To meet the code requirement use the planned result or the qualification route below. If the provider plan changes, review against that plan before combining results. Never transfer a receipt between plans.

## Qualifying an existing static audit

Use one full local comparison plan without an audit role or request. Obtain OSV evidence under the same plan. Use this route only for independently acquired reports with no prior request. Never relabel an existing failed planned run. Keep the prior report, receipts and decisions intact. Do not execute supplied content or initiate another audit.

1. As the receiver, reconcile the actual originals with the local review described above. Verify the delivery channel, auditor independence, six phases, parent measurements, both validator outcomes, completeness and actual coverage. Only a full standard or deep static audit qualifies. Review all changes, file modes, exclusions and shipped assets. The CLI checks integrity and consistency. It cannot authenticate people, interpret arbitrary reports or prove that an omitted finding never existed.
2. Use paths relative to the plan's private output root inside records and for --external-audit. Each evidence reference below is an object with path and sha256 (lowercase digest of the exact bytes). Preserve original evidence. If normalization is needed, keep a separate JSON copy with source references. Never derive audited files from today's project.
3. Add assurance to the local review. Record profile, phasesCompleted, staticOnly, validatorsPassed (2), formatPassed, coveragePassed, independent, authentic, measured seconds, agentInvocations, additionalCostYen, gaps (empty only when verified) and findingIds from the full original list. Include evidence references execution, provenance, formatCheck and coverageCheck (distinct validator outputs), inventory (JSON equal to files), and ledger (JSON equal to assurance.coverage). Preserve every original coverage row, including its coverage_id and status. Checked units must be covered or candidate with every linked finding resolved for qualification. See the scope records below for out_of_scope. Include every required policy ID.
4. For every finding preserve its original ID and original report. Record the current assessment with needsValidation false, resolved true, disposition fixed or dismissed, verification and a verificationEvidence reference only after actual verification. Preserve prior IDs and reasons as above. Risk acceptance alone cannot clear these checks.
5. Generate the comparison index below. This copies observations and checks evidence hashes. Inspect the index against the independent records. Add its file reference as assurance.validation in a new local review. Preview and accept that review as described above. Never infer that a validator passed from a file's existence.
6. After acceptance, check scope records and inspect the remaining blockers first. Once resolved, obtain the actual owner's decision for this receipt. Store the trusted decision privately. Use decision accept_code_audit, owner, reason, confirmation (evidence reference), receiptDigest (receipt.integrity), receipt, review and report (relative paths), decidedAt and expiresAt (UTC with milliseconds, e.g. 2026-01-01T00:00:00.000Z). Expiry must fall within the original baseline lifetime. Verify the confirmation independently. This decision does not authorize the past execution.
7. Run gate. Do not also pass the selected receipt as supplemental material or supply a planned code result or rejection. Pass other applicable receipts with --external-material. Repeat the comparison when the target changes. No old decision transfers. Diagnose accepts --external-audit and --previous-external-audit for their respective plans.

```text
node <skill>/scripts/security-gate.mjs external-index --plan <local-plan> --review <draft-review> --save <private-directory>/index.json
node <skill>/scripts/security-gate.mjs review-external --plan <local-plan> --report <original> --review <final-review>
node <skill>/scripts/security-gate.mjs review-external --plan <local-plan> --report <original> --review <final-review> --accept-digest <preview.binding> --save <private-directory>/receipt.json
node <skill>/scripts/security-gate.mjs gate --plan <local-plan> --external-audit decision.json --osv-result <osv-result>
```

### Independent follow-up for a changed candidate

Freeze the candidate after updating tools, committing tracked changes and building. Keep evidence outside the snapshot. Before commissioning work, preview review-external against the unchanged original inventory. Check differences.delta (also candidate.delta in inspect-external). This is a scope diagnosis only. Review all other blockers separately.

- supplementable covers tracked edits and additions, including additions alone. An added path has before null and counts once even if missingTracked and reduced both list it.
- build_evidence_required also permits changed existing generated files at the same commit. The original inventory must identify each as generated with a documented basis. Verify actual inputs, build conditions and deployment records even for maps and documentation.
- full_review gives a reason. Restore missing history or evidence and retry. If the original omitted tracked files, the candidate deletes, renames or changes executable mode, an output has unknown origin, or impact cannot be bounded, obtain a new full review. No exemption by extension or path.

Copy commit, sourceFingerprint, reportDigest, files and deltaDigest from differences.delta into assurance.supplement unchanged. The digest covers the plan, old commit and inventory, and the entire ordered change list. Add these fields (replace placeholders with actual evidence):

```json
{"reviewer":"Independent team","independent":true,"impact":"Route and unchanged access check","noGaps":true,"completedAt":"2026-01-02T03:04:05.000Z","verification":{"path":"review.json","sha256":"<hash>"},"regression":{"path":"tests.json","sha256":"<hash>"}}
```

Both JSON records include the same deltaDigest, passed true, actual results and the same nonempty affected list of current paths, including unchanged impact targets. For example, tests.json can contain:

```json
{"deltaDigest":"<digest>","passed":true,"results":"Route and access tests passed","affected":["src/auth.js","out/app.js"]}
```

In review.json give the independent results, repeat reviewer, independent, impact and completedAt from the supplement, add gaps (empty only after reconciliation), and include one outputs row per changed generated file. Example row:

```json
{"path":"out/app.js","hash":"<after>","inputs":[{"path":"src/app.js","hash":"<current hash>"}],"conditions":"Locked release build","distributed":true,"destination":"worker","basis":"Matched deployment manifest","evidence":{"path":"build.log","sha256":"<hash>"}}
```

Each shipped output must appear in affected. For a non-shipped output set distributed false and give evidence proving exclusion. A shared build record is allowed. Check input completeness, evidence authenticity, actual deployment and impact with the reviewer. Hashes cannot establish these facts. Include changes to the evaluator itself in independent review. Keep the original deadline. Use UTC milliseconds between original completion and intake. Repeat steps 5–7 with new records and decisions. For tracked edits alone the legacy supplement without deltaDigest still accepts files with path, before, after and covered true plus the original common fields and separate evidence references.

The receipt can still list the original differences. Gate reports externalAudit.supplement when the follow-up accounts for them. externalAudit.state satisfied meets only the code requirement. Inspect overall state, remaining blockers and owner review separately. A missing or invalid decision file, changed evidence, unmet conditions or expired approval blocks the gate. A stale plan requires a fresh comparison.

### Private scope records for an existing static audit (v0.29.0)

After receipt, pass one private JSON array via --decisions to both commands below, alongside any dependency decisions in that array. The example shows one exclusion and a separate candidate with two findings. Repeat external_coverage for each excluded unit. Replace placeholders with verified values. Keep these records out of the original ledger, review and candidate.

```json
[
  {
    "kind": "external_coverage", "coverageId": "deployed",
    "planDigest": "<plan.integrity>", "receiptDigest": "<receipt.integrity>",
    "owner": "<policy.owner>", "disposition": "outside_plan", "boundaryPending": false,
    "reason": "Only observable after deployment. Static boundary checked.",
    "confirmation": {"path": "scope-confirmation.md", "sha256": "<digest>"},
    "followUp": "Deployment check 17",
    "decidedAt": "<UTC with milliseconds>", "expiresAt": "<UTC with milliseconds>"
  },
  {
    "kind": "external_links", "coverageId": "access",
    "planDigest": "<plan.integrity>", "receiptDigest": "<receipt.integrity>",
    "findingIds": ["A", "B"], "evidence": {"path": "mapping.md", "sha256": "<digest>"}
  }
]
```

```text
node <skill>/scripts/security-gate.mjs inspect-external --plan <local-plan> --candidate candidate.json --osv-result <osv-result> --decisions <private-json>
node <skill>/scripts/security-gate.mjs gate --plan <local-plan> --external-audit decision.json --osv-result <osv-result> --decisions <private-json>
```

Only prelisted outOfScopeIds with out_of_scope status outside requiredCoverageIds qualify. Keep all mandatory units and at least one checked unit. Apply the owner's time and proof rules from step 6 to each scope choice after receipt and before or at adoption. A planned resultDigest cannot substitute for receiptDigest. Check scope_decision_pending, scope_decision_invalid and coverage_record (duplicate, mismatched or unused record). Inspect before requesting adoption. A valid choice leaves a follow-up obligation in followUpUnits. Verify completion separately.

For each candidate preserve findingId or the full findingIds array. Use external_links when the original single reference cannot express the complete set. Include the single ID and match any original findingIds or result_fingerprints array exactly as a set of original IDs. With candidate rows, link every unresolved ID. Never split a unit or guess missing links. Independently verify the mapping against the cited records. Hash checks cannot discover an omission from all supplied evidence. A changed receipt needs fresh records.

### Inspect before asking the owner

After step 5, put a private candidate.json under the plan output root. It needs only the three relative paths below. Keep the original and receipt unchanged. If a real decision exists, supply the full decision instead so its binding and expiry are checked. Never remove an expired decision to claim readiness.

```json
{"report":"original.md","review":"review.json","receipt":"receipt.json"}
```

```text
node <skill>/scripts/security-gate.mjs inspect-external --plan <local-plan> --candidate candidate.json --osv-result <osv-result>
```

Include every other applicable receipt with repeated --external-material and current dependency decisions with --decisions. The command reads local records only. Exit 0 means the diagnostic ran. It cannot save, qualify evidence or grant permission. The nested gate shows the baseline without submitting the candidate. Its cloudflare: not_run can coexist with candidate.material accepted. The blockers list includes baseline blocks, reviews and candidate reasons. Check candidate.actions, missingEvidence, unresolvedIds and duration. Regular gate also shows externalMaterials with each supplemental receipt's binding, acceptance, unresolved IDs and reasons.

Ask the auditor for the original execution log showing elapsed seconds for this exact full run, calls and cost. The receiver must match its scope and identity and verify the measurements against the index. A separate contemporaneous parent timer record with the measured duration is usable even without a start timestamp in the report. Completion and call count alone, estimates, file dates, chat timestamps and reconstructed numbers cannot establish elapsed time. Without an existing measurement this audit cannot qualify. For a 900 second limit, absent or null is missing, zero or a string is invalid, 900 is within_limit and 901 is exceeded. A number within the limit alone proves no measurement. Usage also checks calls and cost.

For isolated observations, the receiver may add runtime to the candidate only. Use receiptDigest equal to receipt.integrity and an items array. Each item needs the exact unresolved id, isolatedRequired and impactKnown both true, documented impact and basis, and evidence with path and sha256 supporting that assessment. Verify the content manually. The original review must already identify the item as unresolved (resolved false, needsValidation true, no disposition), with known relation. Keep unrelated gaps in unverified. Never rewrite old records to make the mapping fit.

runtimeOnly compares this exact set with all findings and outstanding blockers. Only the planned route's missing submission, the pending owner choice and the mapped findings (including their candidate coverage rows) are set aside for this diagnostic. Missing OSV, unknown impact, extra issues, unverified exclusions, expired decisions or evidence problems prevent it. Check all supplied materials and confirm none are omitted. Even when true, the owner separately decides timing, scope, isolation, cost, teardown and authorization. Resolve and recheck findings before qualification.

## Source scope boundary (v0.27.1)

Confirm the resolved target directory before planning. Use a stable, isolated tree with reliable Node lstat and realpath semantics. Full scope (`.`) walks from the root. For relative file or directory scopes, the shared snapshot checks every starting component before traversal. Planning, source revalidation and execution reject symbolic links along included paths and stop on indeterminate metadata. Existing exclusions and path/mode/content hashing are unchanged.

All surfaces use the same checks for identical inputs. Review any earlier selection, path translation or workspace preparation separately. Use OS permissions and isolation for direct agent/editor access, concurrent replacement, mounts or filesystems that cannot reliably expose links. The CLI cannot enforce those boundaries.

Update security-gate on each surface. Preserve original evidence. Full scans do not require repetition solely for this change. For older partial scans where intermediate links cannot be ruled out, plan again and compare the manifest in a verified workspace. Repeat the audit if scope or entries differ or the original boundary remains uncertain.

## Resource limits and approval waits

Before start-audit or start-followup, collect applicable tool, scope, spending, sharing and test permissions together. Reuse valid approvals for the same scope. Do not launch the parent until all required decisions are in. A plan or estimated cost is not consent. Check readiness and preflight.auditBudget. Use the full audit plan digest to confirm its effective ceilings. Review controls with the operator. The optional auditResources policy in docs/SECURITY_ASSURANCE.md applies only to full and follow-up audits. Existing short scans and OSV retain their own limits.

Both live commands use one private JSON-lines writer. Use the send/end/progress protocol above. Read each response before acting. The parent can also emit asynchronous progress with an action. Route these notices separately from acknowledgements. Progress shows activeMs, waitMs, totalMs, remainingMs (minimum active, elapsed and applicable expiry), remainingElapsedMs, remainingWaitMs, remainingCalls, remainingYen including reservations, dispatchMs after reserving finish time, pendingIds, idleMs, checkPending, estimateStatus, tokens and remainingQuota. Null means unavailable. The parent measures through final checks. Log preparation and packaging outside this interval separately.

- At record_overrun, record why work exceeds the estimate. At reassess (over 150% of estimated time, calls or charges including reservations), review progress, remaining work and feasibility. Send e.g. `{"event":"assessment","reason":"extra checks","remaining":"two findings","forecast":"finish within remaining budget"}`. Preserve the actual assessment even if the next operation must stop. Only the hard ceilings stop an otherwise valid run. At preserveEvidence, stop new dispatch and finalize or preserve incomplete work. Insufficient reservations stop the parent. Do not use a rejected send as a capacity probe.
- A local one-second timer checks time and inactivity without calling an AI. After checkAfterSeconds (default 900) without an accepted send/end, verify pending IDs with the execution platform. Report actual ends only. Polling, metrics and repeated notes cannot renew time or progress. Long work may continue within limits. Receipt of an end does not imply success.
- When measured cumulative usage is available, send `{"event":"metrics","tokens":1400,"remainingQuota":5000}`. Do not estimate counters. If maxTokens is set, send a measured baseline before dispatch, include reserveTokens in each send and cumulative tokens in each end. Dispatch serially under this constraint. Stop if measurements disappear. No provider quota API is called. A parent cannot cap unreported external usage.
- For service or transport failure send `{"event":"service","reason":"429"}` using 429, RESOURCE_EXHAUSTED, quota, network, agent_failed or parent_lost. These close incomplete. Never convert these to human wait, auto-retry, switch plans or evade limits. If the controller disappears, stdin EOF, errors, SIGINT/SIGTERM or the timer preserve an incomplete run when possible. A crash can leave just a ticket. Preserve it and the trusted transcript. Never stitch together two processes.

Only when maxWaitSeconds is explicitly configured and a new operator decision is actually required, stop dispatch, settle all pending attempts and stop all other work. Send the first row below. Retain the challenge returned by the live parent. Have the configured owner approve that exact reason and scope. Store the second row as a new private file outside the run directory under the output root. Send the third row to the same parent only after approval.

```jsonl
{"event":"pause","reason":"additional human review","scope":"specific pending decision","stopped":true}
{"challenge":"<challenge>","approved":true,"owner":"<policy owner>","decidedAt":"<ISO UTC>","reference":"<private consent record>"}
{"event":"resume","decision":"consent-01.json","remainingSeconds":300}
```

On refusal stop immediately. Silence never resumes. The meter checks the run directory, source, plan, tools and expiry. No activity besides progress, resume or termination is allowed during a hold. Keep the host awake. A watchdog gap over 60 seconds or clock disagreement over one second fails closed. Operator verification of actual inactivity outside the parent remains necessary. elapsedMs is total time, resources.waitMs is the sum of verified holds and duration_seconds rounds up active time. Budget and plan expiry are independent. No wait extends the 24-hour plan authorization window or the original audit lifetime.

### Deadline check before dispatch

Read readiness.timeWindow or inspect-static --budget resources.timeWindow. The parent repeats the check before dispatch. The shortest applicable window wins across active and elapsed limits, local and receiving plan lifetimes (24 hours each), baseline expiry and separate approval expiry. The latter deadlines must be strictly later than expected completion. Check fits, limiting, remainingMs, requiredMs and action. If plan or receiver binds first, regenerate that plan or request and renew dependent approvals. For approval expiry, obtain fresh approval within the baseline lifetime. If baseline binds first, use a fresh full audit. Never rewrite timestamps.

During a hold absolute deadlines still run. On resume report remainingSeconds as a positive whole number including final checks. The parent uses at least the outstanding original estimate and the finalization reserve. If no positive estimate remains, a fresh forecast is required. Revalidation consumes active time. A failed resume closes incomplete. During normal execution the forecast is advisory after initial dispatch while reservations and hard deadlines remain enforced.

## Planned static follow-up

Use this route on the **receiver** after a full receive-static request was executed with external-static and import-cloudflare returned an accepted result. It also reads v0.29.0 originals. Keep the original receiver plan, issued preflight, accepted result, separate trusted run digest, approvals and all original files in private storage. By default the original location is required. If it changed, perform [Relocate accepted static evidence](#relocate-accepted-static-evidence) after planning and before inspection. Never edit, reseal or import the old report against the revised source. An executor check alone, a rejection or an unsolicited report cannot be used here.

1. Confirm the original request, trusted result digest, auditor identities, authorization, exclusions, limits and remaining time against the private records. Finish all fixes, tests, kit updates and builds. Commit the candidate, including regression sources. Include the gate update itself in the independent review. Keep private records outside the repository. Use a clean candidate checkout with verifiable ancestry. Keep the security boundary, full scope and provider pins unchanged. Only resource settings may differ. In the examples G points to the updated security-gate.mjs and P is a private directory (0700). Keep the offline database options for offline scans as shown at the top of this document.
2. Put unchanged copies of the original receiver plan and accepted result in P if necessary. All names inside base.json, --static-base, --supplement and evidence references are relative to P. The old result still points to the original report directory. In base.json use the independently confirmed parent digest.

```json
{"plan":"old-plan.json","result":"accepted.json","runDigest":"<trusted parent digest>"}
```

```sh
node "$G" plan --audit-role receive-static --target "$PWD" --ai-surface codex --trigger release --output-root "$P" --estimate "$P/estimate.json" --database-root "$DB" --database-at "$DB_AT" --save "$P/fixed.json"
node "$G" inspect-static --plan "$P/fixed.json" --static-base base.json
```

3. Check reasons, findingIds, delta and resources privately. Exit 0 only confirms inspection ran. recover_evidence means restore missing history or clean the candidate and repeat inspection. For a shallow candidate, obtain authorization to deepen it from a trusted source or use a complete local clone. Keep the old clone untouched. Recover missingOrChanged from the trusted archive. Do not edit a sealed plan. If the original inventory or report cannot be recovered, the baseline expired, policy boundaries or pins changed, history diverged, files were deleted, renamed or changed mode, or impact cannot be bounded, obtain a fresh full audit. Never bypass a failed planned audit using retrospective intake.

   Tracked additions and edits must match Git. For an existing unmanaged build output, add an outputs array to base.json with one object per changed output containing path, hash (original), basis and evidence ({path,sha256} for the original build record). Verify provenance against that record. For build_evidence_required also supply the new outputs, input hashes, build conditions and deployment evidence in review.json as in the retrospective examples above. Unknown additions or deleted outputs cannot qualify.

4. Obtain a private per-round budget approval. resources.original and originalUsage describe the original limits and measurements. cumulative and runs include prior rounds. available.shared is the remaining common allowance, floored to whole seconds. available.separate is the project ceiling for a separately approved round. Copy resources.previous and delta.deltaDigest into a fresh budget.json. Use shared for normal remaining-budget use. Use separate only with explicit new authorization. An example follows.

```json
{
  "mode":"separate","approved":true,"owner":"<policy owner>","reference":"<private approval>",
  "purpose":"Review fixes and changed kit files","previous":"<resources.previous>","deltaDigest":"<delta.deltaDigest>",
  "approvedAt":"<ISO UTC>","expiresAt":"<ISO UTC, no later than resources.expiresAt>",
  "estimate":{"seconds":480,"agentInvocations":6,"additionalCostYen":0},
  "limits":{"seconds":600,"agentInvocations":8,"additionalCostYen":0}
}
```

   Reassess full scope if the changes span trust boundaries or approximate a full audit. At half the original file count or more, a specific scopeRationale in the approval is mandatory. File count alone cannot establish safety. Take the full route when coverage cannot be justified. With existing decisions, pass the same --decisions file through inspection, start and gate.

```sh
node "$G" inspect-static --plan "$P/fixed.json" --static-base base.json --budget budget.json
# Confirm resources.canStart and review resources.action before launching the meter.
node "$G" start-followup --plan "$P/fixed.json" --approve-plan "$FIXED_DIGEST" --static-base base.json --budget budget.json --directory round-01
```

   Wait for started. Use the resource protocol above. Meter every dispatch and retry. For example, send the first row before dispatch and the second only after the real independent reviewer has returned. Record the actual maximum cost reservation and measured cost. Keep all required critique and verification assignments. Complete the files in step 5 before sending finish.

```jsonl
{"event":"send","id":"review-1","role":"review","retry":false,"reserveSeconds":300,"reserveYen":0}
{"event":"end","id":"review-1","agentId":"reviewer-id","outcome":"success","costYen":0}
```

5. Review every fix, affected unchanged caller, dependency and kit update. Obtain separate test authorization and run regression checks. Write review.json and tests.json in P/round-01. Use the same reviewer ID as the successful end and the actual completion time inside this run. Preserve all findings, including unresolved ones. Send `{"event":"finish"}` after the files are final. Retain the returned runDigest independently. A complete measurement does not imply accepted findings. Create follow-up.json with a supplement object. Copy the entire delta from inspection into supplement and add these fields. All evidence references use SHA-256 of the exact file bytes. The run reference uses the returned parent digest.


```json
{"reviewer":"reviewer-id","independent":true,"impact":"Explain all changed paths and affected callers","completedAt":"<ISO UTC>","noGaps":true,"verification":{"path":"round-01/review.json","sha256":"<hash>"},"regression":{"path":"round-01/tests.json","sha256":"<hash>"},"run":{"path":"round-01/follow-up-run.json","runDigest":"<parent digest>"}}
```

The following examples assume one tracked fix, an added test and an unchanged caller. Replace every example with observed facts. In review.json repeat the supplement's reviewer, independent, impact and completedAt exactly. Account for every findingIds entry once with the actual changed path and verified outcome. Record each new finding with a unique id, severity, affected path, resolved status, results and separate evidence reference. Unresolved findings block. Omit manual usage. The gate reads attempts, costs and clocks from the parent record.

```json
{
  "deltaDigest":"<deltaDigest>", "reviewer":"reviewer-id", "independent":true,
  "developer":"developer-id", "receiver":"receiver-id",
  "independence":{"path":"sessions.json","sha256":"<hash>"},
  "impact":"Explain all changed paths and affected callers", "completedAt":"<ISO UTC>",
  "affected":["src/api.js","test.js","src/caller.js"], "gaps":[],
  "resolutions":[{"id":"F1","path":"src/api.js","resolved":true,"results":"<independent verification>"}],
  "newFindings":[],
  "passed":true, "results":"<review scope, methods and conclusions>"
}
```

sessions.json records the independent assignment. Check the underlying session and measurement logs.

```json
{"deltaDigest":"<deltaDigest>","reviewer":"reviewer-id","developer":"developer-id","receiver":"receiver-id","basis":"<separate session and role evidence>"}
```

tests.json must list the same affected paths in the same order, including every change and at least one verified unchanged impact target. Never invent an impact target to pass this check.

```json
{"deltaDigest":"<deltaDigest>","affected":["src/api.js","test.js","src/caller.js"],"passed":true,"results":"<commands, environment, cases and actual results>"}
```

6. Obtain current dependency evidence for fixed.json. Supply the same --decisions file to inspection and gate when decisions apply. Include still-valid original coverage decisions bound to the old plan and result. They cannot waive required coverage. Review all exclusions again for the revised target.

```sh
node "$G" run-osv --plan "$P/fixed.json" --approve-plan "$FIXED_DIGEST" --database-root "$DB" --database-at "$DB_AT" --save "$P/osv.json"
node "$G" inspect-static --plan "$P/fixed.json" --static-base base.json --supplement follow-up.json
```

7. With only owner_decision pending, show the owner the evidence, limits and approvalDigest. Preserve their actual decision as owner.json. Its expiry cannot exceed the original completedAt plus baselineMaxAgeHours. A checksum does not authenticate the owner or reviewer. Verify identity and consent separately.

```json
{"digest":"<approvalDigest>","owner":"<policy owner>","accept":true,"reason":"<decision rationale>","decidedAt":"<ISO UTC>","expiresAt":"<ISO UTC>"}
```

Copy that object to follow-up.json as approval alongside supplement. Add only the following field inside approval, leaving owner.json intact.

```json
{"confirmation":{"path":"owner.json","sha256":"<hash>"}}
```

```sh
node "$G" gate --plan "$P/fixed.json" --static-base base.json --supplement follow-up.json --osv-result "$P/osv.json"
```

Include other applicable --external-material records. Do not mix --cloudflare-result, --cloudflare-receipt or --external-audit with this route. staticAudit.state satisfied covers code only. Require overall READY and separate release authorization. A stale plan aborts before evaluation. Regenerate it and repeat inspection and approval.

### Subsequent rounds

Use one private output root for the chain. Preserve each immutable plan, ticket, budget, review, tests, original report, run and owner record. Use new names for every round and take the cumulative diff from the original. Copy base.json to a new file and append prior completed measurements in order. Keep the following fields next to the original plan, result and runDigest.

```json
{"history":[{"plan":"fixed.json","path":"round-01/follow-up-run.json","runDigest":"<prior digest>"}],"historyHead":"<last trusted digest>"}
```

Use this updated --static-base for every operation. Reconcile the complete history with independent parent logs, especially when moving storage. Inspect again, obtain a new authorization bound to the new head and review all findingIds including prior new findings. Earlier approvals cannot clear past overruns. A local follow-up-<previous>.json reserves one successor. Keep it even after interruption. Never delete it to retry. An incomplete or unaccounted round requires reconciliation and a new full baseline if continuity cannot be established. A final decision covers only the reviewed candidate.

### Relocate accepted static evidence

Use this receiver procedure **after** a move, including a backup restore or computer replacement. No pre-move export, old directory, symlink, resealing or reimport is needed. It applies to planned full audits (v0.29.0 originals included). For retrospective material use Refresh OSV below.

1. Stop writers and retire all other writable copies. The authorized owner must check the custody, identities, original request, accepted result integrity, separately delivered parent runDigest, approvals, all runs, outstanding reservations and latest move against independent records. Reconcile backups and rule out concurrent branches. If any of these checks are uncertain, stop. A hash cannot prove authority or expose an entirely missing later copy.
2. Set A to the **current absolute equivalent of the old receiver outputRoot**, preserving the original relative layout. For example, if the result names /old/private/audit-7/REPORT.md and outputRoot was /old/private, use A=/new/private with audit-7/REPORT.md underneath. Do not point at audit-7. Use canonical private directories (0700, restrictive ACLs), outside and separate from the candidate. Keep one dedicated writable P per audit chain, with no symlinks. Use separate project directories under central storage. A may be read-only. Copy the unchanged issued request to P/request.json and keep the old plan and result in P as in step 2 above.
3. Move the whole existing follow-up ledger into P with relative names unchanged. Include all static-move records, reservations, round directories, associated evidence and decisions. Keep earlier comparison plans under their original names. Prepare a new base.json as above. For completed rounds include **all** history entries, including the latest, and historyHead. Each entry must also specify decision (relative path of that round's supplement and owner decision file, or explicit null only if none was issued), and decisions if the owner used a separate nonempty coverage decision array. Preserve the original confirmation files. Keep prior entries unchanged on subsequent moves. An unfinished ticket cannot be resumed by moving it.
4. Create a fresh comparison plan as in step 2, using an unused filename. Confirm its digest and the transfer permission. Set RESULT to the trusted accepted result integrity, RUN to the independent parent digest, HEAD to RESULT if there have been no rounds, otherwise the independently confirmed last follow-up runDigest. Set PREVIOUS to none for the first move. On later moves use the separately retained last relocation digest both in PREVIOUS and in base.json as relocation. Include --decisions with current coverage choices where required.

```sh
node "$G" relocate-static --plan "$P/fixed.json" --approve-plan "$FIXED_DIGEST" \
  --static-base base.json --request request.json --archive-root "$A" \
  --result-digest "$RESULT" --run-digest "$RUN" --history-head "$HEAD" \
  --previous-move "$PREVIOUS" --owner "$OWNER" --reason "$REASON" \
  --confirm authorized-single-ledger
```

5. Check status verified, head, rounds, cumulative and expiresAt. Preserve the exclusive `static-move-<result>-<sequence>.json` record in P. Record its relocation digest independently, together with the authorized operator, actual transfer date and reason. verifiedAt is the verification time. Add or replace only relocation in a **new copy** of base.json called moved.json. For a first move without rounds it looks like this.

```json
{"plan":"old-plan.json","result":"accepted.json","runDigest":"<RUN>","relocation":"<returned relocation digest>"}
```

```sh
node "$G" inspect-static --plan "$P/fixed.json" --static-base moved.json
```

6. Match the latest relocation digest and ledger head against independent records before each operation. Use --static-base moved.json throughout steps 3–7 above and retain relocation when extending history. Expect supplement_required for eligible changes. Obtain a fresh bound budget and independent review, regression evidence, current OSV and owner decision. Movement never renews time or transfers prior clearance. The parent rechecks at pause, resume and finish. A pending reservation blocks a new start. After completion use --supplement for that round or extend history for the next review. On mismatch restore verified copies and inspect again. Do not delete reservations or recreate missing history from estimates.

### Delegated follow-up with a separate controller

Use this optional route after planned static inspection, including after relocation. The local start-followup route stays available for local budgets. Use updated trusted kit scripts on both sides. The controller can serve any qualified service. No GUI, messaging provider, orchestrator, account credentials or live link to the receiver is required by the protocol.

**Trust boundary.** An independent controller must mediate every agent launch, including the coordinating agent, descendants, batch members and retries. It must block unreserved dispatch, independently observe actual completions, costs and isolation, and enforce one grant per request in durable storage. A separate trusted observer signs the permit and final observation. Keep its signing key, authoritative log and controller storage inaccessible to the agent, checkout and test process. Never sign the agent's own report on trust. A hook that can fail open, delegated work hidden by a service, or an editable log cannot qualify. Without this infrastructure stop before issue. The kit verifies evidence and meters events. It does not provide a service interceptor, isolation runtime, identity authority or global lock across copied machines.

**Wire format.** JSON files are UTF-8. New commands return one JSON value on stdout except for the live JSON-lines session. Input errors exit 1 with a BLOCKED reason on stderr. Incomplete sessions exit 2 and retain their reservation. Use a private umask, new files, and authenticated transfer. Hash files as exact bytes with SHA-256 (lowercase hex). For JSON object digests and signatures use the UTF-8 bytes of JSON.stringify(canonical(body)) from security-lib.mjs (recursively sorted keys, array order unchanged, no trailing newline). Sign the body excluding signature using Ed25519 and append a base64 signature. The public key is base64 DER SPKI. Never put a private key in a request. Use UTC ISO timestamps, integer yen, and stable opaque IDs for people, services and attempts (1–128 ASCII letters, digits, underscores, dots or hyphens, first character alphanumeric).

**1. Receiver.** Inspect the complete baseline, current checkout and any relocation chain as above. Collect the operator's explicit approval of the bound budget, identities, disclosure, exact test suite and isolation together. Add delegation to the existing shared or separate budget. Use only seconds, agentInvocations and additionalCostYen in estimate. Include the coordinator and at least one independent reviewer in the estimate and limits. Use the same --decisions throughout where applicable.

```json
{"delegation":{"service":"service-id","coordinator":"audit-lead","developer":"dev-id","receiver":"intake-id","observerKey":"<trusted public key>","suiteDigest":"<approved suite hash>","contextDigest":"<approved context hash>"}}
```

Add a separate qualification object to the same budget before issue. Its signed body has kind external-followup-qualification-v1, eligible true, planDigest (receiver plan integrity), previous and deltaDigest from inspection, scopeDigest (digest of the delegation object), environmentDigest (digest of the verified product, version, configuration and execution environment), verifiedAt and expiresAt, and the nine evidence hashes named in step 2. Use the approved observer key and the signature encoding above. Verify the actual environment, key and permissions again before launch. The grant must match those nine hashes. The request binds environmentDigest, checksDigest and the earlier expiry. Changed conditions require renewed verification. A provider name or self-report never qualifies.

A configured auditResources.maxTokens is unsupported for delegated work. Keep the cap. Use local start-followup with its ordinary approval and serial reservations when appropriate. For a delegation budget, inspect-static returns resources.canStart false with action external_max_tokens_unsupported or qualification_unverified for these blockers. Do not issue on a false result. The external controller also refuses a capped request before marking it used.

The context is a reviewed file with only necessary finding details, prior code or comparisons, allowed tests, sandbox requirements and impact assumptions. Include the exact approved test inputs and invocation in the suite or its manifest. Strip credentials and private history from transfers. Supply a clean, independent checkout matching the approved commit and fingerprint. Do not grant access to the receiver ledger. If the source cannot be shared safely, stop. Set B to the current base filename (including relocation if present), P to the private receiver output root and G to the trusted CLI.

```sh
node "$G" inspect-static --plan "$P/fixed.json" --static-base "$B" --budget budget.json
node "$G" issue-followup --plan "$P/fixed.json" --approve-plan "$FIXED_DIGEST" \
  --static-base "$B" --budget budget.json --directory round-01 > "$P/request-01.json"
```

The exclusive receiver reservation contains the request. Preserve its integrity separately as Q. Send the request, approved context and source through the authorized channel. The request carries the delta, finding IDs, policy and approval digests, previous head, relocation digest, limits and earliest absolute expiry (epoch ms). It omits old evidence, receiver paths and private approval text. If transfer fails recover the existing request from the reservation. Never delete it to retry.

**2. Executor.** Set E to a canonical private controller root outside the independent checkout T. The protected observer verifies the request against Q, atomically consumes its runId for the single authorized controller and supplies permit.json. The signed body has kind external-followup-permit-v1, requestDigest Q, rootDigest (SHA-256 of the canonical E path string), and the following evidence references as SHA-256 values. Each must identify a successful independently verified check.

- recognition, independence, parentMeasurement, originalPreservation
- allDispatches, failClosed, singleLedger, isolatedRegression, noReceiverAccess

Include costConfirmation following the executor spending contract with role executor, checkedBy, ref, planDigest Q, surface equal to delegation.service, checkedAt on or after issue, expiresAt, limitYen equal to the authorized maximum, contractCovered, meteredBlocked and autoPurchaseBlocked all true. The earlier of permit cost expiry and request expiry must cover execution. This generic service identifier does not change the registered product rules for full static audits.

```sh
node "$G" start-external-followup --request "$E/request.json" --request-digest "$Q" \
  --target "$T" --output-root "$E" --context "$E/context.json" --permit "$E/permit.json"
```

Wait for started. Use the existing send/end protocol with an additional parentId in each send. The first dispatch has role coordinator and parentId null. Each later dispatch specifies the still-open parent attempt id. Reserve each dispatch before launch. Report the real outcomes including refused calls. End children before parents. A distinct successful review attempt must identify the reviewer. Do not count a batch as one call. Account for model usage separately from agent launches. Unknown costs, hidden delegation, loss of the controller and unapproved scope must stop work. There is no pause exemption in this route. The non-AI controller performs final validation. All AI work including drafting and critique must finish inside the meter.

```jsonl
{"event":"send","id":"lead","parentId":null,"role":"coordinator","retry":false,"reserveYen":0,"reserveSeconds":300}
{"event":"send","id":"r1","parentId":"lead","role":"review","retry":false,"reserveYen":0,"reserveSeconds":200}
{"event":"end","id":"r1","agentId":"independent","outcome":"success","costYen":0}
{"event":"end","id":"lead","agentId":"audit-lead","outcome":"success","costYen":0}
{"event":"finish"}
```

Before finish the controller stores review.json, tests.json and independence.json under E/<runId> using the planned schemas above. Paths inside the evidence use the **receiver round name**, e.g. round-01/independence.json. For new findings and build outputs use proof-<lowercase-id>.txt attachments with lowercase ASCII letters, digits, underscores and hyphens only. Include every prior finding in resolutions, retaining unresolved statuses. Use only approved isolated regression with no receiver credentials or network access. Add isolated true, suiteDigest and logDigest (actual captured test log hash) to tests.json. Preserve the test log in protected custody. The CLI does not execute arbitrary test commands. Evidence files together are limited to 8 MiB before JSON encoding. Preserve ticket.json, run.json and the used marker.

**3. Independent reconciliation.** The observer independently constructs the ordered dispatches array from authoritative launch records. Each entry has id, parentId, role, retry, outcome, agentId (null for an unidentified refusal) and costYen. Verify the complete interval, budgets, checkout, reviewer independence and regression log before signing. The signed body contains kind external-followup-observation-v1, requestDigest Q, runDigest from finish, dispatches, complete true, singleUse true, isolated true, suiteDigest and logDigest. No extra dispatch or missing retry is allowed.

```sh
node "$G" check-followup --request "$E/request.json" --request-digest "$Q" \
  --target "$T" --output-root "$E" --context "$E/context.json" \
  --observation "$E/observation.json" > "$E/return.json"
```

Deliver return.json to P after disclosure review. Transmit the confirmed external runDigest independently as RUN. The controller may perform these steps automatically using protected channels.

**4. Receiver.** Recheck active permissions, the authoritative ledger and both trusted digests. Use the unchanged approved budget, plan and base.

```sh
node "$G" import-followup --plan "$P/fixed.json" --approve-plan "$FIXED_DIGEST" \
  --static-base "$B" --budget budget.json --request-digest "$Q" \
  --bundle return.json --run-digest "$RUN"
```

measurement_received confirms metering only. Inspect inspection.reasons, the generated decision path and run. Preserve the returned **receiver** run.runDigest independently for history, distinct from RUN. Obtain current OSV evidence, resolve outstanding findings and follow steps 6–7 above. Copy the generated decision to a new file for the actual owner approval and use that file for gate. On subsequent rounds retain the entire round including external.json, native record, owner decision and original reservation. Older gates reject the external record type. On any partial write, unknown result, failed test or incomplete run preserve all records, freeze the reservation, reconcile actual usage and stop. Never reuse an approval or automatically redispatch.

#### Recover a lost import response

Use the original trusted Q and R and the parent digest PREVIOUS from issue. Use the current private ledger root P. Only for lookup, --plan names the retained receiver comparison plan relative to P. Supply --receipt-digest "$H" as an optional additional check when H is already known.

```sh
node "$G" lookup-followup --output-root "$P" --plan fixed.json --previous "$PREVIOUS" \
  --request-digest "$Q" --run-digest "$R"
```

Success returns receipt_verified with requestDigest (Q), runDigest (R), receiptDigest (H), runId, historicalOnly true and retryAllowed false. The command reads the reservation, plan, ticket, signed bundle, original decision, evidence and completion marker. Preserve the generated decision unchanged. It can check a retained round after expiry or relocation with the same relative layout. It cannot establish current eligibility, freshness, custody, revocation or ledger completeness. Always run the normal checks for current use. Missing records return receipt_unknown, mismatches receipt_mismatch and malformed digests invalid_lookup (exit 1, JSON on stderr). Never infer permission to resend, reimport, release budget or start another run. For missing Q or R recover the independent originals first.

## Refresh OSV after independent follow-up (v0.30+ external material)

Use the **first** plan and accepted receipt that match the independent records, even on the tenth refresh. Only the receiver needs to perform the comparison. Preserve the private archive, including the original report, final review, proofs and build records. Verify the delivery channel, reviewer independence and original hashes against trusted records. Hashes cannot authenticate a person or detect wholesale replacement of an archive.

1. Freeze the same project, commit, modes, outputs, build conditions, affected paths, tools, scope, policy and dependency inputs. Check that deployment and impact assumptions outside the tree still hold. Stop on uncertainty. Keep the original private root accessible or use the approved relocation below. For a new private root copy the unchanged report, review and proofs with identical relative paths. Use new names for new receipts and decisions.
2. Recreate the plan with the original options and a current DB. Review and authorize the plan and run OSV again as above. Run review-external twice as above on the unchanged report and final review, checking the new binding before acceptance. Keep the new receipt in the current root. Reference it in the current candidate. Do not edit deltaDigest, verification, regression or timestamps.
3. Use the same pair of options below. The plan arguments are file paths. The previous receipt is relative to the original output root or approved archiveRoot. Candidate and decision names are relative to the current root. Omit --decisions when there are no separate records.

```text
node <skill>/scripts/security-gate.mjs inspect-external --plan new.json --previous-plan first.json --previous-receipt first-receipt.json --candidate candidate.json --osv-result scan.json
node <skill>/scripts/security-gate.mjs diagnose --plan new.json --previous-plan first.json --previous-receipt first-receipt.json --external-audit decision.json --osv-result scan.json --decisions choices.json
node <skill>/scripts/security-gate.mjs gate --plan new.json --previous-plan first.json --previous-receipt first-receipt.json --external-audit decision.json --osv-result scan.json --decisions choices.json --save gate.json
```

4. After inspection obtain current owner decisions for each exclusion and formal acceptance. Bind them to the new receipt as above. The owner must review today's exclusions, follow-up obligations and scan findings even if the code is identical. Rebind runtime justifications to the new receipt. Preserve unresolved findings and all remaining tests. No test or publication authority follows.
5. Read candidate.followUp or current.followUp together with reasons and gate blockers. refresh_osv requires a current complete scan, owner_decision requires personal confirmation, delta_review requires checking the original pair and affected changes, full_review requires reviewing the whole baseline. For review_dependency_impact_on_code assess reachability and reopen code review where affected or uncertain. The gate records externalAudit.reconciliation automatically. codeDigest stays stable while the reconciliation integrity includes the current plan, receipt, scan and decisions. A comparison alone cannot satisfy the gate.

Both plans need detailed inventories. Changes to the kit inside the target count as code changes. Review those changes once before starting a new series. To check a frozen v0.30 tree use a separately reviewed current CLI outside that tree with the original target and unchanged provider pins. An unverified evaluator change, unavailable archive or different policy requires reassessment. The original baseline deadline still applies.

### Relocated retrospective material and reviewed gaps (v0.38+ receiver)

For an accepted external-material-v1 without auditRole or request, keep the frozen target unchanged. Run the reviewed new CLI from outside it. Complete steps 1–3 above using a private copy even if the first root is gone. No prior migration ticket is needed. First inspect without --external-refresh to obtain candidate.unverifiedRows (zero-based index and rowDigest). A missing archive will still block this preview. Never use a guessed location or edit a receipt.

Have the receiver compare the exact first plan and receipt digests to trusted delivery records. Check the custody history, every original file and the meaning of each row with the owner. Store a new private refresh.json under the current output root, for example (replace all placeholders):

```json
{
  "kind": "external-refresh-v1",
  "previousPlan": "<first plan integrity>", "originalReceipt": "<first receipt integrity>",
  "planDigest": "<new plan integrity>", "receiptDigest": "<new receipt integrity>",
  "archiveRoot": "<owner-approved canonical absolute private directory>",
  "owner": "<policy owner>", "reason": "<custody history and scope checked>",
  "decidedAt": "<UTC ISO with milliseconds>", "expiresAt": "<UTC ISO within baseline deadline>",
  "runtimeDigest": "<digest of candidate.runtime>",
  "rows": [{
    "index": 0, "rowDigest": "<from preview>", "status": "runtime_duplicate",
    "findingIds": ["F1"], "reviewer": "<reviewer>", "basis": "<why these refer to the same test>",
    "impact": "<affected scope>", "impactKnown": true, "noOtherGap": true,
    "evidence": {"path": "comparison.txt", "sha256": "<file hash>"}
  }],
  "confirmation": {"path": "owner.json", "sha256": "<confirmation file hash>"}
}
```

Use one row per original unverified string, including repeated text. Use [] for no gaps. For resolved supply verification with the observed result instead of findingIds. For approved_step also supply procedure, authorization (path and sha256) and completed=true. Permission alone cannot clear an unfinished step. Keep independent_gap, uncertain impact, procedure defects and incomplete evidence blocked. Do not infer duplication from IDs or keywords. Omit runtimeDigest only without runtime duplicates.

All proof paths are relative to the current root. Keep first-receipt.json in archiveRoot with the original relative layout. The owner confirms the entire payload after receipt and before formal acceptance. In the separate owner.json record approvedDigest equal to digest(payload without confirmation), then attach its file hash. Use the exported digest function from the new security-lib.mjs for canonical JSON and SHA-256 of raw bytes for files. For example, run from the private directory with LIB set to the absolute library path:

```sh
node --input-type=module -e 'import fs from "node:fs"; const {digest}=await import(process.env.LIB); const {confirmation,...payload}=JSON.parse(fs.readFileSync("refresh.json")); console.log(digest(payload))'
node "$CLI" inspect-external --plan new.json --previous-plan first.json --previous-receipt first-receipt.json --candidate candidate.json --osv-result scan.json --decisions choices.json --external-refresh refresh.json
```

Append the same --external-refresh refresh.json to diagnose and gate above. Renew all scope decisions independently. Confirm the owner record through a trusted channel. Digests cannot establish identity or semantic equivalence. Preserve the refresh, its confirmation and reconciliation.refreshDigest for each round. Only inspection can classify runtime duplicates. Even with rowsVerified, supplement, runtimeMatched and runtimeOnly true, the gate stays BLOCKED for outstanding observations. Obtain separate permission before any test or release.

## Limited testing after retrospective receipt

From v0.39.0 the project may conduct a narrowly scoped evidence collection test after an independent safety assessment and explicit owner authorization under all eight conditions in docs/SECURITY_ASSURANCE.md. This applies even when inspect-external reports candidate.material=accepted, candidate.supplement=true, candidate.runtimeMatched=true, candidate.rowsVerified=false, runtimeOnly=false, gate.state=BLOCKED and externalTest=not_granted together. The last field describes the kit's lack of a grant. runtimeOnly is advisory. No exit code, boolean or allowlist of blocker strings establishes safety.

1. Repeat the inspection above with every applicable receipt and current decisions. Check gate.blocked, gate.review, gate.externalMaterials, candidate.reasons, actions, duration, missingEvidence and reconciliation against trusted originals. Verify authenticity, independence, required phases, coverage, target, delta and regression, current dependencies, decisions and deadlines.
2. Match unresolvedIds and any pendingCoverageFindingIds to the original findings and ledger. Match every unverifiedRows index and rowDigest to the review and refresh. Account for each obligation within a row. unverified and refresh_rows may hide missing proof. findings, unresolved_finding and pending_validation_coverage alone do not identify the cause. Inspect the evidence for every item and the impact on the proposed test.
3. Use the existing project runbook and approval records. Specify scope, timing, safeguards, entry and exit criteria. Obtain all available safety prerequisites first. Verify that unused features are inaccessible. Define how to observe runtime-only behavior and when to abort. Verify dedicated isolation, synthetic inputs, restricted access, resource and cost limits, monitoring, stop and teardown. The owner must understand the purpose, exact target, scope and residual risks and explicitly authorize this test. Timing approval alone is insufficient.
4. Stop on any missing condition, stale evidence, mismatch, unclassified item, unknown impact, permission boundary or cost. Stop, preserve evidence and clean up if a condition fails during the test. Record actual results and outstanding work. Keep BLOCKED and both false values unchanged until normal reassessment. Never count pending steps as complete or transfer permission to deployment, real data, ongoing use or release.

This does not relax audit sandbox rules or change receive-static. Do not edit frozen targets to adopt this procedure. Apply the reviewed policy externally as described in UPGRADE_GUIDE.md.

## Runtime evidence for unchanged candidates

Use the existing [planned static follow-up](#planned-static-follow-up) commands, approvals, history and private evidence format with the following changes. Do not use retrospective intake for a requested audit.

1. Before the first full receive-static audit, inspect plan.followUpEligibility and repeat readiness. Compare missing, changed, modeChanged and candidateOnly by path. generated is the subset marked by diagnosticPaths, not proof of provenance. Resolve index drift separately. For an extracted tree, prepare a dedicated complete clean Git root **before** auditing. Record upstream commit, justified exclusions, input hashes, build conditions, generated outputs, exact payload and permission boundaries for independent review. Commit the complete reviewed distribution including generated files. An exclusion map alone cannot qualify a partial Git tree. Never commit later to redefine a historical audit. Recover the exact original checkout or obtain a new audit if completeness cannot be proved.
2. Use an unchanged full candidate and a new receiver plan. Preserve the old result, ticket and all original evidence. Keep the same commit, bytes, modes, policy boundary and locks. Run inspect-static normally first. Only for no_verifiable_change and exclusively operational needs_validation findings, add runtime to a new static base as a private {path, sha256} reference. Keep relocation and history. The referenced JSON contains owner, resultDigest (original integrity), sourceFingerprint, environment, version, distribution (document the verified mapping and boundaries), and findings. Include every non-rejected ID exactly once. Verify the scope against original findings and actual deployment, including every condition in a multi-condition finding. Example findings entry:

```json
{"id":"F1","runtimeOnly":true,"basis":"Only the live access setting remains","path":"src/api.js","conditions":[{"key":"access","expected":"private","availableAt":"test","requiredAt":"release"}]}
```

3. Stages are planning, test, real-data and release, in order. Check policy evidenceStages first. Do not defer public prerequisites. A gate with a fresh OSV and only pending runtime evidence can show isolatedTest consideration. For a removable, owner-only synthetic trial, a separate testPermission reference in the base may point to a JSON record with owner, planDigest, scopeDigest (runtime.sha256), isolated, ownerOnly and syntheticOnly all true, rollback, reference to actual permission, approvedAt and expiresAt within baseline validity. Check identity, isolation, costs and teardown before acting. Stop if separation or prerequisites are uncertain. Real data always needs separate authorization. No command deploys or publishes.
4. Run inspect-static again. Use its runtime delta with empty files unchanged. Bind budget to the new deltaDigest, use start-followup or the qualified delegated procedure. Supply the sanitized scope and observation material to the independent reviewer. Retain the separate regression and independence records. In review.json set completeDistribution and runtimeOnly true only after independent confirmation. Include all relevant paths in affected and all IDs in resolutions. Each resolution has id, path, resolved, results and observations (array of private {path, sha256} references, one per condition). For delegation use proof-*.txt containing JSON in the round directory. Example observation fields:

```json
{"id":"F1","key":"access","expected":"private","observed":"private","kind":"direct","method":"read-only configuration check","collector":"operator","environment":"isolated","version":"build-1","sourceFingerprint":"<original fingerprint>","observedAt":"2030-01-01T00:00:00.000Z","expiresAt":"2030-01-01T01:00:00.000Z"}
```

5. Substitute actual values and UTC times. Never store secrets. Only exact direct results count. Confirm platform version and identity from trusted logs. Keep collector, reviewer and owner distinct. Do not submit inferred results as observations. Review remaining and missingConditions. Preserve partial rounds and their proofs in history, then obtain a fresh measured review of the complete set under the same scope. New findings require separate assessment. Apply the usual approvalDigest, owner confirmation and expiry, and run gate with a new OSV result for this plan. READY remains an evidence decision. Hashes cannot authenticate people or prove real deployment.

### Retry after a failed dispatch

Count each send. Stop on communication loss, unknown completion, interruption, quota or 429. Never auto-resend. Preserve the parent record and reconcile independently. HTTP 404 alone gives no permission. Only after independent confirmation of a single child that never started, record failure "child_not_started" with failed or refused on end. If known, supply numeric httpStatus. Only the immediately preceding attempt may be retried once with a fresh id, same parent and role. Check pre-existing permission for that scope, health, termination and absence of duplicate dispatch against trusted records. Add retry true and retryDecision to send. Include failedId, reason, decidedBy, reference, approvedAt (before first dispatch), expiresAt, approved, parentHealthy, terminated and noDuplicate (all four flags true). Retain the decision with the parent. The usual calls, cost, tokens, time and finish reserves still apply. Missing proof, including on older retries, stops replay. Never edit historical attempts to add it.
