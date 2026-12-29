import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatBytes, formatDuration, formatSampleRate } from '../lib/audio';
import { downloadBlob } from '../lib/export';
import { deleteRecordingPair, fetchAudioClipBlob, saveContributorProfile } from '../lib/recordings';
import {
  AGE_GROUP_LABEL_MAP,
  AGE_GROUP_OPTIONS,
  AgeGroup,
  DIALECT_SUGGESTIONS,
  Phrase,
  PILOT_PHRASE_IDS,
  RecordingRecord,
  VALIDATION,
  VOICE_TYPE_LABEL_MAP,
  VOICE_TYPE_OPTIONS,
  VoiceType,
} from '../types';
import { AudioPlayButton } from './AudioPlayButton';

interface MyClipsProps {
  user: User | null;
  phrasesById: Map<string, Phrase>;
  recordings: RecordingRecord[];
  username?: string;
  displayName: string;
  dialect: string;
  voiceType: VoiceType;
  ageGroup: AgeGroup;
  creditName: string;
  micSetup: string;
  releaseAccepted: boolean;
  hasProfile: boolean;
  onSignIn: () => void;
  onProfileSaved: (profile: {
    displayName: string;
    dialect: string;
    voiceType: VoiceType;
    ageGroup: AgeGroup;
    creditName: string;
    micSetup: string;
    releaseAccepted: boolean;
  }) => void;
  onRecordingDeleted: (recordingId: string) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function MyClips({
  user,
  phrasesById,
  recordings,
  username,
  displayName,
  dialect,
  voiceType,
  ageGroup,
  creditName,
  micSetup,
  releaseAccepted,
  hasProfile,
  onSignIn,
  onProfileSaved,
  onRecordingDeleted,
  onToast,
}: MyClipsProps) {
  const [nameDraft, setNameDraft] = useState(displayName);
  const [dialectDraft, setDialectDraft] = useState(dialect);
  const [voiceDraft, setVoiceDraft] = useState<VoiceType>(voiceType);
  const [ageDraft, setAgeDraft] = useState<AgeGroup>(ageGroup);
  const [creditDraft, setCreditDraft] = useState(creditName);
  const [micDraft, setMicDraft] = useState(micSetup);
  const [releaseDraft, setReleaseDraft] = useState(releaseAccepted);
  const [savingProfile, setSavingProfile] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(displayName);
    setDialectDraft(dialect);
    setVoiceDraft(voiceType);
    setAgeDraft(ageGroup);
    setCreditDraft(creditName);
    setMicDraft(micSetup);
    setReleaseDraft(releaseAccepted);
  }, [displayName, dialect, voiceType, ageGroup, creditName, micSetup, releaseAccepted]);

  const myClips = useMemo(
    () => (user ? recordings.filter((r) => r.contributorUid === user.uid) : []),
    [recordings, user]
  );

  const pilotProgress = useMemo(() => {
    let recorded = 0;
    let approved = 0;
    for (const id of PILOT_PHRASE_IDS) {
      const takes = myClips.filter((c) => c.phraseId === id);
      if (takes.length > 0) recorded++;
      if (takes.some((c) => c.status === 'approved')) approved++;
    }
    return { total: PILOT_PHRASE_IDS.length, recorded, approved };
  }, [myClips]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <img
          src="/assets/aistudio/Friendly_Tortoise_Mascot_with_Staff_ae06bc6a.png"
          alt="Friendly Igbo tortoise mascot"
          className="w-28 h-32 mx-auto mb-4 object-contain mix-blend-multiply"
        />
        <h1 className="text-2xl font-bold text-[#172114]">Your recordings</h1>
        <p className="mt-2 text-sm text-[#495446] leading-relaxed">
          Create a unique username (or sign back in) so your voice clips are linked to your name, male or female voice, and Igbo region of origin.
        </p>
        <p className="mt-2 text-xs text-[#637060]">
          No Google account required — just pick a username and passcode to save and manage your takes across devices.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 min-h-[48px] px-7 inline-flex items-center justify-center rounded-xl bg-[#2A850E] hover:bg-[#216B0A] text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          Join / Sign in with username
        </button>
      </div>
    );
  }

  const approvedCount = myClips.filter((r) => r.status === 'approved').length;
  const pendingCount = myClips.filter((r) => r.status === 'pending').length;
  const retakeCount = myClips.filter((r) => r.status === 'needs_retake').length;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const saved = await saveContributorProfile({
        uid: user.uid,
        displayName: nameDraft,
        dialect: dialectDraft,
        voiceType: voiceDraft,
        ageGroup: ageDraft,
        creditName: creditDraft,
        micSetup: micDraft,
        releaseAccepted: releaseDraft,
        setReleaseTimestamp: releaseDraft && !releaseAccepted,
        isExisting: hasProfile,
      });
      onProfileSaved({
        displayName: saved.displayName,
        dialect: saved.dialect,
        voiceType: saved.voiceType ?? '',
        ageGroup: saved.ageGroup ?? '',
        creditName: saved.creditName ?? '',
        micSetup: saved.micSetup ?? '',
        releaseAccepted: saved.releaseAccepted ?? false,
      });
      onToast('Speaker profile & attribution saved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDelete = async (rec: RecordingRecord) => {
    setDeletingId(rec.id);
    try {
      await deleteRecordingPair(rec.id);
      onRecordingDeleted(rec.id);
      onToast('Recording deleted.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete recording.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = async (rec: RecordingRecord) => {
    try {
      const blob = await fetchAudioClipBlob(rec.id);
      downloadBlob(blob, rec.expectedFilename);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not download audio.', 'error');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12 space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#172114]">My Clips</h1>
        <p className="mt-1 text-sm text-[#495446]">
          Manage your speaker profile, mic setup, 5-clip pilot progress, and About &amp; Credits release for Ụzọ.
        </p>
      </div>

      {/* Unboxed quiet metric strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-6 py-5 border-y border-[#E7EBE1]">
        <div>
          <p className="text-xs text-[#637060]">5-clip pilot</p>
          <p className="text-2xl font-bold text-[#172114] tabular-nums mt-0.5">
            {pilotProgress.recorded}/{pilotProgress.total}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#637060]">Submitted</p>
          <p className="text-2xl font-bold text-[#172114] tabular-nums mt-0.5">{myClips.length}</p>
        </div>
        <div>
          <p className="text-xs text-[#637060]">Approved</p>
          <p className="text-2xl font-bold text-[#2A850E] tabular-nums mt-0.5">{approvedCount}</p>
        </div>
        <div>
          <p className="text-xs text-[#637060]">Pending review</p>
          <p className="text-2xl font-bold text-[#172114] tabular-nums mt-0.5">{pendingCount}</p>
        </div>
        <div>
          <p className="text-xs text-[#637060]">Needs retake</p>
          <p className="text-2xl font-bold text-[#A85411] tabular-nums mt-0.5">{retakeCount}</p>
        </div>
      </div>

      {/* Speaker profile + Attribution release form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white border border-[#DBE0D4] rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[#172114]">Speaker details &amp; attribution</h2>
            {username && (
              <span className="text-xs font-semibold text-[#2A850E] bg-[#ECF6E7] px-2.5 py-0.5 rounded-full">
                @{username}
              </span>
            )}
          </div>
          {releaseAccepted ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2A850E]">
              <ShieldCheck className="w-4 h-4" />
              Release signed
            </span>
          ) : (
            <span className="text-xs font-medium text-[#A85411]">Release pending</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="display-name" className="block text-xs font-medium text-[#495446] mb-1.5">
              Your name (CSV)
            </label>
            <input
              id="display-name"
              type="text"
              required
              maxLength={VALIDATION.DISPLAY_NAME_MAX}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
            />
          </div>
          <div>
            <label htmlFor="dialect" className="block text-xs font-medium text-[#495446] mb-1.5">
              Igbo region of origin / dialect
            </label>
            <input
              id="dialect"
              type="text"
              list="dialect-options-profile"
              maxLength={VALIDATION.DIALECT_MAX}
              value={dialectDraft}
              onChange={(e) => setDialectDraft(e.target.value)}
              placeholder="e.g., Enugu, Owerri, Onitsha"
              className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white placeholder:text-[#84918A]"
            />
            <datalist id="dialect-options-profile">
              {DIALECT_SUGGESTIONS.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="voice-type" className="block text-xs font-medium text-[#495446] mb-1.5">
              Gender
            </label>
            <select
              id="voice-type"
              value={voiceDraft}
              onChange={(e) => setVoiceDraft(e.target.value as VoiceType)}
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
            <label htmlFor="age-group" className="block text-xs font-medium text-[#495446] mb-1.5">
              Age group
            </label>
            <select
              id="age-group"
              value={ageDraft}
              onChange={(e) => setAgeDraft(e.target.value as AgeGroup)}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="credit-name" className="block text-xs font-medium text-[#495446] mb-1.5">
              Name for Ụzọ&apos;s About &amp; Credits screen
            </label>
            <input
              id="credit-name"
              type="text"
              maxLength={VALIDATION.CREDIT_NAME_MAX}
              value={creditDraft}
              onChange={(e) => setCreditDraft(e.target.value)}
              placeholder='e.g., Amaka O. or "Anonymous"'
              className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white placeholder:text-[#84918A]"
            />
          </div>
          <div>
            <label htmlFor="mic-setup" className="block text-xs font-medium text-[#495446] mb-1.5">
              Microphone &amp; room note (optional)
            </label>
            <input
              id="mic-setup"
              type="text"
              maxLength={VALIDATION.MIC_SETUP_MAX}
              value={micDraft}
              onChange={(e) => setMicDraft(e.target.value)}
              placeholder="e.g., Wired USB mic in quiet closet"
              className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white placeholder:text-[#84918A]"
            />
          </div>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F7F8F4] border border-[#E7EBE1] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={releaseDraft}
            onChange={(e) => setReleaseDraft(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[#2A850E] shrink-0"
          />
          <span className="text-xs text-[#172114] leading-relaxed">
            I confirm my recordings are original human speech licensed for commercial use inside <strong>Ụzọ</strong> (including bundling, offline downloads, and pitch-preserved slow playback).
          </span>
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[40px] px-5 inline-flex items-center gap-2 rounded-lg bg-[#2A850E] hover:bg-[#216B0A] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save details</span>
          </button>
        </div>
      </form>

      {/* Personal submitted clips list */}
      <div className="bg-white border border-[#DBE0D4] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E7EBE1]">
          <h2 className="text-base font-bold text-[#172114]">Submitted clips</h2>
        </div>

        {myClips.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-[#637060]">
            You have not submitted any voice clips yet. Head to Record to start with the 5-clip pilot.
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1E9]">
            {myClips.map((rec) => {
              const phrase = phrasesById.get(rec.phraseId);
              const canDelete = rec.status === 'pending' || rec.status === 'needs_retake';
              const voiceLabel = rec.voiceType ? VOICE_TYPE_LABEL_MAP[rec.voiceType] : '';
              const ageLabel = rec.ageGroup ? AGE_GROUP_LABEL_MAP[rec.ageGroup] : '';
              return (
                <div
                  key={rec.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-[#172114] igbo-phrase">
                      {phrase?.igboReadAloud ?? rec.phraseId}
                    </p>
                    <p className="text-sm text-[#495446]">
                      {phrase?.englishMeaning ?? rec.expectedFilename}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#637060] tabular-nums">
                      {rec.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 text-[#2A850E] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approved
                        </span>
                      ) : rec.status === 'needs_retake' ? (
                        <span className="inline-flex items-center gap-1 text-[#A85411] font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Needs retake
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Pending review
                        </span>
                      )}
                      {rec.dialect && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{rec.dialect}</span>
                        </>
                      )}
                      {voiceLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{voiceLabel}</span>
                        </>
                      )}
                      {ageLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{ageLabel}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatDuration(rec.durationMs)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatSampleRate(rec.sampleRate)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(rec.byteSize)}</span>
                    </div>
                    {rec.reviewerNote && (
                      <p className="mt-2 text-xs text-[#A85411] bg-[#FBF2E6] px-3 py-2 rounded-lg">
                        Reviewer note: {rec.reviewerNote}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <AudioPlayButton
                      recordingId={rec.id}
                      label="Play"
                      onError={(m) => onToast(m, 'error')}
                    />
                    <button
                      type="button"
                      onClick={() => handleDownload(rec)}
                      aria-label={`Download ${rec.expectedFilename}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[#DBE0D4] text-[#495446] hover:text-[#2A850E] hover:border-[#2A850E] bg-white cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === rec.id}
                        onClick={() => handleDelete(rec)}
                        aria-label="Delete recording"
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[#DBE0D4] text-[#637060] hover:text-[#D42020] hover:border-[#D42020] bg-white cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {deletingId === rec.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
