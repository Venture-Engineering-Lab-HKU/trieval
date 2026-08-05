# Quick Start Guide - Dynamic Metrics & Prompts

## ✅ What's Done

Your VC Deck evaluator now supports **fully editable evaluation metrics and prompts**!

---

## 🚀 Getting Started (3 Steps)

### Step 1: Run Database Migrations

Open your Supabase SQL Editor and run these **three files in order**:

1. **supabase/migrations/09_cleanup_for_dynamic_metrics.sql** ⚠️ Deletes old evaluations
2. **supabase/migrations/10_create_user_settings.sql** - Creates settings table
3. **supabase/migrations/11_update_evaluations_for_dynamic_metrics.sql** - Adds dynamic columns

**⚠️ IMPORTANT**: The first migration will **delete all existing evaluations** to ensure a clean slate. This is required to avoid conflicts between the old and new schema.

### Step 2: Start Your Dev Server

```bash
cd vcdeck
npm install  # if needed
npm run dev
```

### Step 3: Access Settings

Navigate to **Settings** in the top navigation bar (or go to `http://localhost:3000/settings/evaluation`)

---

## 🎨 Using the Settings Page

### Metrics Editor Tab

**Edit Metrics:**
- Click on names/descriptions to edit
- Use sliders to adjust weights (must sum to 100%)
- Up/down arrows to reorder
- Trash icon to delete

**Add New Metric:**
- Click "+ Add New Metric"
- Enter name, description, weight
- Ensure weights total 100% (watch the progress bar)

**Save:**
- Click "Save Changes" when ready
- Green checkmark = valid configuration

### Prompt Template Tab

**Edit Prompt:**
- Write your custom evaluation prompt
- Click placeholders from the help panel to insert them
- Must include `{{criteria_list}}` (required)

**Available Placeholders:**
- `{{judge_name}}`, `{{judge_title}}`, `{{judge_firm}}`
- `{{judge_expertise}}`, `{{judge_personality}}`
- `{{criteria_list}}` - **REQUIRED** (auto-generates metric list)
- `{{deck_content}}` - The pitch deck text

**Preview:**
- Click "Preview" to see how it looks
- Save when satisfied

---

## 🧪 Test It Out

1. **Customize your metrics** (e.g., make "Team" 40% instead of 20%)
2. **Save settings**
3. **Upload a pitch deck** (via Upload Deck page)
4. **Generate evaluations**
5. **View results** - see your custom metrics displayed!

---

## 📋 Example: Simple 3-Metric System

```
Metrics:
1. Team (50%) - Founder quality and experience
2. Product (30%) - Solution viability
3. Market (20%) - Opportunity size

Prompt:
You are {{judge_name}}, evaluate this deck on:
{{criteria_list}}

Content: {{deck_content}}

Return JSON with scores for each criterion.
```

---

## 🔍 Key Features

✅ **Add/Delete/Edit** any evaluation criteria
✅ **Custom weights** (1-100%, must sum to 100%)
✅ **Reorder metrics** with drag controls
✅ **Edit AI prompt** with full control
✅ **Real-time validation** (weights, prompt format)
✅ **Snapshots** - old evaluations preserve their metrics
✅ **Backward compatible** - existing evaluations still work

---

## 📊 What Happens Next?

- **New evaluations** use your custom metrics
- **Old evaluations** still display with original metrics
- **Results page** adapts to show your metric names and weights
- **Analytics** will reflect custom configurations

---

## 🐛 Troubleshooting

**Issue:** Settings won't save
**Fix:** Check weights sum to exactly 100%

**Issue:** Prompt validation fails
**Fix:** Make sure `{{criteria_list}}` is in your template

**Issue:** Can't access settings page
**Fix:** Verify migrations ran successfully in Supabase

**Issue:** Evaluations fail to generate
**Fix:** Check browser console and Supabase logs for errors

---

## 📚 More Info

See **IMPLEMENTATION_SUMMARY.md** for:
- Full technical details
- API documentation
- File structure
- Testing checklist
- Future enhancements

---

Happy evaluating! 🎉
