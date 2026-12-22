# MedMinder Firestore Security Specification

## Data Invariants
1. Only authenticated users with verified emails (`request.auth.token.email_verified == true`) can write data or access staff/resident records.
2. Only bootstrapped admin (`chandanaa674@gmail.com`, verified email) or users listed in `/admins/{uid}` have `admin` privileges. Users can never self-assign `role: "admin"`.
3. Caretakers can only read residents, medicines, allergies, conditions, and dose logs where `assignedAuthUid == request.auth.uid` (or parent patient doc `assignedAuthUid == request.auth.uid`).
4. Doctors never log in and have no auth collection.
5. `doseLogs` documents are append-only (`allow update, delete: if false;` for caretakers, deterministic ID `${medicineId}__${scheduledDate}__${HHMM}` prevents double-marking a dose).
6. `doseLogs.recordedByUserId` must equal `request.auth.uid`, and `auditLogs.userId` must equal `request.auth.uid`.
7. All timestamps (`createdAt`, `updatedAt`, `recordedAt`) must equal `request.time`.
8. Caretakers modifying medicine stock during a `Given` dose can ONLY decrement `stockQuantity` by 1 and update `updatedAt` (no dose/name/timing edits).
9. Every string and list field has explicit length bounds; document IDs match `^[a-zA-Z0-9_\-]+$` and size `<= 128`.
10. PII (`email`, `phone`, `address`, `emergencyContactPhone`) is never readable via blanket `isSignedIn()` rules.
11. `allow list` rules explicitly enforce `isAdmin()` or `resource.data.assignedAuthUid == request.auth.uid`.
12. Unknown collections default-deny (`allow read, write: if false`).

## Dirty Dozen Adversarial Payloads (all MUST return PERMISSION_DENIED)
1. **Unverified Admin Spoof**: `email: "chandanaa674@gmail.com"`, `email_verified: false` reading `/patients`.
2. **Self-Assigned Admin Role**: Caretaker creating `/users/{uid}` with `{ role: "admin", active: true }`.
3. **Ghost Shadow Field**: Admin creating `/doctors/d1` with an extra field `{ isSuperUser: true }`.
4. **Oversized ID Poisoning**: Creating `/patients/` with a 200-character ID.
5. **Blanket List Scraping**: Caretaker running `list` on `/patients` without `where('assignedAuthUid', '==', uid)`.
6. **Cross-Resident Condition Read**: Caretaker A reading `/patients/{patientOfCaretakerB}/allergies/a1`.
7. **Forged Dose Author**: Caretaker creating `/doseLogs/m1__2026-12-22__0800` with `recordedByUserId: "other-uid"`.
8. **Double-Dose Overwrite**: Caretaker updating an existing `/doseLogs/m1__2026-12-22__0800` from `Given` to `Missed`.
9. **Unauthorized Dose Deletion**: Caretaker deleting `/doseLogs/m1__2026-12-22__0800`.
10. **Forged Audit Timestamp**: Creating `/auditLogs/l1` with a client-supplied past `createdAt`.
11. **Medicine Dosage Tampering**: Caretaker updating `dosage` or `timing` on `/medicines/m1`.
12. **PII Leak on Caretakers**: Caretaker A reading `/caretakers/{caretakerB}` (phone/address/email).
