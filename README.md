# SignBridge 🤟

> Real-time Indian Sign Language (ISL) recognition and bidirectional video interview platform for Deaf / Hard-of-Hearing (DHH) candidates and hearing interviewers.

---

## 📌 Implementation Status

| Phase | Description | Status | Exit Criteria Verification |
|---|---|---|---|
| **Phase 1** | Environment Setup (Python, Node, PostgreSQL, Git, Editor config) | **Completed** | Repo boots; FastAPI & React apps scaffolded and functional |
| **Phase 2** | Database Architecture & MVP Schema (11 tables) | **Completed** | Tables created, foreign keys enforced, seed data loaded, automated tests pass |
| **Phase 3** | Backend Core (FastAPI auth, interviews, transcripts CRUD) | **Completed** | CRUD endpoints implemented & tested for users, interviews, transcripts (19/19 tests pass) |
| **Phase 4** | Frontend Core (Login, dashboard, interview, results screens) | **Completed** | Candidate & interviewer can log in, view role-based dashboards, enter dual-pane room, and inspect transcripts |
| **Phase 5** | Integration (Wire React, FastAPI, PostgreSQL end-to-end) | **Completed** | Creating an interview persists to DB and reloads correctly; 20/20 automated integration tests pass |
| **Phase 6** | Video (WebRTC in the interview room) | **Completed** | Dual-pane WebRTC P2P audio/video streaming enabled; two browser tabs can see/hear each other live |
| **Phase 7** | AI — Isolated Signs (MediaPipe + `Abs6187/isl-models` Hierarchical Transformer) | **Completed** | Candidate performs sign from 28-class ISL vocabulary; live MediaPipe + Gated Two-Stream Transformer streams `[CC]` text, confidence & DB prediction within ~1s (29/29 tests pass) |
| **Phase 8** | Bidirectional Communication (Live Speech-to-Caption + Optional TTS + Confidence UI) | **Completed** | Interviewer speech auto-streams live interim/final captions to Candidate; Candidate signs appear as Interviewer `[CC]` text with confidence flags and optional SpeechSynthesis TTS audio |

---

## 📹 Phase 6 WebRTC Real-Time Video & Audio

SignBridge features a direct peer-to-peer WebRTC connection between candidate and interviewer browser tabs:

1. **Signaling Server (`backend/app/api/signaling.py`)**
   - FastAPI WebSocket signaling at `/api/ws/signal/{meeting_room_id}` with status route `/api/ws/rooms/{room_id}/status`.
   - Coordinates SDP Offer, SDP Answer, and ICE Candidates across peer browsers.
2. **Dual-Signaling & Cross-Tab Fallback (`frontend/src/utils/webrtc.js`)**
   - Features `BroadcastChannel` fallback enabling instant zero-latency cross-tab communication for testing in multiple tabs on the same machine.
3. **Camera & Hardware Contention Handling (`frontend/src/utils/mediaStream.js`)**
   - Automatically detects if the webcam is locked by Tab 1, falling back smoothly to a labeled synthetic video stream + audio oscillator.
   - Allows testing two tabs on a single physical machine without camera lock errors.
4. **Interactive Controls in Interview Room**
   - **Mic Toggle**: Mutes/unmutes local microphone tracks and syncs state.
   - **Camera Toggle**: Enables/disables video stream in real-time.
   - **Quick 2nd Tab Launcher**: One-click "Open 2nd Tab for P2P Test" button or "Copy Room ID" to test multi-peer live video instantly.

---

## 💻 Phase 4 Core Frontend Screens

1. **Authentication Screen (`AuthScreen.jsx`)**
   - Candidate / Interviewer registration with role-specific qualifications.
   - Email & password sign-in with JWT storage in `localStorage`.
   - **1-Click Quick Demo Sign In** for testing:
     - Candidate (DHH): `rahul.candidate@gmail.com`
     - Interviewer: `interviewer@techcorp.com`

2. **Candidate Dashboard (`CandidateDashboard.jsx`)**
   - Profile overview: Education, technical skills, resume, preferred communication mode (`ISL`).
   - Supported MVP sign vocabulary catalog reference.
   - List of upcoming interviews with 1-click **"Join Interview Room"** button.

3. **Interviewer Dashboard (`InterviewerDashboard.jsx`)**
   - Profile summary: Department & designation.
   - **"Schedule New Interview"** modal (`FR-04`, `FR-05`): Assign candidate, schedule time, duration, and question bank.
   - Actions to enter interview room, review completed transcripts, or cancel/reschedule.

4. **Dual-Pane Interview Room (`InterviewRoom.jsx` — `FR-06`)**
   - Dual video panes for Candidate (with webcam stream) and Interviewer.
   - Media controls: Mic toggle (mute/unmute), Camera toggle, and End Interview button.
   - Live Speech-to-Caption Strip for Candidate (`FR-07`).
   - Live ISL Translation Strip with real-time confidence scores and low-confidence flags (`FR-08`, `FR-10`).
   - Interactive bidirectional communication triggers to test captions and sign translations.
   - Active question banner with question navigation (`Q1`, `Q2`...).

5. **Results & Transcripts Review Screen (`ResultsView.jsx` — `FR-09`, `FR-10`)**
   - Summary of completed interview session with metrics: Total exchanges, average ISL accuracy, low-confidence warning flags.
   - Full chronological timestamped transcript stream with speaker tags and confidence badges.
   - Print / Save Transcript export tool.

---

## 🔌 Phase 3 Core Backend APIs

### 1. Authentication & Role Management (`/api/auth`)
- `POST /api/auth/register` — Register candidates, interviewers, or admins with hashed passwords (PBKDF2-SHA256) and automatic profile generation.
- `POST /api/auth/login` — Authenticate credentials and issue standard HS256 JWT access tokens.
- `GET /api/auth/me` — Retrieve the currently authenticated user's profile and communication preferences.

### 2. User & Profile CRUD (`/api/users`, `/api/candidates`, `/api/interviewers`)
- `GET /api/users` — List users with optional role filtering (`?role=candidate|interviewer|admin`).
- `GET /api/users/{user_id}` — Get user details and linked profiles.
- `PUT /api/users/{user_id}` — Update user name, role, active status, or password.
- `DELETE /api/users/{user_id}` — Delete user and cascade attached records.
- `GET|PUT /api/candidates/{candidate_id}` — Candidate DHH profiles (education, skills, resume, preferred ISL mode).
- `GET|PUT /api/interviewers/{interviewer_id}` — Interviewer corporate profiles.

### 3. Interview Session CRUD (`/api/interviews`)
- `POST /api/interviews` — Schedule a 1:1 interview session between candidate and interviewer with custom room ID and initial question list.
- `GET /api/interviews` — List interviews filtered by `status`, `candidate_id`, or `interviewer_id`.
- `GET /api/interviews/{interview_id}` — Detailed interview view with nested candidate, interviewer, and assigned questions.
- `PUT /api/interviews/{interview_id}` — Update schedule, timing, notes, or status (`scheduled`, `in_progress`, `completed`, `cancelled`).
- `DELETE /api/interviews/{interview_id}` — Delete session and cascade questions, transcripts, and predictions.
- `POST|GET /api/interviews/{interview_id}/questions` — Add or retrieve questions assigned to the interview.

### 4. Transcripts CRUD (`/api/transcripts`)
- `POST /api/transcripts` — Real-time logging of interviewer speech captions (`speech_caption`) and candidate sign predictions (`sign_prediction`) with confidence score.
- `GET /api/interviews/{interview_id}/transcripts` — Chronological timestamped transcript log of both parties.
- `GET|PUT|DELETE /api/transcripts/{transcript_id}` — Manage individual transcript entries.

---

## 🗄️ Database Architecture (PRD Section 7 — 11 MVP Tables)

1. **`users`** — Candidates, interviewers, and administrators with hashed credentials and role-based permissions (`FR-01`, `FR-02`).
2. **`candidates`** — Detailed profile for DHH candidates: education, skills, resume URL, and preferred communication mode (`isl`, `speech_caption`, `text`, `FR-03`).
3. **`interviewers`** — Interviewer profile: corporate department and designation.
4. **`interviews`** — 1:1 scheduled interview rooms with candidate & interviewer references, timestamps, meeting room IDs, and status (`FR-04`, `FR-06`).
5. **`questions`** — Interview question bank categorized by technical/behavioral and difficulty (`FR-05`).
6. **`interview_questions`** — Ordered questions linked to specific interview sessions.
7. **`responses`** — Candidate responses recording sign metadata, transcripts, and final text answers.
8. **`transcripts`** — Full timestamped bidirectional transcript logging both interviewer speech captions and candidate sign translations (`FR-09`).
9. **`predictions`** — Real-time ISL recognition outputs containing predicted signs, confidence scores, latency (ms), and low-confidence flags (`FR-08`, `FR-10`).
10. **`sign_classes`** — Catalog of supported Indian Sign Language isolated signs (e.g. *hello*, *thank_you*, *yes*, *no*, *experience*, *python*).
11. **`model_versions`** — Machine learning model registry with version tags, weights location, and validation accuracy metrics.

---

## 🚀 Getting Started

### 1. Backend Setup & Run

Activate the virtual environment:
```powershell
.\venv\Scripts\Activate.ps1
```

Apply database migrations:
```powershell
python -m alembic upgrade head
```

Seed initial MVP test data:
```powershell
python -m backend.app.seeds.seed_data
```

Start the FastAPI application:
```powershell
python main.py
```
- Interactive Dashboard: **`http://localhost:8000/`**
- Swagger API Documentation: **`http://localhost:8000/docs`**
- Health API: **`http://localhost:8000/api/health`**
- Database Table Status: **`http://localhost:8000/api/db/status`**

### 2. Frontend Setup (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```
The React development server runs on **`http://localhost:5173`**.

---

## 🧪 Automated Testing

Run the full automated test suite:

```powershell
pytest backend/tests/ -v
```
All **19 tests** pass with 100% success rate.
