# LECTIVA — Deployment & Architecture Documentation

Built by **CoreStack Digital**.  
Tagline: *Learn. Connect. Excel.*

## 1. Overview
Lectiva is a full-stack LMS and virtual classroom platform built with React 19, Vite, Tailwind CSS v4, Express + WebSockets (`ws`), Firebase (Authentication + Cloud Firestore), Progressive Web App (PWA) support, and a modular LiveKit SFU adapter for real-time audio/video, screen sharing, and server-side Egress recording.

- **Access model**: Free access — no billing, subscriptions, or payment gateways.
- **Default timezone**: `Africa/Lagos` (selectable per user and per scheduled lecture).
- **Classroom capacity design target**: 300 participants via selective SFU subscriptions (`autoSubscribe: false` on large rooms) and decoupled WebSocket whiteboard/moderation state.

## 2. Environment Variables
Copy `.env.example` to `.env` and populate only what you need (never commit real secrets):

- `LIVEKIT_URL` — LiveKit Cloud or self-hosted WebSocket URL (e.g. `wss://your-project.livekit.cloud`)
- `LIVEKIT_API_KEY` — LiveKit server API key
- `LIVEKIT_API_SECRET` — LiveKit server API secret
- `STORAGE_CONFIGURATION` — JSON string for LiveKit Egress output storage (S3/GCS/R2 bucket credentials)
- `APP_URL` — Public HTTPS URL of your deployment
- `GEMINI_API_KEY` — Optional server-side key (unused unless AI features are enabled)

## 3. Firebase Console Setup
1. **Authentication**:
   - Google Sign-In is supported via popup (`signInWithPopup`).
   - To enable **Email/Password** registration, login, and password recovery, open **Firebase Console → Authentication → Sign-in method** and enable **Email/Password**.
   - Add your production domain to **Authorized domains**.
2. **Firestore Security Rules**:
   - Rules live in `/firestore.rules` and are validated against `/firebase-blueprint.json` and `/firestore.rules.test.ts`.
   - **Important**: Review and harden `firestore.rules` before broad production launch, especially for multi-institution tenant queries and email-verification enforcement.
   - To run local rules sanity checks: `npx tsx --test firestore.rules.test.ts`
3. **Super Admin Access**:
   - `super_admin` cannot be self-assigned during onboarding.
   - Provision super admins in Firestore by creating `admins/{uid}` or using the verified bootstrap email configured in `firestore.rules`.

## 4. LiveKit Configuration (Live Audio/Video & Recording)
Lectiva honestly reports missing LiveKit credentials via `GET /api/livekit/status` and never simulates fake live video streams.

### Option A: LiveKit Cloud
1. Create a project in LiveKit Cloud.
2. Copy the `wss://...` URL, API key, and API secret into your server environment.
3. Configure Egress storage (`STORAGE_CONFIGURATION`) to enable server-side MP4 recording.

### Option B: Self-Hosted LiveKit
1. Deploy `livekit-server` and `livekit-egress` behind TLS (Coturn/TURN enabled for restricted campus networks).
2. Point `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` to your self-hosted instance.
3. Register webhook URL `https://<your-domain>/api/livekit/webhook` in LiveKit config.

## 5. Running & Building
- **Development**: `npm run dev` (runs `tsx server.ts` on port `3000` with Express, `/ws` WebSocket hub, and Vite middleware).
- **Production Build**: `npm run build`
- **Production Start**: `npm start` (`node server.ts`, serves built `dist/` and `/api/*` + `/ws` on port `3000`).
- **Unit Tests**: `npm test` (runs `src/lib/domain.test.ts` via `node:test`).

## 6. Capacity & Load Testing (300-Participant Target)
Before claiming verified 300-participant classroom capacity:
1. Run LiveKit load generator (`lk load-test`) against your production LiveKit cluster with 1–5 video publishers and 295–299 audio-only/receive-only subscribers.
2. Confirm selective video subscription limits, CPU/egress headroom, and TURN relay capacity.
3. Benchmark `/ws` concurrent connections for whiteboard stroke broadcasting and moderation events on your Node server.
