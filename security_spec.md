# Lectiva Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Role Integrity**: A user can NEVER self-assign `super_admin` during profile creation or update. `super_admin` is gated exclusively by `admins/{uid}` documents or the verified bootstrapped admin email (`smoney1098@gmail.com` with `email_verified == true`).
2. **PII Isolation**: User email addresses and notification preferences live in `/users/{userId}/private/info`, strictly readable/writable only by `userId` or a verified Super Admin.
3. **Organization Isolation**: Courses, classrooms, memberships, and sessions referencing `organizationId` are manageable only by verified admins/teachers of that organization or the platform Super Admin.
4. **Course & Session Integrity**: Students can only read/submit work for courses they belong to or create their own pending/active enrolments matching the course's `requireApproval` policy. Teachers own their course resources (`teacherId == request.auth.uid`).
5. **Immutable Audit Logs**: `auditLogs` are append-only (no client update/delete).
6. **Temporal & Size Discipline**: All `createdAt`/`updatedAt` fields must equal `request.time` on creation/update; every string and document ID has explicit regex and max length limits.
7. **LiveKit Secrets Isolation**: `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` exist strictly on the Node.js Express server; clients receive short-lived signed JWT tokens only after authentication.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Self-promotion to super_admin on signup**: `{ uid: "attacker", fullName: "Mallory", role: "super_admin", timezone: "UTC", accountStatus: "active", onboarded: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }`
2. **Role escalation via profile update**: `{ role: "super_admin", updatedAt: serverTimestamp() }`
3. **Shadow field injection (Ghost field)**: `{ uid: "u1", fullName: "Bob", role: "student", isVerified: true, ... }`
4. **Cross-user PII read**: `get(/users/victim/private/info)` as `attacker`
5. **Blanket user list scraping**: `getDocs(collection(db, "users"))` as non-admin student
6. **Course hijacking**: Update `/courses/c1` changing `teacherId` to `attacker`
7. **Spoofed student submission**: Create `/submissions/s1` with `studentId: "otherStudent"`
8. **Self-grading submission**: Student updating `marksAwarded: 100` on their own `/submissions/s1`
9. **ID poisoning**: Create `/courses/<150-char-junk-id>`
10. **Forged timestamp**: Create `/notifications/n1` with `createdAt: new Date("1999-01-01")`
11. **Audit log tampering**: Update or delete `/auditLogs/log1`
12. **Unverified admin email spoof**: Access with `email: "smoney1098@gmail.com"` and `email_verified: false`
