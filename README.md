# Ceiling Fan Customer Requirements Survey

A Google Forms-style survey web application with privacy-first city-level location collection and a protected Google OAuth admin dashboard.

## Features

- **Google Forms-style Public Survey (`/`)**:
  - Single continuous page with all 11 exact ceiling fan survey questions.
  - Single-select radio buttons (Q1–Q3, Q5–Q11) and multi-select checkboxes (Q4).
  - Required question validation, answer progress bar, clear form/selection controls, and confirmation screen.
  - Zero admin controls exposed on the public survey.
- **Privacy-First City Location Collection**:
  - Priority order: Browser GPS (reverse-geocoded to city/state/country only) -> IP-based approximate city fallback -> Manual city correction.
  - Only stores `City`, `State`, `Country`, and `Location source` (`GPS`, `IP`, or `Manual`). Never stores GPS coordinates, street addresses, raw IP addresses, or cell tower IDs.
  - Non-blocking: respondents can always submit even if location detection fails.
- **Admin Dashboard (`/admin`)**:
  - Protected via Google OAuth 2.0 on both frontend and backend API routes.
  - Strictly restricted to `parasmakhe666@gmail.com`.
  - Summary view with pie/bar charts and percentages, city breakdown, search & filters, Google Forms-style responses table, individual response inspector, and CSV + Excel (`.xlsx`) export.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.env` file from `.env.example`:
   ```bash
   copy .env.example .env
   ```

3. Configure Google OAuth credentials in Google Cloud Console:
   - Create an OAuth 2.0 Web Application Client ID.
   - Add Authorized redirect URI: `http://localhost:3000/api/auth/google/callback` (and your production URL if deployed).
   - Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and a strong random `SESSION_SECRET` in `.env`.

4. Build and start:
   ```bash
   npm run build
   npm start
   ```

   Or for development:
   - Terminal 1: `npm run dev`
   - Terminal 2: `npm run dev:client`

5. Run automated tests:
   ```bash
   npm test
   ```
