/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { AuthPage } from './components/AuthPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { LandingPage } from './components/LandingPage';
import { MyClips } from './components/MyClips';
import { PhraseList } from './components/PhraseList';
import { RecordingBriefModal } from './components/RecordingBriefModal';
import { RecordingStudio } from './components/RecordingStudio';
import { ReviewQueue } from './components/ReviewQueue';
import { loadRecordingSheet, mergePhraseOverrides } from './lib/csv';
import {
  auth,
  consumeGoogleRedirectResult,
  signOutUser,
  testConnection,
} from './lib/firebase';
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
  AgeGroup,
  AppView,
  ContributorProfile,
  Phrase,
  PhraseFlag,
  PhraseFlagStatus,
  PhraseOverride,
  PILOT_PHRASE_IDS,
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
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [adminRedirectError, setAdminRedirectError] = useState<unknown>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [dialect, setDialect] = useState('');
  const [voiceType, setVoiceType] = useState<VoiceType>('');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('');
  const [creditName, setCreditName] = useState('');
  const [micSetup, setMicSetup] = useState('');
  const [releaseAccepted, setReleaseAccepted] = useState(false);
  const [hasProfile, setHasProfile] = useState(false);

  const [recordings, setRecordings] = useState<RecordingRecord[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>(() => {
    const p = window.location.pathname.toLowerCase();
    if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
    if (p === '/signup' || p === '/login' || p === '/signin') return 'auth';
    return 'home';
  });
  const returnViewRef = useRef<AppView>('record');
  const [activePhraseIndex, setActivePhraseIndex] = useState(0);
  const [showGuide, setShowGuide] = useState(false);
  const [requestedUnitFilter, setRequestedUnitFilter] = useState<{
    value: string;
    nonce: number;
  } | null>(null);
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

  // Load static Igbo recording sheet, consume any mobile Google redirect result, & test Firestore once on mount
  useEffect(() => {
    testConnection();
    consumeGoogleRedirectResult()
      .then((res) => {
        if (res?.user) {
          showToast('Checking reviewer permissions…', 'success');
        }
      })
      .catch((err) => {
        setAdminRedirectError(err);
      });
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
  }, [showToast]);

  // Auth readiness gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setIsAdmin(false);
        setUsername('');
        setDisplayName('');
        setDialect('');
        setVoiceType('');
        setAgeGroup('');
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
    if (!authReady || !user) {
      setCheckingAdmin(false);
      return;
    }
    let cancelled = false;

    const initialName = user.displayName || user.email?.split('@')[0] || 'Contributor';
    setDisplayName(initialName);

    const emailAdmin =
      user.emailVerified === true &&
      (user.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();

    const markerAdminPromise = emailAdmin
      ? Promise.resolve(true)
      : checkIsAdminMarker(user.uid).catch(() => false);

    if (emailAdmin) {
      setIsAdmin(true);
      setCheckingAdmin(false);
    } else {
      setCheckingAdmin(true);
      markerAdminPromise.then((markerAdmin) => {
        if (!cancelled) {
          setIsAdmin(markerAdmin);
          setCheckingAdmin(false);
        }
      });
    }

    (async () => {
      try {
        const [profile, markerAdmin, sharedList, overrides, flagsList] = await Promise.all([
          fetchContributorProfile(user.uid).catch(() => null),
          markerAdminPromise,
          fetchAllSharedRecordings(),
          fetchPhraseOverrides().catch(() => new Map<string, PhraseOverride>()),
          fetchPhraseFlags().catch(() => [] as PhraseFlag[]),
        ]);

        if (cancelled) return;

        const adminFlag = emailAdmin || markerAdmin;
        if (profile) {
          setUsername(profile.username ?? '');
          setDisplayName(profile.displayName);
          setDialect(profile.dialect);
          setVoiceType(profile.voiceType ?? '');
          setAgeGroup(profile.ageGroup ?? '');
          setCreditName(profile.creditName ?? '');
          setMicSetup(profile.micSetup ?? '');
          setReleaseAccepted(profile.releaseAccepted === true);
          setHasProfile(true);
        } else {
          setHasProfile(false);
        }
        setIsAdmin(adminFlag);
        setCheckingAdmin(false);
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

  // Sync browser URL popstate for hidden /admin and /signup routes
  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname.toLowerCase();
      if (p === '/admin' || p.startsWith('/admin/')) {
        setActiveView(isAdmin ? 'review' : 'admin');
      } else if (p === '/signup' || p === '/login' || p === '/signin') {
        setActiveView('auth');
      } else {
        setActiveView('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isAdmin]);

  // Automatically open Review Queue once signed in as admin via /admin
  useEffect(() => {
    if (activeView === 'admin' && isAdmin) {
      setActiveView('review');
    } else if (activeView === 'review' && !isAdmin) {
      setActiveView('home');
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

  const recordedPhraseCount = useMemo(() => {
    let count = 0;
    for (const p of phrases) {
      if ((recordingsByPhrase.get(p.phraseId)?.length ?? 0) > 0) count++;
    }
    return count;
  }, [phrases, recordingsByPhrase]);

  const approvedPhraseCount = useMemo(() => {
    let count = 0;
    for (const p of phrases) {
      if ((recordingsByPhrase.get(p.phraseId) ?? []).some((r) => r.status === 'approved')) count++;
    }
    return count;
  }, [phrases, recordingsByPhrase]);

  const pilotRecordedCount = useMemo(() => {
    let count = 0;
    for (const id of PILOT_PHRASE_IDS) {
      const takes = recordingsByPhrase.get(id) ?? [];
      const mine = user ? takes.filter((t) => t.contributorUid === user.uid) : takes;
      if (mine.length > 0) count++;
    }
    return count;
  }, [recordingsByPhrase, user]);

  const navigateView = useCallback((view: AppView) => {
    setActiveView(view);
    if (view !== 'admin' && view !== 'auth' && window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSignIn = useCallback(() => {
    setActiveView((prev) => {
      if (prev !== 'auth' && prev !== 'admin') {
        returnViewRef.current = prev;
      }
      return 'auth';
    });
    if (window.location.pathname !== '/signup') {
      window.history.pushState({}, '', '/signup');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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
        ageGroup,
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
    [ageGroup, dialect, displayName, hasProfile, user, voiceType]
  );

  const handleJumpToRecord = useCallback((index: number) => {
    setActivePhraseIndex(index);
    setActiveView('record');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenPhrase = useCallback(
    (phraseId: string) => {
      const idx = phrases.findIndex((p) => p.phraseId === phraseId);
      setActivePhraseIndex(idx >= 0 ? idx : 0);
      setActiveView('record');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [phrases]
  );

  const handleStartPilot = useCallback(() => {
    const firstOpenId =
      PILOT_PHRASE_IDS.find((id) => {
        const takes = recordingsByPhrase.get(id) ?? [];
        const mine = user ? takes.filter((t) => t.contributorUid === user.uid) : takes;
        return mine.length === 0;
      }) ?? PILOT_PHRASE_IDS[0];
    const idx = phrases.findIndex((p) => p.phraseId === firstOpenId);
    setShowGuide(false);
    setRequestedUnitFilter({ value: 'pilot', nonce: Date.now() });
    setActivePhraseIndex(idx >= 0 ? idx : 0);
    setActiveView('record');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [phrases, recordingsByPhrase, user]);

  const handleOpenStudio = useCallback(() => {
    setActiveView('record');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F8F4] text-[#172114] flex flex-col">
      <Header
        activeView={activeView}
        onSelectView={navigateView}
        user={user}
        username={username}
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
        ) : activeView === 'auth' ? (
          <AuthPage
            initialMode="signup"
            onBack={() => navigateView(returnViewRef.current || 'home')}
            onProfileCreated={(profile) => {
              setUsername(profile.username ?? '');
              setDisplayName(profile.displayName);
              setDialect(profile.dialect);
              setVoiceType(profile.voiceType ?? '');
              setAgeGroup(profile.ageGroup ?? '');
              setCreditName(profile.creditName ?? profile.displayName);
              setMicSetup(profile.micSetup ?? '');
              setReleaseAccepted(false);
              setHasProfile(true);
            }}
            onSignedIn={(msg) => {
              showToast(msg, 'success');
              navigateView(returnViewRef.current || 'record');
            }}
          />
        ) : activeView === 'admin' ? (
          <AdminPortal
            user={user}
            username={username}
            authReady={authReady}
            checkingAdmin={checkingAdmin}
            isAdmin={isAdmin}
            redirectError={adminRedirectError}
            onClearRedirectError={() => setAdminRedirectError(null)}
            onGoHome={() => navigateView('home')}
            onToast={showToast}
          />
        ) : activeView === 'home' ? (
          <LandingPage
            phrases={phrases}
            recordedPhraseCount={recordedPhraseCount}
            approvedPhraseCount={approvedPhraseCount}
            user={user}
            onStartPilot={handleStartPilot}
            onOpenStudio={handleOpenStudio}
            onOpenPhrase={handleOpenPhrase}
            onBrowsePhrases={() => navigateView('phrases')}
            onOpenGuide={() => setShowGuide(true)}
            onSignIn={handleSignIn}
          />
        ) : activeView === 'record' ? (
          <RecordingStudio
            phrases={phrases}
            activePhraseIndex={activePhraseIndex}
            onSelectPhraseIndex={setActivePhraseIndex}
            recordingsByPhrase={recordingsByPhrase}
            openFlagsByPhrase={openFlagsByPhrase}
            user={user}
            isAdmin={isAdmin}
            contributorUsername={username}
            contributorName={displayName}
            dialect={dialect}
            voiceType={voiceType}
            ageGroup={ageGroup}
            creditName={creditName}
            micSetup={micSetup}
            releaseAccepted={releaseAccepted}
            onSignIn={handleSignIn}
            onRecordingSubmitted={handleRecordingSubmitted}
            onPhraseOverrideSaved={handlePhraseOverrideSaved}
            onPhraseFlagCreated={handlePhraseFlagCreated}
            onAcceptRelease={handleAcceptRelease}
            onToast={showToast}
            requestedUnitFilter={requestedUnitFilter}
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
            username={username}
            displayName={displayName}
            dialect={dialect}
            voiceType={voiceType}
            ageGroup={ageGroup}
            creditName={creditName}
            micSetup={micSetup}
            releaseAccepted={releaseAccepted}
            hasProfile={hasProfile}
            onSignIn={handleSignIn}
            onProfileSaved={(p) => {
              setDisplayName(p.displayName);
              setDialect(p.dialect);
              setVoiceType(p.voiceType);
              setAgeGroup(p.ageGroup);
              setCreditName(p.creditName);
              setMicSetup(p.micSetup);
              setReleaseAccepted(p.releaseAccepted);
              setHasProfile(true);
            }}
            onRecordingDeleted={handleRecordingDeleted}
            onToast={showToast}
          />
        ) : activeView === 'review' && isAdmin ? (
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
        ) : null}
      </main>

      {/* Subtle footer on desktop */}
      <footer className="hidden md:block border-t border-[#E7EBE1] py-5 text-center text-xs text-[#637060]">
        <span>
          Ụzọ Igbo Voice Recording Studio · {phrases.length} phrases · 44.1 kHz raw mono WAV &amp; multi-voice export
        </span>
        <span className="mx-2 text-[#CBD2C4]" aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="hover:text-[#2A850E] underline underline-offset-2 cursor-pointer transition-colors"
        >
          Recording brief
        </button>
      </footer>

      {showGuide && (
        <RecordingBriefModal
          onClose={() => setShowGuide(false)}
          onStartPilot={handleStartPilot}
          pilotRecordedCount={pilotRecordedCount}
          pilotTotal={PILOT_PHRASE_IDS.length}
        />
      )}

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
