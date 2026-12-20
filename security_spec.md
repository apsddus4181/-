# Portfolio Cloud Sync Security Specification

## 1. Data Invariants
1. Only a verified administrator (`request.auth != null && request.auth.token.email_verified == true` matching the configured owner email or `/admins/{uid}`) may create, update, or delete `/portfolio/site`, `/projects/{projectId}`, or `/media/{mediaId}`.
2. Public visitors may read `/portfolio/site`, list/get published `/projects/{projectId}` (no private PII), and fetch `/media/{mediaId}` by exact ID only (`allow list: if false` on `/media` and `/admins`).
3. Every document write enforces strict `hasAll` / `hasOnly` keys, exact type checks, `.size()` bounds on every string and array, valid ID regex (`^[a-zA-Z0-9_\-]+$`), matching `updatedBy`/`ownerId == request.auth.uid`, and server timestamp `updatedAt == request.time`.
4. `/admins/{uid}` is strictly immutable from client SDKs (`allow write: if false`) to prevent self-promotion.
5. Evaluation order guarantees Denial-of-Wallet protection: `isSignedIn()` -> static `isValidId()` / `isValid*()` -> DB lookup `isAdmin()`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated site overwrite**: Anonymous `setDoc('/portfolio/site', ...)` -> rejected (`isSignedIn()` fails).
2. **Unverified admin email spoof**: Auth token with `email: 'apsddus4181@gmail.com'`, `email_verified: false` -> rejected (`email_verified == true` fails).
3. **Non-admin signed-in user project create**: Valid signed-in visitor creates `/projects/hacked` -> rejected (`isAdmin()` fails).
4. **Self-promotion to admin**: Signed-in user writes `/admins/{ownUid}` -> rejected (`allow write: if false`).
5. **Shadow / ghost field injection**: Admin writes `/portfolio/site` with extra field `isSuperAdmin: true` -> rejected (`hasOnly` fails).
6. **Project ID mismatch / poisoning**: Admin writes `/projects/bad!id` or payload `id: 'other'` -> rejected (`isValidId` and `data.id == projectId` fail).
7. **Oversized string bomb on project title**: Admin writes `title` > 120 chars or `description` > 4000 chars -> rejected (`.size()` fails).
8. **Unbounded gallery array**: Admin writes `gallery` with 61 items -> rejected (`data.gallery.size() <= 60` fails).
9. **Spoofed timestamp**: Admin sends client-fabricated `updatedAt` != `request.time` -> rejected.
10. **Owner ID spoofing on media upload**: Admin sends `ownerId: 'someone-else'` -> rejected (`data.ownerId == request.auth.uid` fails).
11. **Disallowed MIME type on media upload**: Admin uploads `mimeType: 'text/html'` -> rejected (`mimeType in [...]` fails).
12. **Bulk media scraping**: Public visitor queries `list` on `/media` -> rejected (`allow list: if false`).
