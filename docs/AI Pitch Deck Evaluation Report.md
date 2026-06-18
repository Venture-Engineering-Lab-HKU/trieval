# Research-backed design for an AI pitch deck evaluation system

## Executive summary

Your current system has the right basic ingredients — rubric criteria, evidence extraction, sub-scores, weighted totals, several AI reviewers, and a pass/fail decision — but the research suggests that the *way* those pieces are combined is likely causing the harshness you are seeing. LLM judges can align reasonably well with humans in controlled settings, but they are not intrinsically calibrated graders. Strong LLM judges such as GPT-4 have shown over 80% agreement with human preferences in some benchmark settings, and G-Eval improved correlation with human ratings in summarisation; at the same time, later work shows that judge behaviour is sensitive to prompt structure, grading scheme, response order, superficial polish, and scale design, and that fine-tuned judges often fail to generalise outside the schemes they were trained on. citeturn24search0turn24search4turn12view0turn14view0turn9view4turn23view0

For your use case, the biggest design mistake would be to let the model directly emit a single overall 1–10 score and then treat that raw number as if it were a calibrated human-equivalent judgement. Research across LLM judging, automated scoring, and psychometrics points the other way: use an **analytic rubric**, make the judge **extract evidence first**, score **anchored subcriteria** rather than “vibes”, aggregate mechanically, and then **calibrate against human-scored benchmark decks** before you set any pass threshold. This is especially important because the choice of scoring scale itself changes human–LLM agreement: recent work found that a 0–5 grading scale produced stronger human–LLM alignment than 0–10 across several benchmarks. citeturn29search14turn31view2turn25search0turn25search1

The startup-evaluation literature and operator sources also suggest that you should not use a single rubric for every purpose. “**Investment readiness**” and “**programme admission potential**” are not the same construct. Early-stage accelerators tend to prioritise team, coachability, market understanding, progress, and learning signals, while investor-facing decks place more weight on market, business model, competition, financial logic, and traction. Techstars explicitly says it evaluates “team, team, team, market, progress, idea — in that order”, and qualitative research on accelerators highlights coachability and collaboration; Sequoia’s business-plan guide, by contrast, centres company purpose, problem, solution, why now, market, competition, business model, team, financials, and vision. citeturn20view0turn20view5turn27view1

My recommendation is therefore a stage-aware, human-calibrated architecture with four layers: **document parsing and evidence extraction**, **analytic scoring with anchored descriptors**, **confidence-aware aggregation with abstention**, and **separate decision logic for pass/fail versus ranking**. Pass/fail should not be tied to a raw 55/100. It should be tied to a **human-defined minimally acceptable applicant profile** and a **calibrated probability of passing human review**, with a sizeable “review band” rather than a cliff edge. Pairwise comparison is valuable, but mainly for **ranking shortlisted decks**, not for determining an absolute admission threshold. citeturn32view0turn31view1turn30view0turn17view0turn14view0

## What the research says about using LLMs as judges

The good news is that LLMs can be useful judges. The bad news is that they are not reliable enough to be left uncalibrated. The MT-Bench and Chatbot Arena work found that strong judges such as GPT-4 could reach over 80% agreement with human preferences, roughly matching human–human agreement in that benchmark setting. G-Eval also showed that careful prompting with chain-of-thought and form-filling improved human alignment, reaching a Spearman correlation of 0.514 on summarisation and explicitly noting bias toward LLM-generated text as a concern. Those are encouraging results, but they are best understood as “LLMs can help” rather than “LLMs can replace human standard-setting”. citeturn24search0turn24search4turn12view0

The reliability problems are now well documented. The 2024 and 2025 survey and evaluation papers describe LLM-as-judge reliability as a design problem, not a solved capability. The survey literature stresses that reliability, fairness, generalisation, and robustness all depend on prompt design, input structure, model choice, and post-processing. Huang et al. show that fine-tuned judge models can perform strongly on their own in-domain test sets but degrade on fairness, adaptability, and generalisability, concluding that they are **not** a general substitute for GPT-4 and are often constrained by the evaluation scheme they were trained on. citeturn23view0turn9view4turn11view5

The most important known judge biases for your system are these:

| Bias or failure mode | Why it matters for pitch decks | Evidence |
|---|---|---|
| **Position bias** | When comparing two alternatives, simply changing order can change verdicts; this makes pairwise-only admissions risky. | Wang et al. found order alone could reverse outcomes and proposed calibration methods; later work calls position bias a major reliability issue. citeturn14view0turn14view3 |
| **Verbosity and superficial-quality bias** | Decks with more polished, longer, or more fluent language can be overrated even if substance is weak. | GPT-4 was shown to prefer longer answers more than humans; Huang et al. report judges biased toward superficial quality such as verbosity and formality. citeturn14view1turn11view6 |
| **Scale sensitivity** | A 1–10 scale can produce different agreement patterns from a 0–5 scale; thresholds are not transferable by simple rescaling. | Human–LLM alignment was strongest on a 0–5 grading scale across six benchmarks. citeturn25search0turn25search1 |
| **Score instability and leniency/compression** | Direct numeric ratings can differ substantially from humans even when coarse ranking looks acceptable. | “Judging the Judges” reports that even the best judge models can differ by up to 5 points from human scores and show a tendency toward leniency; other 2026 work reports central-tendency compression toward the middle of the scale. citeturn24academia22turn33search1turn33search9 |
| **Domain overfitting** | A judge tuned on one format or scheme can look excellent in evaluation but fail on your pitch-deck task. | Huang et al. show fine-tuned judges are constrained by evaluation scheme and should be used with caution in real applications. citeturn9view4turn11view5 |

The practical implication is simple: **do not trust a raw single-score LLM grader to define your pass line**. If you need absolute decisions, use anchored analytic scoring and calibrate to human judgements. If you need relative ordering near the top, use pairwise comparisons *after* absolute screening, and mitigate position bias by swapping order and averaging or aggregating comparisons. Wang et al. show order-swapped, evidence-led calibration improves alignment; the Bradley–Terry family of models is the standard way to convert pairwise preferences into a ranking. citeturn14view0turn18search0turn18search6

There is also no strong reason to prefer three copies of the *same* judge over a more diverse judging panel. The PoLL paper found that a panel of smaller models from disjoint families outperformed a single large judge, reduced intra-model bias, and cut cost substantially. That does not remove the need for calibration, but it is a stronger design than “same model, same prompt, three times”. citeturn15view0turn15view1turn15view2

Finally, one of the best recent ideas for operational reliability is not “make the judge more confident”, but “teach the system when **not** to decide”. The **Trust or Escalate** framework shows that with a small human calibration set, you can build selective evaluation that only trusts the model when predicted human agreement is high, and otherwise escalates to a stronger model or a human reviewer. That is exactly the pattern you want around a pass threshold. citeturn30view0

## What strong startup rubrics actually measure

Public startup, accelerator, and competition frameworks converge more than they disagree. Across Sequoia, Techstars, Hult Prize, Startup India, Seattle University’s business-plan competition, and the Blue Ocean competition, the recurring dimensions are: **problem clarity, market/customer understanding, solution differentiation, team quality, business model, traction or validation, technical feasibility, competitive edge, and communication quality**. What changes by programme and stage is not the list of dimensions so much as their *weighting* and their *required evidence*. citeturn27view1turn20view0turn20view3turn9view2turn34view0turn20view4

Sequoia’s long-running business-plan guide asks for company purpose, problem, solution, why now, market potential, competition, business model, team, financials if available, and long-term vision. That is a classic investor-facing frame. Notably, Sequoia also says of Airbnb’s early deck that it was not really the slides they liked, but the ideas, clarity of thinking, and ambition — which is a strong argument against overweighting deck polish as a proxy for venture quality. citeturn27view1

Techstars’ accelerator criteria are more founder- and programme-oriented. The support article says it looks at “team, team, team, market, progress, idea — in that order”, and its 2024 article asks whether the founders are the best people in the world for the problem. Its 2025 fundraising guidance also distinguishes **pre-seed** from later stages: at pre-seed, team strength and balance, an MVP in customers’ hands, and the team’s learning ability matter more than revenue; seed may still include zero-traction companies, but generally expects more validation. That is directly relevant to your rubric design: a pre-seed deck with weak revenue should not be auto-punished as if it were a Series A memo. citeturn20view0turn20view1turn28view0

Startup India’s preliminary pitch-deck guidance makes the same point in a more operational way: at the preliminary stage, “details and numbers are not necessary”, and reviewers want to see whether there is a real opportunity, a strong business case, a competent and committed team, and whatever traction exists so far. Hult Prize likewise uses a **progressive scorecard** that changes as ventures mature, while keeping universal criteria such as team, idea, impact, and business. citeturn9view2turn11view4turn20view3

Public scorecards also show the range of reasonable weightings. Seattle University’s screening rubric weights overall quality at 20%, market opportunity and customers at 20%, product/service at 10%, competitive strategy at 10%, sales and marketing strategy at 10%, business model/financial projections/funding at 20%, management team at 5%, and triple-bottom-line considerations at 5%; it also states that **3 on a 1–5 scale is the calibre to advance**. Blue Ocean, by contrast, gives equal 20% weights to innovation, impact, technical feasibility, commercial viability/scalability, and presentation/framework use. Those are defensible for competitions, but they are not ideal defaults for general accelerator selection or investor readiness. citeturn34view0turn20view4

A more subtle but important finding comes from the venture-capital literature. Jang and Kaplan’s 2025 study of more than 8,000 sourced early-stage deals found that the VC’s internal scores covered team, market, product, and exit. Team best explained whether a startup raised at least $1 million in VC funding, but **market and product** had more explanatory power for larger financings and longer-term outcomes, suggesting that VCs may overweight team at initial decision time. That has two implications for you. First, “team” is often a strong selection signal, especially for first-pass screening. Second, a rubric intended to predict later success should avoid making team dominate everything else. citeturn20view6turn21view0

This is why you should define two distinct constructs:

### Programme admission potential

This is the question accelerators, incubators, and university programmes often ask: *should we invest time, network, mentoring, and scarce cohort capacity in this team right now?* The literature suggests that this construct should emphasise **team quality, coachability, problem insight, market understanding, learning velocity, and enough progress to show seriousness**, not just current revenue. Accelerator research specifically highlights coachability, collaboration, and passion as selection signals. citeturn20view0turn20view5turn28view0

### Investment readiness

This is a narrower and harsher question: *is this venture currently investable for this funding context?* Here the emphasis should move toward **market attractiveness, product/technology credibility, defensibility, business model, traction, and financial logic**, with team still important but less dominant. Sequoia’s business-plan structure and Jang–Kaplan’s findings both support that shift. citeturn27view1turn20view6

## Comparison of evaluation methods

The research points to a mixed-method design rather than one universal scoring mode. The table below synthesises the literature on when each approach works best. citeturn17view0turn14view0turn15view0turn30view0turn25search0

| Method | Best use | Main strength | Main weakness | Recommendation for your system |
|---|---|---|---|---|
| **Single holistic score** | Quick coarse triage | Fast and simple | Opaque, scale-sensitive, inconsistent, poor feedback; holistic scoring is generally less transparent than analytic scoring. citeturn11view7turn29search14 | **Do not use as the primary decision signal.** |
| **Analytic rubric with anchored sub-scores** | Absolute assessment against programme criteria | More explainable, more auditable, easier to calibrate, better feedback | Slightly slower and more complex | **Make this the core scoring method.** citeturn29search14turn31view2 |
| **Pointwise absolute scoring** | Pass/fail against an absolute standard | More naturally tied to thresholds; recent work finds it more robust than pairwise to distractor features in some settings | Still needs calibration; can suffer leniency/compression | **Use after evidence extraction and rubric anchoring.** citeturn17view0turn24academia22 |
| **Pairwise comparison** | Choosing between borderline finalists or alternative deck versions | Easier relative judgements; strong for preference comparisons | Vulnerable to position bias; not ideal for absolute thresholds | **Use only for ranking shortlisted candidates, with order swapping.** citeturn14view0turn17view0 |
| **Listwise ranking** | Ordering a small finalist pool | Efficient for rank ordering several options at once | Harder to keep consistent; less suitable for pass/fail | **Optional for final-stage ranking only.** citeturn16search2turn16search4 |
| **Panel of diverse AI judges** | Reducing single-model idiosyncrasy | Less intra-model bias; can outperform one large judge | Still not automatically human-calibrated | **Prefer over same-model repetition.** citeturn15view0 |
| **Selective evaluation with escalation** | Operational decisions near the cut line | Lets the system abstain when confidence is low; can target human agreement | Requires a calibration set and routing logic | **Essential around pass/fail and borderlines.** citeturn30view0 |

The two most important takeaways are these. First, **absolute scoring and ranking solve different problems**. Admissions and pass/fail need an absolute standard; ranking solves allocation among already-acceptable candidates. Second, **pairwise comparison should not be your only decision mechanism**. It is useful for relative ordering, but without calibration and position control it is too fragile for thresholding. citeturn17view0turn14view0

## Recommended architecture for your evaluator

The safest architecture is a staged pipeline, not a single monolithic prompt. Research on G-Eval, analytic rubrics, position-bias mitigation, diverse judge panels, and selective evaluation all point in the same direction: decompose the task, make the system show its evidence, aggregate mechanically, calibrate to humans, and abstain when confidence is low. citeturn12view0turn14view0turn15view0turn30view0

### Recommended evaluation flow

```text
Input deck + application form + stage metadata
            ↓
Document parser
- Slides
- Deck text
- Structured fields
- Missing-data detection
            ↓
Evidence extractor
- For each rubric criterion:
  - quotes / slide references
  - claim summary
  - evidence strength
  - missing / uncertain / contradictory flags
            ↓
Stage-aware analytic scorer
- Scores anchored subcriteria only
- Uses evidence, not raw impressions
- Outputs 0–4 per subcriterion + confidence
            ↓
Judge panel and calibration
- Diverse judges or prompts
- Order-swapped checks where comparisons are used
- Aggregate to raw rubric score
- Map raw score to calibrated human-equivalent score / pass probability
            ↓
Decision layer
- Auto-pass only when score and confidence are both high
- Borderline / low-confidence → human review
- Auto-fail only when well below cut and no disagreement
            ↓
Optional ranking layer for finalists
- Pairwise comparisons
- Bradley–Terry ranking
```

### Why this architecture is better

**Evidence first, score second.** Wang et al.’s calibration work improves alignment by prompting the model to generate evaluation evidence before assigning scores, and G-Eval similarly improves human alignment through structured form-filling rather than pure free-form grading. That is a direct argument for making “evidence extraction” a first-class stage, not a justification invented after the score has already been chosen. citeturn14view0turn12view0

**Analytic before holistic.** If you ask the model “What is the overall quality of this deck from 1 to 10?”, you maximise pseudo-precision and minimise auditability. Analytic rubrics, by contrast, let you see *which* criterion drove the result and whether the evidence actually supports it. Research on rubrics and automated scoring consistently finds analytic scoring preferable for transparency, feedback, and often rater agreement. citeturn29search14turn31view2

**Mechanical aggregation before any overall band.** Once the model has scored anchored subcriteria, compute the weighted total mechanically. Do not ask the model to “reconsider and assign a final overall judgement” unless that final judgement is explicitly treated as a separate advisory feature. Mechanical aggregation reduces room for the model to be swayed by polish, length, or halo effects. This is an inference from the bias literature and the value of structured evaluation. citeturn11view6turn23view0

**Calibration against human examples before pass/fail.** Standard-setting literature is unambiguous that cut scores should reflect a minimum acceptable performance standard, not an arbitrary percentage. The ICE standard-setting guidance defines standard setting as a systematic method for determining a pass/fail cut score and emphasises defining the “minimally qualified candidate” before picking a standard. ETS’ psychometric guidance for automated scoring likewise emphasises setting performance expectations in advance and validating the system against those expectations before operational use. citeturn32view0turn31view1turn31view2

**Abstention and escalation near the cut line.** The Trust or Escalate paper is particularly relevant to your problem. It argues that a reliable judge should not be trusted on every case; instead, the system should estimate whether humans would agree and escalate when uncertainty is high. That maps naturally to a “borderline” bucket in admissions. citeturn30view0

### Judge design

If you keep “three AI reviewers”, I would change what those reviewers *are*. The stronger design is:

- **Reviewer A: evidence extractor**  
  Pull quotes, claims, and missing-data flags only.

- **Reviewer B: stage-aware rubric scorer**  
  Score the venture against anchored criteria for the declared stage.

- **Reviewer C: sceptical auditor**  
  Challenge unsupported claims, detect superficial polish, and verify whether each score is evidence-backed.

Preferably, at least two of these should come from **different model families** or meaningfully different prompts, because PoLL shows that diverse panels reduce intra-model bias better than a single judge repeated several times. But even a diverse panel still needs human calibration; role diversity is useful, yet secondary. citeturn15view0turn30view0

## Proposed rubric, scale, and pass/fail method

### A better scoring scale

I would **stop asking the model for direct 1–10 overall scores**. Instead, keep your detailed scoring at the subcriterion level and use a short anchored scale:

| Score | Meaning | Operational definition |
|---|---|---|
| **0** | Not evidenced / contradicted | Criterion is missing, internally inconsistent, or unsupported |
| **1** | Weak | Mostly assertions, little credible support |
| **2** | Emerging | Some plausible evidence, but important gaps remain |
| **3** | Strong for stage | Clear, specific, stage-appropriate evidence |
| **4** | Exceptional for stage | Unusually strong, well-evidenced, differentiated |

This removes false precision, matches the logic of analytic rubrics, and aligns better with the finding that 0–5-style scales tend to produce stronger human–LLM alignment than 0–10 scales. citeturn25search0turn25search1turn29search14

### A proposed rubric for programme admission potential

This version is for accelerators, incubators, university competitions, or fellowship-type programmes where early-stage potential matters more than current proof.

| Criterion | Weight | What the AI must look for |
|---|---:|---|
| Team quality and coachability | 25 | Founder–problem fit, role coverage, learning ability, commitment, coachability |
| Problem importance and customer insight | 20 | Clear pain point, target user specificity, evidence of customer understanding |
| Market opportunity | 15 | Enough market size and urgency for venture-scale outcomes |
| Solution differentiation | 15 | Why this approach is meaningfully better or timely |
| Validation and learning velocity | 10 | Customer interviews, pilots, waitlist, experiments, prototypes, usage learning |
| Feasibility and execution plan | 10 | Can this actually be built and tested in the next 6–12 months? |
| Presentation clarity | 5 | Can the team explain the venture clearly without polish dominating? |

This weighting reflects Techstars’ strong emphasis on team and progress, the accelerator literature on coachability and collaboration, and early-stage guidance that “details and numbers are not necessary” at preliminary stages. citeturn20view0turn20view5turn9view2

### A proposed rubric for investment readiness

This version is for investor-style screening, demo-day ranking, or a fund-introduction pipeline.

| Criterion | Weight | What the AI must look for |
|---|---:|---|
| Market attractiveness | 20 | Market size, urgency, willingness to pay, realism of wedge |
| Product / technology credibility | 15 | Product readiness, technical feasibility, defensibility |
| Business model and go-to-market | 20 | Revenue logic, route to market, customer acquisition plausibility |
| Traction and validation | 15 | Revenue, pilots, retention, usage, paid demand, quantified LOIs |
| Team | 15 | Execution ability, fit, credibility, ability to recruit/learn |
| Competition and differentiation | 10 | Clear alternatives and plan to win |
| Presentation clarity | 5 | Clarity and coherence, not graphic polish |

This better matches Sequoia’s business-plan structure and the evidence that market and product are more predictive of larger financings and longer-term success than team alone, even though teams often dominate initial investor attention. citeturn27view1turn20view6

### How to handle incomplete early-stage data

This is one of the most important design fixes for your system. Missing revenue, limited market sizing detail, or absent financial projections should **not** automatically map to low scores in pre-seed or programme-admission contexts. Startup India explicitly says preliminary-stage decks do not need detailed numbers; Techstars says pre-seed should focus more on team, MVP in customers’ hands, and learning ability than on revenue. Hult Prize’s progressive scorecard makes the same maturity-sensitive point. citeturn9view2turn20view3turn28view0

Operationally, each subcriterion should support three states:

- **Scored normally**
- **Not yet expected at this stage**
- **Expected but missing**

That distinction prevents an early-stage deck from being punished twice: once for being early, and again for lacking later-stage proof.

### Pass/fail logic

Your current threshold logic is very likely too brittle because it treats a raw, model-produced number as if it were a calibrated standard. Research on standard setting says the cut score should represent the minimum acceptable performance of a defined minimally qualified candidate, and recent LLM work says the grading scale itself changes agreement. So the answer to “should 55/100 mean 5.5/10?” is: **not by default**. A raw 55/100 should only mean “pass” if human calibration shows that it corresponds to the minimally acceptable applicant profile for that programme. citeturn32view0turn31view1turn25search0

I recommend this operational rule:

### Decision rule

**Step one:** compute a **raw rubric score** from analytic sub-scores.  
**Step two:** map that raw score to both:
- a **calibrated human-equivalent score**, and
- a **predicted probability that a human panel would pass the deck**.

**Step three:** use a three-band decision rule:

| Band | Suggested rule | Action |
|---|---|---|
| **Auto-pass** | Human-pass probability is high, confidence is high, and there are no critical red flags | Pass |
| **Review band** | Probability is middling, confidence is low, evidence coverage is thin, or judges disagree materially | Human review |
| **Auto-fail** | Probability is clearly low *and* confidence is high | Fail |

A concrete starting point would be:

- **Auto-pass** if predicted human-pass probability is **≥ 0.75**
- **Review** if it is **0.40 to 0.75**
- **Auto-fail** if it is **< 0.40**

Those particular cut-offs are a design recommendation rather than a universal scientific constant, but the *shape* of the rule — especially the review band — is strongly supported by selective-evaluation research and psychometric standard-setting practice. citeturn30view0turn32view0

For reporting, I would show applicants and operators a **banded interpretation** rather than a naked decimal:

- **Exceptional**
- **Strong**
- **Promising but underdeveloped**
- **Weak current case**
- **Insufficient evidence**

That is much more faithful to how human panels actually reason than pretending that 5.95 and 6.05 are meaningfully different. Recent work on scale design and LLM score instability supports avoiding fine-grained numeric interpretation. citeturn25search0turn24academia22

### Ranking logic

For ranking finalists or deciding top-N awards, use a different tool. Once decks have passed the absolute screen, run **pairwise comparisons among the shortlisted set**, swap candidate order to reduce position bias, and fit a **Bradley–Terry** ranking model to produce a stable ordering. That separates the absolute question (“good enough?”) from the relative one (“best among the pass pool?”). citeturn14view0turn18search0turn18search6

## What not to do and how to implement the fix

The clearest warning from the literature is that you should not ship an “LLM-as-a-judge” system as though it were a plug-and-play replacement for human admissions or investment committees. It can be a useful first-pass assessor, but it must be designed and calibrated as a measurement system. citeturn23view0turn9view4turn31view2

### Specific things not to do

Do **not** ask one model for a single 1–10 “overall quality” score and use that directly for pass/fail. That encourages pseudo-precision, scale sensitivity, and superficial-quality bias. citeturn25search0turn14view1turn11view6

Do **not** treat three runs of the same model with the same rubric as meaningful independent consensus. If you want a panel effect, use model or prompt diversity and calibrate the panel to human examples. citeturn15view0

Do **not** use pairwise comparison as the sole mechanism for admission decisions. Pairwise is powerful for ranking, but it is vulnerable to order effects and, in some settings, more vulnerable to distractor features than absolute anchored scoring. citeturn14view0turn17view0

Do **not** punish early-stage applicants for not having late-stage evidence. At pre-seed, missing revenue or incomplete financial detail is often stage-normal, not failure. citeturn9view2turn28view0

Do **not** give presentation quality a large weight unless you are explicitly running a communication contest. Investor and accelerator sources care far more about the venture than the slides; Sequoia explicitly says it liked Airbnb’s ideas and clarity more than the slides themselves. citeturn27view1

Do **not** set the passing threshold by gut feel. Standard setting exists precisely because arbitrary cut scores create harshness, leniency, and indefensible pass rates. citeturn32view0turn31view1

### Final actionable implementation plan

**Define the construct first.** Decide whether each workflow is evaluating **programme admission potential**, **investment readiness**, or both. Do not reuse one score for both without adjustment. This distinction is supported by the differences between accelerator, competition, and investor criteria. citeturn20view0turn20view3turn27view1

**Build a human benchmark set.** Assemble a benchmark collection of decks and applications spanning stage, sector, geography, and deck quality. Have experienced human judges score them with the *new* rubric and also make pass/fail decisions. Define the equivalent of the “minimally qualified candidate”: the weakest deck that should still pass for each use case. That is the anchor for threshold setting. citeturn32view0turn31view1

**Replace direct 1–10 grading with anchored analytic scoring.** Make the model produce evidence snippets, claim summaries, missing-data flags, and 0–4 anchored sub-scores for each rubric dimension. Mechanically aggregate these into a raw total. Keep “overall comments” as feedback, not as a score driver. citeturn12view0turn14view0turn29search14

**Introduce stage-aware descriptors.** For each criterion, write descriptors for pre-seed, seed, and later-stage cases. For example, “traction” at pre-seed might mean customer interviews, waitlist growth, pilots, or prototype usage, whereas at seed it may mean retention, paid pilots, revenue quality, or repeatability. Techstars and Startup India both support this maturity-sensitive approach. citeturn28view0turn9view2

**Use a better judge ensemble.** Replace “three identical reviewers” with a structured panel: evidence extractor, rubric scorer, sceptical auditor. If possible, use at least two different model families or materially different judging prompts. Aggregate only after criterion-level scoring. citeturn15view0turn30view0

**Calibrate the raw score to human outcomes.** On the benchmark set, fit a calibration layer that maps raw rubric totals to predicted human-pass probability and calibrated human-equivalent bands. The important point is not the specific algorithm but the principle: human outcomes, not raw AI outputs, define the meaning of the scale. ETS-style scoring guidance and the recent scale-design literature both support this. citeturn31view2turn25search0

**Set thresholds with a review band, not a cliff.** Use your benchmark set to choose an operational pass line that matches the human minimally acceptable deck. Then create an abstention zone around that line, so uncertain or borderline cases go to human review. This is much fairer than forcing a deterministic pass/fail on every deck. citeturn30view0turn32view0

**Separate pass/fail from ranking.** First decide who plausibly passes the programme or screen. Then, and only then, rank the pass pool using pairwise comparisons with order swapping and a Bradley–Terry model if you need a top-N list. citeturn14view0turn18search0turn18search6

**Run in shadow mode before replacing the old system.** For one or two cycles, score applicants with both the old and new systems and compare: fail rates, score distributions, human agreement, disagreement reasons, subgroup patterns, and the proportion routed to review. If the new system still rejects most applicants, the problem is not just the model — it is the construct, the rubric, or the threshold. Bias and disagreement should be monitored continuously, not only at launch. citeturn23view0turn31view2turn11view8

**Treat the system as a measurement programme, not an LLM prompt.** Keep logs of evidence coverage, judge disagreement, missing-data rates, human overrides, and systematic harshness/leniency by criterion. Many-facet measurement work shows that severity, leniency, and range restriction are real evaluator effects; your AI system should be monitored for the same. citeturn11view8turn10view5

If you implement the architecture above, the likely outcome is not merely “higher scores”. It is something better: **scores that mean what your operators think they mean**, thresholds that are defensible, a fairer treatment of very early-stage teams, and a cleaner separation between “this is promising enough to support” and “this is already investable”. That is the real calibration target.