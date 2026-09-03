# MINDMATE V2 — Full Stack Cognitive Wellness Companion

A polished SIH-style prototype with a frontend dashboard, cognitive games, memory book, mood tracking, caregiver area, voice assistant and an Express/MongoDB backend.

## Project structure

```text
MINDMATE/
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── backend/
│   ├── server.js
│   ├── package.json
│   └── .env.example
└── README.md
```

## 1. Start the backend

Open VS Code terminal:

```powershell
cd backend
npm install
copy .env.example .env
npm start
```

The API runs on `http://localhost:5000`.

MongoDB is optional for the demo. If `MONGO_URI` is configured, MINDMATE uses MongoDB; otherwise the backend uses an in-memory demo store.

## 2. Run the frontend

Open a second VS Code terminal:

```powershell
cd frontend
```

Then either use VS Code Live Server on `index.html`, or open `index.html` directly in a browser.

## 3. Backend API

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET/POST /api/memories`
- `POST/GET /api/moods`
- `POST/GET /api/games/score`
- `GET/POST /api/reminders`
- `PATCH /api/reminders/:id`

## Important

The dashboard's local demo mode works without login so the UI can be presented quickly. The backend contains JWT authentication and MongoDB-ready APIs for the full-stack demonstration.

Voice input uses the browser Speech Recognition API where supported. Chrome is recommended.

MINDMATE is a cognitive wellness prototype, not a medical diagnostic or treatment system.


## MINDMATE V2 upgrades

- **Adaptive Daily Mission Engine:** builds a personalized daily routine from recent game accuracy, level and mood check-ins. It automatically adjusts practice level and pace and exposes a wellness readiness indicator.
- **Strict JWT protection:** protected APIs no longer accept arbitrary or invalid tokens. Local demo mode requests a real short-lived JWT from `/api/auth/demo`.
- **Safer API:** per-user filtering for memories, moods and reminders, request rate limiting, safer headers, CORS allow-list support and basic input sanitization/length limits.
- **Deployment-ready API URL:** localhost development uses port 5000; deployed same-origin setups automatically use `/api`. It can also be overridden with `window.MINDMATE_API_BASE`.
- **XSS hardening:** user-created memory/reminder text is escaped before rendering.

The Adaptive Mission Engine is for wellness/activity personalization only and does not provide medical diagnosis or treatment.
