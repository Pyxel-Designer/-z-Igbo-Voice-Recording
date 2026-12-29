import type { Timestamp } from 'firebase/firestore';

export const ADMIN_EMAIL = 'akaokoriepeter@gmail.com';
export const RECORDING_SHEET_URL = '/assets/aistudio/recording_sheet__2__7e84cdb2.csv';

export const RELEASE_VERSION = '2026-12-v1';

export const PILOT_PHRASE_IDS = [
  'phr_nnoo',
  'phr_daalu',
  'phr_biko',
  'phr_ututu_oma',
  'phr_kedu',
] as const;

export const PILOT_PHRASE_SET: ReadonlySet<string> = new Set(PILOT_PHRASE_IDS);

// Blueprint validation constants (mirrored verbatim in firebase-blueprint.json & firestore.rules)
export const VALIDATION = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  PHRASE_ID_PATTERN: /^phr_[a-z0-9_]+$/,
  UNIT_ID_PATTERN: /^unit_[0-9]+$/,
  PACK_ID_PATTERN: /^pack_unit_[0-9]+$/,
  FILENAME_PATTERN: /^[a-z0-9_]+\.wav$/,
  USERNAME_PATTERN: /^[a-z0-9_]{3,24}$/,
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  PASSWORD_MIN: 6,
  ID_MAX: 128,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 60,
  DIALECT_MAX: 80,
  CREDIT_NAME_MAX: 80,
  MIC_SETUP_MAX: 120,
  RELEASE_VERSION_MAX: 20,
  NOTES_MAX: 300,
  PHRASE_TEXT_MAX: 200,
  QUALITY_WARNINGS_MAX: 200,
  DURATION_MIN_MS: 100,
  DURATION_MAX_MS: 30000,
  BYTE_SIZE_MIN: 100,
  BYTE_SIZE_MAX: 700000,
  AUDIO_BASE64_MIN: 100,
  AUDIO_BASE64_MAX: 920000,
  ALLOWED_SAMPLE_RATES: [8000, 12000, 16000, 22050, 24000, 44100, 48000] as const,
};

export type VoiceType = '' | 'female' | 'male' | 'youth' | 'elder';
export type AgeGroup = '' | 'youth' | 'adult' | 'elder';

export const GENDER_OPTIONS: { value: 'female' | 'male'; label: string }[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
];

export const VOICE_TYPE_OPTIONS: { value: VoiceType; label: string }[] = [
  { value: '', label: 'Select gender' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
];

export const VOICE_TYPE_LABEL_MAP: Record<VoiceType, string> = {
  '': '',
  female: 'Female',
  male: 'Male',
  youth: 'Youth',
  elder: 'Elder',
};

export const AGE_GROUP_OPTIONS: { value: AgeGroup; label: string; hint: string }[] = [
  { value: 'youth', label: 'Youth', hint: 'Under 25' },
  { value: 'adult', label: 'Adult', hint: '25–54' },
  { value: 'elder', label: 'Elder', hint: '55+' },
];

export const AGE_GROUP_LABEL_MAP: Record<AgeGroup, string> = {
  '': '',
  youth: 'Youth',
  adult: 'Adult',
  elder: 'Elder',
};

export const DIALECT_SUGGESTIONS = [
  'Standard Igbo (Izugbe)',
  'Enugu',
  'Nsukka (Enugu)',
  'Owerri (Imo)',
  'Orlu (Imo)',
  'Okigwe (Imo)',
  'Onitsha (Anambra)',
  'Awka (Anambra)',
  'Nnewi (Anambra)',
  'Aba / Ngwa (Abia)',
  'Umuahia (Abia)',
  'Ohafia (Abia)',
  'Abakaliki (Ebonyi)',
  'Afikpo (Ebonyi)',
  'Asaba / Anioma (Delta)',
  'Ikwerre / Rivers',
  'Diaspora',
];

export type AudioQualityWarningCode =
  | 'clipped'
  | 'too_quiet'
  | 'mostly_silence'
  | 'high_noise'
  | 'bluetooth_mic';

export type PeakTargetStatus = 'ideal' | 'low' | 'too_quiet' | 'hot' | 'clipped';

export interface AudioQualityWarning {
  code: AudioQualityWarningCode;
  message: string;
}

export type PhraseReviewState = 'needs_tones' | 'draft' | 'verified';

export interface PhraseOverride {
  phraseId: string;
  igboReadAloud: string;
  englishMeaning: string;
  recordingNotes: string;
  reviewState: PhraseReviewState;
  visibility: 'shared';
  updatedByUid: string;
  updatedAt?: Timestamp | null;
}

export type PhraseFlagStatus = 'open' | 'resolved';

export interface PhraseFlag {
  id: string;
  phraseId: string;
  suggestedIgbo: string;
  note: string;
  contributorUid: string;
  contributorName: string;
  status: PhraseFlagStatus;
  visibility: 'shared';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Phrase {
  order: number;
  phraseId: string;
  unitId: string;
  audioPackId: string;
  lessonId: string;
  expectedFilename: string;
  igboReadAloud: string;
  englishMeaning: string;
  category: string;
  recordingNotes: string;
  recordedBy: string;
  takesOk: string;
  reviewState?: PhraseReviewState;
  isOverridden?: boolean;
}

export type RecordingStatus = 'pending' | 'approved' | 'needs_retake';

export interface RecordingRecord {
  id: string;
  phraseId: string;
  unitId: string;
  audioPackId: string;
  expectedFilename: string;
  contributorUid: string;
  contributorUsername?: string;
  contributorName: string;
  dialect: string;
  voiceType?: VoiceType;
  ageGroup?: AgeGroup;
  qualityWarnings?: string;
  notes: string;
  visibility: 'shared';
  status: RecordingStatus;
  durationMs: number;
  sampleRate: number;
  byteSize: number;
  mimeType: 'audio/wav';
  reviewerNote?: string;
  reviewedAt?: Timestamp | null;
  reviewedByUid?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ContributorProfile {
  uid: string;
  username?: string;
  displayName: string;
  dialect: string;
  voiceType?: VoiceType;
  ageGroup?: AgeGroup;
  creditName?: string;
  micSetup?: string;
  releaseAccepted?: boolean;
  releaseAcceptedAt?: Timestamp | null;
  releaseVersion?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EncodedTake {
  wavBlob: Blob;
  wavBase64: string;
  byteSize: number;
  durationMs: number;
  sampleRate: number;
  sourceChannels: number;
  peaks: number[];
  sourceLabel: string;
  trimmed: boolean;
  normalized: boolean;
  warnings: AudioQualityWarning[];
  peakDb: number;
  noiseFloorDb: number;
  snrDb: number;
  targetLevelStatus: PeakTargetStatus;
  clippedSamples: number;
  downsampledFrom?: number;
}

export type AppView = 'home' | 'auth' | 'admin' | 'record' | 'phrases' | 'mine' | 'review';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}
