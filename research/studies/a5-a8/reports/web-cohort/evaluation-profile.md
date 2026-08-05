# Cohort 1 — A5/A8 Evaluation Profile

This is the exact configuration and effective runtime contract used for the two-deck Davoy Tech pilot. It is a review document only; creating it did not start another evaluation.

## 1. Profile identity

| Field | Active value |
|---|---|
| Profile name | Cohort 1 — A5/A8 Pitch Evaluation |
| Profile ID | `c70838ee-8a99-4fcf-a751-cceb4902d76a` |
| Purpose | Grade idea novelty, market attractiveness, solution potential, team potential, and investment interest before comparing A5 with A8 |
| Source | Course rubric reconstructed from the provided A8 grading workbook |
| Input type | Original PDF |
| Model | `gpt-5.6-terra` |
| Reasoning effort | `medium` |
| Evaluation depth | `detailed` |
| API route | OpenAI direct-PDF evaluation through the website's official evaluation-job pipeline |
| Orchestration | Command-line batch runner calling the same `startEvaluationJob` and `runEvaluationJob` functions used by the website |
| Research mode | Off; the PDF is the only evidence source |
| Language | English |

## 2. Evaluation principles

Every judge receives these shared rules:

1. Evaluate the submitted PDF independently and use only evidence visible in that PDF.
2. Interpret novelty, market conditions, customer behaviour, regulation, and entry barriers in the Thailand context where relevant.
3. Do not use or assume knowledge of the other version of the team's deck.
4. Do not compare A5 with A8 while scoring. Compare the two versions only after both independent evaluations are complete.
5. Treat unsupported statements as claims, not proof. Supporting proof can include data, customer evidence, a prototype, a demonstration, or another verifiable proof point.
6. Missing evidence reduces only the rubric or subcriterion affected by that missing evidence.
7. Score every rubric and subcriterion independently.
8. Do not invent missing facts or infer facts from the file name.
9. The Overall Investment Interest score is an independent judgment. It must not be back-solved to force a desired recommendation.
10. Return structured JSON in English.

## 3. Rubrics and weights

All five top-level rubrics have equal weight: 20% each.

### 3.1 Idea Novelty — 20%

Measures how novel and differentiated the idea is in Thailand, including whether similar startups or incumbent solutions already address the same need.

Required evidence:

- A clear explanation of what is new or distinctive.
- A relevant comparison with existing alternatives or incumbent solutions.

| Subcriterion | Weight within rubric | What is judged |
|---|---:|---|
| Novelty and differentiation | 100% | New social phenomena, emerging industries, new technologies, or a defensible difference from existing solutions |

### 3.2 Market Attractiveness — 20%

Measures whether the market gap, beachhead customers, growth conditions, competition, regulation, and entry barriers support an attractive opportunity.

Required evidence:

- A realistic market gap or unmet need.
- A specific beachhead or early-adopter segment.
- Evidence about market size, growth, competition, regulation, or entry barriers.

| Subcriterion | Weight within rubric | What is judged |
|---|---:|---|
| Market gap | 30% | Whether the gap is realistic and current solutions are materially insufficient |
| Beachhead and early adopters | 30% | Whether the first segment is specific, credible, reachable, and likely to adopt or pay |
| Size, growth, competition, and barriers | 40% | Market size and growth, competitive intensity, dominant players, regulation, entry barriers, and marketing burden |

### 3.3 Solution Potential — 20%

Measures whether the prototype, product fit, launch plan, go-to-market strategy, roadmap, fundraising logic, risk management, and defensibility support a viable solution.

Required evidence:

- A communicated prototype, demonstration, workflow, or feature set.
- A credible launch and go-to-market plan.
- Evidence supporting feasibility, uniqueness, or defensibility.

| Subcriterion | Weight within rubric | What is judged |
|---|---:|---|
| Prototype and problem-solution fit | 50% | Prototype completeness, feature clarity, uniqueness, and fit with the identified gap |
| Launch readiness | 40% | Sales and GTM feasibility, roadmap, fundraising plan, risk management, and supporting evidence |
| IP and defensibility | 10% | Patents, proprietary technology or data, know-how, switching costs, or other credible protection |

### 3.4 Team Potential — 20%

Measures whether the team has the network, resources, knowledge, experience, discipline, and cohesion required to pursue the opportunity.

Required evidence:

- Relevant roles, experience, resources, or customer access.
- Evidence of execution capability or disciplined progress.

| Subcriterion | Weight within rubric | What is judged |
|---|---:|---|
| Network and customer access | 25% | Ability to reach users, buyers, partners, experts, and other important stakeholders |
| Capital and resources | 15% | Access to capital, talent, tools, partnerships, and other resources needed to execute |
| Knowledge and experience | 25% | Domain knowledge, founder-market fit, technical ability, commercial experience, and complementary capabilities |
| Execution capability | 25% | Speed, quality, learning, progress, and operating discipline |
| Team cohesion | 10% | Ability to resolve disagreement, maintain trust, and operate effectively together |

### 3.5 Overall Investment Interest — 20%

Measures whether the judge would move the team to the next fundraising phase, begin diligence, invest, or introduce the team to another investor.

Required evidence:

- A holistic but evidence-grounded judgment based only on the submitted PDF.

| Subcriterion | Weight within rubric | What is judged |
|---|---:|---|
| Next-step investment interest | 100% | Willingness to proceed to diligence, invest, or make an investor introduction |

## 4. Scoring scale

The model assigns every subcriterion a score from 1.0 to 10.0 in 0.1 increments.

| Score | Anchor | Meaning |
|---:|---|---|
| 1 | Absent | Required evidence is absent, unusable, or contradicted |
| 3 | Weak | Limited or weakly supported case with major gaps |
| 5 | Average | Mixed early-stage evidence with meaningful strengths and weaknesses |
| 7 | Strong | Clear, credible, and well-supported case |
| 9 | Standout | Unusually strong evidence among comparable teams |
| 10 | Exceptional | Outstanding, complete, and exceptionally well-supported |

Intermediate values follow the same continuum. The effective PDF prompt further labels 6 as above average and 8 as very strong/top-quartile evidence.

### Score calculation

1. **Rubric score for one judge:** weighted mean of that rubric's subcriteria, multiplied by 10 and stored on a 0–100 scale.
2. **Overall score for one judge:** arithmetic mean of that judge's five rubric scores. Because every rubric is weighted 20%, this is also the weighted profile score.
3. **Panel score for one PDF:** arithmetic mean of all 15 judge-rubric scores, equivalent to the mean of the three judges' overall scores.
4. **10-point display:** stored 0–100 score divided by 10.
5. **Judge pass threshold:** overall score of 70/100.
6. **Panel decision:** `recommended` only when at least two of the three judges pass the deck; otherwise `not_recommended`.

The numerical panel score is the primary A5/A8 comparison value. The recommendation is a separate categorical result.

## 5. Judge pool

The pool contains ten synthetic investor personas. Selection is random but workload-weighted: a judge with lower current workload is more likely to be selected. Selection is without replacement within a PDF.

The `strictness` and `risk` values below are 1–5 profile metadata. They describe the intended persona but are not applied as a numerical post-processing adjustment to the PDF score.

| ID | Judge and panel role | Primary lens | Years | Strictness | Risk tolerance |
|---|---|---|---:|---:|---:|
| J101 | Maya — Early-Stage Vision Investor | Differentiated insight, founder-market fit, early upside | 7 | 2 | 5 |
| J102 | Daniel — Financial Risk Reviewer | Business model, pricing, unit economics, financial proof | 18 | 5 | 1 |
| J103 | Priya — Technical Diligence Partner | Feasibility, R&D, technical defensibility, execution | 12 | 4 | 3 |
| J104 | Elena — Design Story Operator | Customer pain, narrative clarity, UX, product explanation | 9 | 3 | 4 |
| J105 | Marcus — Market Adoption Reviewer | Distribution, sales motion, willingness to pay, scale | 11 | 4 | 3 |
| J106 | Nora — Product-Led Growth Reviewer | Activation, retention, onboarding, product-led growth | 8 | 3 | 4 |
| J107 | Isaac — Enterprise Sales Operator | Buyer clarity, procurement, pilots, pipeline, revenue timing | 14 | 4 | 2 |
| J108 | Sofia — Impact & Mission Reviewer | Stakeholder outcomes, urgency, trust, measurable impact | 10 | 3 | 4 |
| J109 | Omar — Founder Resilience Reviewer | Founder-market fit, speed, learning, grit, milestones | 10 | 3 | 4 |
| J110 | Lina — Data & Metrics Reviewer | Metric quality, denominators, time windows, retention, evidence integrity | 13 | 4 | 3 |

### Effective persona fields sent to the PDF model

For each selected system judge, the runtime prompt includes:

- judge name;
- panel role;
- job title;
- expertise;
- personality/review style; and
- investment strategy/scoring bar.

The stored firm, years of experience, and numeric strictness/risk metadata are visible in the profile records but are not currently inserted into the direct-PDF prompt. They therefore should not be described as independent mathematical score modifiers.

## 6. Judge assignment rule

For each team:

1. A5 randomly selects three unique judges from J101–J110.
2. Each selected judge independently grades all five rubrics for A5.
3. A8 is started only after A5 completes.
4. A8 excludes all judges who have previously graded that team.
5. A8 randomly selects three unique judges from the remaining eligible pool.
6. The runner audits the result and stops with an error if any judge appears in both versions.

Required result per team:

- three distinct judges on A5;
- three distinct judges on A8;
- six distinct judges across the A5/A8 pair;
- 15 completed judge-rubric cells per PDF;
- 30 completed cells per team pair; and
- no missing scores, rubric errors, or invalid values.

This design satisfies “no judge grades the same team twice.” It intentionally uses different panels for A5 and A8, so the version comparison is a panel-level comparison, not a same-rater paired comparison.

## 7. Effective detailed-PDF review contract

Detailed mode makes one model call for every judge × rubric combination:

- 3 judges × 5 rubrics = 15 API calls per PDF;
- 30 API calls per A5/A8 team pair, excluding retries.

For each rubric cell, the model receives the original PDF, the judge persona, the shared profile guidance, the rubric purpose, and the weighted subcriteria. It must:

1. inspect the actual slide artifact, including text, charts, product screenshots, diagrams, hierarchy, and sequencing;
2. distinguish claims from demonstrated evidence;
3. assign every subcriterion a numeric 1–10 score;
4. give one concise evidence-grounded reason per subcriterion;
5. state the visual evidence that affected the review;
6. cite at most two relevant slide references;
7. give the judge-specific investment take;
8. return `yes`, `borderline`, or `no` for that rubric; and
9. return JSON only.

The implementation validates structured output, clamps valid subcriterion values to 1–10, calculates the weighted rubric result, stores scores on the 0–100 scale, and records any parsing repair or error for audit.

### Stored profile template versus effective PDF prompt

The profile also stores a general evaluation prompt template. The official direct-PDF branch used by this pilot does not send that general template verbatim. It constructs the structured rubric-cell prompt described above from the same profile guidance, rubric definitions, and selected judge persona.

This distinction matters: the effective contract in this document describes what the pilot actually sent to `gpt-5.6-terra`, not merely what is saved in the profile editor.

## 8. Pilot audit example

The pilot used this profile as follows:

| Version | Selected judges | Panel score |
|---|---|---:|
| A5 | J101 Maya, J102 Daniel, J105 Marcus | 47.70/100 (4.77/10) |
| A8 | J103 Priya, J108 Sofia, J110 Lina | 49.20/100 (4.92/10) |

Judge overlap was zero. Both PDFs produced all 15 expected rubric cells with no invalid scores, rubric errors, or JSON repairs.

The pilot assignment is an audit example, not a fixed assignment for the remaining teams. Future teams will receive new workload-weighted random selections under the same fresh-judge rule.

## 9. Pre-batch decisions exposed by this profile

The current profile is operational, but two methodological choices should be accepted explicitly before a full run:

1. **Different-panel comparison:** A5 and A8 use different judges to satisfy the no-repeat rule. This removes repeat-judge bias but adds panel-composition variance.
2. **Persona metadata:** Numeric strictness, risk tolerance, firm, and years are stored metadata, while the effective prompt uses the persona's natural-language role, expertise, personality, and strategy. If those numeric fields must directly affect grading, the official PDF algorithm needs a deliberate change before the full batch.

