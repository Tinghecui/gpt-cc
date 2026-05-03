# reclaude-clone

Wrap [`gpt-cc`](../gpt-cc) (a LiteLLM proxy that lets Claude Code CLI talk to OpenAI models) into a shared platform: users register, log in, mint their own API keys, and the same key authenticates Claude Code through LiteLLM.

This repo is the platform layer (FastAPI backend + Vite/React frontend). The LLM proxy itself stays unchanged.

## Architecture

```
Browser ──→ Vite Dev :5173 ──/api/*──→ FastAPI :8000 ─→ SQLite
                                          │
Claude Code CLI ──Bearer──→ LiteLLM :4000 ──verify/record──→ FastAPI :8000
                              │
                              └─→ OpenAI / Anthropic
```

| Component  | Stack                                                 | Port  |
|------------|-------------------------------------------------------|-------|
| Frontend   | Vite + React 18 + TypeScript + MUI v6                 | 5173  |
| Backend    | FastAPI + SQLModel + SQLite                           | 8000  |
| LiteLLM    | `gpt-cc` (separate repo, unchanged)                   | 4000  |

The LiteLLM side talks to the backend via two internal endpoints:

- `POST /internal/verify-key` — checks an `rcl_*` key, returns `{user_id, plan, allowed, api_key_id}`
- `POST /internal/record-usage` — fire-and-forget usage record after each request

Both are guarded by a shared `X-Internal-Token`. The bridge code lives in [`gpt-cc/claude_code_proxy/auth_hook.py`](../gpt-cc/claude_code_proxy/auth_hook.py) and is **inert** until `RECLAUDE_BACKEND_URL` is set, so `gpt-cc` keeps running standalone too.

## Quick start

### 1. Prerequisites

- Python ≥ 3.11 with [`uv`](https://docs.astral.sh/uv/) installed
- Node.js ≥ 20 + npm
- `gpt-cc` already cloned next to this repo at `../gpt-cc`

### 2. Install backend

```bash
cd backend
uv venv
uv pip install -e .
cp ../.env.example .env   # then edit JWT_SECRET / INTERNAL_TOKEN
cd ..
```

### 3. Install frontend

```bash
cd frontend
npm install
cd ..
```

### 4. Start everything

One-shot script (recommended for local dev):

```bash
# bash / zsh / Git Bash
./start-dev.sh

# PowerShell
.\start-dev.ps1
```

That brings up FastAPI :8000, Vite :5173, and LiteLLM :4000. Logs go to `.logs/{backend,frontend,litellm}.log`. Press Ctrl+C to stop all three.

Manually (three terminals):

```bash
cd backend  && uv run uvicorn app.main:app --reload --port 8000
cd frontend && npm run dev
cd ../gpt-cc && ./uv-run.sh
```

### 5. End-to-end smoke test

1. Open `http://localhost:5173` → click **Register**.
2. Enter your email; the verification code prints to the backend console as `[EMAIL] register code for ...: 123456` (and is also returned in `dev_code` while `APP_ENV=dev`).
3. Finish registration, log in, and visit **API Keys** → **Create**. Copy the `rcl_…` key shown once.
4. Use it from Claude Code:

   ```bash
   ANTHROPIC_API_KEY=rcl_xxx ANTHROPIC_BASE_URL=http://localhost:4000 claude
   ```

5. Watch a row appear in `usage_records` (visible on the **Dashboard** page).

## More

- Full design and API contract: [SPEC.md](./SPEC.md)
- LiteLLM bridge module: [`../gpt-cc/claude_code_proxy/auth_hook.py`](../gpt-cc/claude_code_proxy/auth_hook.py)
- Environment variable reference: [`.env.example`](./.env.example)
