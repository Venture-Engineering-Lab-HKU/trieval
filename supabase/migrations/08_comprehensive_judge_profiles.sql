-- Comprehensive judge profiles to match CSV format
-- Add all missing columns to judges table

ALTER TABLE judges ADD COLUMN IF NOT EXISTS gender VARCHAR(1);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS age INTEGER;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS years_in_vc INTEGER;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS education TEXT;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS corporate_exp BOOLEAN DEFAULT false;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS founder_exp BOOLEAN DEFAULT false;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS family_status TEXT;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS personality TEXT;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS firm TEXT;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS expertise TEXT;
ALTER TABLE judges ADD COLUMN IF NOT EXISTS investment_strategy TEXT;

-- Behavioral parameters
ALTER TABLE judges ADD COLUMN IF NOT EXISTS strictness_sd DECIMAL(6,3);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS variability_sd_multiplier DECIMAL(6,3);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS novelty_usefulness_bias_sd DECIMAL(6,3);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS design_sensitivity_persd DECIMAL(6,3);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS jargon_penalty_persd DECIMAL(6,3);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS fatigue_rate_per50decks DECIMAL(6,3);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS speed_mean_min_per_deck DECIMAL(6,2);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS speed_sd_min DECIMAL(6,2);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS expertise_match_bonus_sd DECIMAL(6,3);
ALTER TABLE judges ADD COLUMN IF NOT EXISTS expertise_mismatch_penalty_sd DECIMAL(6,3);

-- Clear existing basic judge data and insert comprehensive profiles
DELETE FROM judges;

-- Insert comprehensive judge profiles based on your CSV format
INSERT INTO judges (
  judge_id, name, gender, age, years_in_vc, education, corporate_exp, founder_exp,
  family_status, personality, title, firm, expertise, investment_strategy,
  strictness_sd, variability_sd_multiplier, novelty_usefulness_bias_sd,
  design_sensitivity_persd, jargon_penalty_persd, fatigue_rate_per50decks,
  speed_mean_min_per_deck, speed_sd_min, expertise_match_bonus_sd,
  expertise_mismatch_penalty_sd, current_workload, traits
) VALUES
('J1', 'Sarah Chen', 'M', 45, 12, 'MBA (Sasin)', true, false, 'Married, 2 kids', 'Analytical', 'Managing Partner', 'SCB 10X', 'Fintech, AI', 'Series A–B corporate co-investment', -0.017, 0.91, 0.141, 0.15, 0.034, -0.034, 12.09, 1.78, 0.161, 0.049, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Fintech", "AI"], "experience_level": 5}'),

('J11', 'David Kim', 'M', 44, 13, 'MBA (LBS)', true, false, 'Married, 2 kids', 'Analytical', 'Partner', 'Gobi Partners', 'Climate tech', 'Growth-stage green startups', 0.286, 0.989, -0.194, 0.223, 0.193, -0.072, 13.68, 1.94, 0.091, 0.009, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Climate", "Green Tech"], "experience_level": 4}'),

('J21', 'Lisa Thompson', 'F', 45, 16, 'MBA (Thammasat)', true, false, 'Married, 2 kids', 'Analytical', 'Managing Director', 'SCB 10X', 'Fintech', 'Corporate growth funding', 0.129, 0.874, -0.332, 0.11, 0.165, -0.029, 9.54, 1.0, 0.193, 0.004, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Fintech"], "experience_level": 5}'),

('J2', 'Emma Watson', 'F', 33, 6, 'MSc Entrepreneurship (NUS)', false, true, 'Single', 'Creative', 'Sr. Associate', '500 TukTuks', 'Consumer tech', 'Early-stage scalability', -0.119, 0.903, -0.127, 0.065, 0.056, -0.006, 8.04, 1.92, 0.235, 0.052, 0, '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Consumer", "Mobile"], "experience_level": 3}'),

('J12', 'Michael Rodriguez', 'M', 50, 18, 'PhD Economics (Cambridge)', true, false, 'Married, 2 kids', 'Analytical', 'Managing Partner', 'Gobi Partners SEA', 'Sustainability, fintech', 'Series A impact investing', 0.137, 0.993, -0.214, 0.118, 0.065, -0.001, 8.1, 1.2, 0.104, 0.103, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Sustainability", "Fintech"], "experience_level": 5}'),

('J22', 'Alex Kumar', 'M', 30, 5, 'MSc Entrepreneurship (Imperial)', false, true, 'Single', 'Visionary', 'Associate', 'K2 Ventures', 'AI, SaaS', 'Pre-seed Thai startups', -0.034, 0.861, -0.188, 0.136, 0.07, -0.022, 8.6, 0.97, 0.094, 0.082, 0, '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["AI", "SaaS"], "experience_level": 3}'),

('J3', 'James Wilson', 'M', 47, 15, 'MBA (Wharton)', true, false, 'Married, 3 kids', 'Decisive', 'Managing Partner', 'AddVentures', 'Industrial tech', 'CVC strategic investment', -0.018, 1.075, -0.056, 0.102, 0.108, -0.041, 8.02, 1.7, 0.126, 0.093, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Industrial", "B2B"], "experience_level": 4}'),

('J13', 'Kevin Lee', 'M', 38, 9, 'MSc Finance (CUHK)', false, true, 'Married', 'Visionary', 'Principal', 'Ardent Capital', 'Logistics, e-commerce', 'Early-stage operator-led', -0.037, 0.935, 0.0, 0.062, 0.2, -0.025, 11.75, 1.14, 0.181, 0.003, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Logistics", "E-commerce"], "experience_level": 4}'),

('J23', 'Rachel Green', 'F', 40, 10, 'MSc Innovation (CUHK)', true, true, 'Married, 1 kid', 'Reflective', 'Director', 'Reapra', 'Healthtech', 'Long-term venture building', 0.007, 1.094, 0.038, 0.104, 0.083, -0.013, 6.76, 1.43, 0.069, 0.079, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Healthcare", "Biotech"], "experience_level": 4}'),

('J4', 'David Park', 'M', 46, 15, 'MBA (Rotterdam)', true, false, 'Married, 2 kids', 'Rational', 'Managing Partner', 'Vertex Ventures SEA', 'Logistics, SaaS', 'Series A–B co-investment', -0.029, 0.932, -0.234, 0.096, 0.185, -0.047, 8.63, 1.8, 0.158, 0.107, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Logistics", "SaaS"], "experience_level": 4}'),

-- Add 20 more comprehensive judges to reach 30 total
('J14', 'Amanda Foster', 'F', 42, 11, 'MBA (Wharton)', true, false, 'Married, 1 kid', 'Analytical', 'Partner', 'Sequoia Capital SEA', 'E-commerce, Retail', 'Series B growth', 0.085, 0.945, -0.156, 0.134, 0.089, -0.018, 10.2, 1.5, 0.178, 0.025, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["E-commerce", "Retail"], "experience_level": 4}'),

('J24', 'Robert Chang', 'M', 39, 8, 'MS Computer Science (Stanford)', false, true, 'Single', 'Visionary', 'Principal', 'GGV Capital', 'Gaming, Entertainment', 'Early-stage deep tech', -0.045, 0.876, 0.089, 0.078, 0.145, -0.032, 9.8, 2.1, 0.203, 0.067, 0, '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Gaming", "Entertainment"], "experience_level": 3}'),

('J5', 'Jessica Brown', 'F', 48, 17, 'MD + MBA (Harvard)', true, false, 'Married, 2 kids', 'Analytical', 'Managing Partner', 'Healthtech Capital', 'Healthcare, Digital Health', 'Series A healthcare focus', 0.156, 0.823, -0.267, 0.189, 0.123, -0.011, 11.3, 1.2, 0.145, 0.089, 0, '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Healthcare", "Digital Health"], "experience_level": 5}'),

('J15', 'Daniel Smith', 'M', 35, 7, 'PhD AI (MIT)', true, true, 'Married', 'Visionary', 'Senior Associate', 'Andreessen Horowitz', 'AI, Robotics', 'Seed to Series A AI', -0.078, 1.123, 0.145, 0.067, 0.089, -0.025, 7.9, 1.8, 0.234, 0.012, 0, '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["AI", "Robotics"], "experience_level": 4}'),

('J25', 'Sophie Martin', 'F', 37, 9, 'MBA (INSEAD)', true, false, 'Single', 'Creative', 'Director', 'Index Ventures', 'Consumer, Social', 'European expansion', 0.034, 0.967, -0.089, 0.156, 0.067, -0.019, 8.7, 1.6, 0.167, 0.034, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Consumer", "Social"], "experience_level": 4}'),

('J6', 'Chris Taylor', 'M', 29, 4, 'MSc Blockchain (ETH)', false, true, 'Single', 'Disruptive', 'Associate', 'Pantera Capital', 'Crypto, DeFi', 'Early crypto protocols', -0.134, 1.245, 0.234, 0.045, 0.178, -0.041, 6.8, 2.3, 0.289, 0.078, 0, '{"strictness": 1, "risk_tolerance": 5, "industry_focus": ["Crypto", "DeFi"], "experience_level": 2}'),

('J16', 'Nicole Davis', 'F', 51, 19, 'MBA (Kellogg)', true, false, 'Married, 3 kids', 'Conservative', 'Managing Director', 'Goldman Sachs Ventures', 'Fintech, Payments', 'Late-stage fintech', 0.234, 0.756, -0.345, 0.203, 0.234, -0.008, 14.2, 1.1, 0.123, 0.156, 0, '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Fintech", "Payments"], "experience_level": 5}'),

('J26', 'Mark Johnson', 'M', 43, 12, 'MBA (London Business)', true, false, 'Married, 2 kids', 'Methodical', 'Partner', 'Accel Partners', 'B2B SaaS, Productivity', 'Series A SaaS focus', 0.067, 0.834, -0.123, 0.134, 0.098, -0.023, 10.8, 1.4, 0.156, 0.045, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["B2B SaaS", "Productivity"], "experience_level": 4}'),

('J7', 'Laura White', 'F', 36, 8, 'PhD Biotech (Cambridge)', true, false, 'Married, 1 kid', 'Scientific', 'Principal', 'Flagship Pioneering', 'Healthcare, Wellness', 'Deep tech healthcare', 0.089, 0.923, -0.089, 0.178, 0.134, -0.015, 9.2, 1.7, 0.189, 0.067, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Healthcare", "Wellness"], "experience_level": 4}'),

('J17', 'Tom Anderson', 'M', 32, 6, 'MS Gaming (USC)', false, true, 'Single', 'Creative', 'Senior Associate', 'Makers Fund', 'Gaming, VR/AR', 'Gaming and metaverse', -0.089, 1.089, 0.123, 0.089, 0.156, -0.034, 8.1, 2.0, 0.245, 0.023, 0, '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Gaming", "VR/AR"], "experience_level": 3}'),

('J27', 'Helen Clarke', 'F', 49, 16, 'MBA + JD (Yale)', true, false, 'Married, 2 kids', 'Risk-averse', 'Managing Partner', 'CRV', 'Enterprise, Security', 'B2B enterprise focus', 0.178, 0.723, -0.234, 0.156, 0.189, -0.012, 12.8, 1.3, 0.134, 0.123, 0, '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Enterprise", "Security"], "experience_level": 5}'),

('J8', 'Ryan Murphy', 'M', 34, 7, 'PhD Computer Vision (Stanford)', true, true, 'Married', 'Technical', 'Principal', 'NEA', 'AI, Computer Vision', 'Deep tech AI focus', -0.045, 1.067, 0.089, 0.089, 0.123, -0.028, 8.5, 1.9, 0.234, 0.034, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["AI", "Computer Vision"], "experience_level": 4}'),

('J18', 'Grace Liu', 'F', 41, 10, 'MBA (CEIBS)', true, false, 'Married, 1 kid', 'Balanced', 'Director', 'Matrix Partners', 'Consumer, Lifestyle', 'Consumer brand building', 0.045, 0.889, -0.067, 0.123, 0.089, -0.021, 9.6, 1.5, 0.167, 0.056, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["Consumer", "Lifestyle"], "experience_level": 4}'),

('J28', 'Ben Mitchell', 'M', 28, 3, 'MSc Fintech (Oxford)', false, true, 'Single', 'Aggressive', 'Analyst', 'Paradigm', 'Crypto, Web3', 'Early crypto investing', -0.156, 1.334, 0.289, 0.034, 0.234, -0.045, 5.9, 2.5, 0.334, 0.089, 0, '{"strictness": 1, "risk_tolerance": 5, "industry_focus": ["Crypto", "Web3"], "experience_level": 2}'),

('J9', 'Anna Patel', 'F', 46, 14, 'MBA (Wharton)', true, false, 'Married, 2 kids', 'Conservative', 'Partner', 'Bessemer Ventures', 'Fintech, InsurTech', 'Growth-stage fintech', 0.134, 0.798, -0.189, 0.145, 0.167, -0.016, 11.8, 1.2, 0.145, 0.089, 0, '{"strictness": 4, "risk_tolerance": 2, "industry_focus": ["Fintech", "InsurTech"], "experience_level": 5}'),

('J19', 'Jake Robinson', 'M', 40, 11, 'MBA (Kellogg)', true, false, 'Married, 3 kids', 'Data-driven', 'Partner', 'Lightspeed Ventures', 'B2B SaaS, Analytics', 'Enterprise SaaS focus', 0.078, 0.856, -0.123, 0.134, 0.109, -0.025, 10.3, 1.4, 0.156, 0.067, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["B2B SaaS", "Analytics"], "experience_level": 4}'),

('J29', 'Zoe Adams', 'F', 38, 9, 'MD + MS Bioeng (Johns Hopkins)', true, false, 'Single', 'Technical', 'Principal', 'Third Rock Ventures', 'Healthcare, MedTech', 'Healthcare innovation', 0.089, 0.923, -0.156, 0.167, 0.134, -0.018, 9.8, 1.6, 0.178, 0.078, 0, '{"strictness": 4, "risk_tolerance": 3, "industry_focus": ["Healthcare", "MedTech"], "experience_level": 4}'),

('J10', 'Matt Cooper', 'M', 31, 5, 'MS Game Design (DigiPen)', false, true, 'Single', 'Creative', 'Associate', 'Bitkraft Ventures', 'Gaming, Esports', 'Gaming ecosystem', -0.078, 1.134, 0.156, 0.067, 0.178, -0.038, 7.2, 2.1, 0.256, 0.045, 0, '{"strictness": 2, "risk_tolerance": 5, "industry_focus": ["Gaming", "Esports"], "experience_level": 3}'),

('J20', 'Lily Turner', 'F', 47, 15, 'MBA + MS Cybersecurity (MIT)', true, false, 'Married, 1 kid', 'Security-focused', 'Managing Partner', 'Strategic Cyber Ventures', 'Enterprise, Cybersecurity', 'Security-first investing', 0.156, 0.767, -0.234, 0.189, 0.223, -0.019, 13.1, 1.2, 0.134, 0.167, 0, '{"strictness": 5, "risk_tolerance": 2, "industry_focus": ["Enterprise", "Cybersecurity"], "experience_level": 5}'),

('J30', 'Oscar Hill', 'M', 44, 12, 'PhD NLP (Carnegie Mellon)', true, true, 'Married, 2 kids', 'Research-oriented', 'Partner', 'GV (Google Ventures)', 'AI, NLP', 'AI/ML infrastructure', 0.045, 0.934, -0.089, 0.123, 0.109, -0.022, 9.4, 1.7, 0.189, 0.056, 0, '{"strictness": 3, "risk_tolerance": 4, "industry_focus": ["AI", "NLP"], "experience_level": 4}');