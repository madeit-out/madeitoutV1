<div align="center">

<img src="App/frontend/public/favicon.svg" width="56" alt="Made It Out logo" />

# Made It Out

**A group trip planner that puts the itinerary, budget and chat in one place, so the trip actually gets planned.**

[![CI](https://github.com/madeit-out/madeitoutV1/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/madeit-out/madeitoutV1/actions/workflows/ci.yml)
[![Deploy](https://github.com/madeit-out/madeitoutV1/actions/workflows/deploy.yml/badge.svg)](https://github.com/madeit-out/madeitoutV1/actions/workflows/deploy.yml)
![React 19](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Flask](https://img.shields.io/badge/Flask-000000?logo=flask&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socketdotio&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)

### [▶ Try the live demo](https://madeitoutv1.onrender.com)

One click, no sign-up. You get a private demo account with sample trips that resets after 24 hours.<br/>
<sub>Hosted on Render's free plan, so the first load after a quiet spell can take up to a minute while the server wakes up.</sub>

<br/>

<img src="docs/media/demo.gif" alt="Demo: one-click guest login, the trip dashboard, a day-by-day itinerary, and live group chat" width="860" />

</div>

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Engineering challenges](#engineering-challenges)
- [Run it locally](#run-it-locally)
- [Testing and CI/CD](#testing-and-cicd)
- [Roadmap](#roadmap)

## What it does

Planning a group trip usually happens across a group chat, a spreadsheet and a dozen screenshots. Made It Out replaces that with one shared space per trip.

- **Shared itinerary.** Flights, stays, meals and activities, organised day by day and visible to everyone on the trip.
- **Budget at a glance.** Every event can carry a cost, and the trip rolls them up against the group's budget.
- **Live group chat per trip.** Real-time messaging over Socket.IO, with history, right next to the plan.
- **Group decisions.** Anyone on the trip can suggest an activity; the group votes, and the winners go straight onto the itinerary.
- **Shared expenses.** Log who paid for what, split it between any members, and get the fewest payments that square everyone up. Changes from other members show up live.
- **AI trip ideas.** Describe the trip and Google Gemini drafts a day-by-day plan to start from. The API key stays on the server.
- **Flights and hotels.** Search flights (Duffel) and hotels (LiteAPI), then add a result to a trip's itinerary in one click. Keys stay on the server, and without them search shows clearly labelled sample results.
- **Invites.** Add friends by email; they accept or decline from their profile.
- **Accounts.** Email and password (bcrypt + JWT) or Google sign-in.
- **One-click guest demo.** Visitors get their own seeded, short-lived account, so nobody has to sign up to see the product.

## Screenshots

| Landing page | Trip dashboard |
| --- | --- |
| ![Landing page with "Try the live demo" call to action](docs/media/home.png) | ![Dashboard showing current, upcoming and past trips](docs/media/dashboard.png) |
| **Day-by-day itinerary with budget** | **Live trip chat** |
| ![Itinerary for a Lisbon trip with days, events and planned spend](docs/media/itinerary.png) | ![Trip chat drawer with messages from the group](docs/media/chat.png) |
| **Vote on activities** | **Split expenses and settle up** |
| ![Ideas ranked by votes, with "Add to itinerary" buttons](docs/media/ideas.png) | ![Expenses with balances and suggested payments](docs/media/expenses.png) |
| **New trip flow** | **Mobile** |
| ![Step-by-step new trip form](docs/media/create.png) | <img src="docs/media/mobile-itinerary.png" alt="Itinerary on a phone" width="260" /> |

## Architecture

```mermaid
flowchart LR
    subgraph Client["Browser"]
        SPA["React 19 SPA<br/>Vite · Tailwind CSS · React Router"]
    end

    subgraph Render["Render web service (one process)"]
        direction TB
        GU["Gunicorn<br/>1 worker · 100 threads"]
        API["Flask REST API<br/>/api/auth · /api/trips · /api/events · /api/ai"]
        WS["Flask-SocketIO<br/>trip chat namespace"]
        STATIC["Built SPA<br/>served from frontend/dist"]
        GU --> API
        GU --> WS
        GU --> STATIC
    end

    DB[("MongoDB Atlas<br/>users · trips · events · chat")]
    GEM["Google Gemini API"]
    GOOG["Google OAuth"]

    subgraph GH["GitHub Actions"]
        CI["CI: lint · unit · integration (Mongo 7) · frontend build"]
        CD["Deploy: Render hook → wait for commit → smoke test"]
        CI --> CD
    end

    SPA -- "HTTPS + JWT" --> API
    SPA <-- "WebSocket / polling + JWT" --> WS
    SPA -. "loads app" .-> STATIC
    API --> DB
    WS --> DB
    API -- "server-side key" --> GEM
    API --> GOOG
    CD -- "deploy exact commit" --> Render
```

**Key decisions**

- **One service, one origin.** Flask serves the built React app, the REST API and the Socket.IO endpoint from the same domain. That removes most CORS and cookie headaches and keeps hosting to a single free Render service.
- **Gunicorn with one worker and many threads.** Flask-SocketIO's threading mode needs every chat client on the same process, so scaling is by threads rather than workers (more workers would need sticky sessions and a message queue).
- **JWT everywhere.** The same access token authenticates REST calls and the Socket.IO handshake, and the server checks trip membership before a user can join a chat room or read its history.
- **AI calls go through the backend.** The Gemini key lives in a server environment variable and the endpoint is rate limited, so the key never ships in the JavaScript bundle.
- **Infrastructure as code.** [`render.yaml`](render.yaml) describes the service, its build and start commands and every environment variable it needs; secrets are declared but never committed.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS 4, React Router, Headless UI, lucide-react, date-fns, socket.io-client |
| Backend | Python 3.13, Flask 3, Flask-SocketIO, Flask-JWT-Extended, Flask-Bcrypt, Flask-Limiter, Gunicorn |
| Data | MongoDB Atlas via PyMongo |
| Integrations | Google Gemini (AI itineraries), Google OAuth (sign-in) |
| Testing | pytest, mongomock, MongoDB 7 service container, Vitest, Testing Library, ESLint, Ruff |
| Delivery | GitHub Actions (CI + deploy), Render (hosting), Render Blueprint (`render.yaml`) |

## Engineering challenges

### 1. Bringing a deploy back after a year of silent failures

**Problem.** The live site was stuck on a build from a year earlier. Every commit since had either failed to deploy or never deployed at all, and the configuration lived only in the hosting dashboard, so nobody could see why.

**What I found.** Three separate issues stacked on top of each other:

- A security cleanup removed committed `.env` files (the right call), but the values they provided were never moved into Render, so the server crashed at boot on a missing `SECRET_KEY`.
- The `MONGO_URI` in Render pointed at an Atlas cluster that no longer existed, so the app failed on a DNS lookup right after.
- The app ran under Flask's development server, and Render's auto-deploy wasn't firing on new commits.

**Fix.** Reproduced each crash locally, moved every setting into documented environment variables, switched production to Gunicorn, and captured the whole service in a version-controlled [`render.yaml`](render.yaml). Deploys are now triggered from CI for an exact commit and verified against `/api/health`, so a stale deploy can't go unnoticed again.

### 2. Real-time chat that never reached the server

**Problem.** Messages typed into trip chat simply vanished. The socket connected, but the server never handled a single message.

**Root cause.** The client emits an event called `"chat message"` (with a space). Flask-SocketIO's class-based namespaces dispatch by looking for a method named `on_<event>`, and Python method names can't contain spaces, so the handler was never called and no error was logged.

**Fix.** Override the namespace's `trigger_event` to map spaces to underscores, so `"chat message"` reaches `on_chat_message`. While there, I moved chat off a separate Firebase project onto the app's own MongoDB, authenticated the socket handshake with the same JWT as the REST API, checked trip membership before joining a room, capped message length and sent recent history on join. See [`routes/sockets.py`](App/Backend/App/routes/sockets.py).

### 3. A guest demo that can't be broken

**Problem.** Recruiters and reviewers won't fill in a sign-up form, but a single shared demo account gets vandalised or cluttered quickly.

**Solution.** `POST /api/auth/demo` creates a fresh, private account for every visitor, seeded with realistic trips, companions, itinerary events and chat history, with dates relative to today so a trip is always "happening now". Each demo account expires after 24 hours, and expired demo users, their trips, events and messages are swept up whenever a new demo starts, so no cron job is needed. The endpoint is rate limited. See [`demo.py`](App/Backend/App/demo.py).

### 4. CI/CD with real integration tests

**Problem.** There were no automated checks, so regressions (like the chat bug) only showed up in production, if at all.

**Solution.** A GitHub Actions pipeline that lints and tests both halves of the app on every pull request, including integration tests that run full API flows (sign-up, demo login, trips and invites, events and Socket.IO chat) against a real MongoDB 7 container. When CI passes on `main`, a second workflow deploys that exact commit to Render, waits until the health endpoint reports it, and smoke tests the live site. Details in [Testing and CI/CD](#testing-and-cicd).

### 5. A redesign aimed at first impressions

The original UI mixed Bootstrap and custom styles and had no landing page. I rebuilt the frontend on a small Tailwind design system (slate neutrals, a sunset-orange accent, Inter), added a landing page with a one-click demo, rebuilt the dashboard, itinerary and trip-creation flows, and made every page responsive down to phone width. Dead features (a flight search built on the retired Amadeus Self-Service API) were removed rather than left broken.

## Run it locally

**Prerequisites:** Node.js 22, Python 3.13, and a MongoDB connection string (a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster or `docker run -p 27017:27017 mongo:7.0`).

### 1. Backend

```bash
git clone https://github.com/madeit-out/madeitoutV1.git
cd madeitoutV1/App/Backend
python -m venv venv
source venv/bin/activate          # Windows: .\venv\Scripts\activate
pip install -r requirements.txt
```

Create `App/Backend/.env` (it is git-ignored):

```env
MONGO_URI=mongodb://localhost:27017/made_it_out
JWT_SECRET_KEY=change-me-to-a-long-random-string
SECRET_KEY=change-me-too

# Optional
GEMINI_API_KEY=your-gemini-key        # enables AI trip ideas
DUFFEL_ACCESS_TOKEN=duffel_test_...   # live flight search (sample data without it)
LITEAPI_API_KEY=your-sandbox-key      # live hotel search (sample data without it)
GOOGLE_CLIENT_ID=...                  # enables Google sign-in
GOOGLE_CLIENT_SECRET=...
```

Start the API on http://127.0.0.1:5000:

```bash
python run.py
```

### 2. Frontend

In a second terminal:

```bash
cd App/frontend
npm install
npm run dev
```

Open http://localhost:5173 and click **Try the live demo** to get a seeded account. In development the app talks to the API at `http://localhost:5000/api` and to chat at `http://127.0.0.1:5000`; override with `VITE_API_URL` and `VITE_SOCKET_URL` if needed.

### Production-style run

To serve the built app from Flask, the way Render does:

```bash
cd App/frontend && npm run build
cd ../Backend && gunicorn -w 1 --threads 100 -b 0.0.0.0:5000 run:app
```

## Testing and CI/CD

Every pull request and every push to `main` runs the [CI workflow](.github/workflows/ci.yml):

| Job | What it checks |
| --- | --- |
| Backend lint | `ruff` on the Flask API (bugs, unused code, import order) |
| Backend unit tests | `pytest` with an in-memory MongoDB (mongomock), with coverage |
| Backend integration tests | Full API flows against a real **MongoDB 7** service container: sign-up and login, guest demo, trips and invites, itinerary events, and Socket.IO trip chat |
| Frontend | ESLint, Vitest component tests, and the production Vite build |
| End-to-end | Playwright drives real Chromium (desktop and mobile) against the built app, gunicorn and MongoDB: landing page, guest demo, dashboard, itinerary, adding events, live chat, sign-up, trip creation and sign-in |

When CI passes on `main`, the [Deploy workflow](.github/workflows/deploy.yml) triggers a Render deploy of that exact commit, waits until `/api/health` reports the new commit, then smoke tests the live site (health, home page, demo login, trips).

A scheduled [Keep alive](.github/workflows/keep-alive.yml) workflow pings `/api/health` every 10 minutes so the free Render instance doesn't sleep between visitors.

### Monitoring

- **Error tracking with Sentry.** Unhandled errors in Flask, Socket.IO handlers and React (including render crashes, caught by an error boundary with a recovery screen) are reported with their stack traces. Every event is tagged with the commit SHA of the running build, frontend source maps are uploaded at build time and never served, and the Deploy workflow marks each release as deployed so Sentry shows which deploy introduced an issue. No personal data is sent: no user info, cookies, request bodies, query strings or local variables, no session replay, and email addresses are masked.
- **Uptime monitoring.** An external monitor checks `/api/health` (which also pings MongoDB) every 5 minutes and alerts on downtime.

Both are off unless their keys are configured, so local runs and CI never talk to them. Setup steps: [docs/monitoring.md](docs/monitoring.md).

Run the tests locally:

```bash
# Backend unit tests (no database needed)
cd App/Backend && pytest -m "not integration"

# Backend integration tests (needs a MongoDB server)
docker run -d -p 27017:27017 mongo:7.0
TEST_MONGO_URI=mongodb://localhost:27017 pytest -m integration

# Frontend
cd App/frontend && npm run lint && npm test && npm run build

# End-to-end (needs MongoDB and the backend's Python packages)
cd App/frontend && npx playwright install chromium
VITE_API_URL=/api npm run build && npm run test:e2e
```

## Roadmap

Work in progress, in rough priority order:

- [ ] **AI trip builder.** Type "4 days in Lisbon, mid budget" and get a full, editable itinerary drafted by Gemini. _Screenshot coming soon._
- [ ] **Map view.** Each trip's stops on a map, with routes between them. _Screenshot coming soon._
- [x] **Group decisions.** Vote on activities and split expenses, building on the live chat.
- [x] **Flights and hotels** through Duffel and LiteAPI, replacing the retired Amadeus integration.
- [ ] **Browser end-to-end tests** with Playwright in the pipeline.
- [x] **Error tracking and uptime monitoring.**
- [ ] **No cold starts** on the live demo.
- [ ] **Dark mode and an accessibility pass.**

## Project structure

```
App/
├── Backend/
│   ├── run.py                 # entry point (Gunicorn loads run:app)
│   ├── requirements.txt
│   └── App/
│       ├── __init__.py        # app factory: config, CORS, JWT, Socket.IO, Mongo, SPA serving
│       ├── demo.py            # seeded 24-hour guest accounts
│       ├── models/            # user, trip, event, chat message
│       ├── routes/            # auth, trips, events, ai, sockets
│       └── tests/             # unit tests + integration/ (real MongoDB)
└── frontend/
    └── src/
        ├── pages/             # Home, Dashboard, CreateTrip, Itinerary, Profile, auth
        ├── components/        # UI kit (ui/), trip dashboard, chat drawer, event and invite modals
        └── adapters/          # REST (axios) and Socket.IO clients
render.yaml                    # Render Blueprint: build, start, env vars
.github/workflows/             # CI and deploy pipelines
```
