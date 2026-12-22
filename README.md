# MedMinder — Medication & Resident Management for Old Age Homes

MedMinder is a production-ready web application for managing residents, caretakers, prescribing doctors, existing diseases, allergies, medical reports, daily medication schedules, inventory, PDF reports, and full audit trails.

It starts with **SQLite (`node:sqlite`)** and **local file storage** (`./data/uploads`), with a clean repository & storage abstraction layer so you can swap in **Firestore, Firebase Auth, and Firebase Storage** later without rewriting UI pages or Express routes.

---

## Folder Structure

```text
medminder/
├── server.ts                          # Express + Vite server entry point (port 3000)
├── server/
│   ├── config.ts                      # Runtime paths, limits, and date helpers
│   ├── services/
│   │   ├── password.ts                # scrypt password hashing + SHA-256 session tokens
│   │   ├── storage.ts                 # StorageAdapter interface + LocalStorageAdapter
│   │   ├── allergyCheck.ts            # Pure allergy-vs-medicine conflict checker
│   │   └── pdfReports.ts              # PDFKit generator for resident & monthly reports
│   ├── db/
│   │   ├── types.ts                   # Shared DB & domain model types
│   │   ├── sqlite.ts                  # SQLite connection, WAL mode, and schema migrations
│   │   ├── repository.ts              # SqliteRepository (swap to FirestoreRepository later)
│   │   └── seed.ts                    # Clearly fake sample dataset seeder
│   ├── middleware/
│   │   └── auth.ts                    # Bearer session token auth + requireRole guard
│   └── routes/
│       └── api.ts                     # REST API endpoints with validation & error handling
├── src/
│   ├── index.css                      # Tailwind v4 + teal & cream accessible theme
│   ├── types/index.ts                 # Frontend TypeScript types
│   ├── api/client.ts                  # In-memory Bearer token client + PDF/file downloads
│   ├── components/                    # Layout, Avatar, StatusLabel, SafetyBanner, Modal, Toast, Charts
│   ├── pages/                         # Auth, Dashboard, Schedule, Patients, PatientProfile, Medicines, Caretakers, Doctors, Reports, AuditLog
│   └── App.tsx                        # Main SPA state router
└── data/                              # Created automatically at runtime (SQLite DB + uploads)
```

---

## Database Schema (SQLite)

Tables created automatically on server startup (`server/db/sqlite.ts`):

1. **`users`** — Admin and caretaker login credentials (`scrypt` salted hash, role, `caretaker_id`, `active`).
2. **`sessions`** — Active session tokens stored as SHA-256 hashes with expiry timestamps.
3. **`doctors`** — Prescribing physician reference records (no login accounts).
4. **`caretakers`** — Caretaker details (photo, name, email, phone, address, shift, joining date, active status).
5. **`patients`** — Resident details (photo, age, gender, blood group, room & bed, admission date, emergency & family contacts, assigned doctor & caretaker).
6. **`patient_diseases`** — Multiple conditions per resident with diagnosed date, severity, notes, and attached medical report key/metadata.
7. **`patient_allergies`** — Allergen, reaction, severity, and notes per resident.
8. **`medicines`** — Name, dosage, daily `timing_json` array, `food_timing`, start/end/expiry dates, prescribing doctor, stock quantity, threshold, active status.
9. **`dose_logs`** — Recorded doses (`Given`, `Missed`, `Refused`) with `UNIQUE(medicine_id, scheduled_date, scheduled_time)` to prevent duplicate entries at the database level.
10. **`audit_logs`** — Append-only trail of who changed what and when.

---

## Roles & Access Control

- **Admin**: Full access to dashboard, daily schedule, all residents, diseases, allergies, medicines, caretakers (including login creation/password resets), doctors, PDF reports, and audit logs.
- **Caretaker**: Sees and records doses **only for residents assigned to them**; can view their residents' safety banners, conditions, medical reports, and PDF reports. Cannot manage staff, doctors, or audit logs.
- **Doctors**: Stored as reference records only — no login access.

---

## Safety Protections Built In

- **Prominent allergies & conditions**: Displayed on every resident directory card, full resident profile, and directly on every dose row of the Daily Schedule.
- **Allergy conflict warnings**: Checked on the server and live in the Add/Edit Medicine form (direct matches, tokens, and common drug classes like penicillin/amoxicillin, sulfa, aspirin/NSAID, cephalosporins).
- **No duplicate doses**: Blocked in both UI and SQLite via a `UNIQUE` constraint on `(medicine_id, scheduled_date, scheduled_time)`.
- **Audit trail**: Logs logins, resident/staff edits, allergy/condition changes, uploads, PDF exports, and every dose action.
- **Strict scope**: MedMinder never suggests medicines or changes doses on its own. Stock only decreases by 1 when a dose is explicitly recorded as `Given`.

---

## How to Run Locally

Requirements: **Node.js 22+** (uses built-in `node:sqlite`).

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000`.
4. On first run, complete the **First-Run Admin Setup** form to create your Administrator password (hashed with `scrypt`). Keep **"Load clearly fake sample records"** checked to populate 5 sample residents, 3 doctors, 3 caretakers, allergies, conditions, medicines, and 7 days of dose logs.
   - Optionally enter a password for the sample caretakers (`sarah.caretaker@medminder.example`, `david.caretaker@medminder.example`) or set/reset them later under **Caretakers**.
5. To build for production:
   ```bash
   npm run build
   npm run lint
   ```

---

## Migrating to Firebase Later

- **Database (`Firestore`)**: Implement a `FirestoreRepository` matching the method signatures in `server/db/repository.ts` and swap the exported `repository` instance.
- **Authentication (`Firebase Auth`)**: Replace `verifyLogin` / `authenticateSession` in `server/middleware/auth.ts` with Firebase Admin ID token verification using custom role claims (`admin` / `caretaker`).
- **File Storage (`Firebase Storage`)**: Implement a `FirebaseStorageAdapter` matching `StorageAdapter` in `server/services/storage.ts` and swap `storageAdapter`.
