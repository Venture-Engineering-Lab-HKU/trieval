-- Purpose: add stable judge identity/display fields and seed the named pilot default pool.
-- Existing judges are preserved for historical assignments/reports and moved out of the default pool.

ALTER TABLE public.judges
  ADD COLUMN IF NOT EXISTS role_label TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS is_default_pool BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS display_order INTEGER,
  ADD COLUMN IF NOT EXISTS persona_type TEXT NOT NULL DEFAULT 'legacy';

ALTER TABLE public.custom_judges
  ADD COLUMN IF NOT EXISTS role_label TEXT,
  ADD COLUMN IF NOT EXISTS display_order INTEGER,
  ADD COLUMN IF NOT EXISTS persona_type TEXT NOT NULL DEFAULT 'custom';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_judges_status_allowed'
  ) THEN
    ALTER TABLE public.judges
      ADD CONSTRAINT chk_judges_status_allowed
      CHECK (status IN ('active', 'archived'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_judges_persona_type_allowed'
  ) THEN
    ALTER TABLE public.judges
      ADD CONSTRAINT chk_judges_persona_type_allowed
      CHECK (persona_type IN ('synthetic', 'imported', 'legacy'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_custom_judges_persona_type_allowed'
  ) THEN
    ALTER TABLE public.custom_judges
      ADD CONSTRAINT chk_custom_judges_persona_type_allowed
      CHECK (persona_type IN ('custom', 'synthetic', 'imported'));
  END IF;
END $$;

UPDATE public.judges
SET
  is_default_pool = false,
  persona_type = CASE WHEN persona_type = 'synthetic' THEN 'synthetic' ELSE 'legacy' END,
  status = COALESCE(status, 'active')
WHERE judge_id NOT IN ('J101', 'J102', 'J103', 'J104', 'J105', 'J106', 'J107', 'J108', 'J109', 'J110');

INSERT INTO public.judges (
  judge_id,
  name,
  role_label,
  title,
  firm,
  expertise,
  personality,
  investment_strategy,
  years_in_vc,
  current_workload,
  comparison_tracks,
  traits,
  status,
  is_default_pool,
  display_order,
  persona_type
) VALUES
  (
    'J101',
    'Maya',
    'Early-Stage Vision Investor',
    'Seed Investor',
    'Synthetic Pilot Panel',
    'AI, consumer, early-stage products, founder insight',
    'Visionary, creative, aggressive, willing to accept early incompleteness when upside is credible',
    'Pre-seed and seed bets where differentiated insight and founder-market fit can outweigh incomplete traction.',
    7,
    0,
    ARRAY['AI', 'Others'],
    '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["AI", "Consumer", "Product"], "experience_level": 3}'::jsonb,
    'active',
    true,
    1,
    'synthetic'
  ),
  (
    'J102',
    'Daniel',
    'Financial Risk Reviewer',
    'Investment Committee Member',
    'Synthetic Pilot Panel',
    'Financial model quality, business model, pricing, unit economics',
    'Risk-averse, methodical, conservative, skeptical of unsupported market and monetization claims',
    'Rejects unclear monetization, weak financial logic, unsupported market sizing, and missing traction evidence.',
    18,
    0,
    ARRAY['AI', 'Others'],
    '{"strictness": 5, "risk_tolerance": 1, "industry_focus": ["Fintech", "Business Model", "Pricing"], "experience_level": 5}'::jsonb,
    'active',
    true,
    2,
    'synthetic'
  ),
  (
    'J103',
    'Priya',
    'Technical Diligence Partner',
    'Technical Partner',
    'Synthetic Pilot Panel',
    'AI, infrastructure, R&D, technical defensibility, product feasibility',
    'Technical, scientific, precise, methodical',
    'Invests when product claims are technically plausible, defensible, and executable by the team.',
    12,
    0,
    ARRAY['AI', 'Med', 'Others'],
    '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["AI", "R&D", "Deep Tech"], "experience_level": 5}'::jsonb,
    'active',
    true,
    3,
    'synthetic'
  ),
  (
    'J104',
    'Elena',
    'Design Story Operator',
    'Operating Partner',
    'Synthetic Pilot Panel',
    'Pitch clarity, customer storytelling, design quality, user experience',
    'Creative, operator-minded, direct, customer-empathetic',
    'Looks for clear customer pain, sharp narrative, usable product explanation, and credible execution sequence.',
    9,
    0,
    ARRAY['AI', 'Others'],
    '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Design", "Consumer", "UX"], "experience_level": 4}'::jsonb,
    'active',
    true,
    4,
    'synthetic'
  ),
  (
    'J105',
    'Marcus',
    'Market Adoption Reviewer',
    'GTM Partner',
    'Synthetic Pilot Panel',
    'Customer adoption, distribution, sales motion, partnerships, market entry',
    'Practical, adoption-focused, skeptical of hand-wavy growth claims',
    'Invests when the deck shows specific users, repeatable channels, willingness to pay, and a credible path to scale.',
    11,
    0,
    ARRAY['AI', 'Others'],
    '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["GTM", "Customer Adoption", "Sales"], "experience_level": 4}'::jsonb,
    'active',
    true,
    5,
    'synthetic'
  ),
  (
    'J106',
    'Nora',
    'Product-Led Growth Reviewer',
    'Growth Partner',
    'Synthetic Pilot Panel',
    'Product adoption loops, activation, retention, onboarding, PLG metrics',
    'Experiment-driven, user-focused, optimistic when product usage signals are specific',
    'Rewards clear product value, usage proof, activation loops, and credible paths from early users to scalable growth.',
    8,
    0,
    ARRAY['AI', 'Others'],
    '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Product", "Growth", "Retention"], "experience_level": 4}'::jsonb,
    'active',
    true,
    6,
    'synthetic'
  ),
  (
    'J107',
    'Isaac',
    'Enterprise Sales Operator',
    'Revenue Partner',
    'Synthetic Pilot Panel',
    'Enterprise sales, procurement, pilots, pipeline quality, sales cycle risk',
    'Commercial, pragmatic, detail-oriented, skeptical of vague pipeline claims',
    'Looks for buyer clarity, concrete sales process, pilot conversion evidence, and realistic revenue timing.',
    14,
    0,
    ARRAY['AI', 'Others'],
    '{"strictness": 4, "risk_tolerance": 2, "industry_focus": ["Enterprise", "Revenue", "Sales"], "experience_level": 5}'::jsonb,
    'active',
    true,
    7,
    'synthetic'
  ),
  (
    'J108',
    'Sofia',
    'Impact & Mission Reviewer',
    'Impact Investor',
    'Synthetic Pilot Panel',
    'Climate, education, healthcare access, social impact, stakeholder value',
    'Mission-driven, patient, evidence-aware, willing to reward strong problem urgency',
    'Values meaningful outcomes, urgency, stakeholder trust, measurable impact, and ethical execution plans.',
    10,
    0,
    ARRAY['Med', 'Others'],
    '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Impact", "Climate", "Healthcare", "Education"], "experience_level": 4}'::jsonb,
    'active',
    true,
    8,
    'synthetic'
  ),
  (
    'J109',
    'Omar',
    'Founder Resilience Reviewer',
    'Former Founder / Operator',
    'Synthetic Pilot Panel',
    'Founder-market fit, team grit, operating cadence, hiring, execution under uncertainty',
    'Operator-minded, empathetic but direct, tolerant of early messiness when execution signals are real',
    'Invests when founders show speed, learning, domain insight, resilience, and credible next milestones.',
    10,
    0,
    ARRAY['AI', 'Med', 'Others'],
    '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Team", "Operations", "Execution"], "experience_level": 4}'::jsonb,
    'active',
    true,
    9,
    'synthetic'
  ),
  (
    'J110',
    'Lina',
    'Data & Metrics Reviewer',
    'Analytics Partner',
    'Synthetic Pilot Panel',
    'Metrics quality, experiment design, dashboards, cohort data, evidence integrity',
    'Quantitative, precise, skeptical of vanity metrics, generous toward clean measurable proof',
    'Rewards specific numbers, denominators, time windows, retention/usage quality, and honest measurement discipline.',
    13,
    0,
    ARRAY['AI', 'Med', 'Others'],
    '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Metrics", "Analytics", "Evidence"], "experience_level": 5}'::jsonb,
    'active',
    true,
    10,
    'synthetic'
  )
ON CONFLICT (judge_id) DO UPDATE
SET
  name = EXCLUDED.name,
  role_label = EXCLUDED.role_label,
  title = EXCLUDED.title,
  firm = EXCLUDED.firm,
  expertise = EXCLUDED.expertise,
  personality = EXCLUDED.personality,
  investment_strategy = EXCLUDED.investment_strategy,
  years_in_vc = EXCLUDED.years_in_vc,
  comparison_tracks = EXCLUDED.comparison_tracks,
  traits = EXCLUDED.traits,
  status = EXCLUDED.status,
  is_default_pool = EXCLUDED.is_default_pool,
  display_order = EXCLUDED.display_order,
  persona_type = EXCLUDED.persona_type;

CREATE INDEX IF NOT EXISTS idx_judges_default_pool
  ON public.judges(is_default_pool, status, display_order);

CREATE INDEX IF NOT EXISTS idx_custom_judges_display_order
  ON public.custom_judges(owner_user_id, is_default_pool, display_order);
