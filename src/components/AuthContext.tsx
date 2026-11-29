import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase.ts';
import type { VideoAsset } from '../types/dragon9.ts';

export type EdgeRegionCode = 'TYO' | 'FRA' | 'IAD' | 'SIN' | 'LHR' | 'GRU';

export interface CreatorProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  studioName: string;
  preferredRegion: EdgeRegionCode;
}

export interface VideoBookmark {
  videoId: string;
  ownerUid: string;
  title: string;
  category: string;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profile: CreatorProfile | null;
  bookmarks: VideoBookmark[];
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  updateCreatorProfile: (patch: { studioName: string; preferredRegion: EdgeRegionCode }) => Promise<void>;
  toggleBookmark: (video: VideoAsset) => Promise<void>;
}

const VALID_REGIONS: EdgeRegionCode[] = ['TYO', 'FRA', 'IAD', 'SIN', 'LHR', 'GRU'];
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeString(val: string, maxLen: number, fallback: string): string {
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<CreatorProfile | null>(null);
  const [bookmarks, setBookmarks] = useState<VideoBookmark[]>([]);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setBookmarks([]);
      }
    });
    return () => unsub();
  }, []);

  // Sync user profile & bookmarks strictly after auth is ready and user is authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    if (!ID_REGEX.test(user.uid) || user.uid.length > 128) return;

    const userDocPath = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);

    const ensureProfile = async () => {
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const displayName = sanitizeString(user.displayName || 'Creator', 100, 'Creator');
          const email = sanitizeString(user.email || '', 200, '');
          const photoURL = user.photoURL ? user.photoURL.slice(0, 500) : '';
          const studioName = sanitizeString(`${displayName} Studio`, 100, 'dragon9 Studio');
          if (!email) return;

          await setDoc(userRef, {
            uid: user.uid,
            displayName,
            email,
            ...(photoURL ? { photoURL } : {}),
            studioName,
            preferredRegion: 'IAD' as EdgeRegionCode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userDocPath);
      }
    };

    void ensureProfile().catch((err) => {
      setAuthError(err instanceof Error ? err.message : 'Failed to initialize user profile.');
    });

    const unsubProfile = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setProfile({
            uid: String(data.uid || user.uid),
            displayName: String(data.displayName || user.displayName || 'Creator'),
            email: String(data.email || user.email || ''),
            photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
            studioName: String(data.studioName || 'dragon9 Studio'),
            preferredRegion: VALID_REGIONS.includes(data.preferredRegion)
              ? (data.preferredRegion as EdgeRegionCode)
              : 'IAD',
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, userDocPath);
      }
    );

    const bookmarksPath = `users/${user.uid}/bookmarks`;
    const bookmarksQuery = query(
      collection(db, 'users', user.uid, 'bookmarks'),
      where('ownerUid', '==', user.uid)
    );

    const unsubBookmarks = onSnapshot(
      bookmarksQuery,
      (snap) => {
        const items: VideoBookmark[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            videoId: String(data.videoId || d.id),
            ownerUid: String(data.ownerUid || user.uid),
            title: String(data.title || ''),
            category: String(data.category || ''),
          };
        });
        setBookmarks(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, bookmarksPath);
      }
    );

    return () => {
      unsubProfile();
      unsubBookmarks();
    };
  }, [authReady, user]);

  const signInWithGoogle = async (): Promise<User | null> => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Google Sign-In failed.';
      setAuthError(msg);
      return null;
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const updateCreatorProfile = async (patch: {
    studioName: string;
    preferredRegion: EdgeRegionCode;
  }) => {
    if (!user) return;
    const userDocPath = `users/${user.uid}`;
    const studioName = sanitizeString(patch.studioName, 100, 'dragon9 Studio');
    const preferredRegion: EdgeRegionCode = VALID_REGIONS.includes(patch.preferredRegion)
      ? patch.preferredRegion
      : 'IAD';
    const displayName = sanitizeString(user.displayName || profile?.displayName || 'Creator', 100, 'Creator');

    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName,
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
        studioName,
        preferredRegion,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userDocPath);
    }
  };

  const toggleBookmark = async (video: VideoAsset) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (!ID_REGEX.test(video.id) || video.id.length > 128) return;

    const bookmarkPath = `users/${user.uid}/bookmarks/${video.id}`;
    const bookmarkRef = doc(db, 'users', user.uid, 'bookmarks', video.id);
    const exists = bookmarks.some((b) => b.videoId === video.id);

    try {
      if (exists) {
        await deleteDoc(bookmarkRef);
      } else {
        await setDoc(bookmarkRef, {
          videoId: video.id,
          ownerUid: user.uid,
          title: sanitizeString(video.title, 200, 'Untitled Video'),
          category: sanitizeString(video.category, 64, 'Cinematography'),
          savedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, exists ? OperationType.DELETE : OperationType.CREATE, bookmarkPath);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profile,
        bookmarks,
        signingIn,
        authError,
        clearAuthError: () => setAuthError(null),
        signInWithGoogle,
        signOutUser,
        updateCreatorProfile,
        toggleBookmark,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside FirebaseProvider.');
  }
  return ctx;
}
