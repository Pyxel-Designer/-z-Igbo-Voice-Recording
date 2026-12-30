import type { User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Flag,
  Loader2,
  Mic,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BALANCED_SAMPLE_RATE,
  COMPACT_SAMPLE_RATE,
  DEFAULT_SAMPLE_RATE,
  formatBytes,
  formatDuration,
  formatPeakLevelBadge,
  formatSampleRate,
  isBluetoothMicLabel,
  MAX_CAPTURE_SECONDS,
  pickSupportedMimeType,
  PreferredSampleRate,
  processAudioToWav,
} from '../lib/audio';
import { formatLessonLabel, formatUnitLabel } from '../lib/csv';
import { downloadBlob } from '../lib/export';
import { submitRecording } from '../lib/recordings';
import {
  AGE_GROUP_OPTIONS,
  AgeGroup,
  DIALECT_SUGGESTIONS,
  EncodedTake,
  Phrase,
  PhraseFlag,
  PhraseOverride,
  PILOT_PHRASE_IDS,
  PILOT_PHRASE_SET,
  RecordingRecord,
  VALIDATION,
  VOICE_TYPE_LABEL_MAP,
  VOICE_TYPE_OPTIONS,
  VoiceType,
} from '../types';
import { AudioPlayButton } from './AudioPlayButton';
import { FlagPhraseModal } from './FlagPhraseModal';
import { LiveWaveformCanvas } from './LiveWaveformCanvas';
import { PhraseEditorModal } from './PhraseEditorModal';
import { RecordingBriefModal } from './RecordingBriefModal';
import { ReleaseConsentModal } from './ReleaseConsentModal';

interface RecordingStudioProps {
  phrases: Phrase[];
  activePhraseIndex: number;
  onSelectPhraseIndex: (index: number) => void;
  recordingsByPhrase: Map<string, RecordingRecord[]>;
  openFlagsByPhrase: Map<string, PhraseFlag[]>;
  user: User | null;
  isAdmin: boolean;
  contributorUsername?: string;
  contributorName: string;
  dialect: string;
  voiceType: VoiceType;
  ageGroup: AgeGroup;
  creditName: string;
  micSetup: string;
  releaseAccepted: boolean;
  onSignIn: () => void;
  onRecordingSubmitted: (rec: RecordingRecord) => void;
  onPhraseOverrideSaved: (override: PhraseOverride) => void;
  onPhraseFlagCreated: (flag: PhraseFlag) => void;
  onAcceptRelease: (params: { creditName: string; micSetup: string }) => Promise<void>;
  onToast: (message: string, tone?: 'success' | 'error') => void;
  requestedUnitFilter?: { value: string; nonce: number } | null;
}

function dbToPercent(db: number): number {
  const clamped = Math.max(-42, Math.min(0, db));
  return ((clamped + 42) / 42) * 100;
}

export function RecordingStudio({
  phrases,
  activePhraseIndex,
  onSelectPhraseIndex,
  recordingsByPhrase,
  openFlagsByPhrase,
  user,
  isAdmin,
  contributorUsername,
  contributorName,
  dialect,
  voiceType,
  ageGroup,
  creditName,
  micSetup,
  releaseAccepted,
  onSignIn,
  onRecordingSubmitted,
  onPhraseOverrideSaved,
  onPhraseFlagCreated,
  onAcceptRelease,
  onToast,
  requestedUnitFilter,
}: RecordingStudioProps) {
  const activePhrase = phrases[activePhraseIndex] ?? phrases[0];

  // Queue & audio capture settings
  const [unitFilter, setUnitFilter] = useState<string>(requestedUnitFilter?.value ?? 'all');

  useEffect(() => {
    if (requestedUnitFilter?.value) {
      setUnitFilter(requestedUnitFilter.value);
    }
  }, [requestedUnitFilter?.nonce, requestedUnitFilter?.value]);
  const [skipRecorded, setSkipRecorded] = useState<boolean>(true);
  const [trimSilence, setTrimSilence] = useState<boolean>(false);
  const [normalizeLevel, setNormalizeLevel] = useState<boolean>(false);
  const [rawCapture, setRawCapture] = useState<boolean>(true);
  const [preferredSampleRate, setPreferredSampleRate] =
    useState<PreferredSampleRate>(DEFAULT_SAMPLE_RATE);

  // Modals & welcome card state
  const [showBrief, setShowBrief] = useState(false);
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [editingPhrase, setEditingPhrase] = useState(false);
  const [flaggingPhrase, setFlaggingPhrase] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('uzo_welcome_hidden') === '1';
    } catch {
      return false;
    }
  });

  // Per-take speaker tags
  const [takeDialect, setTakeDialect] = useState(dialect);
  const [takeVoiceType, setTakeVoiceType] = useState<VoiceType>(voiceType);
  const [takeAgeGroup, setTakeAgeGroup] = useState<AgeGroup>(ageGroup);

  useEffect(() => {
    setTakeDialect(dialect);
  }, [dialect]);

  useEffect(() => {
    setTakeVoiceType(voiceType);
  }, [voiceType]);

  useEffect(() => {
    setTakeAgeGroup(ageGroup);
  }, [ageGroup]);

  // Recorder state
  const [recorderPhase, setRecorderPhase] = useState<'idle' | 'recording' | 'processing' | 'ready'>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [livePeakDb, setLivePeakDb] = useState(-48);
  const [liveHoldDb, setLiveHoldDb] = useState(-48);
  const [micError, setMicError] = useState<string | null>(null);
  const [bluetoothWarning, setBluetoothWarning] = useState<string | null>(null);
  const [bluetoothUsedForTake, setBluetoothUsedForTake] = useState(false);
  const [rawBlob, setRawBlob] = useState<Blob | null>(null);
  const [rawSourceLabel, setRawSourceLabel] = useState('mic');
  const [encodedTake, setEncodedTake] = useState<EncodedTake | null>(null);
  const [speakerNote, setSpeakerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Preview audio playback & live analyser
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewAnalyser, setPreviewAnalyser] = useState<AnalyserNode | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewCtxRef = useRef<AudioContext | null>(null);

  // Refs for live recording & analyser
  const [recordAnalyser, setRecordAnalyser] = useState<AnalyserNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const holdPeakRef = useRef<number>(-48);
  const startedAtRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const units = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of phrases) {
      if (!seen.has(p.unitId)) {
        seen.add(p.unitId);
        list.push(p.unitId);
      }
    }
    return list;
  }, [phrases]);

  // Summarize speaker coverage per unit so volunteers can pick cohesive whole units
  const unitCoverage = useMemo(() => {
    const map = new Map<string, { total: number; recorded: number; primarySpeaker: string }>();
    for (const u of units) {
      const unitPhrases = phrases.filter((p) => p.unitId === u);
      const speakerCounts = new Map<string, number>();
      let recorded = 0;
      for (const p of unitPhrases) {
        const takes = recordingsByPhrase.get(p.phraseId) ?? [];
        if (takes.length > 0) {
          recorded++;
          for (const t of takes) {
            speakerCounts.set(t.contributorName, (speakerCounts.get(t.contributorName) ?? 0) + 1);
          }
        }
      }
      let primarySpeaker = '';
      let maxCount = 0;
      for (const [name, c] of speakerCounts.entries()) {
        if (c > maxCount) {
          maxCount = c;
          primarySpeaker = name.split(' ')[0];
        }
      }
      map.set(u, { total: unitPhrases.length, recorded, primarySpeaker });
    }
    return map;
  }, [phrases, recordingsByPhrase, units]);

  // 5-clip pilot tracking for the signed-in contributor (or global when signed out)
  const pilotStats = useMemo(() => {
    let recorded = 0;
    let approved = 0;
    for (const id of PILOT_PHRASE_IDS) {
      const takes = recordingsByPhrase.get(id) ?? [];
      const mine = user ? takes.filter((t) => t.contributorUid === user.uid) : takes;
      if (mine.length > 0) recorded++;
      if (mine.some((t) => t.status === 'approved')) approved++;
    }
    return { total: PILOT_PHRASE_IDS.length, recorded, approved };
  }, [recordingsByPhrase, user]);

  const queuePhrases = useMemo(() => {
    return phrases
      .map((phrase, index) => ({ phrase, index }))
      .filter(({ phrase }) => {
        if (unitFilter === 'pilot') return PILOT_PHRASE_SET.has(phrase.phraseId);
        return unitFilter === 'all' || phrase.unitId === unitFilter;
      });
  }, [phrases, unitFilter]);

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

  const activePhraseTakes = useMemo(
    () => (activePhrase ? recordingsByPhrase.get(activePhrase.phraseId) ?? [] : []),
    [activePhrase, recordingsByPhrase]
  );

  const activePhraseFlags = useMemo(
    () => (activePhrase ? openFlagsByPhrase.get(activePhrase.phraseId) ?? [] : []),
    [activePhrase, openFlagsByPhrase]
  );

  const stopPreviewAudio = useCallback(() => {
    if (previewAudioRef.current) {
      const el = previewAudioRef.current;
      previewAudioRef.current = null;
      el.onended = null;
      el.ontimeupdate = null;
      el.onerror = null;
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // ignore teardown errors
      }
    }
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => {});
      previewCtxRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewAnalyser(null);
    setIsPlayingPreview(false);
    setPreviewProgress(0);
  }, []);

  const cleanupStream = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setRecordAnalyser(null);
  }, []);

  // Reset draft take when switching phrases
  useEffect(() => {
    stopPreviewAudio();
    if (recorderPhase === 'recording' && mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    cleanupStream();
    setRecorderPhase('idle');
    setRawBlob(null);
    setEncodedTake(null);
    setElapsedMs(0);
    setLivePeakDb(-48);
    setLiveHoldDb(-48);
    holdPeakRef.current = -48;
    setMicError(null);
    setSpeakerNote('');
    setBluetoothUsedForTake(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePhraseIndex]);

  useEffect(() => {
    return () => {
      stopPreviewAudio();
      cleanupStream();
    };
  }, [stopPreviewAudio, cleanupStream]);

  // Re-encode when trim / normalize / sample rate changes on an existing raw blob
  useEffect(() => {
    if (!rawBlob || recorderPhase !== 'ready') return;
    let cancelled = false;
    (async () => {
      try {
        const nextTake = await processAudioToWav(rawBlob, {
          trimSilence,
          normalize: normalizeLevel,
          sourceLabel: rawSourceLabel,
          preferredSampleRate,
          bluetoothDetected: bluetoothUsedForTake,
        });
        if (!cancelled) {
          stopPreviewAudio();
          setEncodedTake(nextTake);
        }
      } catch (err) {
        if (!cancelled) {
          setMicError(err instanceof Error ? err.message : 'Could not reprocess audio.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimSilence, normalizeLevel, preferredSampleRate]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startRecording = useCallback(async () => {
    setMicError(null);
    stopPreviewAudio();
    setEncodedTake(null);
    setRawBlob(null);
    setLivePeakDb(-48);
    setLiveHoldDb(-48);
    holdPeakRef.current = -48;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError(
        'Direct recording is not supported in this browser. You can upload a WAV, FLAC, or voice memo file instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: !rawCapture,
          noiseSuppression: !rawCapture,
          autoGainControl: !rawCapture,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const track = stream.getAudioTracks()[0];
      const trackLabel = track?.label || '';
      const isBt = isBluetoothMicLabel(trackLabel);
      setBluetoothUsedForTake(isBt);
      setBluetoothWarning(
        isBt
          ? `Detected Bluetooth mic (${trackLabel}). Switch to a wired or built-in phone mic for clearer Igbo tones.`
          : null
      );

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        cleanupStream();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        if (blob.size < 200) {
          setRecorderPhase('idle');
          setMicError('No audio was captured. Please check your microphone and try again.');
          return;
        }
        setRecorderPhase('processing');
        try {
          const take = await processAudioToWav(blob, {
            trimSilence,
            normalize: normalizeLevel,
            sourceLabel: 'Microphone',
            preferredSampleRate,
            bluetoothDetected: isBt,
          });
          setRawBlob(blob);
          setRawSourceLabel('Microphone');
          setEncodedTake(take);
          setRecorderPhase('ready');
        } catch (err) {
          setRecorderPhase('idle');
          setMicError(err instanceof Error ? err.message : 'Could not process that recording.');
        }
      };

      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new Ctx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      // Live peak dBFS metering loop for -6 dB to -3 dB target
      const timeData = new Float32Array(analyser.fftSize);
      const updateMeter = () => {
        analyser.getFloatTimeDomainData(timeData);
        let peak = 0;
        for (let i = 0; i < timeData.length; i++) {
          const abs = Math.abs(timeData[i]);
          if (abs > peak) peak = abs;
        }
        const db = peak > 0.0001 ? Math.max(-48, Math.min(0, 20 * Math.log10(peak))) : -48;
        setLivePeakDb(db);
        if (db > holdPeakRef.current) {
          holdPeakRef.current = db;
          setLiveHoldDb(db);
        }
        meterRafRef.current = requestAnimationFrame(updateMeter);
      };
      meterRafRef.current = requestAnimationFrame(updateMeter);

      recorder.start(100);
      startedAtRef.current = performance.now();
      setElapsedMs(0);
      setRecordAnalyser(analyser);
      setRecorderPhase('recording');

      timerRef.current = window.setInterval(() => {
        const elapsed = performance.now() - startedAtRef.current;
        setElapsedMs(elapsed);
        if (elapsed >= MAX_CAPTURE_SECONDS * 1000) {
          stopRecording();
        }
      }, 60);
    } catch (err) {
      cleanupStream();
      setRecorderPhase('idle');
      if (
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
      ) {
        setMicError(
          'Microphone access was blocked. Allow microphone access in your browser settings, or upload a WAV / FLAC / M4A file below.'
        );
      } else {
        setMicError(
          'Could not start your microphone. Check that a mic is connected, or upload an audio file instead.'
        );
      }
    }
  }, [
    cleanupStream,
    normalizeLevel,
    preferredSampleRate,
    rawCapture,
    stopPreviewAudio,
    stopRecording,
    trimSilence,
  ]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMicError(null);
    setBluetoothUsedForTake(false);
    setBluetoothWarning(null);
    stopPreviewAudio();
    setRecorderPhase('processing');
    try {
      const take = await processAudioToWav(file, {
        trimSilence,
        normalize: normalizeLevel,
        sourceLabel: file.name,
        preferredSampleRate,
      });
      setRawBlob(file);
      setRawSourceLabel(file.name);
      setEncodedTake(take);
      setRecorderPhase('ready');
    } catch (err) {
      setRecorderPhase('idle');
      setMicError(
        err instanceof Error
          ? err.message
          : 'Could not read that audio file. Try WAV, FLAC, M4A, MP3, or WebM.'
      );
    }
  };

  const togglePreviewPlayback = useCallback(async () => {
    if (!encodedTake) return;
    if (isPlayingPreview && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
      return;
    }

    if (!previewAudioRef.current) {
      const url = URL.createObjectURL(encodedTake.wavBlob);
      previewUrlRef.current = url;
      const audio = new Audio();
      audio.preload = 'auto';
      audio.setAttribute('playsinline', 'true');
      (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      audio.src = url;
      previewAudioRef.current = audio;

      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        const source = ctx.createMediaElementSource(audio);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        previewCtxRef.current = ctx;
        setPreviewAnalyser(analyser);
      } catch {
        setPreviewAnalyser(null);
      }

      audio.ontimeupdate = () => {
        if (audio.duration > 0) {
          setPreviewProgress(audio.currentTime / audio.duration);
        }
      };
      audio.onended = () => {
        setIsPlayingPreview(false);
        setPreviewProgress(1);
        setTimeout(() => setPreviewProgress(0), 250);
      };
    }

    try {
      if (previewCtxRef.current && previewCtxRef.current.state === 'suspended') {
        await previewCtxRef.current.resume();
      }
      await previewAudioRef.current.play();
      setIsPlayingPreview(true);
    } catch {
      setMicError('Could not play back preview audio.');
    }
  }, [encodedTake, isPlayingPreview]);

  const handleSeekPreview = (ratio: number) => {
    setPreviewProgress(ratio);
    if (previewAudioRef.current && previewAudioRef.current.duration > 0) {
      previewAudioRef.current.currentTime = ratio * previewAudioRef.current.duration;
    }
  };

  const handleReRecord = () => {
    stopPreviewAudio();
    setRawBlob(null);
    setEncodedTake(null);
    setMicError(null);
    setRecorderPhase('idle');
    setElapsedMs(0);
    setBluetoothUsedForTake(false);
  };

  const findAdjacentIndex = useCallback(
    (
      direction: 1 | -1,
      justRecordedPhraseId?: string
    ): { index: number; allDone?: boolean } => {
      const candidatePool =
        unitFilter === 'pilot'
          ? phrases
              .map((p, i) => ({ p, i }))
              .filter(({ p }) => PILOT_PHRASE_SET.has(p.phraseId))
              .map(({ i }) => i)
          : unitFilter === 'all'
            ? phrases.map((_, i) => i)
            : phrases
                .map((p, i) => ({ p, i }))
                .filter(({ p }) => p.unitId === unitFilter)
                .map(({ i }) => i);

      if (candidatePool.length === 0) return { index: activePhraseIndex };
      if (candidatePool.length === 1) return { index: candidatePool[0], allDone: skipRecorded && direction === 1 };

      const currentPos = candidatePool.indexOf(activePhraseIndex);

      if (skipRecorded && direction === 1) {
        const startPos = currentPos === -1 ? -1 : currentPos;
        const limit = currentPos === -1 ? candidatePool.length : candidatePool.length - 1;
        for (let step = 1; step <= limit; step++) {
          const nextIdx = candidatePool[(startPos + step + candidatePool.length) % candidatePool.length];
          const p = phrases[nextIdx];
          if (justRecordedPhraseId && p.phraseId === justRecordedPhraseId) continue;
          const takes = recordingsByPhrase.get(p.phraseId) ?? [];
          const done = user
            ? takes.some((t) => t.contributorUid === user.uid)
            : takes.length > 0;
          if (!done) return { index: nextIdx };
        }
        // Every phrase in the current view is already recorded — still advance sequentially so Next never freezes
        const fallbackIdx =
          currentPos === -1
            ? candidatePool[0]
            : candidatePool[(currentPos + 1) % candidatePool.length];
        return { index: fallbackIdx, allDone: true };
      }

      if (currentPos === -1) return { index: candidatePool[0] };
      const wrappedPos = (currentPos + direction + candidatePool.length) % candidatePool.length;
      return { index: candidatePool[wrappedPos] };
    },
    [activePhraseIndex, phrases, recordingsByPhrase, skipRecorded, unitFilter, user]
  );

  const navigateAdjacent = useCallback(
    (direction: 1 | -1) => {
      const { index, allDone } = findAdjacentIndex(direction);
      if (allDone) {
        onToast(
          unitFilter === 'pilot'
            ? user
              ? 'You recorded all 5 pilot phrases — showing the next phrase.'
              : 'All 5 pilot phrases have recordings — showing the next phrase.'
            : user
              ? 'You have recorded every phrase in this view — moving to the next phrase.'
              : 'All phrases in this view have recordings — moving to the next phrase.'
        );
      }
      onSelectPhraseIndex(index);
    },
    [findAdjacentIndex, onSelectPhraseIndex, onToast, unitFilter, user]
  );

  const startPilotMode = useCallback(() => {
    setUnitFilter('pilot');
    const firstPendingPilot = phrases.findIndex((p) => {
      if (!PILOT_PHRASE_SET.has(p.phraseId)) return false;
      const takes = recordingsByPhrase.get(p.phraseId) ?? [];
      return user ? !takes.some((t) => t.contributorUid === user.uid) : takes.length === 0;
    });
    if (firstPendingPilot >= 0) {
      onSelectPhraseIndex(firstPendingPilot);
    } else {
      const firstPilot = phrases.findIndex((p) => PILOT_PHRASE_SET.has(p.phraseId));
      if (firstPilot >= 0) onSelectPhraseIndex(firstPilot);
    }
  }, [onSelectPhraseIndex, phrases, recordingsByPhrase, user]);

  const performSubmit = useCallback(async () => {
    if (!encodedTake || !activePhrase || !user) return;
    setSubmitting(true);
    setMicError(null);
    try {
      const rec = await submitRecording({
        phrase: activePhrase,
        take: encodedTake,
        contributorName: contributorName || user.displayName || 'Contributor',
        contributorUsername,
        dialect: takeDialect,
        voiceType: takeVoiceType,
        ageGroup: takeAgeGroup,
        notes: speakerNote,
      });
      onRecordingSubmitted(rec);
      onToast(
        `Saved "${activePhrase.igboReadAloud}" (${formatSampleRate(rec.sampleRate)} WAV)`,
        'success'
      );

      const { index: nextIdx, allDone } = findAdjacentIndex(1, activePhrase.phraseId);
      if (allDone && unitFilter === 'pilot') {
        onToast('All 5 pilot phrases saved! Switch to a full unit to keep recording.', 'success');
      }
      if (nextIdx !== activePhraseIndex) {
        onSelectPhraseIndex(nextIdx);
      } else {
        handleReRecord();
      }
    } catch (err) {
      let msg = 'Could not submit your recording. Please try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          msg = parsed.error || err.message;
        } catch {
          msg = err.message;
        }
      }
      setMicError(msg);
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }, [
    activePhrase,
    activePhraseIndex,
    contributorName,
    contributorUsername,
    encodedTake,
    findAdjacentIndex,
    onRecordingSubmitted,
    onSelectPhraseIndex,
    onToast,
    speakerNote,
    takeAgeGroup,
    takeDialect,
    takeVoiceType,
    unitFilter,
    user,
  ]);

  const handleSubmit = async () => {
    if (!encodedTake || !activePhrase) return;
    if (!user) {
      onToast('Create or sign in with your username to save your recording.');
      onSignIn();
      return;
    }
    if (!releaseAccepted) {
      setShowReleaseModal(true);
      return;
    }
    await performSubmit();
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (editingPhrase || flaggingPhrase || showBrief || showReleaseModal) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (recorderPhase === 'idle' || recorderPhase === 'ready') {
          startRecording();
        } else if (recorderPhase === 'recording') {
          stopRecording();
        }
      } else if (e.key.toLowerCase() === 'p' && recorderPhase === 'ready') {
        e.preventDefault();
        togglePreviewPlayback();
      } else if (e.key === 'ArrowRight') {
        navigateAdjacent(1);
      } else if (e.key === 'ArrowLeft') {
        navigateAdjacent(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editingPhrase,
    flaggingPhrase,
    navigateAdjacent,
    recorderPhase,
    showBrief,
    showReleaseModal,
    startRecording,
    stopRecording,
    togglePreviewPlayback,
  ]);

  if (!activePhrase) return null;

  const progressPct =
    phrases.length > 0 ? Math.round((recordedPhraseCount / phrases.length) * 100) : 0;
  const isFlagged =
    activePhrase.reviewState === 'needs_tones' || activePhrase.reviewState === 'draft';
  const isPilotPhrase = PILOT_PHRASE_SET.has(activePhrase.phraseId);

  const firstName = (contributorName || user?.displayName || '').split(' ')[0];

  const handleDismissWelcome = () => {
    setWelcomeDismissed(true);
    try {
      sessionStorage.setItem('uzo_welcome_hidden', '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12">
      {/* Welcome Header Greeting Card with Friendly Tortoise Mascot */}
      {!welcomeDismissed && (
        <section
          aria-label="Welcome greeting"
          className="relative mb-6 rounded-2xl bg-gradient-to-br from-[#ECF6E7] via-[#F8FAF5] to-[#FBF2E6] border border-[#DCEFD4] p-5 sm:p-6 overflow-hidden"
        >
          {user && (
            <button
              type="button"
              onClick={handleDismissWelcome}
              aria-label="Hide welcome card"
              title="Hide welcome card for this session"
              className="absolute top-3 right-3 w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#637060] hover:text-[#172114] hover:bg-white/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <div className="flex flex-col md:flex-row items-center gap-5 sm:gap-6">
            <img
              src="/assets/aistudio/Friendly_Tortoise_Mascot_with_Staff_ae06bc6a.png"
              alt="Friendly Igbo tortoise mascot wearing a red cap with an eagle feather and coral beads"
              className="w-24 sm:w-28 md:w-32 h-auto object-contain shrink-0 mix-blend-multiply"
            />

            <div className="flex-1 min-w-0 text-center md:text-left space-y-2.5">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#172114] igbo-phrase">
                  {user && firstName ? `Nnọọ, ${firstName}!` : 'Nnọọ! Welcome to Olu Igbo'}
                </h2>
                <p className="mt-1 text-sm text-[#495446] max-w-2xl leading-relaxed">
                  {user
                    ? `Help learners hear warm, natural Standard Igbo for Ụzọ. Start with the 5-clip pilot (${pilotStats.recorded}/${pilotStats.total} recorded) or continue recording whole units.`
                    : 'Test your mic and practice right away. Create a unique username (no Google account needed) to save voice clips, tag your region & voice, and track your 5-clip pilot.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-4 gap-y-1 text-xs text-[#637060]">
                <span>1. 5-clip pilot first</span>
                <span aria-hidden="true">·</span>
                <span>2. Quiet room, no Bluetooth</span>
                <span aria-hidden="true">·</span>
                <span>3. Raw 44.1 kHz, -6 to -3 dB</span>
              </div>

              <div className="pt-1 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                {!user ? (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="min-h-[40px] px-5 text-xs font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Join / Sign in with username
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startPilotMode}
                    className="min-h-[40px] px-5 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {pilotStats.recorded >= pilotStats.total
                        ? 'Review 5-clip pilot'
                        : `Start 5-clip pilot (${pilotStats.recorded}/${pilotStats.total})`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowBrief(true)}
                  className="min-h-[40px] px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#172114] bg-white border border-[#DBE0D4] hover:border-[#2A850E] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#2A850E]" />
                  <span>Contributor instructions</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Compact Progress & Filter Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-6 border-b border-[#E7EBE1]">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#172114]">
              Voice Recording Studio
            </h1>
            <span className="text-sm text-[#495446] tabular-nums">
              {recordedPhraseCount} / {phrases.length} recorded
              {approvedPhraseCount > 0 && ` · ${approvedPhraseCount} approved`}
            </span>
          </div>
          <div className="mt-2.5 max-w-md h-1.5 bg-[#E7EBE1] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2A850E] transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${progressPct / 100})` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setShowBrief(true)}
            className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#172114] bg-white border border-[#DBE0D4] hover:border-[#2A850E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#2A850E]" />
            <span>Instructions</span>
          </button>

          <select
            aria-label="Filter by unit"
            value={unitFilter}
            onChange={(e) => {
              const nextUnit = e.target.value;
              setUnitFilter(nextUnit);
              if (nextUnit === 'pilot') {
                const idx = phrases.findIndex((p) => PILOT_PHRASE_SET.has(p.phraseId));
                if (idx >= 0) onSelectPhraseIndex(idx);
              } else if (nextUnit !== 'all' && activePhrase.unitId !== nextUnit) {
                const idx = phrases.findIndex((p) => p.unitId === nextUnit);
                if (idx >= 0) onSelectPhraseIndex(idx);
              }
            }}
            className="min-h-[40px] px-3 pr-8 text-sm font-medium text-[#172114] bg-white border border-[#DBE0D4] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2A850E]"
          >
            <option value="all">All units ({phrases.length})</option>
            <option value="pilot">
              5-clip pilot ({pilotStats.recorded}/{pilotStats.total})
            </option>
            {units.map((u) => {
              const cov = unitCoverage.get(u);
              const label = cov
                ? `${formatUnitLabel(u)} · ${cov.recorded}/${cov.total}${cov.primarySpeaker ? ` (${cov.primarySpeaker})` : ''}`
                : formatUnitLabel(u);
              return (
                <option key={u} value={u}>
                  {label}
                </option>
              );
            })}
          </select>

          <label className="inline-flex items-center gap-2 min-h-[40px] px-2 text-sm text-[#495446] cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={skipRecorded}
              onChange={(e) => setSkipRecorded(e.target.checked)}
              className="w-4 h-4 accent-[#2A850E] rounded"
            />
            <span>{user ? 'Skip my recorded' : 'Skip recorded'}</span>
          </label>
        </div>
      </div>

      {/* Main 2-column Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        {/* Dominant Recording Card */}
        <section className="bg-white border border-[#DBE0D4] rounded-2xl p-6 sm:p-8 lg:p-10">
          {/* Quiet metadata line + Flag / Edit actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#637060]">
              <span className="tabular-nums font-medium text-[#495446]">
                Phrase {activePhrase.order} of {phrases.length}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatUnitLabel(activePhrase.unitId)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatLessonLabel(activePhrase.lessonId)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#495446]">{activePhrase.expectedFilename}</span>
              {isPilotPhrase && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#2A850E]">Pilot clip</span>
                </>
              )}
              {isFlagged && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#A85411]">
                    {activePhrase.reviewState === 'needs_tones'
                      ? 'Needs tone marks'
                      : 'Draft for review'}
                  </span>
                </>
              )}
              {activePhrase.reviewState === 'verified' && activePhrase.isOverridden && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#2A850E]">Verified text</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    onToast('Sign in with your username to flag wording or tone-mark corrections.');
                    onSignIn();
                    return;
                  }
                  setFlaggingPhrase(true);
                }}
                className="min-h-[32px] px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#495446] hover:text-[#A85411] rounded-lg hover:bg-[#FBF2E6] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Flag text</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setEditingPhrase(true)}
                  className="min-h-[32px] px-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#495446] hover:text-[#2A850E] rounded-lg hover:bg-[#ECF6E7] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit text</span>
                </button>
              )}
            </div>
          </div>

          {/* Open volunteer flag notice */}
          {activePhraseFlags.length > 0 && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#FBF2E6] text-xs text-[#A85411] space-y-1">
              {activePhraseFlags.slice(0, 2).map((fl) => (
                <p key={fl.id}>
                  <span className="font-semibold">Flagged by {fl.contributorName}:</span> {fl.note}
                  {fl.suggestedIgbo ? ` (Suggested: ${fl.suggestedIgbo})` : ''}
                </p>
              ))}
            </div>
          )}

          {/* Igbo Prompt */}
          <div className="py-4 sm:py-6 text-center">
            <p className="igbo-phrase text-[clamp(2rem,4.4vw,3.35rem)] leading-[1.2] font-bold tracking-tight text-[#172114]">
              {activePhrase.igboReadAloud}
            </p>
            <p className="mt-3 text-lg sm:text-xl font-medium text-[#495446]">
              {activePhrase.englishMeaning}
            </p>
            {activePhrase.recordingNotes && (
              <p className="mt-3 max-w-xl mx-auto text-sm text-[#637060] leading-relaxed">
                {activePhrase.recordingNotes}
              </p>
            )}
            <p className="mt-3 text-xs text-[#637060]">
              Read only the Igbo text · Natural warm pace · Leave ~0.5s silence before &amp; after
            </p>
          </div>

          {/* Existing submitted takes strip */}
          {activePhraseTakes.length > 0 && (
            <div className="mt-4 mb-6 pt-4 border-t border-[#E7EBE1]">
              <p className="text-xs font-medium text-[#637060] mb-2.5">
                {activePhraseTakes.length === 1
                  ? '1 submitted voice — feel free to add another dialect or voice'
                  : `${activePhraseTakes.length} submitted voices for this phrase`}
              </p>
              <div className="space-y-2">
                {activePhraseTakes.slice(0, 4).map((rec) => {
                  const vLabel = rec.voiceType ? VOICE_TYPE_LABEL_MAP[rec.voiceType] : '';
                  return (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between gap-3 py-1.5 text-sm"
                    >
                      <div className="flex items-center gap-2 min-w-0 text-[#495446]">
                        {rec.status === 'approved' ? (
                          <CheckCircle2 className="w-4 h-4 text-[#2A850E] shrink-0" />
                        ) : rec.status === 'needs_retake' ? (
                          <AlertCircle className="w-4 h-4 text-[#A85411] shrink-0" />
                        ) : (
                          <Clock className="w-4 h-4 text-[#637060] shrink-0" />
                        )}
                        <span className="truncate font-medium text-[#172114]">
                          {rec.contributorName}
                        </span>
                        <span className="hidden sm:inline text-xs text-[#637060] tabular-nums whitespace-nowrap truncate">
                          {rec.dialect ? `· ${rec.dialect}` : ''}
                          {vLabel ? ` · ${vLabel}` : ''}
                          {` · ${formatDuration(rec.durationMs)}`}
                        </span>
                      </div>
                      <AudioPlayButton
                        recordingId={rec.id}
                        label="Listen"
                        onError={(m) => onToast(m, 'error')}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bluetooth headset warning */}
          {bluetoothWarning && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FBF2E6] text-[#A85411] text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{bluetoothWarning}</span>
            </div>
          )}

          {/* Error banner */}
          {micError && (
            <div
              role="alert"
              className="mt-4 mb-2 flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FDF2F2] text-[#B01919] text-sm"
            >
              <AlertCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
              <span>{micError}</span>
            </div>
          )}

          {/* Recorder Controls */}
          <div className="mt-6 pt-6 border-t border-[#E7EBE1]">
            {recorderPhase === 'idle' && (
              <div className="flex flex-col items-center gap-4">
                <button
                  type="button"
                  onClick={startRecording}
                  className="w-full sm:w-auto min-w-[240px] min-h-[56px] px-8 py-3.5 inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] active:scale-[0.99] text-white text-base font-semibold transition-all cursor-pointer"
                >
                  <Mic className="w-5 h-5" />
                  <span>
                    {activePhraseTakes.length > 0 ? 'Record another voice' : 'Record phrase'}
                  </span>
                </button>

                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#637060]">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-[#495446] hover:text-[#2A850E] font-medium transition-colors cursor-pointer py-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload WAV / FLAC / M4A</span>
                  </button>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatSampleRate(preferredSampleRate)} mono WAV ·{' '}
                    {rawCapture ? 'Raw capture' : 'Filtered'}
                  </span>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#637060] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rawCapture}
                    onChange={(e) => setRawCapture(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#2A850E]"
                  />
                  <span>Raw studio capture (no browser noise gate or auto-gain)</span>
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,.wav,.flac,.mp3,.m4a,.ogg,.webm"
                  onChange={handleUploadFile}
                  className="hidden"
                />
              </div>
            )}

            {recorderPhase === 'recording' && (
              <div className="flex flex-col items-center gap-4">
                <div className="w-full">
                  <LiveWaveformCanvas
                    analyser={recordAnalyser}
                    isActive={recorderPhase === 'recording'}
                    variant="recording"
                    height={76}
                  />
                </div>

                {/* Live dB peak meter with -6 dB to -3 dB target zone */}
                <div className="w-full max-w-md space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] tabular-nums text-[#637060]">
                    <span>Target peak: -6 to -3 dB</span>
                    <span
                      className={
                        liveHoldDb >= -0.2
                          ? 'text-[#D42020] font-semibold'
                          : liveHoldDb >= -6 && liveHoldDb <= -3
                            ? 'text-[#2A850E] font-semibold'
                            : 'text-[#495446]'
                      }
                    >
                      Peak {liveHoldDb <= -47 ? '—' : `${liveHoldDb.toFixed(1)} dB`}
                    </span>
                  </div>
                  <div className="relative h-2.5 rounded-full bg-[#EEF1E9] overflow-hidden">
                    {/* Shaded ideal target zone (-6 dB to -3 dB) */}
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 bg-[#2A850E]/20"
                      style={{
                        left: `${dbToPercent(-6)}%`,
                        width: `${dbToPercent(-3) - dbToPercent(-6)}%`,
                      }}
                    />
                    <div
                      className={`h-full transition-all duration-75 rounded-full ${
                        livePeakDb >= -0.2
                          ? 'bg-[#D42020]'
                          : livePeakDb > -3
                            ? 'bg-[#A85411]'
                            : 'bg-[#2A850E]'
                      }`}
                      style={{ width: `${dbToPercent(livePeakDb)}%` }}
                    />
                    {/* Peak hold tick */}
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 w-0.5 bg-[#172114]/70"
                      style={{ left: `${dbToPercent(liveHoldDb)}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-4 pt-1">
                  <span className="font-mono text-lg font-medium text-[#D42020] tabular-nums min-w-[64px] text-right">
                    {formatDuration(elapsedMs)}
                  </span>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="min-h-[52px] px-7 py-3 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D42020] hover:bg-[#B01919] text-white text-base font-semibold transition-colors cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>Stop recording</span>
                  </button>
                  <span className="font-mono text-xs text-[#637060] tabular-nums min-w-[64px]">
                    / {MAX_CAPTURE_SECONDS}s
                  </span>
                </div>

                <p className="text-xs text-[#637060]">
                  Stay ~15–20 cm slightly off-axis from the mic. Leave ~0.5s silence at the end.
                </p>
              </div>
            )}

            {recorderPhase === 'processing' && (
              <div className="py-8 flex flex-col items-center justify-center gap-3 text-sm text-[#495446]">
                <Loader2 className="w-6 h-6 animate-spin text-[#2A850E]" />
                <span>Preparing {formatSampleRate(preferredSampleRate)} mono WAV…</span>
              </div>
            )}

            {recorderPhase === 'ready' && encodedTake && (
              <div className="space-y-5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePreviewPlayback}
                    aria-label={isPlayingPreview ? 'Pause preview' : 'Play preview'}
                    className="w-12 h-12 rounded-xl bg-[#172114] hover:bg-[#2A342E] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    {isPlayingPreview ? (
                      <Pause className="w-5 h-5" />
                    ) : (
                      <Play className="w-5 h-5 ml-0.5" />
                    )}
                  </button>
                  <div className="flex-1 min-w-0">
                    <LiveWaveformCanvas
                      analyser={previewAnalyser}
                      isActive={isPlayingPreview}
                      variant="playback"
                      peaks={encodedTake.peaks}
                      progress={previewProgress}
                      onSeek={handleSeekPreview}
                      height={76}
                    />
                  </div>
                </div>

                {/* Audio level & noise floor readout */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                  <span
                    className={`font-semibold ${
                      encodedTake.targetLevelStatus === 'ideal'
                        ? 'text-[#2A850E]'
                        : encodedTake.targetLevelStatus === 'clipped' ||
                            encodedTake.targetLevelStatus === 'too_quiet'
                          ? 'text-[#A85411]'
                          : 'text-[#495446]'
                    }`}
                  >
                    {formatPeakLevelBadge(encodedTake.targetLevelStatus)}
                  </span>
                  <span aria-hidden="true" className="text-[#C6CFC0]">·</span>
                  <span className="text-[#495446]">
                    Peak {encodedTake.peakDb <= -90 ? '—' : `${encodedTake.peakDb.toFixed(1)} dB`}
                  </span>
                  <span aria-hidden="true" className="text-[#C6CFC0]">·</span>
                  <span className="text-[#637060]">
                    Noise floor{' '}
                    {encodedTake.noiseFloorDb <= -90
                      ? '—'
                      : `${encodedTake.noiseFloorDb.toFixed(0)} dB`}
                  </span>
                  {encodedTake.sourceChannels > 1 && (
                    <>
                      <span aria-hidden="true" className="text-[#C6CFC0]">·</span>
                      <span className="text-[#637060]">Mixed to mono</span>
                    </>
                  )}
                </div>

                {/* Audio quality warnings */}
                {encodedTake.warnings.length > 0 && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-[#FBF2E6] text-[#A85411] text-xs space-y-1.5"
                  >
                    {encodedTake.warnings.map((w) => (
                      <div key={w.code} className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{w.message}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#637060]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                    <span className="font-medium text-[#172114]">
                      {formatDuration(encodedTake.durationMs)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(encodedTake.byteSize)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatSampleRate(encodedTake.sampleRate)} mono WAV</span>
                    {encodedTake.downsampledFrom && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#A85411]">
                          Auto-scaled from {formatSampleRate(encodedTake.downsampledFrom)} to fit
                          upload limit
                        </span>
                      </>
                    )}
                    {encodedTake.trimmed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#2A850E]">Trimmed (0.5s pad)</span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label="WAV sample rate"
                      value={preferredSampleRate}
                      onChange={(e) =>
                        setPreferredSampleRate(Number(e.target.value) as PreferredSampleRate)
                      }
                      className="h-8 px-2 text-xs text-[#495446] bg-[#F7F8F4] border border-[#DBE0D4] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2A850E]"
                    >
                      <option value={DEFAULT_SAMPLE_RATE}>44.1 kHz WAV</option>
                      <option value={BALANCED_SAMPLE_RATE}>22.05 kHz WAV</option>
                      <option value={COMPACT_SAMPLE_RATE}>16 kHz WAV</option>
                    </select>

                    <label className="inline-flex items-center gap-1.5 text-[#495446] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={trimSilence}
                        onChange={(e) => setTrimSilence(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#2A850E]"
                      />
                      <span>Trim (0.5s pad)</span>
                    </label>

                    <label className="inline-flex items-center gap-1.5 text-[#495446] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={normalizeLevel}
                        onChange={(e) => setNormalizeLevel(e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#2A850E]"
                      />
                      <span>Normalize</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => downloadBlob(encodedTake.wavBlob, activePhrase.expectedFilename)}
                      className="inline-flex items-center gap-1 text-[#495446] hover:text-[#2A850E] font-medium cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.wav</span>
                    </button>
                  </div>
                </div>

                {/* Multi-voice / dialect tag row + optional note */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="take-dialect" className="block text-xs font-medium text-[#495446] mb-1.5">
                      Region of origin / dialect
                    </label>
                    <input
                      id="take-dialect"
                      type="text"
                      list="dialect-options-studio"
                      maxLength={VALIDATION.DIALECT_MAX}
                      value={takeDialect}
                      onChange={(e) => setTakeDialect(e.target.value)}
                      placeholder="e.g., Enugu, Owerri, Onitsha"
                      className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white placeholder:text-[#84918A]"
                    />
                    <datalist id="dialect-options-studio">
                      {DIALECT_SUGGESTIONS.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label htmlFor="take-voice" className="block text-xs font-medium text-[#495446] mb-1.5">
                      Gender
                    </label>
                    <select
                      id="take-voice"
                      value={takeVoiceType}
                      onChange={(e) => setTakeVoiceType(e.target.value as VoiceType)}
                      className="w-full min-h-[42px] px-3 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
                    >
                      {VOICE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="take-age" className="block text-xs font-medium text-[#495446] mb-1.5">
                      Age group
                    </label>
                    <select
                      id="take-age"
                      value={takeAgeGroup}
                      onChange={(e) => setTakeAgeGroup(e.target.value as AgeGroup)}
                      className="w-full min-h-[42px] px-3 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
                    >
                      <option value="">Select age group</option>
                      {AGE_GROUP_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.hint})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="speaker-note" className="block text-xs font-medium text-[#495446] mb-1.5">
                    Optional pronunciation or phrasing note
                  </label>
                  <input
                    id="speaker-note"
                    type="text"
                    maxLength={VALIDATION.NOTES_MAX}
                    value={speakerNote}
                    onChange={(e) => setSpeakerNote(e.target.value)}
                    placeholder="e.g., Alternate local phrase, or note on natural Igbo usage"
                    className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white placeholder:text-[#84918A]"
                  />
                </div>

                {/* Primary submit + re-record actions */}
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleReRecord}
                    disabled={submitting}
                    className="min-h-[48px] px-5 inline-flex items-center justify-center gap-2 rounded-xl border border-[#DBE0D4] bg-white hover:bg-[#F7F8F4] text-sm font-medium text-[#172114] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Re-record</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="flex-1 sm:flex-none sm:min-w-[220px] min-h-[48px] px-7 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Submitting…</span>
                      </>
                    ) : user ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>{releaseAccepted ? 'Submit recording' : 'Review release & submit'}</span>
                      </>
                    ) : (
                      <span>Sign in with username &amp; submit</span>
                    )}
                  </button>
                </div>

                {!user && (
                  <p className="text-xs text-[#637060] text-center">
                    Your clip stays right here while you sign in so you won’t lose this take.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Footer Prev / Next inside studio card */}
          <div className="mt-8 pt-5 border-t border-[#E7EBE1] flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigateAdjacent(-1)}
              className="min-h-[42px] px-3.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#495446] hover:text-[#172114] rounded-lg hover:bg-[#F7F8F4] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <span className="hidden sm:inline text-xs text-[#637060]">
              Space to record · P to replay · Arrows to navigate
            </span>

            <button
              type="button"
              onClick={() => navigateAdjacent(1)}
              className="min-h-[42px] px-3.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#2A850E] hover:bg-[#ECF6E7] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{skipRecorded ? 'Next unrecorded' : 'Next phrase'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* Right Sidebar: Phrase Queue (desktop) */}
        <aside className="hidden lg:flex flex-col bg-white border border-[#DBE0D4] rounded-2xl overflow-hidden max-h-[720px]">
          <div className="px-5 py-4 border-b border-[#E7EBE1] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#172114]">
              {unitFilter === 'pilot'
                ? '5-clip pilot'
                : unitFilter === 'all'
                  ? 'All phrases'
                  : formatUnitLabel(unitFilter)}
            </h2>
            <span className="text-xs text-[#637060] tabular-nums">
              {queuePhrases.length} items
            </span>
          </div>
          <div className="overflow-y-auto divide-y divide-[#EEF1E9]">
            {queuePhrases.map(({ phrase, index }) => {
              const isCurrent = index === activePhraseIndex;
              const takes = recordingsByPhrase.get(phrase.phraseId) ?? [];
              const hasApproved = takes.some((t) => t.status === 'approved');
              const hasRetake = !hasApproved && takes.some((t) => t.status === 'needs_retake');
              const hasPending = !hasApproved && !hasRetake && takes.length > 0;
              const flagged =
                phrase.reviewState === 'needs_tones' || phrase.reviewState === 'draft';
              const hasUserFlag = (openFlagsByPhrase.get(phrase.phraseId)?.length ?? 0) > 0;

              return (
                <button
                  key={phrase.phraseId}
                  type="button"
                  onClick={() => onSelectPhraseIndex(index)}
                  className={`w-full text-left px-5 py-3 flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                    isCurrent ? 'bg-[#ECF6E7]' : 'hover:bg-[#F7F8F4]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[11px] font-mono text-[#637060] tabular-nums shrink-0">
                        {phrase.order}
                      </span>
                      <span
                        className={`text-sm truncate igbo-phrase ${
                          isCurrent ? 'font-semibold text-[#2A850E]' : 'font-medium text-[#172114]'
                        }`}
                      >
                        {phrase.igboReadAloud}
                      </span>
                    </div>
                    <p className="text-xs text-[#637060] truncate pl-6 mt-0.5">
                      {phrase.englishMeaning}
                      {PILOT_PHRASE_SET.has(phrase.phraseId) && ' · pilot'}
                      {(flagged || hasUserFlag) && ' · check text'}
                    </p>
                  </div>
                  <div className="shrink-0 pt-0.5 flex items-center gap-1.5">
                    {takes.length > 1 && (
                      <span className="text-[11px] font-mono text-[#637060] tabular-nums">
                        {takes.length}
                      </span>
                    )}
                    {hasApproved ? (
                      <CheckCircle2 className="w-4 h-4 text-[#2A850E]" aria-label="Approved" />
                    ) : hasRetake ? (
                      <AlertCircle className="w-4 h-4 text-[#A85411]" aria-label="Needs retake" />
                    ) : hasPending ? (
                      <Clock className="w-4 h-4 text-[#637060]" aria-label="Recorded" />
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>

      {showBrief && (
        <RecordingBriefModal
          onClose={() => setShowBrief(false)}
          onStartPilot={startPilotMode}
          pilotRecordedCount={pilotStats.recorded}
          pilotTotal={pilotStats.total}
        />
      )}

      {showReleaseModal && (
        <ReleaseConsentModal
          defaultCreditName={creditName || contributorName || user?.displayName || ''}
          defaultMicSetup={micSetup}
          onClose={() => setShowReleaseModal(false)}
          onAccept={async ({ creditName: cn, micSetup: ms }) => {
            await onAcceptRelease({ creditName: cn, micSetup: ms });
            setShowReleaseModal(false);
            await performSubmit();
          }}
        />
      )}

      {flaggingPhrase && (
        <FlagPhraseModal
          phrase={activePhrase}
          contributorName={contributorName || user?.displayName || 'Contributor'}
          onClose={() => setFlaggingPhrase(false)}
          onCreated={onPhraseFlagCreated}
          onToast={onToast}
        />
      )}

      {editingPhrase && (
        <PhraseEditorModal
          phrase={activePhrase}
          onClose={() => setEditingPhrase(false)}
          onSaved={onPhraseOverrideSaved}
          onToast={onToast}
        />
      )}
    </div>
  );
}
