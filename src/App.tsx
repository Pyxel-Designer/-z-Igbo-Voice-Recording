/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { MyClips } from './components/MyClips';
import { PhraseList } from './components/PhraseList';
import { RecordingStudio } from './components/RecordingStudio';
import { ReviewQueue } from './components/ReviewQueue';
import { loadRecordingSheet, mergePhraseOverrides } from './lib/csv';
import { auth, signInWithGoogle, signOutUser, testConnection } from './lib/firebase';
import {
  checkIsAdminMarker,
  fetchAllContributors,
  fetchAllSharedRecordings,
  fetchContributorProfile,
  fetchPhraseFlags,
  fetchPhraseOverrides,
  saveContributorProfile,
} from './lib/recordings';
import {
  ADMIN_EMAIL,
  AppView,
  ContributorProfile,
  Phrase,
  PhraseFlag,
  PhraseFlagStatus,
  PhraseOverride,
  RecordingRecord,
  RecordingStatus,
  VoiceType,
} from './types';

interface ToastMessage {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

function OluIgboApp() {
  const [basePhrases, setBasePhrases] = useState<Phrase[]>([]);
  const [phraseOverrides, setPhraseOverrides] = useState<Map<string, PhraseOverride>>(new Map());
  const [phraseFlags, setPhraseFlags] = useState<PhraseFlag[]>([]);
  const [contributors, setContributors] = useState<ContributorProfile[]>([]);
  const [loadingPhrases, setLoadingPhrases] = useState(true);
  const [phrasesError, setPhrasesError] = useState<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [dialect, setDialect] = useState('');
  const [voiceType, setVoiceType] = useState<VoiceType>('');
  const [creditName, setCreditName] = useState('');
  const [micSetup, setMicSetup] = useState('');
  const [releaseAccepted, setReleaseAccepted] = useState(false);
  const [hasProfile, setHasProfile] = useState(false);

  const [recordings, setRecordings] = useState<RecordingRecord[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>('record');
  const [activePhraseIndex, setActivePhraseIndex] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
    },
    []
  );

  // Load static Igbo recording sheet & test Firestore connection once on mount
  useEffect(() => {
    testConnection();
    let cancelled = false;
    (async () => {
      try {
        const list = await loadRecordingSheet();
        if (!cancelled) {
          setBasePhrases(list);
          setLoadingPhrases(false);
        }
      } catch (err) {
        if (!cancelled) {
          setPhrasesError(err instanceof Error ? err.message : 'Failed to load recording sheet.');
          setLoadingPhrases(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setIsAdmin(false);
        setDisplayName('');
        setDialect('');
        setVoiceType('');
        setCreditName('');
        setMicSetup('');
        setReleaseAccepted(false);
        setHasProfile(false);
        setRecordings([]);
        setPhraseOverrides(new Map());
        setPhraseFlags([]);
        setContributors([]);
        setSyncError(null);
      }
    });
    return unsubscribe;
  }, []);

  // Load contributor profile, admin status, shared recordings, tone-mark overrides, and flags
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;

    const initialName = user.displayName || user.email?.split('@')[0] || 'Contributor';
    setDisplayName(initialName);

    const emailAdmin =
      user.emailVerified === true &&
      (user.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();

    (async () => {
      try {
        const [profile, markerAdmin, sharedList, overrides, flagsList] = await Promise.all([
          fetchContributorProfile(user.uid).catch(() => null),
          emailAdmin ? Promise.resolve(true) : checkIsAdminMarker(user.uid),
          fetchAllSharedRecordings(),
          fetchPhraseOverrides().catch(() => new Map<string, PhraseOverride>()),
          fetchPhraseFlags().catch(() => [] as PhraseFlag[]),
        ]);

        if (cancelled) return;

        const adminFlag = emailAdmin || markerAdmin;
        if (profile) {
          setDisplayName(profile.displayName);
          setDialect(profile.dialect);
          setVoiceType(profile.voiceType ?? '');
          setCreditName(profile.creditName ?? '');
          setMicSetup(profile.micSetup ?? '');
          setReleaseAccepted(profile.releaseAccepted === true);
          setHasProfile(true);
        } else {
          setHasProfile(false);
        }
        setIsAdmin(adminFlag);
        setRecordings(sharedList);
        setPhraseOverrides(overrides);
        setPhraseFlags(flagsList);
        setSyncError(null);

        if (adminFlag) {
          fetchAllContributors()
            .then((list) => {
              if (!cancelled) setContributors(list);
            })
            .catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          let msg = 'Could not load shared recordings.';
          if (err instanceof Error) {
            try {
              const parsed = JSON.parse(err.message) as { error?: string };
              msg = parsed.error || msg;
            } catch {
              msg = err.message;
            }
          }
          setSyncError(msg);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  useEffect(() => {
    if (activeView === 'review' && !isAdmin) {
      setActiveView('record');
    }
  }, [activeView, isAdmin]);

  const phrases = useMemo(
    () => mergePhraseOverrides(basePhrases, phraseOverrides),
    [basePhrases, phraseOverrides]
  );

  const phrasesById = useMemo(() => {
    const map = new Map<string, Phrase>();
    for (const p of phrases) map.set(p.phraseId, p);
    return map;
  }, [phrases]);

  const recordingsByPhrase = useMemo(() => {
    const map = new Map<string, RecordingRecord[]>();
    for (const r of recordings) {
      const list = map.get(r.phraseId);
      if (list) list.push(r);
      else map.set(r.phraseId, [r]);
    }
    return map;
  }, [recordings]);

  const openFlagsByPhrase = useMemo(() => {
    const map = new Map<string, PhraseFlag[]>();
    for (const f of phraseFlags) {
      if (f.status !== 'open') continue;
      const list = map.get(f.phraseId);
      if (list) list.push(f);
      else map.set(f.phraseId, [f]);
    }
    return map;
  }, [phraseFlags]);

  const pendingCount = useMemo(
    () => recordings.filter((r) => r.status === 'pending').length,
    [recordings]
  );

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      showToast('Could not sign in with Google. Please try again.', 'error');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      showToast('Signed out.');
    } catch {
      showToast('Could not sign out. Please try again.', 'error');
    }
  };

  const handleRecordingSubmitted = useCallback((rec: RecordingRecord) => {
    setRecordings((prev) => [rec, ...prev]);
  }, []);

  const handleRecordingUpdated = useCallback(
    (id: string, status: RecordingStatus, reviewerNote: string) => {
      setRecordings((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status, reviewerNote } : r))
      );
    },
    []
  );

  const handleRecordingDeleted = useCallback((id: string) => {
    setRecordings((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handlePhraseOverrideSaved = useCallback((override: PhraseOverride) => {
    setPhraseOverrides((prev) => {
      const next = new Map(prev);
      next.set(override.phraseId, override);
      return next;
    });
  }, []);

  const handlePhraseFlagCreated = useCallback((flag: PhraseFlag) => {
    setPhraseFlags((prev) => [flag, ...prev]);
  }, []);

  const handleFlagStatusChanged = useCallback((flagId: string, status: PhraseFlagStatus) => {
    setPhraseFlags((prev) => prev.map((f) => (f.id === flagId ? { ...f, status } : f)));
  }, []);

  const handleAcceptRelease = useCallback(
    async ({ creditName: cn, micSetup: ms }: { creditName: string; micSetup: string }) => {
      if (!user) return;
      const saved = await saveContributorProfile({
        uid: user.uid,
        displayName: displayName || user.displayName || 'Contributor',
        dialect,
        voiceType,
        creditName: cn,
        micSetup: ms,
        releaseAccepted: true,
        setReleaseTimestamp: true,
        isExisting: hasProfile,
      });
      setCreditName(saved.creditName ?? '');
      setMicSetup(saved.micSetup ?? '');
      setReleaseAccepted(true);
      setHasProfile(true);
    },
    [dialect, displayName, hasProfile, user, voiceType]
  );

  const handleJumpToRecord = useCallback((index: number) => {
    setActivePhraseIndex(index);
    setActiveView('record');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F8F4] text-[#172114] flex flex-col">
      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        user={user}
        displayName={displayName}
        isAdmin={isAdmin}
        authReady={authReady}
        pendingCount={pendingCount}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      {syncError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FDF2F2] text-[#B01919] text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">{syncError}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              aria-label="Dismiss error"
              className="p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {loadingPhrases ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-sm text-[#495446]">
            <Loader2 className="w-6 h-6 animate-spin text-[#2A850E]" />
            <span>Loading Igbo recording sheet…</span>
          </div>
        ) : phrasesError ? (
          <div className="max-w-md mx-auto py-20 px-6 text-center">
            <h1 className="text-xl font-bold text-[#172114] mb-2">Could not load phrases</h1>
            <p className="text-sm text-[#495446]">{phrasesError}</p>
          </div>
        ) : activeView === 'record' ? (
          <RecordingStudio
            phrases={phrases}
            activePhraseIndex={activePhraseIndex}
            onSelectPhraseIndex={setActivePhraseIndex}
            recordingsByPhrase={recordingsByPhrase}
            openFlagsByPhrase={openFlagsByPhrase}
            user={user}
            isAdmin={isAdmin}
            contributorName={displayName}
            dialect={dialect}
            voiceType={voiceType}
            creditName={creditName}
            micSetup={micSetup}
            releaseAccepted={releaseAccepted}
            onSignIn={handleSignIn}
            onRecordingSubmitted={handleRecordingSubmitted}
            onPhraseOverrideSaved={handlePhraseOverrideSaved}
            onPhraseFlagCreated={handlePhraseFlagCreated}
            onAcceptRelease={handleAcceptRelease}
            onToast={showToast}
          />
        ) : activeView === 'phrases' ? (
          <PhraseList
            phrases={phrases}
            recordingsByPhrase={recordingsByPhrase}
            openFlagsByPhrase={openFlagsByPhrase}
            isAdmin={isAdmin}
            onJumpToRecord={handleJumpToRecord}
            onPhraseOverrideSaved={handlePhraseOverrideSaved}
            onToast={showToast}
          />
        ) : activeView === 'mine' ? (
          <MyClips
            user={user}
            phrasesById={phrasesById}
            recordings={recordings}
            displayName={displayName}
            dialect={dialect}
            voiceType={voiceType}
            creditName={creditName}
            micSetup={micSetup}
            releaseAccepted={releaseAccepted}
            hasProfile={hasProfile}
            onSignIn={handleSignIn}
            onProfileSaved={(p) => {
              setDisplayName(p.displayName);
              setDialect(p.dialect);
              setVoiceType(p.voiceType);
              setCreditName(p.creditName);
              setMicSetup(p.micSetup);
              setReleaseAccepted(p.releaseAccepted);
              setHasProfile(true);
            }}
            onRecordingDeleted={handleRecordingDeleted}
            onToast={showToast}
          />
        ) : (
          <ReviewQueue
            phrases={phrases}
            phrasesById={phrasesById}
            recordings={recordings}
            recordingsByPhrase={recordingsByPhrase}
            flags={phraseFlags}
            contributors={contributors}
            onRecordingUpdated={handleRecordingUpdated}
            onRecordingDeleted={handleRecordingDeleted}
            onPhraseOverrideSaved={handlePhraseOverrideSaved}
            onFlagStatusChanged={handleFlagStatusChanged}
            onToast={showToast}
          />
        )}
      </main>

      {/* Subtle footer on desktop */}
      <footer className="hidden md:block border-t border-[#E7EBE1] py-5 text-center text-xs text-[#637060]">
        Ụzọ Igbo Voice Recording Studio · {phrases.length} phrases · 44.1 kHz raw mono WAV &amp; multi-voice export
      </footer>

      {/* Floating toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-18 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-32px)]"
        >
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl text-sm font-medium shadow-lg ${
              toast.tone === 'error'
                ? 'bg-[#B01919] text-white'
                : 'bg-[#172114] text-white'
            }`}
          >
            {toast.tone === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-[#9EE37B] shrink-0" />
            )}
            {toast.tone === 'error' && <AlertCircle className="w-4 h-4 shrink-0" />}
            <span className="truncate">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="ml-1 opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <OluIgboApp />
    </ErrorBoundary>
  );
}
