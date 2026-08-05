# Pitch Deck Analysis: Variables, Method, and Main Patterns

## Purpose

This document explains the final pitch deck analysis workbook.

The analysis compares each team's A5 pitch deck with its A8 pitch deck. A5 is the earlier deck. A8 is the later deck. The goal is to describe what changed between the two versions.

The measures are descriptive. They show changes in deck length, text, visual content, page content, and pitch sections. They do not prove by themselves that a deck became better.

## Workbook Structure

The workbook has five sheets.

### Team Comparisons

This sheet has one row per complete A5/A8 team comparison.

It is the main sheet for presentation use. It shows the A5 file, the A8 file, page-count change, word-count change, visual-count changes, section changes, and written summaries of what changed.

### Deck Summaries

This sheet has one row per deck.

Each team can have two rows: one for A5 and one for A8. This sheet describes each deck separately before comparing the two versions.

### Page Details

This sheet has one row per page.

It records the likely section of each page, the page layout, word-count estimate, and counts of tables, charts, screenshots, photos, diagrams, infographics, and text cards.

### Section Changes

This sheet has one row per team-section.

It shows whether each core pitch section was present in A5, present in A8, added, removed, or retained/revised.

### Coverage Notes

This sheet explains rows that are not included as complete comparisons.

Some rows need manual match confirmation. Some rows are missing a defensible A5/A8 pair from the source sheet.

## Main Variables

### Team and Source Variables

- `cohort`: Cohort number.
- `team_id`: Team ID from the roster.
- `team_name`: Startup or team name.
- `a5_file`: File name of the matched A5 deck.
- `a5_drive_url`: Google Drive source link for the A5 deck.
- `a8_file`: File name of the matched A8 deck.
- `a8_drive_url`: Google Drive source link for the A8 deck.

### Page and Word Variables

- `a5_page_count`: Number of pages in the A5 deck.
- `a8_page_count`: Number of pages in the A8 deck.
- `page_count_change`: A8 page count minus A5 page count.
- `a5_word_count`: Estimated readable word count in A5.
- `a8_word_count`: Estimated readable word count in A8.
- `word_count_change`: A8 word count minus A5 word count.
- `word_count_percent_change`: Word-count change as a percentage of A5 word count.

### Visual Variables

These variables count visible page elements. They are conservative counts.

- `data_table_count`: Tables with clear rows and columns.
- `comparison_matrix_count`: Competitor matrices, 2x2 maps, feature matrices, or quadrant maps.
- `chart_graph_count`: Bar charts, line charts, pie charts, financial charts, market charts, or similar quantitative graphics.
- `screenshot_count`: Product, app, website, dashboard, or prototype screenshots.
- `photo_count`: Substantive photos, such as team photos, product photos, customer photos, or location photos.
- `decorative_photo_count`: Background or stock-style photos that do not add business evidence.
- `diagram_flow_count`: Process flows, user journeys, system diagrams, or architecture diagrams.
- `infographic_count`: Visual explanations that combine text, numbers, icons, and layout into one explanation.
- `text_box_card_count`: Bounded cards, such as persona cards, pricing cards, feature cards, quote boxes, or problem cards.

For each visual variable, the team comparison sheet includes A5 count, A8 count, and A8-minus-A5 change.

### Section Variables

The core pitch sections are:

- `problem`
- `solution`
- `customer`
- `market`
- `business_model`
- `traction`
- `competition`
- `team`
- `financials_ask`

The workbook records whether these sections appear in A5 and A8. It also records written notes about how the section changed.

### Summary Variables

- `overall_change_summary`: Short description of the main changes from A5 to A8.
- `visual_change_summary`: Short description of visual/layout changes.
- `material_change_level`: Simple label for the size of the change.
- `sections_added`: Sections that appear in A8 but not A5.
- `sections_removed`: Sections that appear in A5 but not A8.

## Algorithm

This section explains the full algorithm used to create the workbook.

The main idea is simple:

1. Find the correct A5 and A8 decks.
2. Read each deck.
3. Code each deck at the deck level and page level.
4. Compare A5 with A8.
5. Put the results into the workbook.

## Algorithm Flowchart

```text
Source roster
159 team rows
        |
        v
Read cohort, team ID, team name, A5 source, A8 source
        |
        v
Open Drive folders and identify PDF files
        |
        v
Download every available Drive PDF
        |
        v
Validate PDF files
- PDF has a valid PDF header
- PDF has an EOF marker
- PDF can be opened
- Page count can be read
        |
        v
Create PDF inventory
314 valid/openable PDFs
        |
        v
Match PDFs to roster rows
        |
        +-----------------------------+
        |                             |
        v                             v
High-confidence A5/A8 pair      No high-confidence pair
        |                             |
        v                             v
Analyze pair                    Add row to Coverage Notes
        |
        v
Analyze A5 deck
- deck summary
- page count
- word count
- section summaries
- visual counts
- page-level rows
        |
        v
Analyze A8 deck
- deck summary
- page count
- word count
- section summaries
- visual counts
- page-level rows
        |
        v
Compare A5 against A8
- page-count change
- word-count change
- visual-count changes
- section additions/removals
- written change summary
        |
        v
Create workbook sheets
- Team Comparisons
- Deck Summaries
- Page Details
- Section Changes
- Coverage Notes
```

## Detailed Algorithm Steps

### Step 1: Read the Source Roster

The analysis starts with the source roster.

Each roster row was treated as one team. The roster gives the cohort, team ID, team name, A5 source, and A8 source.

The roster is the source of truth. A row is not treated as complete unless both A5 and A8 can be connected back to the Drive source.

### Step 2: Download the PDF Files

The Drive folders were scanned for PDF files.

Every downloadable PDF was downloaded again from Drive. This was done because some older local copies were not reliable.

Each downloaded PDF was saved and added to an inventory.

### Step 3: Validate the PDF Files

Each PDF was checked before analysis.

A file was treated as valid only if:

- it had a PDF header,
- it had a PDF end marker,
- it could be opened by a PDF parser,
- and its page count could be read.

This step separated real PDF problems from later analysis problems.

In the final run, all 314 Drive PDFs were valid and openable.

### Step 4: Match Decks to Teams

Decks were matched by team name, file name, folder source, and version labels such as A5, A8, week 5, or week 8.

The matching used several signals:

- whether the file came from the A5 or A8 folder,
- whether the file name contained A5, A8, week 5, week 8, or similar labels,
- whether the file name matched the team name,
- whether the team ID appeared in the file name,
- and whether there were multiple possible files in the same folder.

Each possible match received a confidence level.

Only high-confidence A5/A8 matches were used in the main comparison sheets.

Rows with uncertain matches were placed in `Coverage Notes`.

### Step 5: Analyze Each Deck

Each matched deck was analyzed as a full PDF.

The deck-level analysis produced:

- detected startup name,
- page count,
- estimated readable word count,
- text readability level,
- OCR/readability risk note,
- deck summary,
- pitch sections present,
- section summaries,
- total visual counts,
- number of visual-heavy pages,
- number of text-heavy pages.

This produced the `Deck Summaries` sheet.

### Step 6: Analyze Each Page

Each page was also coded separately.

For each page, the algorithm recorded:

- page number,
- likely pitch section,
- primary page layout,
- estimated readable word count,
- text density,
- visual density,
- readable text quality,
- visual object counts,
- short page summary,
- key visible claims,
- count evidence,
- ambiguity notes.

This produced the `Page Details` sheet.

### Step 7: Count Visual Elements

The visual counting was done conservatively.

The algorithm did not count every small icon as a separate important figure. Instead, it focused on meaningful page elements.

The visual categories were:

- data tables,
- comparison matrices,
- charts and graphs,
- screenshots,
- substantive photos,
- decorative photos,
- diagrams and flows,
- infographics,
- text boxes and cards.

If an object was unclear, it was either counted conservatively or noted as ambiguous.

### Step 8: Identify Pitch Sections

Each deck was coded for core pitch sections.

The core sections were:

- problem,
- solution,
- customer,
- market,
- business model,
- traction,
- competition,
- team,
- financials or funding ask.

The algorithm summarized what each section said in A5 and what it said in A8.

This produced the `Section Changes` sheet.

### Step 9: Compare A5 and A8

For each matched team, the A8 deck was compared with the A5 deck.

For each team, A8 values were compared with A5 values. Numeric changes were calculated as:

```text
A8 value - A5 value
```

Examples:

```text
page_count_change = a8_page_count - a5_page_count
word_count_change = a8_word_count - a5_word_count
```

The same logic was used for visual counts:

```text
chart_graph_count_change = a8_chart_graph_count - a5_chart_graph_count
screenshot_count_change = a8_screenshot_count - a5_screenshot_count
data_table_count_change = a8_data_table_count - a5_data_table_count
```

The comparison also produced written summaries:

- overall change summary,
- visual change summary,
- section-by-section change notes,
- sections added,
- sections removed,
- material change level.

This produced the `Team Comparisons` sheet.

### Step 10: Handle Missing or Uncertain Rows

Rows were not forced into the comparison if the source did not support it.

A row was placed in `Coverage Notes` if:

- A8 was missing from the source sheet,
- A5 or A8 could not be matched confidently,
- multiple candidate files existed and manual confirmation was needed,
- or the deck was valid but could not be fully analyzed.

This was important because the final dataset should not pretend that a comparison exists when the source does not support it.

### Step 11: Create the Workbook

The final workbook was organized into team-level, deck-level, page-level, section-level, and coverage sheets.

The workbook is the final deliverable. It avoids local file paths and uses Drive source links instead.

## What the Algorithm Does Not Do

The algorithm does not decide whether a deck is good or bad.

It also does not claim that more pages, more words, or more visuals automatically mean improvement.

It measures what changed.

Final interpretation still requires reading the content and deciding whether the changes improved clarity, evidence, and persuasiveness.

## Coverage

The source roster has 159 rows.

All 314 Drive PDFs were downloaded and validated as openable PDFs.

Using strict source-based matching, 112 rows had high-confidence A5/A8 pairs.

Of those, 109 rows have complete final comparisons in the workbook.

Three high-confidence rows are partial:

- Geerang
- SATI
- Tambaan.co

There are also 15 rows where candidate files exist but need manual match confirmation.

There are 32 rows where a defensible A5/A8 pair could not be created from the source sheet. Most of this comes from Cohort 2, where the source sheet has A5 links but blank A8 source cells.

## Answer to the Earlier 121 of 159 Issue

The earlier report said that 121 of 159 rows had true A5-vs-A8 comparisons.

The final run uses a stricter rule. A row is counted as a comparison only if both A5 and A8 can be matched to the team with high confidence from the Drive source.

Under that stricter rule, there are 112 high-confidence A5/A8 pairs.

This does not mean the PDFs are corrupt. The PDFs are openable. The issue is source coverage and matching.

The 15 manual-review rows could increase the usable pair count if they are approved. If all 15 are confirmed, the possible pair count becomes 127.

The final workbook does not copy A5 into A8 when A8 is missing. Missing A8 decks are shown as coverage limitations.

## Main Patterns in the Complete Comparisons

The pattern summary below uses the 109 complete comparisons.

### Page Count

Most teams expanded their decks.

- 79 teams increased page count.
- 24 teams reduced page count.
- 6 teams had no page-count change.
- The average page-count change was about +5.6 pages.

This suggests that many teams added material between A5 and A8.

### Word Count

Most teams also increased readable text.

- 94 teams increased word count.
- 11 teams reduced word count.
- 4 teams had no word-count change.
- The average word-count change was about +1,153 words.

This suggests that many A8 decks added explanation, evidence, or detail.

### Visual Content

Visual changes were common.

- 63 teams increased total counted visual elements.
- 40 teams reduced total counted visual elements.
- 6 teams had no total visual-count change.

This does not mean every deck became visually better. It means the visible page structure changed.

### Section Coverage

Many teams changed the sections covered in their decks.

- 69 teams added at least one core pitch section in A8.
- 25 teams removed at least one core pitch section in A8.

The most important section changes are usually in problem, solution, customer, market, business model, traction, and funding ask.

## Interpretation

The overall pattern suggests substantial revision between A5 and A8.

Many teams made their decks longer, added more readable text, changed visual structure, and revised pitch-section coverage.

These results should be used as a structured description of what changed. The final judgment about whether the deck improved should still use direct review of the deck content.
