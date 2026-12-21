# ALIAS Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. `users/{userId}` can only be read, created, updated, or deleted by `request.auth.uid == userId` with `request.auth.token.email_verified == true`. Blanket listing of `/users` is denied.
2. `users/{userId}/books/{bookId}` can only be read, created, updated, or deleted by its verified owner (`ownerId == userId == request.auth.uid`). `ownerId`, `id`, and `createdAt` are immutable; `createdAt` and `updatedAt` must equal `request.time`.
3. `users/{userId}/books/{bookId}/chapters/{chapterId}` enforces the Master Gate (`exists()` + `get()` verifying parent book exists and belongs to `userId`).
4. `sharedBooks/{shareId}` allows direct single-document `get` only when `resource.data.isPublished == true` and `isValidId(shareId)`. Unauthenticated `list` scraping of `/sharedBooks` is denied (`list` requires `isSignedIn() && resource.data.ownerId == request.auth.uid`). Only the verified owner can create, update, or delete `sharedBooks/{shareId}`.
5. `sharedBooks/{shareId}/chapters/{chapterId}` enforces the Master Gate on `/sharedBooks/{shareId}` (`isPublished == true` for read/list; `ownerId == request.auth.uid` for writes).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Book Create**: Anonymous request writing `/users/u1/books/b1` -> DENIED.
2. **Unverified Email Write**: Auth token with `email_verified: false` creating `/users/u1/books/b1` -> DENIED.
3. **Cross-User Profile Read (PII Leak)**: User `u2` reading `/users/u1` -> DENIED.
4. **Cross-User Book List**: User `u2` listing `/users/u1/books` -> DENIED.
5. **Owner Spoofing**: User `u1` creating `/users/u1/books/b1` with `ownerId: 'u2'` -> DENIED.
6. **Shadow / Ghost Field Injection**: User `u1` updating `/users/u1/books/b1` with `{ isVerified: true }` -> DENIED (`hasOnly` check).
7. **Immutable Field Tampering**: User `u1` changing `createdAt` or `ownerId` on `/users/u1/books/b1` -> DENIED.
8. **Client Timestamp Forgery**: Creating a book with client-supplied `createdAt` not equal to `request.time` -> DENIED.
9. **ID Poisoning**: Creating `/sharedBooks/..bad..id..` or 1.5KB ID string -> DENIED (`isValidId`).
10. **Value Poisoning**: Writing a `title` > 400 chars or `paragraphs` list > 120 items -> DENIED.
11. **Shared Book Catalog Scraping**: Unauthenticated client querying `collection(db, 'sharedBooks')` (`list`) -> DENIED.
12. **Orphaned / Unauthorized Chapter Write**: Writing `/sharedBooks/share1/chapters/ch1` for a non-existent or unowned `sharedBooks/share1` -> DENIED.
