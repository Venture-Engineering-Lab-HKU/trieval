-- Migration 19: Add Rubric Groups
-- Allows admins to create named rubric presets and switch the active one.
-- The active group's metrics drive all evaluations.

-- 1. Create rubric_groups table
CREATE TABLE IF NOT EXISTS public.rubric_groups (
  group_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  description TEXT,
  metrics JSONB NOT NULL DEFAULT '[]',
  rejection_reasons JSONB NOT NULL DEFAULT '[]',
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rubric_groups_name
  ON public.rubric_groups(name);

-- 2. Add active_rubric_group_id FK to admin_evaluation_settings
ALTER TABLE public.admin_evaluation_settings
  ADD COLUMN IF NOT EXISTS active_rubric_group_id UUID REFERENCES public.rubric_groups(group_id);

-- 3. Seed "Default VC Rubric" (from existing admin settings, kept inactive)
INSERT INTO public.rubric_groups (name, description, metrics, rejection_reasons, is_active)
SELECT
  'Default VC Rubric',
  'Standard venture capital evaluation rubric',
  evaluation_metrics,
  '["Insufficient market opportunity", "Weak team", "Low product differentiation", "Unclear business model"]'::jsonb,
  false
FROM public.admin_evaluation_settings
WHERE settings_key = 'default'
ON CONFLICT (name) DO NOTHING;

-- Fallback if admin_evaluation_settings has no row yet
INSERT INTO public.rubric_groups (name, description, metrics, rejection_reasons, is_active)
VALUES (
  'Default VC Rubric',
  'Standard venture capital evaluation rubric',
  '[
    {"id": "team_competency", "name": "Team Competency", "description": "Team capability, complementary skills, execution quality, and domain expertise", "weight": 40, "order": 1, "min_score": 1, "max_score": 10},
    {"id": "business_development_potential", "name": "Business Development Potential", "description": "Market expansion potential, partnerships, GTM strength, and commercial viability", "weight": 20, "order": 2, "min_score": 1, "max_score": 10},
    {"id": "innovativeness", "name": "Innovativeness", "description": "Originality, differentiation, and defensibility of the idea or solution", "weight": 25, "order": 3, "min_score": 1, "max_score": 10},
    {"id": "research_and_development", "name": "Research & Development", "description": "Technical depth, R&D maturity, and ability to sustain product improvement", "weight": 15, "order": 4, "min_score": 1, "max_score": 10}
  ]'::jsonb,
  '["Insufficient market opportunity", "Weak team", "Low product differentiation", "Unclear business model"]'::jsonb,
  false
)
ON CONFLICT (name) DO NOTHING;

-- 4. Seed "HKU X HKSTP 2026" rubric and mark it active
INSERT INTO public.rubric_groups (name, description, metrics, rejection_reasons, is_active)
VALUES (
  'HKU X HKSTP 2026',
  'HKU X HKSTP Co-Ideation Programme Admission Panel evaluation rubric',
  '[
    {
      "id": "team_competency",
      "name": "Team Competency",
      "description": "Key Considerations:\n- The founder or team have technical expertise relevant to the problem and solution.\n- The founder or team have demonstrated the ability to adapt, learn, and innovate.\n- The founder''s vision is clear and able to present the well-thought plan to move forward.",
      "weight": 30,
      "order": 1,
      "min_score": 0,
      "max_score": 10
    },
    {
      "id": "innovativeness",
      "name": "Innovativeness",
      "description": "Key Considerations:\n- The applicant''s proposed solution will introduce a fundamentally new approach, technology, or process, which is different from the existing ones in the market.\n- The applicant''s proposed solution has the potential to disrupt existing industries or customer behaviors or address an unmet need in a transformative way.\n- The applicant has stated clearly the unique features or benefits which make the solution better, faster, or more efficient with existing competitors; or its differentiation is defensible (e.g., proprietary tech, patents, or know-how).",
      "weight": 25,
      "order": 2,
      "min_score": 0,
      "max_score": 10
    },
    {
      "id": "research_development",
      "name": "Research & Development",
      "description": "Key Considerations:\n- The problem defined by the applicant is in a domain where technology and R&D can provide effective solutions.\n- There is a clear R&D component (e.g., ongoing experiments, prototyping, or research plans) in the application.",
      "weight": 20,
      "order": 3,
      "min_score": 0,
      "max_score": 10
    },
    {
      "id": "business_development_potential",
      "name": "Business Development Potential",
      "description": "Key Considerations:\n- The presented problem statement is clearly defined and significant.\n- The applicant has presented evidence (e.g., market trends and gaps) on the strong market needs for the solution.\n- It is convincing that the applicant is uniquely positioned to address the problem and the Total Addressable Market (TAM) is large enough to support its potential growth.",
      "weight": 25,
      "order": 4,
      "min_score": 0,
      "max_score": 10
    }
  ]'::jsonb,
  '["Lack of team competency", "Insufficient innovativeness", "Insufficient tech content", "Unconvincing business development potential"]'::jsonb,
  true
)
ON CONFLICT (name) DO NOTHING;

-- 5. Activate HKU group in admin_evaluation_settings
--    Copy its metrics and point active_rubric_group_id at it
UPDATE public.admin_evaluation_settings
SET
  active_rubric_group_id = (
    SELECT group_id FROM public.rubric_groups WHERE name = 'HKU X HKSTP 2026'
  ),
  evaluation_metrics = (
    SELECT metrics FROM public.rubric_groups WHERE name = 'HKU X HKSTP 2026'
  ),
  evaluation_prompt_template = replace(
    evaluation_prompt_template,
    'use a 1-10 scale for each',
    'use a 0-10 scale for each'
  ),
  updated_at = NOW()
WHERE settings_key = 'default';
