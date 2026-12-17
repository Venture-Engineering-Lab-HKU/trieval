# Trieval Web

An AI and human evaluation workspace for startup submissions, pitch decks, video pitches, rubrics, review panels, and decision-ready results.

The current saved action-plan, automatic competitor-research and application
workflow is documented in [submission growth workspaces](docs/architecture/submission-growth-workspaces.md).
Discovery now runs from saved deck evidence without a questionnaire and persists
competitors plus program matches. Existing migration 53 (after 52) is sufficient; discovery
also requires the approved `TAVILY_API_KEY` and `GROQ_API_KEY` server bindings.
Existing pitches can use saved text or their original PDF/image without another
evaluation. Scanned PDFs/images also use the existing `OPENAI_API_KEY` binding.
Missing setup is shown explicitly. Implementation does not imply live rollout.

## Features

- **Upload Pitch Decks**: Submit PDF pitch decks for evaluation
- **Automated Judge Assignment**: Assign 5 simulated VC judges with unique personalities and biases
- **AI-Powered Evaluations**: Generate feedback using OpenAI (with DeepSeek fallback)
- **Results Dashboard**: View scores, pass/fail rates, and detailed feedback
- **Conflict Prevention**: Ensures no judge evaluates both "before" and "after" versions of the same team
- **Export Functionality**: Download evaluation results as CSV

## Tech Stack

- **Frontend**: Next.js 15 + TypeScript + Tailwind CSS
- **UI Components**: shadcn/ui
- **Database**: Supabase PostgreSQL
- **Storage**: Supabase Storage (for PDFs)
- **LLM APIs**: OpenAI GPT-4 (primary), DeepSeek (fallback)
- **PDF Processing**: Modal + DeepSeek-OCR primary, pdf-parse fallback

## Setup Instructions

### 1. Clone and Install

```bash
cd trieval/apps/web
pnpm install
```

### 2. Environment Setup

Copy `.env.example` to `.env.local` and add only the credentials required by
your deployment:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url_here
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here

# LLM APIs
OPENAI_API_KEY=your_openai_api_key_here
DEEPSEEK_API_KEY=your_deepseek_api_key_here

# OCR
MODAL_OCR_ENDPOINT=https://your-workspace--vcdeck-deepseek-ocr-web.modal.run
MODAL_OCR_SECRET=shared_secret_for_modal_endpoint
OCR_PROVIDER=modal-deepseek-ocr
OCR_MAX_PAGES=40
```

### Modal OCR Service

The OCR service lives in the monorepo at `services/ocr` and must use `uv` for Python
environment management.

```bash
cd ../../services/ocr
uv venv
uv sync
modal volume create deepseek-ocr-models
OCR_CALLBACK_SECRET="$(openssl rand -hex 32)"
uv run modal secret create --force vcdeck-ocr OCR_CALLBACK_SECRET="$OCR_CALLBACK_SECRET"
printf 'Use this in .env.local as MODAL_OCR_SECRET=%s\n' "$OCR_CALLBACK_SECRET"
uv run modal run --detach modal_app.py::download_model
uv run modal deploy modal_app.py
```

The deployed Modal application and secret currently retain their legacy
`vcdeck-*` identifiers for compatibility. Rename those operational resources
only during a coordinated deployment cutover.

Do not install Python dependencies globally for the OCR service.

DeepSeek-OCR runs inside Modal. Hugging Face is not used as an OCR inference
provider. The only fallback is native text extraction from text-based PDFs.
The model-weight download step uses the public DeepSeek-OCR model repository and
caches those weights in the Modal Volume.
Use the `*.modal.run` web endpoint from `modal deploy`, not the `modal.com/apps/...`
dashboard URL. The app appends `/parse-pdf` automatically.

### 3. Database Setup

1. Create a new Supabase project
2. Run the migration files from `../../infra/supabase/migrations` in order:
   ```sql
   -- Run these in your Supabase SQL editor
   -- 01_create_teams.sql
   -- 02_create_decks.sql
   -- 03_create_judges.sql
   -- 04_create_assignments.sql
   -- 05_create_evaluations.sql
   -- 06_seed_judges.sql
   ```

3. Create a **private** storage bucket named `pitch-decks`, then apply the
   numbered migrations in `infra/supabase/migrations` (52 adds its Storage
   policies, 55 keeps it private). Readers use short-lived signed links.

### 4. Run Development Server

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to access the application.

Google Drive files and folders must use **Anyone with the link** access. Public
folder browsing does not require Google sign-in, API credentials, or additional
environment variables.

## Usage Flow

1. **Upload Deck**: Go to `/upload` and submit a PDF pitch deck
2. **Assign Judges**: Automatically assigns 5 judges (avoiding conflicts)
3. **Generate Evaluations**: Click to start AI evaluation process
4. **View Results**: See scores, feedback, and export data

## Project Structure

```
src/
├── app/
│   ├── upload/                 # Upload page
│   ├── decks/[id]/
│   │   ├── assign/            # Judge assignment
│   │   └── results/           # Results dashboard
│   ├── submissions/           # All submissions list
│   └── api/                   # API routes
├── components/
│   ├── ui/                    # shadcn/ui components
│   └── navigation.tsx         # Main navigation
├── lib/
│   ├── supabase.ts           # Database client
│   ├── openai.ts             # OpenAI integration
│   ├── deepseek.ts           # DeepSeek fallback
│   ├── evaluation-generator.ts # Core evaluation logic
│   └── types.ts              # TypeScript types
└── data/
    └── judges.json           # Judge profiles
```

## Database Schema

- **teams**: Team information
- **decks**: Pitch deck records with file URLs
- **judges**: 30 pre-seeded simulated VC judges
- **assignments**: Judge-to-deck assignments
- **evaluations**: Evaluation results and feedback

## Judge Profiles

30 simulated judges with varying:
- Strictness levels (1-5)
- Risk tolerance (1-5)
- Industry focus areas
- Experience levels

## API Endpoints

- `POST /api/decks` - Upload deck
- `GET /api/decks` - List all decks
- `POST /api/assignments/auto` - Auto-assign judges
- `POST /api/evaluations/generate` - Generate evaluations

## Development Notes

- PDF text extraction is simplified in this MVP
- LLM prompts are basic but functional
- Error handling focuses on core functionality
- No authentication system (MVP scope)

## Future Enhancements

- PDF text extraction with OCR
- More sophisticated judge personalities
- Batch evaluation processing
- Statistical analysis tools
- User authentication
- Advanced filtering and search

## Cost Estimates

- Supabase: Free tier sufficient for testing
- OpenAI API: ~$200-500 for 250 evaluations
- DeepSeek: Lower cost fallback option
