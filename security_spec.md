# Math Flap Security Specification

## 1. Data Invariants
1. **Zero PII in Public Leaderboard**: `/leaderboard/{userId}` documents contain only `uid`, `displayName`, `score`, `tier`, `isPublic`, `createdAt`, and `updatedAt`. Emails and auth tokens are never persisted to Firestore.
2. **One Entry Per Player**: Document ID `{userId}` must match `request.auth.uid` and `data.uid`, and the user's email must be verified (`request.auth.token.email_verified == true`).
3. **Monotonic Score Progression**: Scores are bounded integers (`0 <= score <= 10000`) and updates only allow keeping or improving a personal best (`incoming().score >= existing().score`).
4. **Strict Schema & Immutability**: Exact key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), immutable `uid`, `isPublic`, and `createdAt`, and server-enforced timestamps (`request.time`).
5. **Bounded Public Queries**: `list` queries require `resource.data.isPublic == true` and enforce `request.query.limit <= 25`.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Create `/leaderboard/userA` with `request.auth == null`.
2. **Unverified Email Write**: Create `/leaderboard/userA` with `request.auth.token.email_verified == false`.
3. **Identity Spoofing (Path Mismatch)**: UserA attempts to create `/leaderboard/userB` with `uid: "userB"`.
4. **Identity Spoofing (Field Mismatch)**: UserA attempts to create `/leaderboard/userA` with `uid: "userB"`.
5. **Shadow / Ghost Field Injection**: UserA attempts to create `/leaderboard/userA` with an extra field `isAdmin: true` or `email: "a@b.com"`.
6. **Oversized Display Name**: UserA sends `displayName` of 25+ characters or invalid characters (`<script>`).
7. **Invalid ID Poisoning**: UserA attempts to read/write `/leaderboard/bad$id!with*symbols`.
8. **Score Tampering (Negative or Unbounded)**: UserA submits `score: -5` or `score: 999999` or `score: "100"` (string).
9. **Tier Tampering**: UserA submits `tier: "GodMode"` instead of `Beginner | Easy | Medium | Hard`.
10. **Timestamp Spoofing**: UserA submits a client-forged `createdAt` or `updatedAt` instead of `request.time`.
11. **Score Downgrade / Immutable Field Mutation**: On update, UserA tries to change `uid`, `createdAt`, or `isPublic: false`, or submit a lower score (`incoming.score < existing.score`).
12. **Unbounded Scraping Query**: Client runs `list` on `/leaderboard` without `limit <= 25` (e.g., `limit(500)` or no limit).
