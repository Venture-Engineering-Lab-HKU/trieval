# Design QA

## Result

Browser-rendered comparison has been performed against both supplied HTML
reference artifacts, but owner acceptance of the broader redesign remains open.
The compact report score-ring overflow reported on 2026-10-20 is corrected and
verified. Existing automated checks and earlier visual passes must not be treated
as approval of the remaining screens, dialogs, drawers, or responsive states.

final result: blocked

Blocker: the owner has reported additional design-parity issues outside the
score-ring correction. Those surfaces require continued comparison and explicit
acceptance before this document can record a passing result.

## Evidence

- Visual sources: `/Users/harsimran/Downloads/TriEval redesign.html`,
  `/Users/harsimran/Downloads/TriEval redesign (1).html`, and the supplied report
  screenshots.
- Desktop implementation and reference boards were compared side by side in the
  same in-app browser. The large reference canvas and the 1280px laptop viewport
  were both checked so the report does not depend on one oversized viewport.
- The responsive new-submission layout and navigation were also inspected at
  390 × 844 CSS pixels.
- Production data was used for the Abraham Grace Agency report and its three
  judge reports. A temporary local fixture route was used only to verify the
  score-trend chart because the available team records did not contain trend
  points; that route was removed after inspection.

### Wide-screen responsive correction (2026-10-20)

- Problem evidence: `/var/folders/3f/rfvl73391t55c3xmb7js0g_m0000gn/T/codex-clipboard-4b9710cf-fcd9-4cde-9e4d-2dc2563eb3bc.png`.
  The supplied 3800 × 2774 image was evaluated as a 2×-density capture, so the
  matching browser viewport was 1900 × 1387 CSS pixels.
- State parity: the implementation was opened on the same BlossomTech team
  report, first judge and first rubric, with the desktop navigation collapsed.
  This removed route, data, navigation-state, and viewport differences from the
  comparison.
- Root cause: the shared `--width-wide` token resolved to `none`, allowing every
  wide application surface to expand to the available monitor width. This
  contradicted the documented 100rem/1600px shell contract.
- Correction: `--width-wide` now resolves to `100rem`, so wide workspaces grow
  fluidly up to 1600px and then remain centered instead of stretching.
- Full-view evidence: `blossom-wide-before.png` and
  `blossom-wide-after.png`, with the combined comparison in
  `blossom-wide-before-after.png`, all stored in the task visualization folder.
  The rendered wide shell changed from 1751px to 1600px and remained centered.
- Responsive coverage: the same route was inspected at 1900 × 1387, 1280 × 720,
  and 1024 × 900 CSS pixels. There was no horizontal document overflow at any
  width. At 1024px the intended compact navigation takes over; at 1280px and
  1900px the report retains readable wrapping and alignment.
- Fidelity surfaces: typography, copy, report data, palette, icons, borders,
  and interaction state were held constant. The correction changes only the
  global wide-shell geometry and therefore applies to all pages that consume
  the shared `wide` container token.

### Compact score-ring correction (2026-10-20)

- Source truth: the `Submission report` board in
  `/Users/harsimran/Downloads/TriEval redesign.html`. Its compact rubric ring is
  42 × 42px and contains only the numeric score; it does not place a `SCORE`
  caption inside that circle.
- Problem evidence:
  `/var/folders/3f/rfvl73391t55c3xmb7js0g_m0000gn/T/codex-clipboard-4b9710cf-fcd9-4cde-9e4d-2dc2563eb3bc.png`.
  Before correction, the 40 × 40px ring had a 45px scroll height because both
  the value and caption were forced into its approximately 31px inner area.
- Correction: the shared report category ring is now exactly 42 × 42px, matches
  the reference's numeric-only content, and keeps the numeric value centered.
- Browser evidence:
  `/Users/harsimran/.codex/visualizations/2026/10/19/01a1552c-ca1b-7362-81db-28ec7a05ad36/blossom-score-rings-target-aligned.png`.
- Responsive coverage: measured at 1900 × 1387, 1024 × 900, and 390 × 844 CSS
  pixels. Every compact ring remained 42 × 42px with zero horizontal or vertical
  content overflow, and the document had zero horizontal overflow.
- Fidelity surfaces: ring geometry and score typography were corrected; report
  data, category copy, palette, tokens, icons, and interactions were unchanged.

### Sub-score graph visibility correction (2026-10-20)

- Problem: the sub-score graph track was fixed at 64 × 4px. On wide screens it
  read as a faint dash rather than a usable quantitative bar.
- Correction: the track now scales responsively to 80px on mobile, 96px on
  tablet/laptop, and 112px on wide screens. Its stroke is 6px high, the neutral
  track uses the shared border token for stronger contrast, and values use
  tabular numerals for steadier alignment.
- Browser evidence:
  `/Users/harsimran/.codex/visualizations/2026/10/19/01a1552c-ca1b-7362-81db-28ec7a05ad36/blossom-subscore-graphs-enlarged.png`.
- Responsive coverage: measured at 1900 × 1387, 1024 × 900, and 390 × 844 CSS
  pixels. Every track kept its intended width and 6px height with no component
  or document overflow.

## Rendered surfaces inspected

- Public landing, signed-in landing, sign-in, and sign-in error framing.
- Authenticated navigation in expanded, collapsed, selected, and responsive
  states, including account placement, New submission, and Log out.
- Workspace dashboard with populated metric cards, score/activity charts,
  month labels, recent submissions, and empty/loading state ownership.
- Submissions directory, report opening, personal and team score display, and
  the complete Abraham Grace Agency report.
- Report header actions, judge selector, score rings, rubric navigation,
  strengths/concerns/actions, sub-scores, evidence/profile actions, and the
  action plan at both large and ordinary laptop widths.
- Report dialogs: new version, material viewer, raw data, re-evaluation,
  expanded manual judge selection, judge profile, and compare all judges.
- New submission across upload, Drive/links, example preview, evaluation setup,
  judge selection, team choice, human/AI/hybrid modes, progress, completion,
  refresh/resume, cancel, duplicate prevention, and error handling.
- My reviews and Review requests, including their default directories, filters,
  detail navigation, assignment modal, scoring workflow, empty/loading/error
  states, and return navigation.
- Teams directory, team detail, team report entry points, team analysis empty
  state, populated score trend, and the centered new-team dialog.
- Templates directory, template/profile editor entry points, new-template modal,
  and Settings layout and controls.
- Shared centered dialog family, backdrop/entrance motion, viewer dialogs,
  drawers, focusable controls, button feedback, and reduced-motion handling.

## Corrections verified in the browser

- All standard dialogs are truly centered and constrained to the viewport.
  Compact, form, and viewer widths resolve to 480px, 640px, and 1080px;
  navigation and Scout remain the only drawers.
- The material viewer now matches the reference composition: white header,
  neutral canvas, page rail, visible pitch artwork, Open/Download controls, and
  no lime frame or browser-generated dark error surface.
- The score-trend chart has a definite render height, aligned 0/5/10 axis,
  restrained grid, neutral historical bars, black latest bar, 30px columns, and
  the reference corner radius.
- Dashboard and submission-directory scores use the same one-decimal 0–10 scale
  as the report rather than mixing percentages and report scores.
- New submission uses the reference two-panel geometry, compact stepper, inline
  source selector, tall dropzone, stacked evaluation choices, fixed footer,
  approved labels, working example preview/add interactions, and a four-stage
  resumable progress view.
- Review requests and Templates now open their directories by default instead
  of silently entering the first record.
- The report switches to a readable stacked layout before its judge summary and
  category controls become cramped; the title and action row no longer truncate
  or force narrow word-by-word wrapping at a 1280px viewport.
- The shared palette is limited to warm white, white, near-black, the approved
  greys, lime/deep green, and semantic warning/error colors. Feature-local
  violet/orange palettes were removed.
- Log out aligns with the navigation column and retains pending/error behavior.
- Buttons use the 150ms reference transform feedback; controls, navigation,
  panels, and dialogs use the 12/14/20/24px radius hierarchy.

## Interaction and regression verification

- TypeScript: passed.
- ESLint: 0 errors; 9 pre-existing unused-code warnings.
- Layout foundation: 55 passed, 0 failed.
- Creation workflow: 91 passed, 0 failed.
- Dashboard workflow: 211 passed, 0 failed.
- Report-detail workflow: 54 passed, 0 failed.
- Review workflow: 62 passed, 0 failed.
- Profiles workflow: 45 passed, 0 failed.
- Personal directories: 153 passed, 0 failed.
- Complete phase-3 UI/workflow suite: 1,914 passed, 0 failed.
- Judge-owned evaluation tests: 7 passed, 0 failed.
- Assistant guardrails: 11 passed, 0 failed.
- Combined complete suite: 1,932 passed, 0 failed.
- Optimized Next.js production build: passed (72 static pages generated).
- Repository structure validation: passed.
- One end-to-end evaluation branch completed while testing the new-submission
  flow. Deployment was not performed.
- Repository inventory regeneration was attempted, but the repository tool could
  not start because the local `cloc` executable is not installed.

## Comparison history

1. P1: report viewer used a lime frame and an unrenderable dark PDF surface.
   Replaced with the reference viewer composition and a truthful neutral fallback.
2. P1: score bars inherited an indeterminate container height and could render
   misaligned or not at all. Added definite geometry and verified populated paint.
3. P1: new submission still used the earlier card/tabs language. Rebuilt the
   visible composition and verified all three source states and the example modal.
4. P1: arbitrary modal widths and side presentations conflicted with the
   centered reference family. Consolidated consumers onto three shared sizes.
5. P2: Log out and feature-local colors did not match the navigation/palette
   system. Corrected alignment, state behavior, and semantic token usage.
6. P1: report controls remained readable only on the large reference canvas.
   Moved the side-by-side report breakpoint and header action breakpoint so the
   ordinary laptop layout stays readable without clipped or fragmented labels.
7. P1: Review requests and Templates auto-opened the first record and therefore
   did not match the reference directory screens. Restored the directory-first
   behavior and retained explicit detail navigation.
