# VC Deck Evaluator - MVP

A web application that simulates venture capital pitch deck evaluations using AI-powered judges. Built for research purposes to study pitch deck effectiveness.

## Features

- **Upload Pitch Decks**: Submit PDF pitch decks for evaluation
- **Automated Judge Assignment**: Assign 5 simulated VC judges with unique personalities and biases
- **AI-Powered Evaluations**: Generate feedback using OpenAI (with DeepSeek fallback)
- **Results Dashboard**: View scores, pass/fail rates, and detailed feedback
- **Conflict Prevention**: Ensures no judge evaluates both "before" and "after" versions of the same team
- **Export Functionality**: Download evaluation results as CSV

## Tech Stack

- **Frontend**: Next.js 14 + TypeScript + Tailwind CSS
- **UI Components**: shadcn/ui
- **Database**: Supabase PostgreSQL
- **Storage**: Supabase Storage (for PDFs)
- **LLM APIs**: OpenAI GPT-4 (primary), DeepSeek (fallback)
- **PDF Processing**: pdf-parse

## Setup Instructions

### 1. Clone and Install

```bash
cd vcdeck
pnpm install
```

### 2. Environment Setup

Copy `.env.local` and add your API keys:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url_here
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here

# LLM APIs
OPENAI_API_KEY=your_openai_api_key_here
DEEPSEEK_API_KEY=your_deepseek_api_key_here
```

### 3. Database Setup

1. Create a new Supabase project
2. Run the migration files in order:
   ```sql
   -- Run these in your Supabase SQL editor
   -- 01_create_teams.sql
   -- 02_create_decks.sql
   -- 03_create_judges.sql
   -- 04_create_assignments.sql
   -- 05_create_evaluations.sql
   -- 06_seed_judges.sql
   ```

3. Create a storage bucket named `pitch-decks` with public access

### 4. Run Development Server

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to access the application.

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
