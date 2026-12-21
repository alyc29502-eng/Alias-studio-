/**
 * Verification suite specification for ALIAS Firestore Security Rules.
 * Covers all 12 Dirty Dozen attack payloads documented in security_spec.md.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated Book Create', target: '/users/u1/books/b1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified Email Write', target: '/users/u1/books/b1', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Cross-User Profile Read (PII Leak)', target: '/users/u1', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Cross-User Book List', target: '/users/u1/books', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Owner Spoofing', target: '/users/u1/books/b1', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Shadow / Ghost Field Injection', target: '/users/u1/books/b1', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Immutable Field Tampering', target: '/users/u1/books/b1', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Client Timestamp Forgery', target: '/users/u1/books/b1', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'ID Poisoning', target: '/sharedBooks/invalid id', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Value Poisoning (>400 title)', target: '/users/u1/books/b1', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Shared Book Catalog Scraping (unauth list)', target: '/sharedBooks', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Orphaned / Unowned Chapter Write', target: '/sharedBooks/s1/chapters/c1', expected: 'PERMISSION_DENIED' },
] as const;
