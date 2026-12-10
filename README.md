# FINDORA AI — Intelligent Campus Lost & Found Platform

FINDORA AI is a production-oriented, multi-agent AI Lost & Found web application built to centralize lost and found reporting, computer-vision item analysis, weighted similarity matching, confidential ownership verification, and staff-supervised recovery coordination.

## Technology Stack & Environment Adaptation

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, React Router, Lucide Icons, Recharts
- **Backend:** Node.js (v22) + TypeScript + Express + Zod validation + Multer + Jimp
  - *Note on runtime choice:* Because Python/FastAPI and local PostgreSQL/Docker were not installed on this host environment, the backend was built on **Node.js 22 + Express + Zod** with **Node's built-in `node:sqlite`** relational engine for zero-config local persistence. A complete production **PostgreSQL / Supabase SQL schema with Row-Level Security (RLS)** is included at [`database/supabase_schema.sql`](database/supabase_schema.sql).
- **AI Vision & Multi-Agent Architecture:**
  - Configurable provider integration via `.env` (`AI_PROVIDER=auto|gemini|openai|local-vision`, `GEMINI_API_KEY`, `OPENAI_API_KEY`).
  - When no cloud Vision API key is set, the system runs in a clearly labelled **`local-vision-fallback`** mode using real pixel decoding (`Jimp`) to extract dominant RGB/named colors, shape/aspect ratio, texture patterns, and a 48-dimensional spatial visual embedding vector for genuine cosine similarity comparisons.

## Multi-Agent Pipeline (6 Coordinated Agents)

1. **Report Analysis Agent** (`backend/src/agents/reportAnalysisAgent.ts`) — Normalizes titles, extracts colors/brands/materials/campus zones, flags missing information.
2. **Image Intelligence Agent** (`backend/src/agents/imageIntelligenceAgent.ts`) — Extracts visual metadata & 48-D embeddings via Gemini/OpenAI Vision or Local Vision Fallback.
3. **Matchmaking Agent** (`backend/src/agents/matchmakingAgent.ts`) — Scores candidate pairs using configurable weights (default: Image 35%, Description 25%, Category 15%, Location 10%, Time 10%, Characteristics 5%), prevents duplicates, and assigns High/Medium/Low confidence tiers.
4. **Ownership Verification Agent** (`backend/src/agents/ownershipVerificationAgent.ts`) — Generates confidential verification questions from AES-256-GCM encrypted private clues, scores answers, and escalates high-value or uncertain claims for Staff/Admin review.
5. **Notification Agent** (`backend/src/agents/notificationAgent.ts`) — Sends deduplicated in-app alerts (`dedupe_key`) across match, verification, review, and collection stages.
6. **Recovery Coordination Agent** (`backend/src/agents/recoveryCoordinationAgent.ts`) — Manages deterministic recovery states, campus collection desk scheduling, 6-digit handover codes, and dual confirmations.

## Database Schema (All 15 Core Tables)

Implemented in both [`backend/src/db/database.ts`](backend/src/db/database.ts) and [`database/supabase_schema.sql`](database/supabase_schema.sql):
`users`, `user_profiles`, `item_categories`, `lost_items`, `found_items`, `item_images`, `image_analysis`, `potential_matches`, `verification_questions`, `claims`, `verification_attempts`, `notifications`, `recovery_records`, `agent_tasks`, `activity_logs` (+ `system_settings`).

## Setup & Startup Commands

1. Copy environment variables (optional if using built-in defaults):
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
3. Run Backend (auto-initializes SQLite schema and realistic campus seed data on port `4000`):
   ```bash
   npm run dev:backend
   ```
4. Run Frontend (Vite dev server on port `5173`, proxying `/api` to `http://localhost:4000`):
   ```bash
   npm run dev:frontend
   ```
5. Run Automated End-to-End Tests:
   ```bash
   npm test
   ```

## Demo Campus Accounts (Password: `Password123!`)

- **Student:** `student@university.edu`
- **Finder:** `maya@university.edu`
- **Security / Lost & Found Staff:** `staff@university.edu`
- **Administrator:** `admin@university.edu`
