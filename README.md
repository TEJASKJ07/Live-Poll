# 🗳️ Live Poll

A zero-backend, sub-100ms real-time audience polling web application built for live auditorium events, quizzes, and interactive sessions. Powered by **Firebase Realtime Database** (`asia-southeast1`) and deployed statically on **Vercel**.

---

## ✨ Key Features

- **Serverless & Tunnel-Free:** Eliminates local Node.js/Socket.io servers and `cloudflared` tunnels by syncing state directly through Firebase Realtime Database WebSockets.
- **Audience Voting & Live Results (`index.html`):**
  - Mobile-first **Material Design 3** interface with self-hosted `.woff2` fonts for zero-latency rendering.
  - Automatic client-side vote lock per `pollId`—refreshing the page keeps the user locked on the live results bar chart until the organizer launches the next question.
  - Atomic server-side vote increments (`+1` only while poll status is `OPEN`) to prevent race conditions or vote tampering.
- **Protected Organizer Console (`admin.html`):**
  - Restricted via **Firebase Authentication (Google Sign-In)** and RTDB email allowlist rules.
  - **Pre-loaded Question Queue:** Prepare questions in advance and launch them sequentially during the event.
  - **Instant Poll Mode:** Push ad-hoc questions live on the spot if event plans change.
  - **Synced Countdown Timer:** Set poll duration in minutes and seconds; automatically locks voting across all connected clients when time expires.
  - **Live Theme Customizer:** Switch UI presets and customize primary button/background colors in real time across every audience screen to match different events.

---

## 🏗️ Project Structure

```text
live-poll/
├── index.html                 # Audience view (Active Poll + Live Results)
├── admin.html                 # Organizer dashboard (Auth-locked, Queue, Timer, Theme Switcher)
├── vercel.json                # Clean URLs & immutable cache headers for static assets
├── assets/
│   ├── fonts/                 # Self-hosted .woff2 fonts for instant load
│   └── images/                # Event logos and branding
├── css/
│   ├── theme.css              # Material Design 3 tokens & dynamic event themes
│   ├── client.css             # Audience voting & results styles
│   └── admin.css              # Admin panel, queue & timer layout
└── js/
    ├── firebase-config.js     # Firebase SDK initialization (RTDB + Auth)
    ├── theme-engine.js        # Real-time theme synchronization
    ├── client.js              # Voter lock, atomic vote writes & results listener
    └── admin.js               # Auth guard, question queue, instant push & timer logic