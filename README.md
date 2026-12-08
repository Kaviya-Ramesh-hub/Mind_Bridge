# MindBridge

MindBridge is a student wellbeing and peer-support app with a responsive React/TypeScript frontend and a FastAPI/SQLite backend. The frontend works in **demo mode** without credentials; demo-mode account, check-in, and peer-community data remain in the browser's local storage. With the API running, accounts and community posts are stored in SQLite, and AI requests use Gemini only when a server-side API key is configured.

> MindBridge is a wellbeing aid, not a medical service. Mira does not diagnose, provide therapy, or recommend medication. For immediate danger in India call **112**. Tele-MANAS is **14416** (or **1-800-891-4416**); service availability may vary. Check current details with India's Ministry of Health and Family Welfare.

## Run locally

Requirements: Node.js 20+ and Python 3.10+.

### Frontend

```powershell
npm install
npm run dev
```

Open <http://localhost:5173>.

### API (optional, enables persistent accounts and community data)

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app:app --reload --port 8000
```

The API creates `backend/mindbridge.db` on first run. For a persistent AI companion, put `GEMINI_API_KEY` in `backend/.env` and set a long random `JWT_SECRET`. The Gemini key is read only by the backend and is never sent to the browser. Without a Gemini key, Mira returns labeled demo responses.

The frontend defaults to `http://localhost:8000`; set `VITE_API_URL` in a root `.env` to use another API URL. Set the API's `FRONTEND_ORIGIN` to the frontend origin when deploying. To grant moderator access during a registration, configure a strong server-only `MODERATOR_INVITE_CODE`; never publish that code. Do not rely on an email allowlist alone because this demo does not implement email ownership verification.

## Features

- Private guest mode; optional account registration and login.
- Mood check-ins, optional journal note, and private mood trend charts.
- Mira companion with crisis phrase detection, prominent crisis resources, optional conversation-consent control, and server-side Gemini integration.
- Anonymous community posts, topic filters, search, reactions, comments, report actions, and contact-detail screening.
- Anonymous topic rooms with polling updates and reportable messages.
- Moderator API endpoints for reported public posts and room messages; private moods and conversations are not exposed to moderators.
- Moderator-managed wellness library resources and anonymized aggregate counts.
- Breathing animation, reflection prompts, mindful breaks, exam focus timer, and stress-to-action suggestions.
- Support page with India emergency and Tele-MANAS resources.

## Important deployment notes

This project is a hackathon-ready starting point, not a clinical or production security certification. Before a public launch, deploy behind HTTPS; configure a unique strong `JWT_SECRET`; add rate limiting, email verification, password reset, abuse throttling, operational monitoring, and a managed database; configure a moderator bootstrap/invitation flow; verify current support numbers and policies; review privacy, consent, retention, and crisis escalation with qualified professionals; and test the safety flows with an institution's safeguarding team. Do not put secrets in `VITE_*` variables.
