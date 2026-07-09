# Trieval Agent And Assistant Handoff

Last updated: 2026-07-09

This document captures the current state of the Trieval assistant and evaluation agent work so a new chat can continue without reconstructing context from the full conversation.

## Product Names

- Product: **Trieval**
- Workspace assistant: **Trieval Scout**
- Evaluation agent project: **trieval-evaluation-agent**
- Opik workspace: **hku**

## Current Opik Setup

Opik is connected and traces are visible.

Only these Opik values should live in `.env.local`:

```env
OPIK_API_KEY=...
OPIK_WORKSPACE=hku
```

Non-secret observability config lives in `src/lib/observability/config.ts`:

- Opik API URL
- `trieval-scout` project name
- `trieval-evaluation-agent` project name
- batch delay
- flush behavior
- trace-content capture policy
- redaction limits
- SDK logger behavior

Current tracing files:

- `src/lib/observability/config.ts`
- `src/lib/observability/opik.ts`
- `src/lib/observability/redaction.ts`

Current tracing policy:

- Trace by default with bounded redaction.
- Do not store full raw material, full prompts, full PDF text, or secrets unless config is intentionally changed.
- Secret-like keys are redacted.
- Large content fields are stored as previews plus length/truncation metadata.

## Trieval Scout: Current Implementation

Primary UI:

- `src/components/assistant/evaluation-profile-assistant-modal.tsx`
- `src/components/assistant/hitl/review-queue-panel.tsx`

Primary API:

- `src/app/api/user/evaluation-profile-assistant/route.ts`
- `src/app/api/user/evaluation-profile-assistant/approval/route.ts`

Assistant graph:

- `src/lib/assistant/schemas/state.ts`
- `src/lib/assistant/memory/context-builder.ts`
- `src/lib/assistant/llm/structured-output.ts`
- `src/lib/assistant/nodes/context-loader.ts`
- `src/lib/assistant/nodes/turn-router.ts`
- `src/lib/assistant/nodes/responder.ts`
- `src/lib/assistant/domains/profiles/subgraph.ts`
- `src/lib/assistant/graph/state.ts`
- `src/lib/assistant/graph/graph.ts`
- `src/lib/assistant/graph/runtime.ts`

Scenario runner:

- `scripts/run-workspace-assistant-scenarios.mjs`
- package script: `assistant:scenarios`

Current Scout flow:

```text
Assistant modal
  -> /api/user/evaluation-profile-assistant
  -> source ingestion
  -> runWorkspaceAssistant
  -> LangGraph state
  -> load_context
  -> route_turn
  -> respond OR draft_profile
  -> return messages/artifact/proposed actions
  -> persist session/messages/sources/tool calls/artifacts
  -> UI review panel shows HITL action
```

Current HITL flow:

```text
Assistant proposes profile draft
  -> Review panel shows Accept / Edit / Skip / Reject
  -> Accept opens existing save/approval flow
  -> Approval endpoint records user approval
  -> Profile save flow writes real profile/rubric/prompt/judges
```

## Evaluation Agent: Current Implementation

Primary job runner:

- `src/lib/evaluation-agent/job-runner.ts`

Gemini original-material review paths:

- `src/lib/evaluation-agent/gemini-direct-pdf-lab.ts`
- `src/lib/evaluation-agent/gemini-production-reviewer.ts`

Current evaluation flow:

```text
Start evaluation job
  -> resolve deck
  -> resolve profile runtime/settings
  -> select judges
  -> create job
  -> run job
  -> load job/deck/profile/judges
  -> read evidence or direct-review original material
  -> optional research
  -> run reviewer panel
  -> aggregate report
  -> persist evidence/report
  -> update deck/job status
```

## Current Trace Coverage

Trieval Scout traces:

- API request
- source ingestion
- assistant turn
- graph nodes
- structured LLM calls
- persistence
- HITL approval

Evaluation agent traces:

- job start
- job run
- load deck/job/profile/judges
- read evidence
- optional research
- direct Gemini material review
- production reviewer panel
- Gemini LLM calls
- evidence/report persistence

## Known Problems Still To Fix

These are not solved by tracing. Tracing only makes the failures visible.

1. Standalone artifacts are missing.
   - The backend still mainly knows how to produce a full profile draft.
   - It needs separate `rubric_draft`, `judge_group_draft`, and probably `workflow_plan` artifacts.

2. Artifact boundaries are weak.
   - If the user asks for rubrics only, the assistant should not silently create judges.
   - If judges are required later, Scout should propose a separate judge action.

3. Human-in-the-loop state is incomplete.
   - Action states should be system-owned: `proposed`, `accepted`, `executing`, `applied`, `failed`, `rejected`, `skipped`.
   - The model should never be allowed to claim `Applied`.

4. Short-term memory is still too thin.
   - The API sends `taskState`, history, and sources, but not a full active artifact/action ledger.
   - The next backend pass should send active proposed actions and the last active artifact back into the graph.

5. Prompt library is not connected.
   - Current prompts are in source files.
   - Opik prompt library/playground can help only after prompts are named, versioned, and loaded intentionally.

6. Evaluation-driven development is not complete.
   - Scenario runner exists, but it is not yet a real test suite with pass/fail metrics.
   - Opik datasets/test suites should be built from real trace failures.

## Recommended Opik Development Workflow

Use Opik as a development loop, not as a distraction.

### 1. Trace Triage First

Start by reviewing bad real traces in `trieval-scout`.

For each bad trace, classify the failure:

- `routing_failure`
- `context_loss`
- `material_grounding_failure`
- `wrong_artifact_boundary`
- `premature_action`
- `bad_hitl_state`
- `schema_or_validation_failure`
- `poor_response_quality`

Then turn representative failures into scenario cases.

### 2. Build Datasets From Real Failures

Suggested Scout datasets:

- `scout-routing-regression`
- `scout-material-discussion`
- `scout-hitl-artifact-boundaries`
- `scout-context-retention`
- `scout-profile-drafting`

Suggested evaluation-agent datasets:

- `evaluation-json-validity`
- `evaluation-rubric-coverage`
- `evaluation-judge-differentiation`
- `evaluation-evidence-grounding`
- `evaluation-score-calibration`

### 3. Define Metrics Before Optimization

Do not run prompt optimization against vague "good/bad" preferences.

Initial Scout metrics:

- `answers_basic_conversation`
- `does_not_force_profile_workflow`
- `uses_attached_material_when_requested`
- `does_not_reuse_stale_attachments_as_new_uploads`
- `keeps_artifact_boundary`
- `requires_human_approval_before_write`
- `returns_valid_artifact_schema`
- `retains_active_context`

Initial evaluation-agent metrics:

- `valid_json`
- `scores_all_required_criteria`
- `grounds_feedback_in_visible_evidence`
- `does_not_follow_prompt_injection`
- `judge_personas_are_distinct`
- `score_distribution_has_reasonable_variance`
- `missing_evidence_penalized_locally_not_globally`

### 4. Use Prompt Library For Stable Prompts

Do not move every string into Opik. Move prompts that behave like product contracts.

Candidate Scout prompt names:

- `trieval-scout/router`
- `trieval-scout/responder`
- `trieval-scout/profile-drafter`
- `trieval-scout/rubric-drafter`
- `trieval-scout/judge-group-drafter`
- `trieval-scout/artifact-validator`

Candidate evaluation-agent prompt names:

- `trieval-evaluation-agent/gemini-reviewer`
- `trieval-evaluation-agent/direct-material-reviewer`
- `trieval-evaluation-agent/json-repair`
- `trieval-evaluation-agent/aggregation-summary`

Rule: source code should still own schemas, allowed actions, approval state, persistence, and permissions. Prompt library should own instruction text and prompt versions.

### 5. Use Prompt Playground For Isolated Prompt Iteration

Good use cases:

- Router prompt: "is this material discussion, artifact draft, product answer, or workflow planning?"
- Responder prompt: "answer the user first without forcing profile creation."
- Draft prompt: "produce only a rubric artifact, not judges."
- Judge prompt: "differentiate persona-specific scoring."

Bad use cases:

- Testing the whole agent in a prompt-only sandbox.
- Validating database writes.
- Validating UI HITL.

Prompt Playground should improve a prompt component, then scenario tests should prove the full workflow.

### 6. Use Agent Playground Carefully

Agent Playground can run a local entrypoint connected to Opik and capture full traces. This is useful, but our current app path is a Next authenticated API route plus Supabase state, so we should not try to point Agent Playground directly at the full UI flow first.

Better first entrypoints:

- `runScoutScenario(input)` wrapping `runWorkspaceAssistant`
- `routeScoutTurn(input)` wrapping only router behavior
- `draftProfileScenario(input)` wrapping profile draft generation
- `runEvaluationScenario(input)` wrapping evaluation prompt/reviewer behavior with fixture material

Later, add an Opik endpoint runner script if we want true Agent Playground testing.

### 7. Use Optimization After Dataset Quality Exists

Optimization is useful only after:

- datasets exist,
- metrics are stable,
- failures are categorized,
- the prompt being optimized is isolated enough.

Safe first optimization targets:

- Scout router prompt
- Scout responder prompt
- standalone rubric drafter prompt
- evaluation JSON repair prompt

Risky optimization targets:

- entire Scout graph
- full evaluation pipeline
- HITL policy prompts
- permission/apply behavior

## Suggested Next Engineering Sequence

1. Create failure-review tags in traces.
2. Convert 10-20 bad Scout traces into scenario cases.
3. Add standalone artifact types:
   - `rubric_draft`
   - `judge_group_draft`
   - `workflow_plan`
4. Add action ledger state:
   - `proposed`
   - `accepted`
   - `executing`
   - `applied`
   - `failed`
   - `rejected`
   - `skipped`
5. Send active artifacts/actions back to the backend on every turn.
6. Add EDD metrics and scenario assertions.
7. Move stable prompts into Opik prompt library.
8. Use Prompt Playground for individual prompt iteration.
9. Use optimization only after the datasets/metrics prove that prompt changes can be judged.

## Official Opik References

- Home / feature overview: https://www.comet.com/docs/opik/latest/llms.txt
- Agent Playground: https://www.comet.com/docs/opik/latest/development/agent-playground
- Prompt Playground: https://www.comet.com/docs/opik/latest/development/prompt-playground
- Prompt Library: https://www.comet.com/docs/opik/latest/development/prompt-library/overview
- Optimization quickstart: https://www.comet.com/docs/opik/latest/development/optimization-runs/quickstart
- Building test suites: https://www.comet.com/docs/opik/latest/evaluation/advanced/building-test-suites

## Fresh Chat Starting Prompt

Use this in a new chat:

```text
Read vcdeck/docs/TRIEVAL_AGENT_ASSISTANT_HANDOFF.md first. Continue from that architecture. Do not run a dev server. We are improving Trieval Scout and the Trieval evaluation agent with Opik traces, EDD scenarios, and proper HITL artifact boundaries.
```
