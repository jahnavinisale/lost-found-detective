# Lost & Found Detective

An AI-assisted community lost-and-found web application built with **Node.js**, **Express**, and **vanilla HTML/CSS/JavaScript**, backed by a **server-side Gemini multi-agent pipeline**.

---

## Problem

Campus and community lost-and-found boards suffer from three recurring failures:

1. **Ownership fraud & detail leaks:** Publicly posting photos and full descriptions allows anyone to claim an item by repeating what they saw on the listing.
2. **High-value exposure:** Sharing exact drop locations, receipts, or photos of gold, jewellery, cash, electronics, or official documents puts both reporters and property at risk.
3. **Language and accessibility barriers:** People report items in regional languages, urgent items (ID cards, medicines, keys) get buried in feeds, and sharing personal phone/email publicly creates spam and safety risks.

---

## Solution

**Lost & Found Detective** separates public discovery from server-held ownership secrets and orchestrates five specialized agents on the server (`server.js` + `src/agents/`):

- **Founders/Finders** submit public clues alongside confidential marks (`privateDetails`) and optional contact details (`contactDetails`) that are **never serialized to public endpoints or other clients**.
- **AI Intake, Matching, Verification & Notification Agents** translate public text across 5 languages, score lost-vs-found leads (0–100) across image, text, time, and location, issue 3 non-leaking verification questions, gate high-value recoveries behind an in-person security-desk check, and release contacts **only** after verification + mutual token-verified consent.

---

## Implemented & Working Features

- **Multi-Page Hash-Routed UI (`#/home`, `#/report`, `#/cases`, `#/notifications`, `#/activity`, `#/safety`)** with browser Back/Forward history, mobile navigation drawer, keyboard accessibility (`skip-link`, `aria-*` states, `Escape` handling, `prefers-reduced-motion`), and loading/empty/error retry states.
- **5-Language Support (`en`, `kn`, `hi`, `ta`, `te`)**: Static UI translation bundles (`public/i18n/*.json`), automatic English translation for matching while keeping the original report intact, and localized case/match rendering for the viewer (never translating or sending `privateDetails`).
- **Voice & Resilient Drafting**: Browser `SpeechRecognition` voice input with typing fallback, drag-and-drop photo upload preview, and automatic `localStorage` draft recovery + manual retry when submissions fail offline.
- **Urgent Priority & Sensitive Photo Hiding**: Automatically flags ID cards, medicines, and keys (`urgencyService`) and pins open urgent cases to the top of the Case Board. Automatically hides public photo previews when sensitive cards or phone numbers are detected.
- **High-Value Privacy-Protected Mode**: Auto-detects or allows manual opt-in for gold, jewellery, cash, electronics, and documents. Public responses expose only category, broad area, and date (`toPublicItem`), withhold matches before verification, require ownership proof, cap attempts at 3, enforce an in-person Police Station / Campus Security Desk check (`pending_in_person` -> `verified`), redact government ID numbers (`redactIdNumbers`), and delete uploaded proof files from `uploads/` when the case closes.
- **Secure Contact Exchange & Handover**: Token-gated (`X-Access-Token` / `reporterToken` / `claimAccessToken`) mutual consent (`finderConsent` && `ownerConsent`) unlocks finder/owner contact details strictly for those two token holders alongside a safety reminder. Successful verification issues a one-time `HND-XXXXXX` handover code and optional Celebration Catch mini-game (`victoryGame.js`) upon case resolution (`resolved` / `returned`).
- **Deterministic Non-AI Fallback**: If `GEMINI_API_KEY` is missing or Gemini calls fail, all intake, matching, question generation, and scoring workflows fall back cleanly to deterministic rule-based server logic.

---

## Multi-Agent Workflow Diagram

```mermaid
flowchart TD
    U[User Submits Lost or Found Report] --> I[Intake Agent]
    I --> T[Translate Public Text -> EN<br/>Keep privateDetails on Server Only]
    T --> UCHK{Urgent / Sensitive /<br/>High-Value Check}
    UCHK --> O[Orchestrator Agent]

    O --> M[Matcher Agent<br/>Compare Image, Text, Time, Location]
    M --> N[Notifier Agent<br/>In-App Alerts]

    U2[Claimant Requests Verification] --> O
    O --> V1[Verifier Agent<br/>Generate 3 Secret-Based Questions<br/>Max 3 Attempts]
    V1 --> V2[Claimant Answers + Optional Proof File]
    V2 --> V3[Verifier Agent Scores 0-100]

    V3 -->|Score < 70| N
    V3 -->|Normal Item Verified| CODE[Issue One-Time HND Code]
    V3 -->|High-Value Item Verified| DESK[Pending In-Person Desk Check<br/>Police / Campus Security]
    DESK -->|Proof & ID Checked In-Person| CODE

    CODE --> CEX[Mutual Consent Contact Exchange<br/>Finder Token + Owner Token]
    CODE --> REDEEM[Redeem Handover Code / Mark Returned<br/>Close Case & Delete Proof Files]
```

---

## Setup & Running Locally

### Prerequisites
- Node.js **20+** (uses built-in `fetch`, `FormData`, `Blob`, and `node --test`).

### Steps
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and add your Gemini key (optional — deterministic fallback runs if omitted):
   ```env
   PORT=3000
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. **Start the server:**
   ```bash
   npm start
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

### Deploying on Vercel

This repository includes [vercel.json](vercel.json) so the Express app deploys cleanly to Vercel without breaking local development:

1. Import the GitHub repo in the Vercel Dashboard (framework preset: **Other**).
2. Add optional environment variables (`GEMINI_API_KEY`, `GEMINI_MODEL`) in Vercel Project Settings.
3. Deploy — `server.js` exports `app` without calling `app.listen()` on Vercel, static assets load from `public/`, and `/api/*` + `/uploads/*` route to Express.

> **Important Note on Vercel Demo Data:** When running on Vercel (`process.env.VERCEL`), `data/items.json` and uploaded photos are written strictly to `/tmp` (`/tmp/data` and `/tmp/uploads`). **Data and uploaded images on the Vercel demo are temporary** and may reset on cold starts or across serverless function instances.

---

## Running Tests

All 10 test suites in `test/app.test.js` run with `node --test` and mock `geminiService` deterministically (no external API calls required):

```bash
npm test
```

Tested coverage includes:
- Key parity across all 5 language JSON bundles (`en`, `kn`, `hi`, `ta`, `te`).
- Accessibility attributes, light-theme CSS variables, favicon/SVG brand logo, reduced-motion, and absence of developer key strings in `public/`.
- Multilingual urgent prioritization, PII redaction, 3-question verification, one-time handover code redemption, and return closure.
- High-value privacy redaction across `/api/items`, `/api/items/:id`, `/api/items?q=...`, `/api/claims`, `/api/notifications`, and `/api/activity`, plus automatic proof deletion.
- Token-gated contact exchange isolation (cross-claim and untokened requests rejected with `403`).
- Security headers, magic-byte upload checks, `/uploads` serving for public images and protection for private/proof files, closed-case claim blocking (`409`), and burst rate limiting (`429`).
- **My Cases** page (`POST /api/items/my-cases`) token isolation and status tracking (`open`, `matched`, `verification`, `recovered`).
- Vercel `/tmp` path resolution, conditional `listen`, `vercel.json` routing, and uploaded image serving.

---

## Security Choices

- **Server-Only AI & Secrets:** `GEMINI_API_KEY` stays strictly on the server (`src/config.js`, `src/services/geminiService.js`). `privateDetails`, `contactDetails`, `reporterToken`, `claimAccessToken`, and `proofFileDiskPath` are stripped by DTO projections (`toPublicItem`, `toPublicClaim`) before API responses.
- **No Government ID Storage:** `privacyService.redactIdNumbers` scrubs Aadhaar, PAN, SSN, passport/license labels, and card-length digit sequences from descriptions, locations, names, answers, notes, and logs.
- **Upload Hardening (`src/services/uploadService.js`):** Files are capped at 5 MB, MIME-filtered, saved using MIME-derived extensions (ignoring user extensions), verified against file magic bytes (`JPEG`, `PNG`, `GIF`, `WEBP`, `PDF`), and immediately unlinked if route validation fails.
- **Protected Static Uploads (`server.js`):** `/uploads` explicitly blocks `proof-*` files (`403`), path traversal (`400`), and images belonging to privacy-protected or sensitive-flagged reports (`403`).
- **XSS Prevention & Security Headers (`src/middleware/securityMiddleware.js`):** All user-provided strings rendered in DOM HTML pass through `escapeHtml()`. Responses send `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`, and omit `X-Powered-By`.
- **Rate Limiting & Claim Attempt Limits:** In-memory sliding/fixed-window rate limiters guard `/api` read and `POST` mutation routes (`429` + `Retry-After`), while each found item enforces a maximum of 3 verification attempts.

---

## Limitations & Future Scope

### Current Limitations
- **Local JSON Persistence:** Reports, claims, notifications, and logs are stored in `data/items.json` with serialized async writes; suitable for local/single-instance demos, not multi-instance horizontal scaling.
- **In-Memory Rate Limiting:** Rate limit buckets reset on server restart and apply per server process.
- **Simulated In-Person Desk Check:** The Police Station / Campus Security Desk verification step relies on an unauthenticated confirmation endpoint rather than an external officer portal/session.
- **Browser-Local Tokens & Simulated PII Photo Scan Fallback:** Secret access tokens live in browser `localStorage`, and without `GEMINI_API_KEY`, sensitive-photo detection relies on filename/description heuristics rather than vision OCR.

### Future Scope
- **Email / OTP Login & Role-Based Sessions:** Replace browser-local reporter/claim tokens with verified email/campus SSO + one-time passcode (OTP) login and dedicated officer credentials for desk verifications.
- **Database & Object Storage:** Migrate `data/items.json` and local `uploads/` to PostgreSQL + encrypted cloud object storage with signed URLs.
- **Distributed Rate Limiting & Audit Trails:** Use Redis-backed rate limiters and tamper-evident handover audit logs.
