import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AgeGroup,
  ContributorProfile,
  EncodedTake,
  OperationType,
  Phrase,
  PhraseFlag,
  PhraseFlagStatus,
  PhraseOverride,
  PhraseReviewState,
  RELEASE_VERSION,
  RecordingRecord,
  RecordingStatus,
  VALIDATION,
  VoiceType,
} from '../types';
import { base64ToWavBlob } from './audio';
import { auth, db, handleFirestoreError } from './firebase';

const audioBlobCache = new Map<string, Blob>();

function makeRecordingId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `rec_${ts}_${rand}`;
}

function makeFlagId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `flg_${ts}_${rand}`;
}

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const clean = username.trim().toLowerCase().replace(/^@+/, '');
  if (!VALIDATION.USERNAME_PATTERN.test(clean)) return false;
  const path = `usernames/${clean}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', clean));
    return !snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function claimUsernameAndCreateProfile(params: {
  uid: string;
  username: string;
  displayName: string;
  dialect: string;
  voiceType: VoiceType;
  ageGroup: AgeGroup;
}): Promise<ContributorProfile> {
  const cleanUsername = params.username.trim().toLowerCase().replace(/^@+/, '');
  if (!VALIDATION.USERNAME_PATTERN.test(cleanUsername)) {
    throw new Error('Username must be 3–24 characters using lowercase letters, numbers, or underscores.');
  }
  const cleanName = sanitizeText(params.displayName, VALIDATION.DISPLAY_NAME_MAX) || cleanUsername;
  const cleanDialect = sanitizeText(params.dialect, VALIDATION.DIALECT_MAX);

  const usernameRef = doc(db, 'usernames', cleanUsername);
  const profileRef = doc(db, 'contributors', params.uid);

  const profilePayload = {
    uid: params.uid,
    username: cleanUsername,
    displayName: cleanName,
    dialect: cleanDialect,
    voiceType: params.voiceType,
    ageGroup: params.ageGroup,
    creditName: cleanName,
    micSetup: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(usernameRef, {
      username: cleanUsername,
      uid: params.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(profileRef, profilePayload);
    await batch.commit();

    return {
      uid: params.uid,
      username: cleanUsername,
      displayName: cleanName,
      dialect: cleanDialect,
      voiceType: params.voiceType,
      ageGroup: params.ageGroup,
      creditName: cleanName,
      micSetup: '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `usernames/${cleanUsername}`);
  }
}

export async function fetchContributorProfile(uid: string): Promise<ContributorProfile | null> {
  const path = `contributors/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'contributors', uid));
    if (!snap.exists()) return null;
    return snap.data() as ContributorProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllContributors(): Promise<ContributorProfile[]> {
  const path = 'contributors';
  try {
    const q = query(collection(db, path), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ContributorProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveContributorProfile(params: {
  uid: string;
  displayName: string;
  dialect: string;
  voiceType: VoiceType;
  ageGroup?: AgeGroup;
  creditName?: string;
  micSetup?: string;
  releaseAccepted?: boolean;
  setReleaseTimestamp?: boolean;
  isExisting: boolean;
}): Promise<ContributorProfile> {
  const {
    uid,
    displayName,
    dialect,
    voiceType,
    ageGroup = '',
    creditName = '',
    micSetup = '',
    releaseAccepted,
    setReleaseTimestamp,
    isExisting,
  } = params;

  const cleanName = sanitizeText(displayName, VALIDATION.DISPLAY_NAME_MAX) || 'Contributor';
  const cleanDialect = sanitizeText(dialect, VALIDATION.DIALECT_MAX);
  const cleanCredit = sanitizeText(creditName, VALIDATION.CREDIT_NAME_MAX);
  const cleanMic = sanitizeText(micSetup, VALIDATION.MIC_SETUP_MAX);
  const ref = doc(db, 'contributors', uid);
  const path = `contributors/${uid}`;

  try {
    if (isExisting) {
      const updatePayload: Record<string, unknown> = {
        displayName: cleanName,
        dialect: cleanDialect,
        voiceType,
        ageGroup,
        creditName: cleanCredit,
        micSetup: cleanMic,
        updatedAt: serverTimestamp(),
      };
      if (typeof releaseAccepted === 'boolean') {
        updatePayload.releaseAccepted = releaseAccepted;
        updatePayload.releaseVersion = RELEASE_VERSION;
        if (releaseAccepted && setReleaseTimestamp) {
          updatePayload.releaseAcceptedAt = serverTimestamp();
        }
      }
      await updateDoc(ref, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        uid,
        displayName: cleanName,
        dialect: cleanDialect,
        voiceType,
        ageGroup,
        creditName: cleanCredit,
        micSetup: cleanMic,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof releaseAccepted === 'boolean') {
        createPayload.releaseAccepted = releaseAccepted;
        createPayload.releaseVersion = RELEASE_VERSION;
        if (releaseAccepted) {
          createPayload.releaseAcceptedAt = serverTimestamp();
        }
      }
      await setDoc(ref, createPayload);
    }
    return {
      uid,
      displayName: cleanName,
      dialect: cleanDialect,
      voiceType,
      ageGroup,
      creditName: cleanCredit,
      micSetup: cleanMic,
      releaseAccepted,
      releaseVersion: typeof releaseAccepted === 'boolean' ? RELEASE_VERSION : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function checkIsAdminMarker(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchAllSharedRecordings(): Promise<RecordingRecord[]> {
  const path = 'recordings';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'shared'),
      limit(1000)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as RecordingRecord);
    items.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPhraseOverrides(): Promise<Map<string, PhraseOverride>> {
  const path = 'phrase_overrides';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'shared'),
      limit(500)
    );
    const snap = await getDocs(q);
    const map = new Map<string, PhraseOverride>();
    for (const d of snap.docs) {
      const data = d.data() as PhraseOverride;
      map.set(data.phraseId, data);
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePhraseOverride(params: {
  phraseId: string;
  igboReadAloud: string;
  englishMeaning: string;
  recordingNotes: string;
  reviewState: PhraseReviewState;
}): Promise<PhraseOverride> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in as a reviewer to edit phrases.');

  const cleanIgbo = sanitizeText(params.igboReadAloud, VALIDATION.PHRASE_TEXT_MAX);
  const cleanEnglish = sanitizeText(params.englishMeaning, VALIDATION.PHRASE_TEXT_MAX);
  const cleanNotes = sanitizeText(params.recordingNotes, VALIDATION.NOTES_MAX);

  if (!cleanIgbo || !cleanEnglish) {
    throw new Error('Igbo phrase and English meaning cannot be empty.');
  }

  const path = `phrase_overrides/${params.phraseId}`;
  const payload = {
    phraseId: params.phraseId,
    igboReadAloud: cleanIgbo,
    englishMeaning: cleanEnglish,
    recordingNotes: cleanNotes,
    reviewState: params.reviewState,
    visibility: 'shared' as const,
    updatedByUid: user.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'phrase_overrides', params.phraseId), payload);
    return {
      ...payload,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPhraseFlags(): Promise<PhraseFlag[]> {
  const path = 'phrase_flags';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'shared'),
      limit(500)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => d.data() as PhraseFlag);
    items.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPhraseFlag(params: {
  phraseId: string;
  suggestedIgbo: string;
  note: string;
  contributorName: string;
}): Promise<PhraseFlag> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with your username to flag a phrase correction.');

  const cleanSuggested = sanitizeText(params.suggestedIgbo, VALIDATION.PHRASE_TEXT_MAX);
  const cleanNote = sanitizeText(params.note, VALIDATION.NOTES_MAX);
  const cleanName =
    sanitizeText(params.contributorName || user.displayName || 'Contributor', VALIDATION.DISPLAY_NAME_MAX) ||
    'Contributor';

  if (!cleanNote) {
    throw new Error('Please describe the wording, spelling, or tone-mark issue.');
  }

  const id = makeFlagId();
  const path = `phrase_flags/${id}`;
  const payload = {
    id,
    phraseId: params.phraseId,
    suggestedIgbo: cleanSuggested,
    note: cleanNote,
    contributorUid: user.uid,
    contributorName: cleanName,
    status: 'open' as PhraseFlagStatus,
    visibility: 'shared' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'phrase_flags', id), payload);
    return {
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePhraseFlagStatus(
  flagId: string,
  status: PhraseFlagStatus
): Promise<void> {
  const path = `phrase_flags/${flagId}`;
  try {
    await updateDoc(doc(db, 'phrase_flags', flagId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitRecording(params: {
  phrase: Phrase;
  take: EncodedTake;
  contributorName: string;
  contributorUsername?: string;
  dialect: string;
  voiceType: VoiceType;
  ageGroup?: AgeGroup;
  notes: string;
}): Promise<RecordingRecord> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with your username to submit your recording.');
  }

  const { phrase, take } = params;
  const recordingId = makeRecordingId();
  const cleanName =
    sanitizeText(
      params.contributorName || user.displayName || 'Contributor',
      VALIDATION.DISPLAY_NAME_MAX
    ) || 'Contributor';
  const cleanDialect = sanitizeText(params.dialect, VALIDATION.DIALECT_MAX);
  const cleanNotes = sanitizeText(params.notes, VALIDATION.NOTES_MAX);
  const warningCodes = take.warnings
    .map((w) => w.code)
    .join(',')
    .slice(0, VALIDATION.QUALITY_WARNINGS_MAX);

  if (
    !VALIDATION.PHRASE_ID_PATTERN.test(phrase.phraseId) ||
    !VALIDATION.UNIT_ID_PATTERN.test(phrase.unitId) ||
    !VALIDATION.PACK_ID_PATTERN.test(phrase.audioPackId) ||
    !VALIDATION.FILENAME_PATTERN.test(phrase.expectedFilename)
  ) {
    throw new Error('This phrase has an invalid identifier format.');
  }
  if (
    take.wavBase64.length < VALIDATION.AUDIO_BASE64_MIN ||
    take.wavBase64.length > VALIDATION.AUDIO_BASE64_MAX
  ) {
    throw new Error('Audio recording size is out of bounds. Please record a shorter clip.');
  }
  if (take.byteSize < VALIDATION.BYTE_SIZE_MIN || take.byteSize > VALIDATION.BYTE_SIZE_MAX) {
    throw new Error('Audio file size is out of bounds. Please record a shorter clip.');
  }
  if (
    take.durationMs < VALIDATION.DURATION_MIN_MS ||
    take.durationMs > VALIDATION.DURATION_MAX_MS
  ) {
    throw new Error('Audio duration must be between 0.1 and 30 seconds.');
  }

  const recRef = doc(db, 'recordings', recordingId);
  const clipRef = doc(db, 'audio_clips', recordingId);

  const cleanUsername = (params.contributorUsername ?? '').trim().toLowerCase().replace(/^@+/, '');
  const recordingPayload = {
    id: recordingId,
    phraseId: phrase.phraseId,
    unitId: phrase.unitId,
    audioPackId: phrase.audioPackId,
    expectedFilename: phrase.expectedFilename,
    contributorUid: user.uid,
    ...(VALIDATION.USERNAME_PATTERN.test(cleanUsername)
      ? { contributorUsername: cleanUsername }
      : {}),
    contributorName: cleanName,
    dialect: cleanDialect,
    voiceType: params.voiceType,
    ageGroup: params.ageGroup ?? '',
    qualityWarnings: warningCodes,
    notes: cleanNotes,
    visibility: 'shared' as const,
    status: 'pending' as const,
    durationMs: Math.round(take.durationMs),
    sampleRate: take.sampleRate,
    byteSize: Math.round(take.byteSize),
    mimeType: 'audio/wav' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const clipPayload = {
    recordingId,
    phraseId: phrase.phraseId,
    contributorUid: user.uid,
    visibility: 'shared' as const,
    audioBase64: take.wavBase64,
    mimeType: 'audio/wav' as const,
    byteSize: Math.round(take.byteSize),
    durationMs: Math.round(take.durationMs),
    sampleRate: take.sampleRate,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(recRef, recordingPayload);
    batch.set(clipRef, clipPayload);
    await batch.commit();

    audioBlobCache.set(recordingId, take.wavBlob);

    return {
      ...recordingPayload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `recordings/${recordingId}`);
  }
}

export async function fetchAudioClipBlob(recordingId: string): Promise<Blob> {
  const cached = audioBlobCache.get(recordingId);
  if (cached) return cached;

  const path = `audio_clips/${recordingId}`;
  try {
    const snap = await getDoc(doc(db, 'audio_clips', recordingId));
    if (!snap.exists()) {
      throw new Error('Audio clip could not be found.');
    }
    const data = snap.data() as { audioBase64: string; mimeType?: string };
    const blob = base64ToWavBlob(data.audioBase64, data.mimeType || 'audio/wav');
    audioBlobCache.set(recordingId, blob);
    return blob;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function reviewRecording(
  recordingId: string,
  status: RecordingStatus,
  reviewerNote: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in as a reviewer.');

  const path = `recordings/${recordingId}`;
  const cleanNote = sanitizeText(reviewerNote, VALIDATION.NOTES_MAX);

  try {
    await updateDoc(doc(db, 'recordings', recordingId), {
      status,
      reviewerNote: cleanNote,
      reviewedAt: serverTimestamp(),
      reviewedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRecordingPair(recordingId: string): Promise<void> {
  const path = `recordings/${recordingId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'audio_clips', recordingId));
    batch.delete(doc(db, 'recordings', recordingId));
    await batch.commit();
    audioBlobCache.delete(recordingId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
