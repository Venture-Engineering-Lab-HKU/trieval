# Trieval Desktop — Product and Interface Design

## Design goal

The application should feel like a focused research workbench that a nontechnical evaluator can operate confidently.

It should inherit the clarity and visual language of TriEval without reproducing unrelated website pages.

The user should always understand:

- what she is creating;
- what documents will be evaluated;
- what the model will evaluate;
- how much work will run;
- what is currently happening;
- what changed between experiments.

## Information architecture

Primary navigation:

```text
New Experiment
Experiments
Evaluation Profiles
```

Scout appears where profile decisions are made. It is not hidden in a general settings page.

On Android, the primary navigation collapses to a bottom navigation bar focused on Monitor,
Experiments, and Profiles.

## Screen 1: Home

Purpose: begin work immediately.

```text
┌─────────────────────────────────────────────────────────────┐
│ Trieval Desktop                                             │
├──────────────┬──────────────────────────────────────────────┤
│ New          │ What do you want to evaluate today?          │
│ Experiments  │                                              │
│ Profiles     │ [ Start a new experiment ]                   │
│              │ Continue                                    │
│              │ Recent local experiments                     │
└──────────────┴──────────────────────────────────────────────┘
```

Primary action:

- **Start a new experiment**

Secondary content:

- recent experiments;
- interrupted experiment requiring attention;
- connected-engine status.

Do not make the user choose a saved profile before starting.

## Screen 2: New Experiment

The new-experiment flow is one guided workspace with four visible steps:

```text
1 Profile → 2 Documents → 3 Configure → 4 Confirm
```

The user can move backward without losing work.

### Profile step

Choices:

- **Build with Scout** — primary;
- Use default Venture Pitch Review;
- Create manually;
- Use a saved profile;
- Import a profile.

The default profile is visible but not forced.

### Documents step

```text
┌─────────────────────────────────────────────────────────────┐
│ Add PDFs                                                    │
│                                                             │
│ Drop PDFs or folders here                                   │
│                                                             │
│ [Choose PDF files] [Choose folder] [Add public links]       │
├─────────────────────────────────────────────────────────────┤
│ 24 documents                       Search documents…         │
│ ✓ Company A.pdf      14 pages      Ready                    │
│ ✓ Company B.pdf      11 pages      Ready                    │
│ ! Duplicate.pdf       9 pages      Possible duplicate       │
└─────────────────────────────────────────────────────────────┘
```

Selecting one PDF uses the same interface and immediately shows one document.

Each document row provides:

- status;
- editable display name;
- source;
- size;
- page count;
- remove action;
- warning details.

### Configure step

The configuration should use plain language.

Sections:

1. **What should be evaluated?**
   - dimension checklist;
   - select all;
   - clear selection.

2. **Who should evaluate it?**
   - judge cards;
   - select all;
   - repetitions.

3. **How should it run?**
   - Efficient;
   - Detailed;
   - Codex;
   - Claude;
   - concurrency.

4. **What should the Excel contain?**
   - score;
   - evidence;
   - reasoning;
   - recommendation;
   - judge detail;
   - custom fields;
   - optional natural-language output request.

### Confirm step

The final card shows:

```text
24 documents
3 judges
1 selected dimension
2 repetitions
144 evaluation tasks
Efficient mode
Claude — subscription authentication detected
```

The user must confirm before running.

Warnings must use plain language and explain the consequence.

### Team Composition Audit protocol

The New Experiment screen includes a dedicated **Team Composition Audit** card. Selecting it locks
the system profile, Codex, Detailed mode, one queued task per PDF, and the evidence fields needed
for the audit. The workload summary explains that each task contains two independent full-deck
passes and a conditional third adjudication pass; it must not present this as a score experiment.

Completed deck cards show:

- verified team and advisor page numbers;
- nullable total-team, founding-team, startup C-suite, advisor, and female-presenting-team counts;
- every printed name and title, category, basis, page, evidence, and classification reason;
- whether two independent passes matched or a third pass adjudicated;
- confidence and prominent manual-review reasons.

Unknown is displayed as **Unknown**, never `0`. Advisors appear in a visually separate group. An
adjudicated disagreement cannot display a success state without its review warning. Excel exports
contain a deck summary and a person-level evidence sheet so the visible detail is not lost on
download.

## Screen 3: Scout Profile Builder

Scout uses a split workspace:

```text
┌────────────────────────────┬────────────────────────────────┐
│ Scout                      │ Evaluation Profile             │
│                            │                                │
│ What are you testing?      │ Market Readiness Experiment    │
│                            │                                │
│ User response              │ Dimensions                    │
│                            │ ├ Market evidence        50%   │
│ Scout proposal             │ └ Adoption readiness    50%   │
│                            │                                │
│ [Revise] [Apply proposal]  │ Judges                        │
│                            │ ├ Skeptical investor           │
│                            │ ├ Market operator              │
│                            │ └ Evidence reviewer            │
└────────────────────────────┴────────────────────────────────┘
```

### Scout conversation

Scout should:

- ask one focused question at a time when possible;
- explain why information is needed;
- draft complete usable content;
- identify assumptions;
- propose changes rather than silently applying them;
- allow the user to reject or revise proposals.

Conversation memory lasts for the current Evaluation Profiles visit. Closing and reopening the
drawer preserves the conversation. A visible Reset action, leaving Evaluation Profiles, or
restarting the app clears messages, pending chat proposals, and temporary chat attachments; saved
profile changes remain available.

### Profile preview

Tabs:

- Overview
- Dimensions
- Judges
- Instructions
- Output

Profile validation is always visible:

- Ready
- Needs attention
- Invalid

Validation messages must explain how to fix the issue.

### Manual editing

Every Scout-created field is manually editable.

The user can:

- add, delete, and reorder dimensions;
- edit weights;
- add anchors;
- edit judge personas;
- edit evaluator instructions;
- select default output fields.

### Versioning

Saving a changed profile offers:

- Save as new version — default;
- Save as a new profile;
- Cancel.

Historical experiments retain their original snapshots.

### Implemented builder slice

The current builder uses a guided single-page sequence before the editor:

1. name the source pack and describe the evaluation goal;
2. select one or more supported Excel/PDF sources and review extraction status;
3. generate a structured Scout draft;
4. manually edit profile identity, instructions, assumptions, dimensions, subcriteria, evidence
   requirements, score anchors, judges, and output fields;
5. save the validated profile to SQLite.

Saved profiles appear beside the bundled default and are directly selectable in the experiment
wizard. Conversation-based revision, drag reordering, and editing an existing saved profile remain
future refinements.

## Screen 4: Profiles

Purpose: manage reusable experimental configurations.

Each profile card shows:

- name;
- purpose;
- version;
- dimension count;
- judge count;
- last modified;
- default/system badge where applicable.

Actions:

- Use in new experiment;
- Improve with Scout;
- Duplicate;
- Export;
- Archive.

The bundled default profile has:

- a **Default** badge;
- read-only content;
- **Duplicate and edit** as its modification action.

## Screen 5: Run Monitor

```text
┌─────────────────────────────────────────────────────────────┐
│ Market Readiness Experiment                     42% complete│
│ [Pause] [Cancel]                                           │
├─────────────────────────────────────────────────────────────┤
│ Completed 60   Running 3   Waiting 78   Failed 3            │
├─────────────────────────────────────────────────────────────┤
│ Company A.pdf     Completed                                 │
│ Company B.pdf     Running — Judge 2 of 3                    │
│ Company C.pdf     Failed — rate limit    [Retry]            │
└─────────────────────────────────────────────────────────────┘
```

The primary progress unit is the document. Advanced task details are expandable.

The screen must remain understandable without showing raw process logs.

Technical logs are available under a separate details action.

## Screen 6: Results

The default results view is a table:

```text
Document | Overall | Selected dimensions | Variance | Status
```

Controls:

- search;
- dimension filter;
- judge filter;
- repetition filter;
- raw/aggregate toggle;
- column selector;
- export Excel;
- rerun selected.

Selecting a document opens a detail panel with:

- scores;
- judge differences;
- evidence;
- reasoning;
- recommendations;
- errors;
- task metadata.

## Screen 7: Compare Experiments

Comparison is essential because the product is intended for evaluation-variance experiments.

The user selects two or more completed experiments.

Comparison dimensions:

- profile version;
- judge;
- selected rubric dimension;
- repetition;
- engine;
- document.

The view shows:

- mean score;
- score difference;
- standard deviation;
- range;
- changed profile settings;
- document-level outliers.

The application must clearly label comparisons where the engine or document representation differs.

## Provider access

Connections is a focused two-card screen for Codex and Claude Code, the evaluation engines a user
can select for experiments. It does not expose Scout, Opik, databases, environment variables, or
internal service configuration. Codex opens provider-owned ChatGPT browser sign-in. Claude Code
opens its provider-owned sign-in experience and TriEval checks only whether its protected
authentication is present; credentials are never returned to the interface.

The application does not contain provider password, OAuth-token, or API-key fields.

If API-key authentication is detected, show:

> This connection may use separate usage-based billing. Review your provider account before starting a large experiment.

## Screen 9: Android Monitor

The initial Android experience is a companion to a paired Mac runner.

It shows:

- Mac connection and last-seen status;
- active experiment progress;
- completed, running, waiting, and failed task counts;
- document-level progress;
- recent failures;
- pause and resume controls;
- retry requests that require confirmation;
- recent completed experiments;
- export availability.

The phone must clearly distinguish live data, stale cached data, and demo data. Destructive actions and provider authentication remain on the Mac unless explicitly approved for mobile.

## Visual language

### Character

- professional;
- calm;
- research-oriented;
- precise;
- approachable to a nontechnical user.

### Layout

- persistent compact sidebar;
- wide central workspace;
- optional right-side Scout or detail panel;
- progressive disclosure for technical information;
- strong separation between configuration and execution.

### Colour

Use the existing TriEval visual direction:

- neutral light surfaces;
- dark readable text;
- restrained brand accent;
- green for completed/valid;
- amber for warnings;
- red only for failures or destructive actions;
- blue or violet for active experiment controls.

Exact design tokens should be inspected from `../web` before implementation and proposed to the user before being added.

### Typography

- clear sans-serif interface type;
- strong hierarchy;
- readable numerical tables;
- tabular numerals for scores and variance.

### Components

Primary reusable components:

- application sidebar;
- step indicator;
- document drop zone;
- document table;
- profile card;
- dimension editor;
- weight editor;
- judge card;
- Scout proposal card;
- validation summary;
- workload summary;
- run progress row;
- result table;
- comparison panel;
- inline provider status;
- confirmation dialog.

## Interaction principles

1. Never assume the user has a saved profile.
2. Never assume the input is always a folder.
3. Never require repeated entry of the same experiment configuration.
4. Never generate unrequested dimensions merely to hide them.
5. Always show workload before execution.
6. Always checkpoint completed work.
7. Always require approval before Scout changes a profile.
8. Always preserve the profile snapshot used by a completed experiment.
9. Keep technical model terminology out of the main workflow unless it affects cost or comparability.
10. Make one-PDF use feel intentional, not like an edge case.

## Empty and error states

Required states include:

- no profiles yet;
- no documents yet;
- one document;
- invalid PDF;
- duplicate PDF;
- provider not installed;
- provider signed out;
- API billing detected;
- profile invalid;
- no selected dimensions;
- interrupted experiment;
- partial results;
- all tasks failed;
- export failure;
- no comparable experiments.

Every error state must include a direct recovery action.

## Accessibility

- full keyboard navigation;
- visible focus states;
- descriptive form labels;
- non-colour status indicators;
- accessible dialogs;
- sufficient contrast;
- scalable text;
- table headers associated with cells;
- progress text in addition to progress bars.

## Final user experience test

A first-time user must be able to complete this journey without documentation:

```text
New Experiment
→ Build with Scout
→ Approve profile
→ Add one PDF
→ Select one dimension
→ Confirm workload
→ Run
→ Export Excel
```

The same user must then be able to add a folder, repeat the experiment, and compare variance without recreating the profile or re-entering the document list.
