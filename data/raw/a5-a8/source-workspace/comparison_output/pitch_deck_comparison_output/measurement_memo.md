# Measurement Memo: Comparing A5 and A8 Pitch Decks

## Purpose

This memo describes the measurement framework used to compare each startup's A5 pitch deck with its A8 pitch deck. The goal is to measure how the decks changed over time in structure, text, visual presentation, and coverage of core pitch sections.

The measures are descriptive. They show what changed between the earlier and later deck, but they should not be interpreted by themselves as proof that a deck improved. The strongest interpretation comes from combining the numeric measures with direct review of the deck content.

## Variable Definitions

- `cohort`: Cohort number from the provided roster.
- `team_id`: Team ID from the provided roster.
- `team_name`: Startup/team name from the provided roster.
- `a5_source_folder`: Google Drive folder listed as the source for the A5 deck.
- `a8_source_folder`: Google Drive folder listed as the source for the A8 deck.
- `a5_deck_reference`: Cleaned reference name for the matched A5 deck.
- `a8_deck_reference`: Cleaned reference name for the matched A8 deck.
- `comparison_quality`: Overall reliability label based on deck matching and text readability.
- `data_note`: Row-level note describing source-confirmation or extraction limitations.
- `a5_page_count`, `a8_page_count`: Number of PDF pages detected for the A5 and A8 decks.
- `page_count_delta`: A8 page count minus A5 page count.
- `a5_word_count`, `a8_word_count`: Number of words extracted from selectable PDF text.
- `word_count_delta`: A8 word count minus A5 word count.
- `a5_visual_count_proxy`, `a8_visual_count_proxy`: Count of embedded image objects detected in the PDF. This is a visual proxy, not a manual count of meaningful figures.
- `visual_count_delta`: A8 visual-count proxy minus A5 visual-count proxy.
- `visual_count_change`: Directional label for visual-count change.
- `a5_visual_pages_proxy`, `a8_visual_pages_proxy`: Number of pages estimated to contain embedded visual image objects.
- `visual_pages_delta`: A8 visual-page proxy minus A5 visual-page proxy.
- `visual_pages_change`: Directional label for visual-page change.
- `a5_visual_density`, `a8_visual_density`: Embedded visual objects divided by page count.
- `visual_density_delta`: A8 visual density minus A5 visual density.
- `sections_added_in_a8`: Core pitch sections detected in A8 but not detected in A5.
- `sections_removed_in_a8`: Core pitch sections detected in A5 but not detected in A8.
- `a5_extracted_text_all_pages`, `a8_extracted_text_all_pages`: Extracted selectable text placed into one spreadsheet cell for each deck. This text is provided for later text analysis where the PDF text layer was readable.

## Extraction Method

The deck files were matched to the roster by team name and version label. The A5 and A8 Google Drive folders are retained in the dataset so each row can be checked against the original source folder.

Page count was taken from the PDF structure when readable. Word count was calculated from selectable PDF text. This means the parser reads text that exists as an actual text layer inside the PDF. It does not read text that was flattened into an image unless OCR is added.

Visual count was measured using embedded image objects inside each PDF. This captures many photos, screenshots, logos, icons, and charts that are stored as images. It is useful as a first-round proxy for whether a deck became more visual, but it is not the same as a human-coded count of meaningful figures.

Section coverage was measured by searching extracted text for common pitch-section language, including problem, solution, customer, market, business model, traction, competition, team, and financials/funding ask. This is a first-pass content measure and should be checked manually for rows where extracted text is limited.

## Treatment of Tables, Text Boxes, and Pictures

Tables are not reported as a standalone count in this version. The reason is methodological: after a PowerPoint file is exported to PDF, a table may appear as selectable text, vector lines, an embedded image, or a flattened page image. A PDF parser cannot consistently tell whether the original PowerPoint object was a table.

Text boxes are also not counted as text boxes. If the text box remains selectable in the PDF, its words are included in the word count and extracted text. If the text box is flattened into an image, it is not counted as text without OCR.

Pictures are counted only when the PDF stores them as embedded image objects. This means the count can include photos, logos, screenshots, icons, and charts saved as images. It can also miss visual material drawn as vector shapes rather than images.

For these reasons, the current dataset treats graphics as an embedded-image proxy. A separate manual or OCR/vision pass would be needed to classify each page into categories such as infographic, chart, table, product screenshot, logo, decorative image, or pure photo.

## PowerPoint Insertion Count

The parser cannot reliably recover the number of original PowerPoint insertions on a slide. A PDF does not preserve the original PowerPoint object model in a consistent way. One PowerPoint image can become several PDF image objects, and several PowerPoint objects can also be flattened into one PDF object.

Therefore, the current visual variables should be described as PDF-level visual proxies, not exact counts of PowerPoint insertions.

## Data Quality Notes

Some PDFs have limited readable text because the text layer is missing, corrupted, or image-based. In those rows, word counts and section detection are less reliable.

Some source matches should be confirmed against the Drive folder, especially when the folder contains multiple similarly named files or when only one version could be matched confidently.

The visual proxy may over-count repeated small images such as icons and logos, or under-count charts and tables drawn as vector shapes. For final figure-level coding, the recommended method is page rendering plus human or vision-assisted classification.

## Summary

This framework measures deck revision through page count, word count, embedded visual proxies, visual density, section coverage, and extracted text. The approach is appropriate for a first-round structured comparison across many decks. The main limitation is that PDF parsing does not reliably identify original PowerPoint objects, tables, or semantic graphic categories without a separate manual/OCR/vision review.
