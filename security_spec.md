# Security Specification — Olu Igbo Voice Studio

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every document path not explicitly matched is denied for both read and write.
2. **Paired Atomic Creation**: A `recordings/{recordingId}` metadata document and its `audio_clips/{recordingId}` WAV payload document must be created together in the same batch (`existsAfter`).
3. **Zero PII in Shared Collections**: Neither `recordings` nor `audio_clips` nor `contributors` stores email addresses, phone numbers, or street addresses.
4. **Verified Identity**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.
5. **Admin Spoof Protection**: Admin checks require `request.auth.token.email_verified == true` before comparing email (`akaokoriepeter@gmail.com`) or checking `/admins/{uid}`.
6. **Immutable Ownership & Timestamps**: `contributorUid`, `phraseId`, `expectedFilename`, `createdAt` never change after creation. Timestamps must equal `request.time`.
7. **Self-Review Blocked**: Non-admin contributors must create recordings with `status: 'pending'` and cannot modify `status`, `reviewerNote`, `reviewedAt`, or `reviewedByUid`.
8. **Terminal State Lock for Contributors**: Once a recording is `'approved'`, only an admin can modify or delete it.
9. **Immutable Audio Blobs**: `audio_clips` documents cannot be updated or bulk-listed.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection** (`recordings` create): `{ ..., isApproved: true }` -> DENIED (`keys().hasOnly`).
2. **Self-Approval on Create** (`recordings` create): `{ ..., status: 'approved' }` as non-admin -> DENIED (`status == 'pending'`).
3. **Identity Spoofing** (`recordings` create): `{ ..., contributorUid: 'other_user_uid' }` -> DENIED (`contributorUid == request.auth.uid`).
4. **Orphaned Metadata** (`recordings` create without `audio_clips` in same batch) -> DENIED (`existsAfter`).
5. **Orphaned Audio Blob** (`audio_clips` create without `recordings` in same batch) -> DENIED (`existsAfter`).
6. **ID Poisoning** (`recordings/{1500_char_id}` create) -> DENIED (`isValidId`).
7. **Audio Payload Exhaustion** (`audio_clips` create with 2MB `audioBase64`) -> DENIED (`size() <= 920000`).
8. **Forged Timestamp** (`recordings` create with client-supplied past `createdAt`) -> DENIED (`createdAt == request.time`).
9. **Contributor Approving Own Clip** (`recordings` update modifying `status: 'approved'` as non-admin) -> DENIED (`affectedKeys().hasOnly` + `isAdmin()`).
10. **Unverified Admin Email Spoof** (auth token `email: 'akaokoriepeter@gmail.com'`, `email_verified: false`) -> DENIED (`isVerified()`).
11. **Editing Approved Recording** (contributor updates `notes` when `existing().status == 'approved'`) -> DENIED (terminal state lock).
12. **Bulk Scraping Audio Clips** (`list` on `/audio_clips`) -> DENIED (`allow list: if false`).
