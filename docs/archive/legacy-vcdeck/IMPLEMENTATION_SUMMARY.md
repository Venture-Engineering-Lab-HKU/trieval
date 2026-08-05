# Dynamic Metrics & Prompt Editing - Implementation Summary

## Overview

This implementation adds powerful customization capabilities to the VC Deck evaluation system, allowing users to:
- **Edit evaluation metrics** (add, remove, modify)
- **Customize metric weights**
- **Edit the AI evaluation prompt** with full control
- **Store configurations per team** with automatic snapshot for historical accuracy

---

## 🎉 What's Been Implemented

### Phase 1: Database Schema ✅
- Created `user_settings` table to store team-specific configurations
- Added dynamic columns to `evaluations` table:
  - `criterion_scores` (JSONB) - stores scores dynamically
  - `metrics_config` (JSONB) - snapshot of metrics used
  - `prompt_used` (TEXT) - snapshot of prompt template
- Migration files:
  - `09_cleanup_for_dynamic_metrics.sql` - **RUN FIRST** (removes old evaluations)
  - `10_create_user_settings.sql` - Creates user_settings table
  - `11_update_evaluations_for_dynamic_metrics.sql` - Adds dynamic columns

### Phase 2: Backend API ✅
- **GET /api/settings/evaluation** - Fetch current settings
- **PUT /api/settings/evaluation** - Update metrics and/or prompt
- **POST /api/settings/evaluation/validate** - Validate before saving
- **POST /api/settings/evaluation/reset** - Reset to defaults
- **GET /api/teams** - Get all teams
- Helper library: `src/lib/settings-manager.ts` with validation logic

### Phase 3: Dynamic UI ✅
- **Settings Page**: `/settings/evaluation`
  - Two-tab interface: Metrics Editor | Prompt Template
  - Real-time weight validation with visual progress bar
  - Add/delete/reorder metrics with up/down arrows
  - Syntax-highlighted prompt editor with placeholder autocomplete
  - Unsaved changes warning
- **Components**:
  - `<MetricCard />` - Individual metric editor
  - `<WeightValidator />` - Visual weight sum indicator
  - `<PromptEditor />` - Template editor with help panel

### Phase 4: Dynamic Evaluation Engine ✅
- **New function**: `generateDynamicEvaluation()`
  - Loads user settings from database
  - Generates prompt from template with placeholders
  - Parses LLM responses flexibly for any criteria
  - Saves snapshots of metrics & prompt used
- **Updated**: `generateAllEvaluations()` to use dynamic system
- **Helper library**: `src/lib/prompt-generator.ts`
  - `generatePromptFromTemplate()` - Replace placeholders
  - `parseDynamicEvaluation()` - Parse flexible JSON responses
  - `calculateWeightedScore()` - Dynamic weight calculation

### Phase 5: Dynamic Results & Analytics ✅
- **Updated Results Page**: Displays dynamic scores
- **New Component**: `<DynamicScoresDisplay />`
  - Backward compatible with legacy evaluations
  - Shows metric names, weights, and scores
  - Color-coded by score value
- **Navigation**: Added "Settings" link to main nav

---

## 🚀 How to Use

### Step 1: Run Database Migrations

```bash
# Apply the new migrations to your Supabase database
# Run these SQL files in Supabase SQL Editor IN ORDER:
# 1. supabase/migrations/09_cleanup_for_dynamic_metrics.sql (removes old data)
# 2. supabase/migrations/10_create_user_settings.sql (creates settings table)
# 3. supabase/migrations/11_update_evaluations_for_dynamic_metrics.sql (adds dynamic columns)
```

**⚠️ IMPORTANT**: Migration 09 will **delete all existing evaluations**. Make sure you're okay with this before running!

### Step 2: Access Settings Page

Navigate to **Settings** in the main navigation or go to `/settings/evaluation`

### Step 3: Customize Evaluation Metrics

**Metrics Editor Tab:**
1. **Edit existing metrics**:
   - Click on metric name/description to edit
   - Adjust weight using slider or number input
   - Use up/down arrows to reorder

2. **Add new metrics**:
   - Click "Add New Metric" button
   - Fill in name, description, and weight
   - Ensure total weight = 100%

3. **Delete metrics**:
   - Click trash icon on metric card
   - Minimum 1 metric required

**Weight Validation:**
- Green progress bar = 100% (ready to save)
- Yellow = Close but not exact
- Red = Too far from 100%

### Step 4: Customize Evaluation Prompt

**Prompt Template Tab:**
1. **Edit the template** directly in the text editor
2. **Insert placeholders** by clicking on them in the help panel
3. **Preview** your changes with the Preview button

**Available Placeholders:**
- `{{judge_name}}` - Judge's full name
- `{{judge_title}}` - Job title
- `{{judge_firm}}` - Firm name
- `{{judge_years}}` - Years in VC
- `{{judge_expertise}}` - Expertise areas
- `{{judge_personality}}` - Personality description
- `{{judge_investment_strategy}}` - Investment focus
- `{{criteria_list}}` - **REQUIRED** - Auto-generated metrics list
- `{{deck_content}}` - Extracted PDF text

### Step 5: Save Changes

Click **"Save Changes"** button at the bottom. The system will:
- Validate weights sum to 100%
- Validate prompt contains `{{criteria_list}}`
- Save to database
- Apply to all future evaluations

### Step 6: Generate Evaluations

Upload a pitch deck and generate evaluations as usual. The system will:
1. Load your custom metrics and prompt
2. Generate personalized prompts for each judge
3. Call the LLM with your template
4. Parse responses based on your criteria
5. Store snapshots for historical accuracy

### Step 7: View Dynamic Results

Results page will display:
- Your custom metric names
- Weight percentages
- Scores color-coded by value
- All feedback as before

---

## 📊 Example Custom Metrics

### Accelerator Focus
```
1. Team (30%) - Founder experience and coachability
2. Traction (25%) - Progress and validation
3. Market (20%) - Market size and opportunity
4. Product (15%) - MVP quality and tech
5. Story (10%) - Pitch clarity
```

### Deep Tech Evaluation
```
1. Novelty (25%) - Innovation and IP
2. Team (25%) - Technical expertise
3. Technical Feasibility (20%) - Can it be built?
4. Market (15%) - Commercialization potential
5. IP Protection (15%) - Patents and moats
```

### Social Impact
```
1. Impact (30%) - Social/environmental benefit
2. Sustainability (20%) - Long-term viability
3. Team (20%) - Mission alignment
4. Market (15%) - Scalability
5. Financials (15%) - Business model
```

---

## 🔧 Technical Details

### Data Flow
```
1. User edits settings → Saved to user_settings table
2. User uploads deck → Team ID retrieved
3. Evaluation triggered → Settings loaded by team ID
4. Prompt generated → Placeholders replaced
5. LLM called → Dynamic prompt sent
6. Response parsed → Flexible criterion matching
7. Evaluation saved → Snapshot of metrics + prompt stored
8. Results displayed → Dynamic component reads snapshot
```

### Backward Compatibility
- Old evaluations with `score_novelty`, `score_usefulness`, etc. still work
- `<DynamicScoresDisplay />` checks for `criterion_scores` first
- Falls back to legacy fields if dynamic data not present
- Export functions handle both formats

### Validation Rules
- **Metrics**:
  - Min: 1 metric, Max: 15 metrics
  - Weight range: 1-50% per metric
  - Total weight must = 100%
  - Unique IDs required
  - Names and descriptions recommended

- **Prompt Template**:
  - Must contain `{{criteria_list}}`
  - Warns about unknown placeholders
  - Min length: 100 characters (warning)

---

## 📁 Files Created/Modified

### New Files
```
/supabase/migrations/09_cleanup_for_dynamic_metrics.sql
/supabase/migrations/10_create_user_settings.sql
/supabase/migrations/11_update_evaluations_for_dynamic_metrics.sql
/src/lib/settings-manager.ts
/src/lib/prompt-generator.ts
/src/app/api/settings/evaluation/route.ts
/src/app/api/settings/evaluation/validate/route.ts
/src/app/api/settings/evaluation/reset/route.ts
/src/app/api/teams/route.ts
/src/app/settings/evaluation/page.tsx
/src/components/metric-card.tsx
/src/components/weight-validator.tsx
/src/components/prompt-editor.tsx
/src/components/dynamic-scores-display.tsx
```

### Modified Files
```
/src/lib/types.ts - Added EvaluationMetric, UserSettings types
/src/lib/evaluation-generator.ts - Added generateDynamicEvaluation()
/src/app/decks/[id]/results/page.tsx - Dynamic scores display
/src/components/navigation.tsx - Added Settings link
```

---

## 🧪 Testing Checklist

### Settings Page
- [ ] Navigate to /settings/evaluation
- [ ] Edit metric names and descriptions
- [ ] Adjust weights using slider
- [ ] Verify total weight shows 100% when correct
- [ ] Add a new metric
- [ ] Delete a metric
- [ ] Reorder metrics with up/down arrows
- [ ] Switch to Prompt tab
- [ ] Edit prompt template
- [ ] Insert placeholders from help panel
- [ ] Save changes
- [ ] Reset to defaults

### Evaluation Generation
- [ ] Upload a new pitch deck
- [ ] Assign judges
- [ ] Generate evaluations
- [ ] Verify evaluations complete successfully
- [ ] Check database: criterion_scores populated
- [ ] Check database: metrics_config snapshot saved

### Results Display
- [ ] View results page
- [ ] Verify custom metric names displayed
- [ ] Verify weights shown (e.g., "Team (30%)")
- [ ] Verify scores displayed correctly
- [ ] Check old evaluations still display (legacy mode)

### Edge Cases
- [ ] Try saving with weights totaling 99% (should fail)
- [ ] Try saving with 0 metrics (should fail)
- [ ] Try saving with 16 metrics (should fail)
- [ ] Try saving prompt without {{criteria_list}} (should fail)
- [ ] Edit metrics while evaluation is running (snapshot protects)

---

## 🎯 Next Steps (Future Enhancements)

1. **Multi-user support**: Add user authentication and per-user settings
2. **Metric templates**: Pre-built sets users can clone
3. **A/B testing**: Compare results across different metric configurations
4. **Criteria dependencies**: Conditional metrics based on scores
5. **Advanced scoring**: Restore advanced judge-specific adjustments for dynamic metrics
6. **Analytics filtering**: Group analytics by metric configuration
7. **Export improvements**: Unified export format for both legacy and dynamic
8. **Prompt library**: Community-shared prompt templates

---

## 🐛 Known Limitations

1. **No advanced scoring yet**: The sophisticated judge adjustments (fatigue, domain matching, etc.) from `advanced-scoring.ts` are not yet applied to dynamic evaluations
2. **Single team support**: Settings are per-team but UI assumes first team
3. **No metric templates**: Users start from scratch or defaults only
4. **Basic prompt preview**: No sample data substitution in preview
5. **Export format**: CSV/JSON export not yet optimized for dynamic metrics

---

## 📞 Support

If you encounter issues:
1. Check browser console for errors
2. Verify database migrations ran successfully
3. Check Supabase logs for API errors
4. Ensure team exists in teams table
5. Verify user_settings row created for team

For questions about this implementation, refer to the detailed plan document.

---

**Implementation Date**: October 2025
**Status**: ✅ Complete and Ready for Testing
