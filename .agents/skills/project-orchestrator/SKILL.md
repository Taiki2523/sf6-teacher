---
name: project-orchestrator
description: Choose proportionate workflows for batching, feature development, and high-risk changes. Use for explicit orchestration, delegation, parallel agents, or coordinating a substantial batch. Small fixes can use the DIRECT workflow when explicitly routed here.
---

# Project Orchestrator

Use Codex collaboration tools to divide substantial work while keeping one root agent accountable for the final result.

## Choose an Execution Mode

Follow the user's execution instructions and all repository gates. Capture the initial Git state before edits. Before starting, confirm the prerequisites the work and its checks need, such as Docker, network access and runtime tools. Run small related commands together where reasonable. Pick one mode for the work and revisit it when the assumptions change.

| Mode | Choose when | Work and completion evidence |
| --- | --- | --- |
| DIRECT | A bounded low-risk fix with established behavior | Root edits and reviews the affected paths. Run the targeted check and applicable mandatory gates. Reuse existing requirements and Task when available. |
| BATCH | Items share an existing contract, implementation pattern and acceptance method | Use one Feature when Spec Kit applies. Keep a Task and acceptance evidence for each item. Run per-item checks, affected regressions and mandatory suite at each required integrated boundary. Delegate grouped independent scopes only when beneficial and authorized. |
| FEATURE | New behavior or coordination across dependent components | Use the repository's feature workflow, including Spec Kit analysis and convergence when required. Finish and verify dependencies before starting dependent implementation. Complete against feature acceptance, applicable regressions and mandatory integrated checks. |
| STRICT | High impact, sensitive behavior or difficult rollback, such as authentication or a DB schema migration | Use the feature workflow plus risk-specific checks and independent review. Record review and failure-path evidence before declaring verification complete. Use a read-only reviewer when authorized, or obtain an independent human review if delegation is unavailable. |

Promote DIRECT when scope or contract changes. Isolate BATCH exceptions with distinct contracts, risk or acceptance as FEATURE or STRICT. Apply STRICT whenever new high-risk impact is found. Split only the affected work and preserve verified evidence where its inputs still match.

For BATCH, large work, evidence reuse or resumption, read [execution.md](references/execution.md). Before large work decide which steps require judgment, which can run as scripts, what to group or parallelize, where to verify, and when to record a checkpoint.

## Delegate and Integrate

Delegate only authorized scopes with clear ownership and enough benefit to justify the handoff. Keep small or tightly coupled work with the root unless the user asks to delegate it. Check available capacity, parallelize independent assignments, and hand off dependent implementations one at a time. Assign one editor to shared files and stateful outputs such as lockfiles, generated artifacts and databases.

Give each agent the outcome, prerequisites, exact paths, edit or read-only scope, pre-existing changes to preserve, required checks and report format. Pass specific artifacts and shared research. Use no history inheritance where supported unless the task needs the conversation. Keep model settings unless the user or repository instructs otherwise. Require root approval and ownership tracking for further delegation. Ask for Task ID, result, paths, check status and evidence, and blockers.

Shared worktrees expose edits immediately. Give corrections to the current owner and reassign only unfinished scope after checking the files. Stop obsolete work and confirm relevant agents have finished before integration.

The root compares the actual diff with the baseline, preserves unrelated user changes, reviews local evidence and runs mandatory checks on the integrated result. Repeat checks when inputs change, evidence is incomplete or policy requires it. Give independent reviewers the requirements and integrated diff, with read-only scope by default. Resolve findings and report one integrated result. Keep commits and other consequential actions within the user's authorization.

## Spec Kit Feature Handoffs

When the repository uses Spec Kit and the user asks to delegate implementation:

1. Have the root agent prepare and analyze the feature’s spec, plan, and tasks, and follow the repository’s rules for resolving findings and recording the planning commit before delegation.
2. Give the implementer the exact spec directory and tell it to run `$speckit-implement` for that feature. Pass `SPECIFY_FEATURE_DIRECTORY` to the feature scripts. Treat `.specify/feature.json` as shared workspace state because feature scripts can update it. Use `SPECIFY_FEATURE_NO_PERSIST=1` where supported when working on explicit independent Features.
3. If features share a database, build inputs, or other files, allow source research and scratch verification in parallel. Start the next implementation after the current implementer has released those files and the root agent has reviewed and verified the resulting feature.
4. Review the feature against its artifacts and apply the repository’s convergence workflow. Ask the implementer to resolve any remaining work within its assigned scope. Have the root agent run the required checks on the integrated result and handle commits under the repository’s authorization rules.
