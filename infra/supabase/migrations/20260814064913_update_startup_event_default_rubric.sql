-- Replace the retired investor-oriented default only when the stored default is
-- still one of the known legacy configurations. Historical evaluation rows
-- retain their rubric snapshots and are not rewritten.
WITH startup_event_metrics AS (
  SELECT jsonb_build_array(
    jsonb_build_object('id', 'team_founder_strength', 'name', 'Team & Founder Strength', 'description', 'Capabilities, founder-problem fit, demonstrated execution, commitment, and complementary skills.', 'weight', 15, 'order', 1, 'min_score', 1, 'max_score', 5, 'score_step', 1),
    jsonb_build_object('id', 'problem_customer_insight', 'name', 'Problem & Customer Insight', 'description', 'Problem significance, customer definition, depth of understanding, validation, and urgency.', 'weight', 15, 'order', 2, 'min_score', 1, 'max_score', 5, 'score_step', 1),
    jsonb_build_object('id', 'solution_differentiation', 'name', 'Solution & Differentiation', 'description', 'Solution clarity, problem-solution fit, novelty, competitive differentiation, and defensibility.', 'weight', 15, 'order', 3, 'min_score', 1, 'max_score', 5, 'score_step', 1),
    jsonb_build_object('id', 'evidence_traction', 'name', 'Evidence & Traction', 'description', 'Stage-appropriate proof that customers want, use, or will pay for the solution.', 'weight', 20, 'order', 4, 'min_score', 1, 'max_score', 5, 'score_step', 1),
    jsonb_build_object('id', 'market_business_viability', 'name', 'Market & Business Viability', 'description', 'Realistic market opportunity, business model, go-to-market logic, scalability, and timing.', 'weight', 15, 'order', 5, 'min_score', 1, 'max_score', 5, 'score_step', 1),
    jsonb_build_object('id', 'execution_next_steps', 'name', 'Execution & Next Steps', 'description', 'A realistic plan to learn, reduce risk, use resources, and reach the next meaningful milestone.', 'weight', 10, 'order', 6, 'min_score', 1, 'max_score', 5, 'score_step', 1),
    jsonb_build_object('id', 'event_program_fit', 'name', 'Event & Program Fit', 'description', 'Fit with the event theme, startup stage, cohort, and available program value.', 'weight', 5, 'order', 7, 'min_score', 1, 'max_score', 5, 'score_step', 1),
    jsonb_build_object('id', 'communication_deck_quality', 'name', 'Communication & Deck Quality', 'description', 'Clarity, hierarchy, readability, story coherence, and presentation quality as communication support.', 'weight', 5, 'order', 8, 'min_score', 1, 'max_score', 5, 'score_step', 1)
  ) AS metrics
), legacy_default AS (
  SELECT settings_id
  FROM public.admin_evaluation_settings
  WHERE settings_key = 'default'
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(evaluation_metrics) AS metric
      WHERE metric->>'id' IN ('team_competency', 'business_development_potential', 'innovativeness', 'research_and_development', 'investor_readiness', 'narrative_emotion', 'risk_execution', 'visual_deck_quality')
    )
)
UPDATE public.admin_evaluation_settings AS settings
SET
  evaluation_metrics = startup_event_metrics.metrics,
  evaluation_prompt_template = 'You are {{judge_name}}, a {{judge_title}} evaluating a startup submission for a program or event.

Your expertise: {{judge_expertise}}
Your personality: {{judge_personality}}
Your investment focus: {{judge_investment_strategy}}

Evaluate the submitted artifact directly when it is attached. Judge evidence relative to the startup stage. Distinguish missing evidence from weak or contradicted evidence.

Selected Startup Event Admission rubric groups:

{{criteria_list}}

Supporting submission context:
{{deck_content}}

Global guidance:
{{guidance_prompt}}

Return a structured evaluation using this JSON shape:
{{example_scores_json}}

Important:
- Score each rubric group independently from 1 to 5 using the configured anchors.
- Use the exact metric IDs shown in the example.
- Do not invent facts; cite visible evidence when it affects the score.
- Do not let presentation polish substitute for venture quality.
- Keep feedback concise and useful for the report.',
  guidance_prompt = 'Evaluate startup potential for the stated program or event. Use stage-appropriate evidence. Separate eligibility or missing-information flags from the quality score. Treat communication quality as a small supporting dimension, not a proxy for venture quality.',
  updated_at = now()
FROM startup_event_metrics
WHERE settings.settings_id IN (SELECT settings_id FROM legacy_default);
