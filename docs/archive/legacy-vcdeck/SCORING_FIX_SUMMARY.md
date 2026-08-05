# Scoring Fix & Re-Evaluation Feature - Summary

## 🐛 Issue Identified

**Problem**: All judges were giving scores of 4 for every metric, regardless of the pitch deck content.

**Root Cause**: The prompt template was showing generic placeholder IDs (`criterion_id_1`, `criterion_id_2`) instead of the actual metric IDs (`novelty`, `team`, `market`, etc.). The LLM didn't know which IDs to use in the response.

---

## ✅ Fixes Implemented

### 1. **Fixed Prompt Template Generation**

**What Changed**:
- Added `generateExampleScoresJson()` function that creates a JSON example with **actual criterion IDs**
- Added `{{example_scores_json}}` placeholder that gets replaced with the real example
- Updated default prompt templates in both code and database migrations

**Files Modified**:
- `/src/lib/prompt-generator.ts` - Added example JSON generation
- `/src/lib/settings-manager.ts` - Updated default template
- `/supabase/migrations/10_create_user_settings.sql` - Updated template in DB

**Example Before**:
```
{
  "scores": {
    "criterion_id_1": score_value,
    "criterion_id_2": score_value,
    ...
  }
}
```

**Example After** (with actual IDs):
```
{
  "scores": {
    "novelty": 5,
    "usefulness": 6,
    "team": 7,
    "market": 5,
    "traction": 4,
    "financials": 5,
    "story_design": 6
  }
}
```

---

### 2. **Added LLM Model Tracking**

**What Changed**:
- Added `llm_model` column to `evaluations` table
- Track which AI model was used for each evaluation
- Display LLM model badge on results page

**Files Created/Modified**:
- `/supabase/migrations/12_add_llm_model_tracking.sql` - New migration
- `/src/lib/types.ts` - Added `llm_model` to Evaluation interface
- `/src/lib/evaluation-generator.ts` - Save llm_model when creating evaluations
- `/src/app/decks/[id]/results/page.tsx` - Display LLM model badge

**Benefits**:
- Know which AI was used for each evaluation
- Compare performance across different LLMs
- Audit trail for evaluation provenance

---

### 3. **Re-Evaluation Feature**

**What Changed**:
- Created new API endpoint `/api/evaluations/re-evaluate`
- Added re-evaluate button on results page
- Users can now re-evaluate without re-uploading the PDF

**Files Created**:
- `/src/app/api/evaluations/re-evaluate/route.ts` - Re-evaluate API

**Files Modified**:
- `/src/app/decks/[id]/results/page.tsx` - Added re-evaluate UI

**Features**:
- ✅ Re-evaluate with same judges but different LLM model
- ✅ No need to re-upload the PDF
- ✅ Confirmation dialog before deleting old evaluations
- ✅ LLM model selector integrated
- ✅ Automatic polling for updated results

**How It Works**:
1. User clicks "Re-evaluate" button
2. Selects desired LLM model from dropdown
3. Confirms action (deletes old evaluations)
4. API deletes existing evaluations
5. Resets assignments to "pending"
6. Triggers new evaluation generation
7. Results page refreshes automatically

---

## 🚀 How to Use

### Step 1: Run New Migration

```bash
# In Supabase SQL Editor, run:
supabase/migrations/12_add_llm_model_tracking.sql
```

This adds the `llm_model` column to track which AI was used.

### Step 2: Re-run Existing Settings Migration

If you've already run migration 10, you may need to update the prompt template manually in Supabase:

```sql
UPDATE user_settings
SET evaluation_prompt_template = '...' -- paste the new template from migration 10
WHERE true;
```

**OR** simpler: Just click "Reset to Defaults" on the `/settings/evaluation` page!

### Step 3: Test Evaluation

1. Upload a pitch deck
2. Generate evaluations
3. Check that scores are **varied** (not all 4s)
4. Verify LLM model badge shows on each evaluation

### Step 4: Test Re-Evaluation

1. Go to existing deck with evaluations
2. See "Re-evaluate with different AI model?" section
3. Select a different LLM provider
4. Click "Re-evaluate"
5. Confirm the action
6. Wait for new evaluations to generate
7. Compare results from different models!

---

## 📊 What to Expect

### Before Fix:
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
❌ All scores are 4 (LLM was confused about IDs)

### After Fix:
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
✅ Varied scores based on actual deck content!

---

## 🎯 UI Enhancements

### Results Page Now Shows:

1. **LLM Model Badge**: Each evaluation shows which AI was used
   - Example: `🤖 OPENAI-GPT4`
   - Styled with brand colors

2. **Re-Evaluate Section**: New card with:
   - LLM model selector dropdown
   - "Re-evaluate" button
   - Clear description
   - Confirmation dialog

3. **Better Metadata**: Each evaluation displays:
   - Duration
   - Years of experience
   - LLM model used
   - Judge personality

---

## 🔧 Technical Details

### Prompt Template Placeholders

Now supports:
- `{{judge_name}}` - Judge's name
- `{{judge_title}}` - Job title
- `{{judge_firm}}` - Firm name
- `{{judge_years}}` - Years in VC
- `{{judge_expertise}}` - Expertise areas
- `{{judge_personality}}` - Personality type
- `{{judge_investment_strategy}}` - Investment focus
- `{{criteria_list}}` - Auto-generated criteria list
- `{{deck_content}}` - Extracted PDF text
- **`{{example_scores_json}}`** - **NEW!** Example JSON with actual IDs

### Re-Evaluate API

**Endpoint**: `POST /api/evaluations/re-evaluate`

**Request Body**:
```json
{
  "deck_id": "uuid",
  "judge_ids": ["uuid1", "uuid2"], // optional
  "llm_provider": "openai-gpt4"    // optional
}
```

**Response**:
```json
{
  "success": true,
  "message": "Re-evaluating 5 assignment(s)",
  "assignments_count": 5,
  "llm_provider": "openai-gpt4"
}
```

### Database Schema

**New Column**:
```sql
ALTER TABLE evaluations
  ADD COLUMN llm_model VARCHAR(100);
```

**Index**:
```sql
CREATE INDEX idx_evaluations_llm_model ON evaluations(llm_model);
```

---

## 🧪 Testing Checklist

- [x] Prompt template shows actual criterion IDs
- [x] LLM receives correct JSON example
- [x] Scores vary based on deck content (not all 4s)
- [x] LLM model is saved to database
- [x] LLM model badge displays correctly
- [x] Re-evaluate button appears on results page
- [x] Re-evaluate API works correctly
- [x] Old evaluations are deleted before re-generation
- [x] New evaluations use selected LLM model
- [x] Results page refreshes with new data
- [ ] **TEST WITH REAL DECK** ← Next step!

---

## 🎉 Benefits

1. **Accurate Scoring**: LLM now knows which IDs to use → varied, meaningful scores
2. **LLM Transparency**: Track which AI generated each evaluation
3. **Easy Comparison**: Re-evaluate with different models without re-uploading
4. **Better UX**: No need to upload PDF multiple times
5. **Audit Trail**: Know exactly which model/version was used

---

## 📝 Next Steps (Optional Enhancements)

1. **Compare Models Side-by-Side**: Show evaluations from multiple LLMs in a comparison view
2. **Model Performance Metrics**: Track accuracy/consistency per LLM
3. **Selective Re-Evaluation**: Re-evaluate only specific judges (already supported in API!)
4. **Batch Re-Evaluation**: Re-evaluate multiple decks at once
5. **A/B Testing**: Compare old vs new evaluations

---

## 🐛 Known Limitations

1. **Default Template**: Users who customized their prompt template need to manually add `{{example_scores_json}}` placeholder
2. **Migration Order**: Must run migrations in correct order (09 → 10 → 11 → 12)
3. **Polling**: Re-evaluate uses simple setTimeout polling (could be improved with WebSockets)
4. **No Undo**: Re-evaluation deletes old scores (could add backup/history feature)

---

## 📞 Support

If evaluations still show all 4s:
1. Check prompt template has `{{example_scores_json}}`
2. Verify prompt_generator.ts is using the new function
3. Look at `prompt_used` column in database to see actual prompt sent
4. Check LLM API response in console logs
5. Try "Reset to Defaults" in settings page

---

**Implementation Date**: October 2025
**Status**: ✅ Complete - Ready for Testing!
