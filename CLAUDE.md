# AI Quiz Generator — project rules

## What this is
A small full-stack app: paste a web link (or text) → the API extracts the article text → Gemini writes
multiple-choice, True/False and multi-select questions → the user reviews and edits them → publishes a quiz with a shareable link →
anyone can take it and see a score. Runs on my Mac only (no hosting). Portfolio project in a public GitHub repo.

## Stack (do not swap any of these)
- api/: Node.js 24+, Express 5, JavaScript ES modules ("type": "module"), no TypeScript
- web/: React 19 + Vite, JavaScript, React Router 8 in declarative mode
  (import { BrowserRouter, Routes, Route, Link, useParams, useNavigate } from "react-router"),
  plain CSS only (no Tailwind, no UI library)
- AI: @google/genai (Gemini API, free tier). The model ID comes from env GEMINI_MODEL — never hard-code it
- Database: Cloud Firestore through firebase-admin, server side only (no Firebase SDK in web/)
- Scraping: built-in fetch + jsdom + @mozilla/readability
- Validation: zod. Tests: vitest + supertest (api only)
- Delivery: Docker, docker compose, Kubernetes (kind) + Argo CD, GitHub Actions → ghcr.io

## Folder layout
- CLAUDE.md, README.md, .gitignore, docker-compose.yml
- api/: package.json, .env (never committed), .env.example, Dockerfile, .dockerignore
  - src/app.js builds and exports the Express app (no listen)
  - src/server.js imports the app and listens on PORT (default 4000)
  - src/routes/, src/services/ (scrape.js, gemini.js, store.js), src/schemas.js, test/
- web/: Vite React app, Dockerfile, nginx.conf, .dockerignore
- k8s/: api.yaml, web.yaml (Deployments + Services in namespace "quiz")
- argocd/application.yaml
- .github/workflows/ci.yml
- secrets/firebase-sa.json (never committed)

## Ports and names (keep exactly)
- API: port 4000; every API route starts with /api
- Web dev server (Vite): port 5173 with server.proxy { "/api": "http://localhost:4000" }
- Web container: nginx on port 80 serves the built app and proxies /api/ to http://api:4000
- docker compose: services "api" and "web"; web published on host port 3000
- Kubernetes: namespace "quiz"; Services "api" (port 4000) and "web" (port 80);
  images ghcr.io/<owner>/quiz-api and ghcr.io/<owner>/quiz-web (owner in lowercase)

## API contract
- GET  /api/health → { ok: true }
- POST /api/generate, body { url?, text?, count? (5–15, default 10),
  types? (1–3 different ones of "mcq", "truefalse", "multi"; default ["mcq"]) } → { title, sourceUrl, questions } (not saved)
- POST /api/quizzes, body { title, sourceUrl?, questions } → { id }
- GET  /api/quizzes → latest 20 as [{ id, title, questionCount, createdAt }]
- GET  /api/quizzes/:id → the quiz WITHOUT answerIndex, answerIndexes and explanation (every question has its type)
- POST /api/quizzes/:id/submit, body { answers } with one entry per question: a number for mcq and
  truefalse, an array of different numbers for multi → { score, total, results: [{ correct, explanation, and
  answerIndex (mcq, truefalse) or answerIndexes (multi) }] }. A multi answer is correct only if the set matches exactly
- Question: { type, question: string, options, explanation: string } plus the answer, depending on type:
  - "mcq": exactly 4 options, answerIndex 0–3. A question with no type is "mcq" (quizzes saved before types existed)
  - "truefalse": options exactly ["True", "False"], answerIndex 0 or 1
  - "multi": exactly 4 options, answerIndexes: 2 or 3 different numbers from 0–3
- createdAt is returned as an ISO date string
- Errors are JSON { error: "message" }: 400 bad input, 404 not found, 422 not enough text on the page,
  429 Gemini rate limit, 502 Gemini output unusable

## Rules that prevent known errors
- Express 5: async route handlers may throw (Express 5 forwards the error). One error-handling middleware
  at the end returns JSON. Never register a "*" route; a catch-all must be written "/{*splat}"
- Gemini (@google/genai v3): new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  ai.models.generateContent({ model, contents, config: { responseMimeType: "application/json", responseJsonSchema } });
  read response.text. Write the JSON schema by hand as a plain object using only: type, properties, required,
  items, enum, minItems, maxItems, description (no "$schema", no schema-converter packages).
  Always JSON.parse + validate with zod; if that fails, retry once, then return 502.
  If the installed SDK's types differ from this, follow node_modules/@google/genai, not memory
- Send at most 20,000 characters of article text to Gemini
- Scraping: http/https URLs only, 10-second timeout, 2 MB max, a normal browser User-Agent.
  If the extracted text is under 300 characters, return 422 and suggest pasting the text instead
- Firestore: initialise lazily on first use so tests and CI run with no credentials.
  initializeApp({ credential: applicationDefault() }) from "firebase-admin/app",
  getFirestore() from "firebase-admin/firestore". Collection "quizzes", createdAt = server timestamp
- Env vars in api/.env: GEMINI_API_KEY, GEMINI_MODEL, GOOGLE_APPLICATION_CREDENTIALS=../secrets/firebase-sa.json, PORT=4000.
  Load them with node's --env-file-if-exists=.env (no dotenv package)
- api "test" script is "vitest run". Tests mock Gemini, scraping and Firestore: no network, no keys
- Docker: api image from node:24-alpine (npm ci --omit=dev, runs as user node); web image = node:24-alpine
  build stage → nginx:alpine. Images run on an Apple Silicon Mac, built by CI on an arm64 runner
- Kubernetes files keep exactly one "image:" line per file; CI rewrites the tag on that line
- Never edit .github/workflows/ci.yml or argocd/application.yaml unless I ask: they were checked by hand

## Secrets — never commit or print
.env files (except .env.example), secrets/, any *.json key file. Keep .gitignore covering them.
Never print a key's value in the terminal, a log, or code. .env.example holds blank placeholders only.

## How to work with me
- I'm learning. After each step, explain in 5–8 plain sentences what you built and why
- Do only the step I ask for; don't start the next one
- Run the checks yourself (npm test, npm run build, start the server and curl it) and fix errors before
  saying you're done. Stop any server you started
- Use the package versions npm installs today; if an API looks different from what you expect,
  read the installed README or type definitions instead of guessing
- Git: commit after each working step with a clear message. Before every git push run
  git pull --rebase origin main (CI adds commits to main)
