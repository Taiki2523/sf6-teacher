# Batch Execution and Resumption

## Shared work

Use one Feature for items whose contract, workflow and acceptance can be shared. Refer to unchanged specifications by path and section. In the Task list, identify each item, dependency, owner, acceptance criteria and evidence by Task ID. Keep source research in one shared artifact. Use scripts and existing CLIs for retrieval, transformation, generation, validation and comparisons when inputs and expected outcomes are explicit. Keep decisions about exceptions, source suitability and review with the responsible agent.

Plan the integrated commit or PR boundaries before edits. Group changes only where repository rules and user decisions permit it. Keep a sole owner for shared generated artifacts, integration files and feature selectors. Generate shared outputs once per integrated boundary where feasible.

## Verification and logs

1. **Local** — Check each item's inputs and expected behavior. Record item-level evidence before integration. One command may check multiple items if results identify the affected items.
2. **Regression** — Run tests for touched components and contract boundaries after their inputs are integrated.
3. **Full** — Run all mandatory checks on the integrated tree at each required boundary. Include packaging, Docker or offline scenarios whenever required by the project or feature acceptance. Select the commit boundary so that local iterations can share a final full run where policy permits.
4. **Additional** — For STRICT, cover the relevant failure paths, for example migration and rollback or access-control denials. Record the independent review result.

Record commands, exit status, evidence path and the verified commit plus any uncommitted inputs. Reuse evidence when code, data, command and relevant environment still match and policy permits. A result on an agent's partial tree cannot stand for a changed integrated tree. An unchecked or failed requirement remains open.

Run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-check.ps1 LOG COMMAND [ARGS...]` from this skill when a verbose command needs a concise result. Put the log in a dedicated writable location outside tracked deliverables. Read the relevant failure section first and keep the complete log available. Use diff stats and scoped diffs and pass data files to tools.

## Resume

Before handoff or interruption, and after important integration or a blocking failure, append a short note to the existing Feature quickstart or handoff record. Record mode, phase, branch and checked HEAD, current task and owner, evidence links, unresolved issues and the next command. Point to the Task list for completed and pending items and to Git for changed files. Record uncommitted inputs and pre-existing user changes if they affect resumption.

On resume check the current branch, HEAD, staged and unstaged changes, Task markers and evidence. Reconcile ownership and any still-running operations before continuing. Run the checks whose evidence is missing or stale and continue from the first unmet dependency.

## Evaluate and port

Count Features and workflow repetitions, full check runs, agent starts and repeated reads where observable. Report observed counts separately from estimates. A ten-item batch with one permitted integration boundary may use one planning cycle and one final full run while retaining ten local acceptance results.

Copy the skill directory into the target project's skill location. Keep repository-specific acceptance commands, hooks, merge policies and harness configuration in that repository. Map its required gates and existing task/evidence locations to the workflow above. Copy the log wrapper with the skill and adapt any project-specific smoke script separately.
