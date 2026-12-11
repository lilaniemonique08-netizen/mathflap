import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { signInWithPopup, signOut, User } from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { DifficultyTier, getDifficultyTier } from './mathGenerator';

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  score: number;
  tier: DifficultyTier;
  isPublic: boolean;
}

const LEADERBOARD_COLLECTION = 'leaderboard';
const MAX_DISPLAY_NAME_LEN = 24;
const MAX_SCORE = 10000;

export function sanitizeDisplayName(raw: string | null | undefined): string {
  const cleaned = (raw ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DISPLAY_NAME_LEN);
  return cleaned.length > 0 ? cleaned : 'Player';
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function fetchLeaderboardTop(
  maxEntries = 20
): Promise<LeaderboardEntry[]> {
  const boundedLimit = Math.max(1, Math.min(25, maxEntries));
  try {
    const q = query(
      collection(db, LEADERBOARD_COLLECTION),
      where('score', '>=', 0),
      orderBy('score', 'desc'),
      limit(boundedLimit)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((snap) => {
      const data = snap.data();
      return {
        uid: String(data.uid ?? snap.id),
        displayName: String(data.displayName ?? 'Player'),
        score: typeof data.score === 'number' ? data.score : 0,
        tier: (data.tier as DifficultyTier) ?? 'Beginner',
        isPublic: Boolean(data.isPublic),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, LEADERBOARD_COLLECTION);
  }
}

export async function fetchPlayerEntry(
  uid: string
): Promise<LeaderboardEntry | null> {
  const path = `${LEADERBOARD_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, LEADERBOARD_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid ?? snap.id),
      displayName: String(data.displayName ?? 'Player'),
      score: typeof data.score === 'number' ? data.score : 0,
      tier: (data.tier as DifficultyTier) ?? 'Beginner',
      isPublic: Boolean(data.isPublic),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface SubmitScoreResult {
  savedScore: number;
  improved: boolean;
  displayName: string;
}

export async function submitBestScore(params: {
  uid: string;
  displayName: string;
  score: number;
}): Promise<SubmitScoreResult> {
  const uid = params.uid;
  const path = `${LEADERBOARD_COLLECTION}/${uid}`;
  const docRef = doc(db, LEADERBOARD_COLLECTION, uid);
  const clampedScore = Math.max(
    0,
    Math.min(MAX_SCORE, Math.floor(params.score))
  );
  const safeName = sanitizeDisplayName(params.displayName);

  let existingEntry: LeaderboardEntry | null = null;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      existingEntry = {
        uid: String(data.uid ?? uid),
        displayName: String(data.displayName ?? 'Player'),
        score: typeof data.score === 'number' ? data.score : 0,
        tier: (data.tier as DifficultyTier) ?? 'Beginner',
        isPublic: Boolean(data.isPublic),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingEntry) {
    const tier = getDifficultyTier(clampedScore);
    try {
      await setDoc(docRef, {
        uid,
        displayName: safeName,
        score: clampedScore,
        tier,
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        savedScore: clampedScore,
        improved: true,
        displayName: safeName,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const nextBest = Math.max(existingEntry.score, clampedScore);
  const improved = clampedScore > existingEntry.score;
  const nameChanged = safeName !== existingEntry.displayName;

  if (!improved && !nameChanged) {
    return {
      savedScore: existingEntry.score,
      improved: false,
      displayName: existingEntry.displayName,
    };
  }

  const nextTier = getDifficultyTier(nextBest);
  try {
    await updateDoc(docRef, {
      displayName: safeName,
      score: nextBest,
      tier: nextTier,
      updatedAt: serverTimestamp(),
    });
    return {
      savedScore: nextBest,
      improved,
      displayName: safeName,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
