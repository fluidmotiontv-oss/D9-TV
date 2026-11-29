/**
 * Verification specification test cases for dragon9 Firestore security rules.
 * Maps the 12 adversarial Dirty Dozen payloads to expected PERMISSION_DENIED outcomes.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Profile Read',
    operation: 'get',
    path: '/users/userA',
    authUid: null,
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-User Profile Read',
    operation: 'get',
    path: '/users/userA',
    authUid: 'userB',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'User Collection Scrape',
    operation: 'list',
    path: '/users',
    authUid: 'userA',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: false,
    payload: { uid: 'userA', displayName: 'A', email: 'a@example.com', studioName: 'S', preferredRegion: 'IAD' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Create',
    operation: 'create',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { uid: 'userB', displayName: 'A', email: 'a@example.com', studioName: 'S', preferredRegion: 'IAD' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection',
    operation: 'create',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { uid: 'userA', displayName: 'A', email: 'a@example.com', studioName: 'S', preferredRegion: 'IAD', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Oversized Studio Name',
    operation: 'create',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { uid: 'userA', displayName: 'A', email: 'a@example.com', studioName: 'X'.repeat(150), preferredRegion: 'IAD' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Invalid Path ID Poisoning',
    operation: 'create',
    path: '/users/invalid$id!',
    authUid: 'invalid$id!',
    emailVerified: true,
    payload: { uid: 'invalid$id!', displayName: 'A', email: 'a@example.com', studioName: 'S', preferredRegion: 'IAD' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { uid: 'userA', displayName: 'A', email: 'a@example.com', studioName: 'S', preferredRegion: 'IAD', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable Field Mutation',
    operation: 'update',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { email: 'spoof@example.com' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid Region Enum',
    operation: 'update',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { preferredRegion: 'MARS' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-Owner Bookmark Write',
    operation: 'create',
    path: '/users/userA/bookmarks/d9-tokyo-rain',
    authUid: 'userB',
    emailVerified: true,
    payload: { videoId: 'd9-tokyo-rain', ownerUid: 'userB', title: 'Test', category: 'Cinematography' },
    expected: 'PERMISSION_DENIED',
  },
];
