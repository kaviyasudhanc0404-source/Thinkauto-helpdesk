<div align="center">

<img src="docs/banner.svg" alt="ThinkAuto: the IT helpdesk that reads, sorts and routes every ticket on its own" width="100%" />

<br />

**[Live demo](https://thinkauto-helpdesk.vercel.app/)** &nbsp;·&nbsp; [The AI inside](#03--the-ai-inside) &nbsp;·&nbsp; [Product tour](#04--product-tour) &nbsp;·&nbsp; [Architecture](#05--architecture) &nbsp;·&nbsp; [Engineering decisions](#06--engineering-decisions) &nbsp;·&nbsp; [Run it locally](#08--run-it-locally)

</div>

<br />

## 01 · Why it exists

In most companies, every IT request waits for a person to read it, decide what it is, judge how urgent it is and pass it on. **ThinkAuto removes that person from the loop.** An employee describes the problem in one plain sentence, on the website or by email, and the system does the rest:

| The manual way | With ThinkAuto |
|---|---|
| Long forms with category drop-downs | One sentence in plain English, or just an email |
| Someone triages every ticket by hand | A trained ML model classifies it in milliseconds |
| The same technician gets buried | Routed to the least-busy specialist in the right department |
| "Is anyone working on this?" | Email at every step, plus live dashboards |
| Tickets closed without the fix being checked | Closed **only** with an OTP the employee receives |

<br />

## 02 · Life of a ticket

This is what happens to one sentence. The category, priority and confidence are the **real output of the shipped model** for this exact text.

```text
 t+0s   Employee   "The office WiFi keeps disconnecting and I cannot access the VPN.
                    This is urgent, I have a client call in 30 minutes."
 t+0s   ML model   category = Network         confidence = 0.87
 t+0s   Urgency    priority = High            matched "urgent", "cannot access"
 t+0s   Router     → Network technician with the fewest open tickets
 t+1s   Email      → employee: confirmation with ticket number TKT-000214
                   → technician: new assignment
  ...   Technician In Progress → fixes it → requests completion OTP
        Email      → employee: 6-digit OTP, valid for 15 minutes
        Technician enters the OTP shared by the employee → Resolved
 t+24h  SLA        anything still not verified is marked Unsolved automatically
```

<p align="center"><img src="docs/screenshots/raise-ticket.webp" alt="Raise Ticket page showing the AI analysis result: Network, High, Network Team" width="80%" /></p>

<br />

## 03 · The AI inside

ThinkAuto uses AI in five places, each built for the job it does:

| | Capability | What it does | How it's built |
|---|---|---|---|
| 🧠 | **Ticket classifier** | Reads free text and predicts the category: Network, Hardware, Software, Access, Security or Gmail | scikit-learn pipeline (TF-IDF + Logistic Regression) trained on 1,000 labelled tickets, served by a separate Flask microservice that also returns a confidence score |
| 🚨 | **Urgency detection** | Sets the priority (High, Medium or Low) from what the employee wrote | Rule layer of urgency phrases such as "server down", "ransomware" and "cannot access"; admins can raise a ticket to Critical |
| 🎯 | **Smart routing** | Picks who should fix it | Matches the predicted category to technician departments, then picks the one with the fewest Open or In Progress tickets, falling back to any active technician |
| 💬 | **AI support assistant** | Answers "how do I…" questions and gives first-line troubleshooting on every page, even before sign-in | Groq-hosted LLM with automatic failover to a second model, a system prompt grounded in product knowledge, scope guardrails and safe Markdown rendering |
| ✉️ | **Email-to-ticket** | Turns an email into a fully classified, routed ticket | IMAP listener polls the inbox every 60 s and sends each valid email through the same AI pipeline as the web form |

### The classifier, as an API

[`thinkauto_ml_services/app.py`](thinkauto_ml_services/app.py) is its own service, so the model can be retrained or swapped without touching the Node backend.

```http
POST /analyze
{ "issue": "The office WiFi keeps disconnecting and I cannot access the VPN. This is urgent…" }
```
```json
{
  "success": true,
  "data": { "category": "Network", "priority": "High", "assignedTeam": "Network Team", "confidence": 0.87 }
}
```

- **Training:** [`Untitled14.ipynb`](thinkauto_ml_services/Untitled14.ipynb), using a balanced dataset of 149 to 177 examples per class ([`synthetic_tickets_1000.csv`](thinkauto_ml_services/synthetic_tickets_1000.csv)).
- **Model choice:** a DistilBERT fine-tune was also prototyped in the notebook. The TF-IDF model is the one that ships because it is small, CPU-only and fast enough for a free-tier instance.
- **Never blocks a ticket:** if the ML service is asleep or down, the ticket is still created, with category `Others` and a default priority ([`ticketRoutingService.js`](thinkauto_backend/services/ticketRoutingService.js)).

### The assistant, built for production

<table>
<tr>
<td width="62%"><img src="docs/screenshots/chatbot.webp" alt="ThinkAuto AI assistant answering how to raise a ticket, with numbered steps and headings" /></td>
<td width="38%"><img src="docs/screenshots/mobile-chat.webp" alt="ThinkAuto AI assistant on a phone, full screen" /></td>
</tr>
</table>

- **Grounded:** the system prompt holds the product's real workflows, so answers match how ThinkAuto actually works. It refuses off-topic questions and never asks for passwords or OTPs.
- **Resilient:** if the primary model fails, the request is retried on a fallback model. Hidden `<think>` reasoning is stripped before a reply reaches the user.
- **Safe and cheap:** the API key stays on the server, history is cleaned and capped at the last 10 messages, messages are limited to 1,000 characters, and **no conversation is stored**.
- **Readable:** replies render as real headings, numbered steps and links through a small renderer that never injects HTML ([`ChatMarkdown.tsx`](thinkauto_frontend/src/components/ChatMarkdown.tsx)). The panel also has suggested questions, retry on failure, copy, expand, and a full-screen layout on mobile.

<br />

## 04 · Product tour

Three roles, three workspaces. Admin pages refresh live every 10 seconds.

**Employee:** raise a ticket in one sentence, then track it to resolution.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/employee-dashboard.webp" alt="Employee dashboard with ticket summary and recent tickets" /></td>
<td width="50%"><img src="docs/screenshots/demo.webp" alt="Interactive 'How ThinkAuto works' walkthrough" /></td>
</tr>
<tr>
<td align="center"><sub>Dashboard with live ticket status</sub></td>
<td align="center"><sub>Built-in interactive walkthrough of both ticket flows</sub></td>
</tr>
</table>

**Technician:** work only on tickets routed to you, and close them with proof.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/technician-dashboard.webp" alt="Technician dashboard with assigned tickets and SLA metrics" /></td>
<td width="50%"><img src="docs/screenshots/otp-verify.webp" alt="OTP verification dialog to complete a ticket" /></td>
</tr>
<tr>
<td align="center"><sub>Assigned work, SLA risk and performance</sub></td>
<td align="center"><sub>A ticket closes only with the employee's OTP</sub></td>
</tr>
</table>

**Admin:** the whole operation on one screen.

<img src="docs/screenshots/admin-dashboard.webp" alt="Admin Command Center with ticket volume, resolution trend, categories and team performance" width="100%" />

<table>
<tr>
<td width="50%"><img src="docs/screenshots/analytics.webp" alt="Analytics with weekly volume and category breakdown" /></td>
<td width="50%"><img src="docs/screenshots/sla-monitor.webp" alt="SLA Monitor with a live countdown for every active ticket" /></td>
</tr>
<tr>
<td align="center"><sub>Analytics: volume, resolution rate, category mix</sub></td>
<td align="center"><sub>SLA Monitor: live countdown with critical and warning levels</sub></td>
</tr>
</table>

Admins can also reassign tickets, manage employees and technicians, and export CSV reports.

<br />

## 05 · Architecture

Three independently deployed services, a managed database and two email channels.

```mermaid
flowchart LR
    U(["Employees · Technicians · Admins"]) -->|HTTPS| FE["React + TypeScript SPA<br/>Vercel"]
    MAIL(["Employee email"]) -->|IMAP poll · 60s| BE
    FE -->|REST · JWT| BE["Node.js + Express API<br/>Render"]
    BE -->|POST /analyze| ML["Flask ML service<br/>TF-IDF + Logistic Regression<br/>Render"]
    BE -->|chat completions| LLM["Groq LLM<br/>primary + fallback"]
    BE <-->|Mongoose| DB[("MongoDB Atlas")]
    BE -->|Brevo API / SMTP| OUT["Notifications<br/>confirmation · assignment · OTP"]

    classDef ai fill:#f97316,stroke:#c2410c,color:#fff
    classDef svc fill:#1f1712,stroke:#f97316,color:#f5ede6
    class ML,LLM ai
    class FE,BE,OUT svc
```

**Ticket lifecycle:** every path ends in a verified result. Nothing gets closed quietly.

```mermaid
stateDiagram-v2
    direction LR
    state "In Progress" as InProgress
    state "On Hold" as OnHold
    [*] --> Open : AI classifies and routes
    Open --> InProgress : technician starts
    InProgress --> OnHold : waiting on parts or access
    OnHold --> InProgress
    Open --> Resolved : employee OTP verified
    InProgress --> Resolved : employee OTP verified
    Open --> Unsolved : 24 h passed
    InProgress --> Unsolved : 24 h passed
    OnHold --> Unsolved : 24 h passed
```

<br />

## 06 · Engineering decisions

The choices I'd walk a reviewer through:

1. **ML as a separate microservice.** Python owns the model and Node owns the business logic. Each scales and deploys on its own, and the backend [falls back gracefully](thinkauto_backend/services/ticketRoutingService.js) when the model is cold, so a ticket is never lost.
2. **One pipeline, two entry points.** The web form and the [email listener](thinkauto_backend/services/emailTicketService.js) share the same `analyzeIssue` and `findLeastLoadedTechnician` functions, so both channels always behave the same way.
3. **Load-aware routing, not round-robin.** Routing counts each technician's live Open and In Progress tickets. A regex-escaped, case-insensitive department match keeps data entry forgiving.
4. **Proof of resolution.** A 6-digit OTP with a 15-minute expiry goes to the employee, so a technician can't mark work done without the requester confirming it.
5. **SLA enforced on the server.** A [lifecycle service](thinkauto_backend/services/ticketLifecycleService.js) bulk-marks overdue tickets Unsolved and clears their pending OTPs whenever tickets are read or updated, with no cron job to break or babysit.
6. **Email built for free-tier hosting.** Outgoing mail uses Brevo's HTTPS API because Render's free plan blocks SMTP. The IMAP listener has connection timeouts, handles Gmail's socket resets, and shuts itself down after 5 consecutive failures instead of crashing the API.
7. **LLM that fails safely.** A [model fallback chain](thinkauto_backend/controllers/chatController.js), server-side keys, input validation, history cleaning and scope guardrails. Asking the assistant something off-topic gets a polite redirect, not a hallucination.
8. **Security basics done right.** bcrypt-hashed passwords that are never returned by default, JWT sessions, [role-based middleware](thinkauto_backend/middleware/auth.js) on every protected route, a CORS allow-list, and role-guarded pages on the frontend.

<br />

## 07 · Tech stack

| Layer | Built with |
|---|---|
| **Frontend** | React 18 · TypeScript · Vite · Tailwind CSS · shadcn/ui (Radix) · Framer Motion · Recharts · React Router · TanStack Query |
| **Backend** | Node.js 22 · Express · MongoDB + Mongoose · JWT · bcrypt · Nodemailer · imap-simple · mailparser |
| **Machine learning** | Python · scikit-learn · Flask · Gunicorn · pandas (training) · DistilBERT (prototype) |
| **Generative AI** | Groq API, with LLM failover |
| **Infrastructure** | Vercel · Render (Blueprint in [`render.yaml`](render.yaml)) · MongoDB Atlas · Brevo · Gmail IMAP |

<br />

## 08 · Run it locally

You need Node.js 22, Python 3.13, a MongoDB Atlas database and a Groq API key. Email features also need a Gmail account with an App Password.

```bash
# 1 · ML service → http://localhost:5001/health
cd thinkauto_ml_services
python -m venv .venv && .venv\Scripts\activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py

# 2 · Backend → http://localhost:5000/api/health
cd thinkauto_backend
npm install
cp .env.example .env        # fill in the values below
npm run seed                # creates the admin account (first run only)
npm run dev

# 3 · Frontend → http://localhost:8081
cd thinkauto_frontend
npm install
cp .env.example .env.local  # VITE_API_URL=http://localhost:5000/api
npm run dev
```

**Try it:** sign up one Employee and one Technician, and set the technician's Department to `Network` in Profile. As the employee, raise *"My laptop can't connect to the office WiFi"*. Then, as the technician, open **Update Status**, request the OTP, and enter it to resolve the ticket.

<details>
<summary><b>Environment variables</b></summary>

<br />

**Backend:** `thinkauto_backend/.env`

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` · `JWT_EXPIRE` | Token signing secret and lifetime (e.g. `7d`) |
| `FRONTEND_URL` | Site URL(s), comma-separated with no trailing slash. Used for CORS and email links |
| `ML_SERVICE_URL` | ML service base URL, e.g. `http://localhost:5001` |
| `GROQ_API_KEY` | Key for the AI assistant |
| `BREVO_API_KEY` · `EMAIL_FROM` | Outgoing email over HTTPS. Takes priority over SMTP when set |
| `EMAIL_HOST` · `EMAIL_PORT` · `EMAIL_SECURE` · `EMAIL_USER` · `EMAIL_PASS` | Outgoing email over SMTP (Gmail App Password) |
| `IMAP_HOST` · `IMAP_PORT` · `IMAP_TLS` · `IMAP_USER` · `IMAP_PASS` | Inbox that is turned into tickets |
| `IMAP_CHECK_INTERVAL` | Inbox poll interval in ms (default `60000`) |
| `ADMIN_EMAIL` · `ADMIN_PASSWORD` | Admin account created by `npm run seed` |
| `NODE_ENV` · `PORT` | `production` on Render. Render sets `PORT` itself |

**Frontend:** `thinkauto_frontend/.env.local`

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Backend base URL ending in `/api`. It is built into the bundle, so redeploy after changing it |

</details>

<details>
<summary><b>Deploying (Vercel + Render)</b></summary>

<br />

1. **Render → New → Blueprint** and select this repo. [`render.yaml`](render.yaml) creates the ML service and the backend and asks for each secret.
2. Check `https://<ml-service>.onrender.com/health` returns `"model_loaded": true`, then set the backend's `ML_SERVICE_URL` to that address.
3. **Vercel → New Project**, with Root Directory `thinkauto_frontend` and `VITE_API_URL=https://<backend>.onrender.com/api`.
4. Set the backend's `FRONTEND_URL` to the Vercel URL.
5. Optional: ping `/api/health` every 10 minutes (UptimeRobot or cron-job.org) so the free backend and its email listener stay awake.

In MongoDB Atlas → Network Access, allow `0.0.0.0/0` so Render can connect.

</details>

<details>
<summary><b>API reference</b></summary>

<br />

All routes are under `/api`. Every route except sign-up, login, health and chat needs `Authorization: Bearer <token>`.

| Area | Endpoints |
|---|---|
| **Auth** | `POST /auth/signup` · `POST /auth/login` · `GET /auth/me` · `POST /auth/logout` · `PUT /auth/profile` · `PUT /auth/change-password` · `PUT /auth/availability` · `DELETE /auth/account` |
| **Tickets** | `GET /tickets` (scoped by role) · `POST /tickets` (AI classifies and routes) · `GET /tickets/:id` · `PUT /tickets/:id` · `POST /tickets/:id/comments` · `PUT /tickets/:id/assign` (admin) · `GET /tickets/stats` (admin) |
| **Verification** | `POST /tickets/:id/request-verification` (emails the OTP) · `POST /tickets/:id/verify-completion` |
| **Users** | `GET /users/technicians` · `GET /users/stats` · `GET POST /users` · `GET PUT DELETE /users/:id` (admin) |
| **Assistant** | `POST /chat/message` (public, stateless) |
| **Health** | `GET /health` (backend) · `GET /health` and `POST /analyze` (ML service) |

</details>

<details>
<summary><b>Project structure</b></summary>

<br />

```text
thinkauto_frontend/        React + TypeScript SPA
  src/pages/               one screen per file, for each of the three roles
  src/components/          layout, AI assistant, Markdown renderer, demo walkthrough, shadcn/ui
  src/lib/                 API client, metrics and status helpers
thinkauto_backend/         Express API
  controllers/             auth, tickets, users, AI assistant
  services/                routing, SLA lifecycle, email out, email-to-ticket
  middleware/auth.js       JWT and role-based access
  models/                  User, Ticket
thinkauto_ml_services/     Flask classifier service, trained model, dataset, training notebook
render.yaml                one-click Render Blueprint
```

</details>

<details>
<summary><b>Troubleshooting</b></summary>

<br />

| Symptom | Fix |
|---|---|
| CORS error | `FRONTEND_URL` must exactly match the site URL (https, no trailing slash) |
| The deployed site calls `localhost` | Set `VITE_API_URL` in Vercel and redeploy |
| First request takes about 50 s | A free Render service was asleep. This is expected |
| Every ticket is categorised `Others` | The ML service is down or asleep. Check its `/health` |
| `model_loaded: false` | Install `scikit-learn==1.6.1`, the version the model was trained with |
| An email didn't become a ticket | The sender must be a registered employee, the subject must contain `ThinkAuto`, and `IMAP_PASS` must be an App Password |

</details>

<br />

<div align="center">
<sub>Designed and built by <b>Kaviyasudhan</b> · <a href="https://github.com/kaviyasudhanc0404-source">GitHub</a> · <a href="https://thinkauto-helpdesk.vercel.app/">Live demo</a></sub>
</div>
