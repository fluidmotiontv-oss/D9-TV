# dragon9 Firestore Security Specification

## 1. Data Invariants
1. **Strict PII Isolation**: A `users/{userId}` document contains user email and profile metadata and may only be read or written by the authenticated user where `request.auth.uid == userId`. Collection listing on `/users` is denied.
2. **Email Verification Gate**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `uid`, `email`, and `createdAt` cannot be modified after profile creation. `createdAt`, `updatedAt`, and `savedAt` must equal `request.time`.
4. **Master Gate Sync**: A bookmark under `users/{userId}/bookmarks/{videoId}` cannot be created unless the parent `users/{userId}` document exists, and `ownerUid` must equal `request.auth.uid`.
5. **Strict Key Allowlisting & Bounds**: Shadow keys are rejected via `hasOnly()`, and all string/ID fields enforce `.size()` bounds and regex matching (`^[a-zA-Z0-9_\\-]+$`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Profile Read**: `GET /users/userA` with `auth = null`.
2. **Cross-User Profile Read**: `GET /users/userA` signed in as `userB`.
3. **User Collection Scrape**: `LIST /users` signed in as `userA`.
4. **Unverified Email Write**: `CREATE /users/userA` with `email_verified: false`.
5. **Identity Spoofing on Create**: `CREATE /users/userA` signed in as `userA` with payload `uid: "userB"`.
6. **Shadow Field Injection (Privilege Escalation)**: `CREATE /users/userA` with extra field `isAdmin: true`.
7. **Oversized Studio Name (Resource Poisoning)**: `CREATE /users/userA` with `studioName` length > 100 chars.
8. **Invalid Path ID Poisoning**: `CREATE /users/invalid$id!` with disallowed characters.
9. **Client Timestamp Forgery**: `CREATE /users/userA` with `createdAt` set to a past client timestamp instead of `request.time`.
10. **Immutable Field Mutation**: `UPDATE /users/userA` modifying `uid` or `createdAt` or `email`.
11. **Invalid Region Enum**: `UPDATE /users/userA` with `preferredRegion: "MARS"`.
12. **Orphaned / Cross-Owner Bookmark Write**: `CREATE /users/userA/bookmarks/vid1` signed in as `userB` or with `ownerUid: "userB"`.
