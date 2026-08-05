# Scoring Fix v2 - Complete Solution

## Issues Fixed

### 1. **Scoring Bug (All Scores = 4)**
**Problem**: All metrics were returning a score of 4 for every judge and every deck.

**Root Cause**: Your database template didn't have the `{{example_scores_json}}` placeholder, so the LLM received generic placeholder IDs like `criterion_id_1`, `criterion_id_2` instead of actual IDs like `novelty`, `team`, `market`.

**Solution**:
- Created migration 13 to update existing templates
- Added `{{example_scores_json}}` to validation rules
- Added debug logging to verify prompts

### 2. **Re-evaluate UI/UX**
**Problem**: Model selector was always visible, no judge selection option.

**Solution**:
- Created professional modal component (`ReEvaluateModal`)
- Added options to:
  - Select AI model
  - Use same 5 judges OR select different 5 judges
  - Clear warning about deleting evaluations
- Updated re-evaluate API to support judge selection

---

## Files Modified

### Database
- **`supabase/migrations/13_fix_prompt_template.sql`** (NEW)
  - Updates existing templates to include `{{example_scores_json}}`
  - Only updates templates that don't already have it

### Backend
- **`src/lib/settings-manager.ts`**
  - Added `example_scores_json` to known placeholders validation

- **`src/lib/evaluation-generator.ts`**
  - Added debug logging to see actual prompts sent to LLM
  - Logs first 500 chars of prompt
  - Logs whether example JSON is included
  - Logs raw LLM response and parsed scores

- **`src/app/api/evaluations/re-evaluate/route.ts`**
  - Added `use_same_judges` parameter support
  - When `false`: Deletes old assignments, creates new ones with different judges
  - When `true`: Keeps same judges, just resets to pending
  - Properly manages judge workload

### Frontend
- **`src/components/re-evaluate-modal.tsx`** (NEW)
  - Professional modal with gradient header
  - LLM model selector
  - Radio buttons for judge selection
  - Warning message about deletion
  - Confirm/Cancel buttons
  - Loading states

- **`src/app/decks/[id]/results/page.tsx`**
  - Replaced inline re-evaluate UI with button
  - Button opens modal instead of showing selector
  - Updated `handleReEvaluate` to accept parameters from modal
  - Added modal component to page

---

## Step-by-Step Instructions

### Step 1: Run Migration 13

```bash
# Navigate to your Supabase dashboard SQL editor
# Run the following file:
supabase/migrations/13_fix_prompt_template.sql
```

This will update your existing prompt template to include the `{{example_scores_json}}` placeholder.

### Step 2: Verify the Fix

1. **Check your template in the database**:
   ```sql
   SELECT evaluation_prompt_template
   FROM user_settings
   LIMIT 1;
   ```

   You should see `{{example_scores_json}}` in the template.

2. **Or check via Settings Page**:
   - Go to `/settings/evaluation`
   - Look at the prompt template
   - Should contain `{{example_scores_json}}` placeholder

### Step 3: Test with Real Deck

1. **Upload a new pitch deck** (or use existing)
2. **Generate evaluations** (or re-evaluate existing)
3. **Check console logs** for debug output:
   ```
   [DEBUG] Generated prompt preview: ...
   [DEBUG] Has example_scores_json? true
   [DEBUG] LLM raw response: {"scores":{"novelty":6,"team":7,...
   [DEBUG] Parsed scores: {novelty: 6, team: 7, market: 5, ...}
   ```
4. **Verify scores are varied** (not all 4s!)

### Step 4: Test Re-evaluate Modal

1. Go to any deck with evaluations
2. Click the "Re-evaluate" button
3. Modal should open with:
   - AI model dropdown (9 options)
   - Two radio buttons:
     - "Use Same 5 Judges" (default)
     - "Select Different 5 Judges"
   - Warning message
   - Confirm/Cancel buttons
4. Select options and click "Confirm Re-evaluation"
5. Wait for new evaluations to generate

---

## What to Expect Now

### Before Migration 13:
```json
{
  "novelty": 4,
  "usefulness": 4,
  "team": 4,
  "market": 4,
  "traction": 4,
  "financials": 4,
  "story_design": 4
}
```
❌ All scores are 4 (fallback values)

### After Migration 13:
```json
{
  "novelty": 6,
  "usefulness": 5,
  "team": 7,
  "market": 6,
  "traction": 4,
  "financials": 5,
  "story_design": 6
}
```
✅ Varied scores based on deck content!

---

## Debug Console Output

When evaluations run, you'll see logs like:

```
[DEBUG] Generated prompt preview: You are Sarah Chen, a Partner at Innovation Ventures with 12 years of experience in venture capital.

Your expertise: Enterprise SaaS, B2B platforms
Your personality: Analytical and detail-oriented
Your investment focus: Growth-stage B2B companies with strong unit economics

Evaluate the following pitch deck on these criteria (use a 1-7 scale for each):

1. **Novelty** (15% weight): Innovation, uniqueness, and competitive differentiation
2. **Usefulness** (15% weight): Practical value and problem-solving potential
...

Based on your analysis, provide a structured evaluation in the following JSON format:
{
  "scores": {
    "novelty": 5,
    "usefulness": 5,
    "team": 5,
    "market": 5,
    "traction": 5,
    "financials": 5,
    "story_design": 5
  },
  ...
}

[DEBUG] Has example_scores_json? true
[DEBUG] LLM raw response: {"scores":{"novelty":6,"usefulness":5,"team":7,"market":6,"traction":4,"financials":5,"story_design":6},"pros":["Strong technical team with relevant experience","Clear market opportunity","Good traction metrics"],"cons":["Market size could be larger","Competition is intense","Financial projections are aggressive"],"recommendations":["Strengthen competitive moat","Add more customer testimonials","Clarify unit economics"],"overall_assessment":"Promising startup with strong team and good traction, but needs clearer differentiation.","decision":"pass"}
[DEBUG] Parsed scores: {novelty: 6, usefulness: 5, team: 7, market: 6, traction: 4, financials: 5, story_design: 6}
```

---

## Re-evaluate Modal Features

### Model Selection
Choose from 9 AI models:
- GPT-4
- GPT-3.5 Turbo
- DeepSeek
- Grok Beta
- GPT-OSS 120B
- GPT-OSS 20B
- Qwen3 32B
- Kimi K2 Instruct
- Llama Guard 4 12B

### Judge Selection

**Option 1: Use Same 5 Judges** (Default)
- Keeps the same judges currently assigned
- Only changes the AI model used
- Useful for comparing AI models with consistent judging

**Option 2: Select Different 5 Judges**
- Deletes old assignments
- Creates 5 new assignments with least-loaded judges
- Properly manages judge workload
- Useful for getting fresh perspectives

---

## Architecture Notes

### Judge Workload Management

When selecting different judges:
1. Old judges' `current_workload` is decremented
2. New judges are selected by lowest `current_workload`
3. New judges' `current_workload` is incremented
4. Ensures fair distribution across judge pool

### Data Preservation

- Old evaluations are **deleted** (cannot be undone)
- If you need history, consider:
  - Export to CSV before re-evaluating
  - Add versioning system (future enhancement)
  - Implement soft deletes (future enhancement)

---

## Troubleshooting

### Issue: Still getting all 4s

**Check 1**: Is the template updated?
```sql
SELECT evaluation_prompt_template FROM user_settings;
```
Should contain `{{example_scores_json}}`

**Check 2**: Check debug logs in console
Look for `[DEBUG] Has example_scores_json? true`

**Check 3**: Check actual prompt used
```sql
SELECT prompt_used FROM evaluations ORDER BY created_at DESC LIMIT 1;
```
Should contain actual criterion IDs in the example JSON

**Check 4**: Reset to defaults
- Go to `/settings/evaluation`
- Click "Reset to Defaults"
- Re-generate evaluations

### Issue: Modal not appearing

**Check**: Import is correct
```typescript
import { ReEvaluateModal } from '@/components/re-evaluate-modal'
```

**Check**: State is set
```typescript
const [showReEvaluateModal, setShowReEvaluateModal] = useState(false)
```

**Check**: Button click handler
```typescript
onClick={() => setShowReEvaluateModal(true)}
```

### Issue: Judge selection not working

**Check 1**: Workload functions exist
```sql
-- Check if these functions exist
SELECT routine_name
FROM information_schema.routines
WHERE routine_name IN ('increment_workload', 'decrement_workload');
```

**Check 2**: Enough judges available
```sql
SELECT COUNT(*) FROM judges;
```
Should have at least 5 judges

---

## Next Steps (Optional Enhancements)

1. **Evaluation History**: Store previous evaluations instead of deleting
2. **Side-by-Side Comparison**: Compare results from different models
3. **Partial Re-evaluation**: Re-evaluate specific judges only
4. **Batch Re-evaluation**: Re-evaluate multiple decks at once
5. **A/B Testing**: Compare scoring algorithms
6. **Prompt Versioning**: Track changes to prompt templates over time

---

## Summary

✅ **Fixed**: Scoring bug by updating templates with actual criterion IDs
✅ **Added**: Debug logging to troubleshoot prompt generation
✅ **Created**: Professional re-evaluate modal with judge selection
✅ **Improved**: UX by hiding selector until user clicks button
✅ **Enhanced**: API to support judge replacement

**Status**: Ready for testing!

**Test Order**:
1. Run migration 13
2. Test scoring with new deck (verify varied scores)
3. Test re-evaluate modal (verify UI)
4. Test with same judges (verify keeps judges)
5. Test with different judges (verify new judges assigned)

---

**Date**: October 2025
**Version**: 2.0
**Migration**: 13_fix_prompt_template.sql
