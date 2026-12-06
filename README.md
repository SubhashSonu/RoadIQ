# RoadIQ — Road Project Document Assistant

RoadIQ is a fresh full-stack implementation of Assignment 3. It uses a React/Vite
frontend and a single Node.js/Express backend. The backend manages authentication,
package permissions, PDF upload and replacement, background extraction/OCR, hybrid
retrieval, AI chat streaming, citations, feedback, and evaluation. There is no Python
backend.

> Demonstration software for fictional project documents. Verify cited contract,
> technical, safety, payment, and site information before relying on it for a real
> project decision.

## Technology

- **Frontend:** React 18, Vite, Lucide icons, responsive custom CSS.
- **Backend:** Node.js 20 and Express.
- **Database:** SQLite using `better-sqlite3`.
- **Authentication:** bcrypt password hashing, JWT sessions, backend role checks.
- **AI provider:** Ollama (free local inference) or OpenAI (paid API usage).
- **Default chat model:** `qwen3:4b` through Ollama.
- **Default embedding model:** `nomic-embed-text` through Ollama.
- **Retrieval:** Package-filtered vector similarity, keyword overlap, and exact-clause
  scoring.
- **PDF extraction:** PDF.js page-by-page extraction; Tesseract.js OCR for scanned
  pages with little or no selectable text.
- **Storage:** Private local upload directory and SQLite metadata/index.
- **Containers:** Docker Compose.

## 1. Requirements

Choose one of these ways to run the project:

### Option A — Ollama (recommended for a no-API-bill demo)

- Windows, macOS, or Linux with Ollama installed.
- Docker Desktop with Compose, or Node.js 20+ and npm.
- Download the required models once:

```bash
ollama pull qwen3:4b
ollama pull nomic-embed-text
```

Start the Ollama server and verify it is reachable:

```bash
ollama serve
curl http://localhost:11434/api/tags
```

Ollama runs locally and does not require an OpenAI API key. It still uses your
computer's memory and processing power.

### Option B — OpenAI API

- An OpenAI API key with API billing enabled.
- ChatGPT subscriptions do not include API usage credits.

Create a key at <https://platform.openai.com/api-keys>.

## 2. Configure the AI provider

From the repository root, create the backend environment file:

```powershell
Copy-Item backend/.env.example backend/.env
```

### Use Ollama (default)

For **Docker Compose on Windows**, keep these values in `backend/.env`:

```env
AI_PROVIDER=ollama
AI_BASE_URL=http://host.docker.internal:11434/v1
AI_API_KEY=ollama
AI_CHAT_MODEL=qwen3:4b
AI_EMBEDDING_MODEL=nomic-embed-text
```

For **local Node.js development outside Docker**, change only the URL:

```env
AI_BASE_URL=http://localhost:11434/v1
```

The API key value `ollama` is a placeholder required by the OpenAI-compatible
client; Ollama does not authenticate it by default.

### Use OpenAI instead

Change the AI settings in `backend/.env` to:

```env
AI_PROVIDER=openai
AI_BASE_URL=https://api.openai.com/v1
AI_API_KEY=sk-your-openai-api-key
AI_CHAT_MODEL=gpt-4o-mini
AI_EMBEDDING_MODEL=text-embedding-3-small
```

The backend uses the OpenAI SDK with a configurable base URL. Both supported
providers expose compatible chat-completion and embeddings endpoints. The older
`OPENAI_API_KEY`, `OPENAI_MODEL`, and `OPENAI_EMBEDDING_MODEL` variables are still
accepted as fallback settings.

### Common settings

Keep these settings in `backend/.env` too:

```env
PORT=4000
NODE_ENV=development
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_ORIGIN=http://localhost:5173
DATABASE_PATH=./data/roadiq.sqlite
UPLOAD_DIR=./data/uploads
MAX_FILE_SIZE_MB=50
SEED_ADMIN_EMAIL=admin@roadiq.local
SEED_ADMIN_PASSWORD=ChangeMe123!
```

Never commit `backend/.env` or expose the AI key in the React frontend. Set a unique
JWT secret of at least 32 characters before sharing or deploying the application.
The sample placeholder is rejected. If `JWT_SECRET` is omitted in development, the
backend generates a random secret for that process, so sessions expire after a
restart. Production startup fails when the secret is missing or too short.

## Code formatting

The repository includes a Prettier configuration. To format all JavaScript, JSX,
JSON, CSS, Markdown, and Compose files consistently, run this from the project root:

```bash
npm install
npm run format
```

Use `npm run format:check` to check formatting without changing files.

## 3. Run locally without Docker

Make sure Ollama is running in another terminal. For local development, set
`AI_BASE_URL=http://localhost:11434/v1` in `backend/.env`.

Terminal 1 — backend:

```bash
cd backend
npm install
npm run dev
```

Terminal 2 — frontend:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. API health: <http://localhost:4000/api/health>.
The health endpoint reports the configured AI provider and chat model.

## 4. Run with Docker

1. Start Docker Desktop.
2. Make sure Ollama is running on the host machine.
3. Ensure `backend/.env` uses `http://host.docker.internal:11434/v1` for Ollama.
4. From the repository root, run:

```bash
docker compose up --build
```

Open <http://localhost:3000>. API health: <http://localhost:4000/api/health>.
The Compose file maps `host.docker.internal` to the host gateway so the backend
container can reach Ollama running on Windows or Docker Desktop's host.

Stop the services with `docker compose down`. Uploaded PDFs and the database persist
in the `roadiq_data` volume. `docker compose down -v` deletes that volume and all demo
data; use it only when you intentionally want a clean reset.

## 5. First login and roles

On first backend start, the default administrator is seeded:

- **Email:** `admin@roadiq.local`
- **Password:** `ChangeMe123!`

Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` before the first start. Change the
demo password before sharing or deploying the application. Admin creates accounts
from **User Management** and assigns packages.

| Role        | Permissions                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------- |
| Admin       | Create/disable users, upload/replace/delete PDFs, view all packages, review feedback and operational metrics. |
| Engineer    | Ask questions and view citations/PDFs only for assigned packages and `all` documents.                         |
| Head Office | Read and search all packages. Document management remains admin-only.                                         |

## 6. Document workflow

Admin uploads a PDF and supplies its title, type, issue date, effective date, package
(`all`, `package-1`, or `package-2`), and (for circulars) the amended document and
clause. The API returns immediately; indexing runs in a background task and updates
`queued`, `processing`, `ready`, or `failed` with a reason.

PDF.js extracts text page by page. A complete page is kept as one chunk so table
headers and rows stay together. When a page has very little extractable text,
Tesseract OCR is attempted. Each page chunk receives an embedding from the selected
AI provider.

Replacing a PDF immediately deletes the document's old indexed passages before
processing the replacement. The document keeps its ID and increments its version. If
replacement indexing fails, the old version remains unavailable for retrieval and
the document is marked failed for admin review.

## 7. Retrieval, amendments, and citations

The chat API resolves the user's visible document set from role and package
assignments before loading passages for ranking or prompting. It combines embedding
similarity, keyword overlap, and an exact clause-number boost. Matching circulars
are paired with retrieved clauses using their amendment metadata. The prompt requires
answers to cite source labels such as `[S1]`; the API maps only valid labels from the
retrieved passages into citation cards with document ID and page.

The current amendment matcher is a starter implementation. Validate clause identity,
effective dates, same-rank conflicts, and citation-level claim coverage against the
actual Rodic document corpus before treating results as authoritative.

## 8. API overview

- `POST /api/auth/login` — login and receive a JWT.
- `GET /api/auth/me` — get the current user.
- `POST /api/auth/users` — admin creates an account and assigns packages.
- `GET /api/auth/users` — admin lists users.
- `GET /api/documents` — list documents visible to the current user.
- `POST /api/documents` — admin PDF upload.
- `POST /api/documents/:id/replace` — admin replacement; old passages are purged.
- `GET /api/documents/:id/file` — protected PDF stream.
- `GET /api/documents/:id/pages/:page` — protected extracted page text.
- `POST /api/chat` — streamed answer with grounded citations.
- `POST /api/chat/feedback` — thumbs-up/down feedback.
- `GET /api/chat/feedback` — admin feedback list.

## 9. Evaluation

`evaluation/questions.json` contains a 25-question starter template.
`evaluation/run-eval.mjs` runs retrieval and answer evaluation against a running API.
It measures whether the expected document/page appears in the top five, whether the
answer cites the expected document/page, and whether the no-answer case is refused.
Replace placeholder document names and page numbers with exact ground-truth values
from the supplied project PDFs before reporting results.

The evaluation script requires a bearer token in `ROADIQ_TOKEN`, a running backend,
and a configured AI provider. It makes retrieval and model-answer requests, so using
OpenAI incurs API usage; Ollama runs locally without API charges.

## 10. Tests and known limitations

Run backend tests:

```bash
cd backend
npm test
```

The starter tests cover page chunking, package visibility, and latest-amendment
selection. The supplied repository is an assignment starter, not a certified contract
decision system. Pixel-level PDF text highlighting, detailed audit logs, password
reset, MFA, malware scanning, production backups, and full claim-level citation
validation should be added before production use.

The 25-question evaluation template contains placeholder expected document/page
values. Do not present evaluation metrics until it has been populated and run against
the actual project PDFs.
