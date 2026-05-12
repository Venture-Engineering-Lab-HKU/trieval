# Pitch Input Redesign — Implementation Plan

## Summary

Replace the current binary PDF/Video toggle with a **Material Shelf** — a unified input section
where entrepreneurs can add any number of PDFs, videos, or links in one place. Items stack as
cards above the input controls. A badge on the section header shows the running count.

---

## UI Structure

### Section: "Pitch input" (replaces "Pitch format" + "Pitch PDF"/"Video pitch")

```
Pitch input  [3]          ← section label + count badge (hidden when 0)

┌─────────────────────────────────────────────────────────────────┐
│  📄 deck-v2.pdf                              PDF    [✕]         │
│  🔗 youtube.com/watch?v=abc123               YouTube [✕]        │
│  📄 example-pitch-deck.pdf                  PDF    [✕]         │
├─────────────────────────────────────────────────────────────────┤
│  [ Upload ]  [ Links ]  [ Example ]   ← tab bar                 │
│                                                                  │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │  (tab content — see below)                                 │ │
│  └────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## Tab Definitions

### Tab 1 — Upload

- Default state: a dashed drop-zone with icon + "Click to choose or drag files here"
- Accepted types: `.pdf`, `.mp4`, `.mov`, `.webm`
- **Single-file mode (default):** clicking the drop-zone opens the OS file picker
  - After a file is selected it is immediately added to the shelf and the tab resets
- **Multi-file mode:** a small checkbox/toggle labeled "Select multiple" sits below the drop-zone
  - When enabled, the file picker opens with `multiple` attribute
  - All selected files are added to the shelf at once
  - Counter on the toggle shows how many files are queued (e.g. "3 files selected")
- File type is auto-detected from extension/MIME:
  - `.pdf` → PDF card
  - `.mp4 / .mov / .webm` → Video card (triggers client-side audio extraction via ffmpeg.wasm)
- Audio extraction progress for video files is shown inline on the shelf card, not blocking the rest of the form

### Tab 2 — Links

- An input field: `placeholder="YouTube, Loom, or direct video URL"`
- As the user types, a provider badge appears below the input:
  - YouTube → red badge "YouTube"
  - Loom → purple badge "Loom"
  - Other http URL → blue badge "Direct URL"
- "Add link" button (or press Enter) adds the URL to the shelf
- The input clears after adding, ready for the next link
- Multiple links can be added one by one — no limit

### Tab 3 — Example

- Shows 1–2 pre-built example decks as selectable cards:
  - "Airbnb pitch deck (2009)" — classic PDF
  - "Sample video pitch" — YouTube link
- Clicking a card adds it to the shelf immediately with a visible "Example" badge
- Tab resets after selection

---

## Shelf Item Cards

Each item added appears as a compact row card above the tabs:

```
[icon] [name / url]        [type badge]  [status?]  [✕ remove]
```

- **Icon**: 📄 for PDF, 🎥 for video file, 🔗 for URL
- **Name**: filename for uploads, shortened URL for links, "Example deck" for examples
- **Sub-line**: file size for uploads (e.g. "3.2 MB"), full URL for links
- **Type badge**: pill — "PDF", "Video", "YouTube", "Loom", "Example"
- **Status indicator** (video files only): shown while audio is being extracted
  - "Extracting audio… 42%" with a small progress bar
  - Disappears once done; does not block submission
- **Remove button**: ✕ on the right — removes that item from the shelf

Cards animate in with a subtle slide-down when added.

---

## Count Badge

- Sits inline next to the "Pitch input" section label
- Hidden (opacity 0) when shelf is empty
- Shows the number of items on the shelf: e.g. `[3]`
- Style: small green pill (#9fe870 background, #163300 text)

---

## Validation (on submit)

- If shelf is empty → toast error: "Add at least one pitch file or link"
- If any video file is still extracting audio → submit button shows "Extracting…" and is disabled until done
- PDF files: validated to be actual PDFs (MIME type or extension check)
- URL links: basic URL format validation; provider detection is informational only

---

## Submission API Logic

Multiple items map to one submission as follows:

| Shelf item | API call |
|---|---|
| PDF file | Upload to Supabase Storage → call `/api/entrepreneur/submissions` (existing) |
| Video file | Upload video + audio to Supabase Storage → call `/api/entrepreneur/submissions/video` with `source: 'file'` |
| YouTube / Loom URL | Call `/api/entrepreneur/submissions/video` with `source: 'url'` |
| Example (PDF) | Call `/api/entrepreneur/submissions` with the example's pre-known `file_url` |
| Example (video URL) | Call `/api/entrepreneur/submissions/video` with `source: 'url'` |

All items in the shelf are submitted sequentially in the `handleSubmit` function.
Each creates a separate `deck` row with `branch_order` incremented.
All decks share the same `team_id` (submission).

After all decks are created:
- Video decks: kick off `/api/decks/{id}/analyze-video` in background for each
- Navigate to setup phase (judge selection) with all `deck_id`s available

---

## Component Plan

### New component: `PitchInputShelf`

Location: `src/components/pitch-input-shelf.tsx`

```typescript
export type ShelfItem =
  | { kind: 'pdf-file';   id: string; file: File }
  | { kind: 'video-file'; id: string; file: File; audioBlob: Blob | null }
  | { kind: 'url';        id: string; url: string; provider: 'youtube' | 'loom' | 'direct' }
  | { kind: 'example';    id: string; name: string; fileUrl: string; contentType: 'pdf' | 'video' }

type PitchInputShelfProps = {
  items: ShelfItem[]
  onChange: (items: ShelfItem[]) => void
  onExtractingChange?: (extracting: boolean) => void
}

export function PitchInputShelf({ items, onChange, onExtractingChange }: PitchInputShelfProps)
```

Internal state:
- `activeTab: 'upload' | 'links' | 'example'`
- `multiSelect: boolean` — toggled by checkbox in Upload tab
- `urlInput: string` — controlled input in Links tab
- `extractionStates: Record<string, ExtractionState>` — tracks per-item audio extraction

### Changes to `new-request/page.tsx`

- Replace `contentType`, `file`, `videoSource`, `videoExtracting` state with:
  ```typescript
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([])
  const [shelfExtracting, setShelfExtracting] = useState(false)
  ```
- Replace the pitch input section JSX with `<PitchInputShelf items={shelfItems} onChange={setShelfItems} onExtractingChange={setShelfExtracting} />`
- Update `handleSubmit` to iterate over `shelfItems` and call the right API for each

---

## Visual / Style Notes

- Section border-radius: 22px (matching existing surface cards)
- Tab bar sits at the bottom of the shelf box, not the top — so added items appear above the controls
- Tab buttons: compact, ~38px height, font-weight 900, same pill style as VideoSourceSelector tabs
- Active tab: `bg-[#9fe870] border-[#163300] text-[#163300]`
- Inactive tab: `bg-white border-[rgba(14,15,12,0.13)] text-[#454745]`
- Shelf empty state: no empty-state message — just the three tabs directly (clean, no noise)
- Shelf items: `bg-[#f4f7f0]` background, `border-[rgba(14,15,12,0.08)]`, 16px radius

---

## Files to Create / Modify

| File | Action |
|---|---|
| `src/components/pitch-input-shelf.tsx` | Create — new component |
| `src/app/entrepreneur/new-request/page.tsx` | Modify — replace pitch section + update handleSubmit |
| `src/components/submission-wizard.tsx` | No change needed (VideoSourceSelector still used by admin upload page) |

---

## Out of Scope (this PR)

- Drag-and-drop reordering of shelf items
- Per-item evaluation mode override
- Progress tracking per-deck during multi-deck submission upload
- Admin upload page (`/admin/upload-video`) — keep as-is for now
