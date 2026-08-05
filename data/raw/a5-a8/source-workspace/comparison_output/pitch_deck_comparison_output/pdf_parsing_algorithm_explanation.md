# PDF Parsing and Counting Algorithm

## Purpose

This note explains how the pitch deck comparison dataset was produced and what the PDF parser can and cannot measure reliably. It is intended to accompany the dataset and clarify the counting logic behind the variables.

## Flowchart

```text
Provided team roster
        |
        v
Read cohort, team ID, team name, A5 folder, A8 folder
        |
        v
Match available deck references to each team and version
        |
        v
For each matched A5/A8 deck pair
        |
        +--------------------------+
        |                          |
        v                          v
Extract selectable PDF text        Scan PDF image objects
        |                          |
        v                          v
Count words                        Count embedded visual objects
Detect pitch sections              Estimate pages with visuals
        |                          |
        +------------+-------------+
                     |
                     v
Calculate A8 minus A5 changes
                     |
                     v
Create one dataset row per team
                     |
                     v
Add source folders, quality labels, and row-level notes
```

## Step-by-Step Algorithm

1. Build the comparison roster. Each row in the provided roster is treated as one team-level comparison. The fields used are cohort, team ID, team name, A5 source folder, and A8 source folder.

2. Match decks to teams. Deck references are cleaned by lowercasing text, removing punctuation, and comparing team-name tokens. The matching step also looks for version indicators such as week 5, week 8, A5, A8, or similar numeric labels.

3. Extract text. For each matched PDF, the parser attempts to read the selectable text layer. The extracted text is normalized by removing repeated whitespace. Word count is calculated from this extracted text.

4. Count visual objects. The parser scans the PDF structure for embedded image objects. These objects are counted as `visual_count_proxy`. The number of pages containing embedded image objects is counted as `visual_pages_proxy`.

5. Detect pitch sections. The extracted A5 and A8 text is searched for common pitch-section terms, including problem, solution, customer, market, business model, traction, competition, team, and financials/funding ask.

6. Calculate changes. Each delta variable is calculated as A8 minus A5. For example, `page_count_delta = a8_page_count - a5_page_count`, and `visual_count_delta = a8_visual_count_proxy - a5_visual_count_proxy`.

7. Add quality notes. Rows receive source and data-quality labels where deck matching is uncertain, where text extraction is limited, or where the visual measures should be interpreted as proxies.

## Counting Logic

Page count is the number of pages detected in the PDF structure.

Word count is the number of word-like tokens found in the selectable PDF text layer. Text that is flattened into an image is not counted unless OCR is added.

Visual count is the number of embedded image objects detected in the PDF. This can include photos, screenshots, logos, icons, chart images, and other raster image elements.

Visual pages count is the number of pages estimated to contain at least one embedded image object.

Visual density is calculated as embedded image objects divided by page count.

Section changes are based on whether common pitch-section keywords appear in the extracted text of A5 and A8.

## How Tables, Text Boxes, and Pictures Are Handled

Tables are not counted as a standalone variable in this version. A table exported from PowerPoint to PDF may appear as selectable text, vector lines, an embedded image, or a flattened page image. The parser cannot consistently identify all of those cases as tables.

Text boxes are not counted as separate objects. If the text inside a text box remains selectable in the PDF, it contributes to word count and extracted text. If it is flattened into an image, it is not counted as text without OCR.

Pictures are counted when they are stored as embedded image objects in the PDF. This means a logo, product screenshot, chart image, or pure photo may all be counted in the same visual proxy measure.

Infographics and pure images are not separated in this version. To separate them, each page would need to be rendered and manually or vision-coded into categories such as chart, infographic, table, product screenshot, logo, decorative image, or pure photo.

## PowerPoint Insertion Count

The parser cannot reliably count the number of original PowerPoint insertions on one slide after the file has been exported to PDF. PDF files do not consistently preserve the original PowerPoint object model.

One PowerPoint object can become multiple PDF objects. Multiple PowerPoint objects can also be flattened into one PDF image. For that reason, the dataset reports PDF-level visual proxies, not exact counts of PowerPoint insertions.

## Data Quality Risk

Some local downloaded PDF copies are not valid openable PDFs. This means any parser-derived values from those local files should be treated as preliminary until checked against the original Google Drive source folders.

The dataset therefore includes Drive source-folder links and row-level quality notes. Manual checking should use the Drive originals, not the corrupted local copies.

## Practical Interpretation

The current algorithm is suitable for a first-round large-scale comparison of deck structure, text availability, broad visual use, and section coverage. It is not sufficient for final page-level coding of tables, infographics, or pure images. That level of coding requires a rendered-page review with OCR, manual coding, or vision-assisted classification.
