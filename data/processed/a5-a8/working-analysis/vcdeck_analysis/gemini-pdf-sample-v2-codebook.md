# Pitch Deck Visual Measurement Codebook v2

This codebook is for the pilot PDF content-analysis pass. The purpose is not to label every design element, but to capture meaningful changes between week 5 (A5) and week 8 (A8) pitch decks.

## Unit of Analysis

- Page-level inventory: one row per page, used for manual checking and aggregation.
- Team-level comparison: one row per team, comparing A5 to A8. This is the final analysis unit.

## General Counting Rules

- Count only visible content on the page.
- Use conservative counting. If an item is ambiguous, count `0` and explain it in `ambiguity_note`.
- Do not double count the same object into multiple categories unless the categories describe genuinely separate objects.
- Do not use `figure_count`. The label is too broad for this study.
- Decorative shapes, backgrounds, section dividers, and normal slide layout boxes are not counted.
- Repeated logos and icons should not be exact-counted. Use categorical fields instead.

## Page Sections

Allowed values:

- `cover`
- `problem`
- `solution`
- `customer`
- `market`
- `business_model`
- `traction`
- `competition`
- `team`
- `financials_ask`
- `appendix`
- `contact`
- `unknown`

## Visual and Layout Measures

### `data_table_count`

Count a table only if it is a true structured table with rows and columns.

Include:

- Financial tables.
- Pricing tables with clear row/column structure.
- Feature tables with repeated cells and clear headings.
- Structured market or customer data tables.

Exclude:

- Pricing cards with one tier per card.
- Persona cards.
- Bullet lists arranged in columns.
- Icon grids.
- Text boxes without clear cells.
- A 2x2 positioning map.

Minimum rule: at least two rows and two columns with repeated cell structure or headings.

### `comparison_matrix_count`

Count comparison or positioning matrices separately from data tables.

Include:

- 2x2 positioning maps.
- Competitor feature matrices.
- Competitive landscape grids.
- Quadrant maps with axes.

Exclude:

- Ordinary data tables with no comparison/positioning purpose.
- Lists of competitors without a matrix layout.

### `chart_graph_count`

Count quantitative charts.

Include:

- Bar, line, pie, area, scatter, funnel, waterfall, and similar charts.
- Traction, market, revenue, or forecast visualizations.

Exclude:

- Large standalone numbers.
- Decorative arrows.
- Diagrams with no quantitative scale.
- Tables.

### `screenshot_count`

Count product or interface screenshots.

Include:

- App, web, dashboard, prototype, product UI, or mockup screenshots.
- Device-frame screenshots when the visible content is a product/UI.

Exclude:

- Photos of people using a device.
- Logos or social media icons without a UI screen.

### `photo_count`

Count substantive photographic images.

Include:

- Team member headshots.
- Customer/product/location photos.
- Photos used to evidence product, team, market, or customer context.

Exclude:

- Purely decorative stock backgrounds. Put those in `decorative_photo_count`.
- UI screenshots.

### `decorative_photo_count`

Count photographic images used mainly as background or decoration.

Include:

- Full-slide stock photo backgrounds.
- Blurred ambience photos.
- Decorative photos with no evidence role.

### `diagram_flow_count`

Count diagrams that explain process, system, journey, or relationship.

Include:

- Process flows.
- Customer journeys.
- Architecture or system maps.
- Relationship diagrams.
- Funnel-like process diagrams without quantitative values.

Exclude:

- Quantitative funnel charts with values; count those as `chart_graph_count`.
- Simple bullet arrows used only for decoration.

### `infographic_count`

Count a composed visual explanation where text, icons, numbers, and layout work together as one explanatory visual.

Include:

- TAM/SAM/SOM circle diagrams.
- Visual business model canvases.
- Multi-part explanatory graphics.
- Market maps with integrated text and icons.

Exclude:

- Single icons.
- Normal slide layouts.
- A simple chart, table, screenshot, or photo already counted elsewhere.

### `text_box_card_count`

Count intentional bounded content cards or boxes.

Include:

- Persona cards.
- Pricing tier cards.
- Feature cards.
- Quote/testimonial boxes.
- Problem or benefit cards.

Exclude:

- Normal paragraph text areas.
- Slide titles.
- Table cells.

### `logo_usage`

Categorical, not exact count:

- `none`
- `startup_logo_only`
- `competitor_or_partner_logos`
- `many_logos`
- `unclear`

### `icon_density`

Categorical, not exact count:

- `none`
- `low`
- `medium`
- `high`
- `unclear`

## Density Measures

### `text_density`

- `low`: title or few phrases only.
- `medium`: several bullets or short paragraphs.
- `high`: dense paragraphs, many bullets, or small text.

### `visual_density`

- `low`: mostly text or empty space.
- `medium`: one major visual or several small visuals.
- `high`: many visuals or a visually complex layout.

## OCR and Text Summary Measures

### `readable_text_quality`

- `none`: no readable text.
- `low`: only titles, fragments, or large text are readable.
- `medium`: most major text is readable, but some small text, tables, or labels are uncertain.
- `high`: most visible text appears readable.

### `word_count_estimate`

Approximate visible word count on a page. Count headings, labels, bullet text, and readable table text. This is an estimate for comparing A5 to A8, not a legal transcript.

### `visible_text_excerpt`

Important visible text snippets from the page, capped at roughly 400 characters. This is for manual verification, not a full transcription.

### `page_text_summary`

One or two sentences summarizing what the page says. This should describe the pitch content rather than the page design.

### `key_claims`

Short claims, numbers, or assertions visible on the page. Examples include market-size claims, pricing claims, traction claims, product claims, and customer pain statements.

### `deck_text_summary`

Four to six sentences summarizing the pitch content across the whole deck.

### `section_summaries`

Short summaries for core pitch sections: problem, solution, customer, market, business model, traction, competition, team, and financials/ask.

## Ambiguity Handling

When uncertain:

- Count conservatively.
- Put the reason in `ambiguity_note`.
- Use confidence `medium` or `low`.
