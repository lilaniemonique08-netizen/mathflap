import React, { useCallback, useEffect, useState } from 'react';
import { FirebaseError } from 'firebase/app';
import { User } from 'firebase/auth';
import { RefreshCw, Trophy, X, LogIn, LogOut, Check } from 'lucide-react';
import {
  fetchLeaderboardTop,
  LeaderboardEntry,
  sanitizeDisplayName,
  signInWithGoogle,
  signOutUser,
  submitBestScore,
} from '../game/leaderboardService';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  authReady: boolean;
  localBestScore: number;
  initialNickname: string;
  onNicknameChange: (name: string) => void;
  onCloudScoreSynced: (cloudBest: number) => void;
}

function formatAuthError(err: unknown): string | null {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return null;
      case 'auth/popup-blocked':
        return 'Popup was blocked by your browser. Allow popups for this site or open the app in a new tab, then try again.';
      case 'auth/unauthorized-domain':
        return `Domain "${window.location.hostname}" is not authorized in Firebase Auth. Add it under Authentication → Settings → Authorized domains.`;
      case 'auth/operation-not-allowed':
        return 'Google Sign-In is not enabled in Firebase Console (Authentication → Sign-in method).';
      case 'auth/network-request-failed':
        return 'Network error during sign-in. Check your connection and try again.';
      default:
        return `Sign-in failed (${err.code}). Please try again.`;
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
    return null;
  }
  return `Sign-in failed: ${msg || 'Please try again.'}`;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  onClose,
  user,
  authReady,
  localBestScore,
  initialNickname,
  onNicknameChange,
  onCloudScoreSynced,
}) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [nicknameInput, setNicknameInput] = useState(initialNickname);
  const [savingName, setSavingName] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    setNicknameInput(initialNickname);
  }, [initialNickname]);

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const list = await fetchLeaderboardTop(20);
      setEntries(list);
      if (user) {
        const mine = list.find((item) => item.uid === user.uid);
        if (mine) {
          onCloudScoreSynced(mine.score);
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      if (raw.toLowerCase().includes('quota')) {
        setListError('Daily database quota reached. Please try again tomorrow.');
      } else {
        setListError('Unable to load leaderboard right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }, [onCloudScoreSynced, user]);

  useEffect(() => {
    if (isOpen) {
      setSaveNotice(null);
      setAuthError(null);
      void loadLeaderboard();
    }
  }, [isOpen, loadLeaderboard]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setSaveNotice(null);

    let signedUser: User;
    try {
      signedUser = await signInWithGoogle();
    } catch (err) {
      const friendly = formatAuthError(err);
      if (friendly) {
        setAuthError(friendly);
      }
      setAuthBusy(false);
      return;
    }

    try {
      const defaultName = sanitizeDisplayName(
        nicknameInput || signedUser.displayName || 'Player'
      );
      setNicknameInput(defaultName);
      onNicknameChange(defaultName);

      if (localBestScore > 0 || signedUser.emailVerified) {
        const res = await submitBestScore({
          uid: signedUser.uid,
          displayName: defaultName,
          score: localBestScore,
        });
        onCloudScoreSynced(res.savedScore);
        setSaveNotice(
          res.improved
            ? `Posted best score (${res.savedScore}) to the leaderboard.`
            : 'Signed in and synced.'
        );
      }
      await loadLeaderboard();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('quota')) {
        setAuthError('Daily database quota reached. Score saved locally.');
      } else {
        setAuthError('Signed in, but could not sync score right now.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setSaveNotice(null);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveNicknameAndScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const safeName = sanitizeDisplayName(nicknameInput);
    setNicknameInput(safeName);
    onNicknameChange(safeName);
    setSavingName(true);
    setSaveNotice(null);
    setAuthError(null);
    try {
      const res = await submitBestScore({
        uid: user.uid,
        displayName: safeName,
        score: localBestScore,
      });
      onCloudScoreSynced(res.savedScore);
      setSaveNotice(`Saved as "${res.displayName}" · Best ${res.savedScore}`);
      await loadLeaderboard();
    } catch {
      setAuthError('Could not update your leaderboard profile.');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[88dvh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
            <h2
              id="leaderboard-title"
              className="font-display text-xl font-bold text-white whitespace-nowrap"
            >
              Leaderboard
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              disabled={loading}
              aria-label="Refresh leaderboard"
              title="Refresh"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close leaderboard"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Account & Score Sync Bar */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-900/60">
          {!authReady ? (
            <p className="text-xs text-slate-400">Checking player session...</p>
          ) : user ? (
            <form
              onSubmit={handleSaveNicknameAndScore}
              className="flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
                <span className="truncate">
                  Signed in · Local Best:{' '}
                  <strong className="font-math text-amber-400">
                    {localBestScore}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="nickname-input" className="sr-only">
                  Arcade nickname
                </label>
                <input
                  id="nickname-input"
                  type="text"
                  maxLength={24}
                  value={nicknameInput}
                  onChange={(e) => setNicknameInput(e.target.value)}
                  placeholder="Enter nickname"
                  className="flex-1 min-w-0 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={savingName}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-display font-bold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Check className="w-4 h-4" />
                  {savingName ? 'Saving...' : 'Save'}
                </button>
              </div>

              {saveNotice && (
                <p className="text-xs text-emerald-400">{saveNotice}</p>
              )}
            </form>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-slate-300">
                Sign in with Google to post your score ({localBestScore}).
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                disabled={authBusy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-display font-bold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4" />
                {authBusy ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          )}

          {authError && (
            <p className="mt-2.5 text-xs text-red-400 leading-relaxed">
              {authError}
            </p>
          )}
        </div>

        {/* Ranked Scores List */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {listError ? (
            <div className="py-10 text-center">
              <p className="text-sm text-red-400">{listError}</p>
              <button
                type="button"
                onClick={() => void loadLeaderboard()}
                className="mt-3 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                Try Again
              </button>
            </div>
          ) : loading && entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Loading top scores...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No scores posted yet. Play a round and claim the top spot!
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400 font-medium">
                  <th className="py-2 pr-3 w-12">Rank</th>
                  <th className="py-2 pr-3">Player</th>
                  <th className="py-2 pr-3">Tier</th>
                  <th className="py-2 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm tabular-nums">
                {entries.map((entry, idx) => {
                  const isMe = user?.uid === entry.uid;
                  return (
                    <tr
                      key={entry.uid}
                      className={
                        isMe ? 'bg-slate-800/65 text-white' : 'text-slate-200'
                      }
                    >
                      <td className="py-2.5 pr-3 font-math font-bold text-slate-400">
                        #{idx + 1}
                      </td>
                      <td className="py-2.5 pr-3 font-medium truncate max-w-[180px]">
                        {entry.displayName}
                        {isMe && (
                          <span className="ml-2 text-xs font-normal text-amber-400">
                            · You
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-slate-400 whitespace-nowrap">
                        {entry.tier}
                      </td>
                      <td className="py-2.5 text-right font-math font-bold text-amber-400">
                        {entry.score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
