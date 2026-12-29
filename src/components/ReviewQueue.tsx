import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Loader2,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBytes, formatDuration, formatSampleRate, formatWarningLabel } from '../lib/audio';
import { formatUnitLabel } from '../lib/csv';
import {
  downloadBlob,
  exportContributorsCsvFile,
  exportRecordingsZip,
  exportUpdatedCsvFile,
} from '../lib/export';
import {
  deleteRecordingPair,
  fetchAudioClipBlob,
  reviewRecording,
  updatePhraseFlagStatus,
} from '../lib/recordings';
import {
  AGE_GROUP_LABEL_MAP,
  ContributorProfile,
  Phrase,
  PhraseFlag,
  PhraseFlagStatus,
  PhraseOverride,
  PILOT_PHRASE_SET,
  RecordingRecord,
  RecordingStatus,
  VALIDATION,
  VOICE_TYPE_LABEL_MAP,
} from '../types';
import { AudioPlayButton } from './AudioPlayButton';
import { PhraseEditorModal } from './PhraseEditorModal';

interface ReviewQueueProps {
  phrases: Phrase[];
  phrasesById: Map<string, Phrase>;
  recordings: RecordingRecord[];
  recordingsByPhrase: Map<string, RecordingRecord[]>;
  flags: PhraseFlag[];
  contributors: ContributorProfile[];
  onRecordingUpdated: (id: string, status: RecordingStatus, note: string) => void;
  onRecordingDeleted: (id: string) => void;
  onPhraseOverrideSaved: (override: PhraseOverride) => void;
  onFlagStatusChanged: (flagId: string, status: PhraseFlagStatus) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function ReviewQueue({
  phrases,
  phrasesById,
  recordings,
  recordingsByPhrase,
  flags,
  contributors,
  onRecordingUpdated,
  onRecordingDeleted,
  onPhraseOverrideSaved,
  onFlagStatusChanged,
  onToast,
}: ReviewQueueProps) {
  const [statusFilter, setStatusFilter] = useState<'pending' | 'needs_retake' | 'approved' | 'all'>('pending');
  const [viewMode, setViewMode] = useState<'compare' | 'flat'>('compare');
  const [organizeByPack, setOrganizeByPack] = useState(true);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingPhrase, setEditingPhrase] = useState<Phrase | null>(null);
  const [exportState, setExportState] = useState<{ mode: string; done: number; total: number } | null>(null);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let retake = 0;
    for (const r of recordings) {
      if (r.status === 'pending') pending++;
      else if (r.status === 'approved') approved++;
      else if (r.status === 'needs_retake') retake++;
    }
    return { pending, approved, retake, all: recordings.length };
  }, [recordings]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return recordings;
    return recordings.filter((r) => r.status === statusFilter);
  }, [recordings, statusFilter]);

  // Group takes by phrase for side-by-side comparison (including all takes for any phrase that matches the filter)
  const groupedPhrases = useMemo(() => {
    const matchingPhraseIds = new Set(filtered.map((r) => r.phraseId));
    const groups: { phraseId: string; phrase?: Phrase; takes: RecordingRecord[] }[] = [];
    for (const phraseId of matchingPhraseIds) {
      const takes = recordingsByPhrase.get(phraseId) ?? [];
      if (takes.length > 0) {
        groups.push({
          phraseId,
          phrase: phrasesById.get(phraseId),
          takes,
        });
      }
    }
    groups.sort((a, b) => (a.phrase?.order ?? 9999) - (b.phrase?.order ?? 9999));
    return groups;
  }, [filtered, phrasesById, recordingsByPhrase]);

  const handleReview = async (rec: RecordingRecord, nextStatus: RecordingStatus) => {
    setBusyId(rec.id);
    const note = noteDrafts[rec.id] ?? rec.reviewerNote ?? '';
    try {
      await reviewRecording(rec.id, nextStatus, note);
      onRecordingUpdated(rec.id, nextStatus, note.trim());
      onToast(
        nextStatus === 'approved'
          ? `Approved take by ${rec.contributorName}`
          : `Marked ${rec.expectedFilename} for retake`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update review status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (rec: RecordingRecord) => {
    setBusyId(rec.id);
    try {
      await deleteRecordingPair(rec.id);
      onRecordingDeleted(rec.id);
      onToast(`Deleted take for ${rec.expectedFilename}`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete recording.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadOne = async (rec: RecordingRecord) => {
    try {
      const blob = await fetchAudioClipBlob(rec.id);
      downloadBlob(blob, rec.expectedFilename);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not download audio.', 'error');
    }
  };

  const openFlagsByPhrase = useMemo(() => {
    const map = new Map<string, PhraseFlag[]>();
    for (const f of flags) {
      if (f.status !== 'open') continue;
      const list = map.get(f.phraseId);
      if (list) list.push(f);
      else map.set(f.phraseId, [f]);
    }
    return map;
  }, [flags]);

  const handleResolveFlag = async (flagId: string) => {
    try {
      await updatePhraseFlagStatus(flagId, 'resolved');
      onFlagStatusChanged(flagId, 'resolved');
      onToast('Flag marked resolved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update flag.', 'error');
    }
  };

  const handleExportZip = async (mode: 'approved_all' | 'all_best') => {
    try {
      const result = await exportRecordingsZip({
        phrases,
        recordingsByPhrase,
        flags,
        mode,
        organizeByPack,
        onProgress: (done, total) => setExportState({ mode, done, total }),
      });
      onToast(`Downloaded ${result.count} WAV clips (${result.zipFilename})`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExportState(null);
    }
  };

  const renderTakeCard = (rec: RecordingRecord, compact = false) => {
    const noteVal = noteDrafts[rec.id] ?? rec.reviewerNote ?? '';
    const isBusy = busyId === rec.id;
    const voiceLabel = rec.voiceType ? VOICE_TYPE_LABEL_MAP[rec.voiceType] : '';
    const ageLabel = rec.ageGroup ? AGE_GROUP_LABEL_MAP[rec.ageGroup] : '';
    const warningList = (rec.qualityWarnings || '')
      .split(',')
      .map((w) => w.trim())
      .filter(Boolean);

    return (
      <div
        key={rec.id}
        className={`flex flex-col justify-between gap-3 ${
          compact ? 'p-4 rounded-xl bg-[#FAFAF7] border border-[#E7EBE1]' : 'p-5 sm:p-6'
        }`}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                {rec.status === 'approved' ? (
                  <span className="inline-flex items-center gap-1 text-[#2A850E] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approved
                  </span>
                ) : rec.status === 'needs_retake' ? (
                  <span className="inline-flex items-center gap-1 text-[#A85411] font-semibold">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Needs retake
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#495446]">
                    <Clock className="w-3.5 h-3.5" />
                    Pending
                  </span>
                )}
                <span aria-hidden="true" className="text-[#C6CFC0]">·</span>
                <span className="font-semibold text-[#172114]">
                  {rec.contributorName}
                  {rec.contributorUsername ? (
                    <span className="ml-1 font-normal text-[#637060]">
                      (@{rec.contributorUsername})
                    </span>
                  ) : null}
                </span>
                {rec.dialect && (
                  <>
                    <span aria-hidden="true" className="text-[#C6CFC0]">·</span>
                    <span className="text-[#495446]">{rec.dialect}</span>
                  </>
                )}
                {voiceLabel && (
                  <>
                    <span aria-hidden="true" className="text-[#C6CFC0]">·</span>
                    <span className="text-[#495446]">{voiceLabel}</span>
                  </>
                )}
                {ageLabel && (
                  <>
                    <span aria-hidden="true" className="text-[#C6CFC0]">·</span>
                    <span className="text-[#495446]">{ageLabel}</span>
                  </>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#637060] tabular-nums">
                <span>{formatDuration(rec.durationMs)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatSampleRate(rec.sampleRate)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(rec.byteSize)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <AudioPlayButton
                recordingId={rec.id}
                label="Listen"
                size={compact ? 'sm' : 'md'}
                onError={(m) => onToast(m, 'error')}
              />
              <button
                type="button"
                onClick={() => handleDownloadOne(rec)}
                aria-label={`Download ${rec.expectedFilename}`}
                className={`${
                  compact ? 'min-h-[34px] min-w-[34px]' : 'min-h-[40px] min-w-[40px]'
                } inline-flex items-center justify-center rounded-lg border border-[#DBE0D4] text-[#495446] hover:text-[#2A850E] hover:border-[#2A850E] bg-white cursor-pointer transition-colors`}
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDelete(rec)}
                aria-label="Delete recording"
                className={`${
                  compact ? 'min-h-[34px] min-w-[34px]' : 'min-h-[40px] min-w-[40px]'
                } inline-flex items-center justify-center rounded-lg border border-[#DBE0D4] text-[#637060] hover:text-[#D42020] hover:border-[#D42020] bg-white cursor-pointer transition-colors disabled:opacity-50`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!compact && phrasesById.get(rec.phraseId) && (
            <div>
              <p className="text-lg font-bold text-[#172114] igbo-phrase">
                {phrasesById.get(rec.phraseId)?.igboReadAloud}
              </p>
              <p className="text-sm text-[#495446]">
                {phrasesById.get(rec.phraseId)?.englishMeaning}
              </p>
            </div>
          )}

          {rec.notes && (
            <p className="text-xs text-[#495446] leading-relaxed">
              Speaker note: “{rec.notes}”
            </p>
          )}

          {warningList.length > 0 && (
            <div className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#A85411]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{warningList.map(formatWarningLabel).join(' · ')}</span>
            </div>
          )}
        </div>

        {/* Review actions */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <input
            type="text"
            maxLength={VALIDATION.NOTES_MAX}
            value={noteVal}
            onChange={(e) =>
              setNoteDrafts((prev) => ({ ...prev, [rec.id]: e.target.value }))
            }
            placeholder="Feedback note…"
            className="flex-1 min-w-0 min-h-[38px] px-3 text-xs text-[#172114] bg-white border border-[#DBE0D4] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2A850E] placeholder:text-[#84918A]"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleReview(rec, 'needs_retake')}
              className="flex-1 sm:flex-none min-h-[38px] px-3 inline-flex items-center justify-center gap-1 rounded-lg border border-[#DBE0D4] bg-white hover:bg-[#FBF2E6] hover:border-[#A85411] hover:text-[#A85411] text-xs font-semibold text-[#495446] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retake</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleReview(rec, 'approved')}
              className="flex-1 sm:flex-none min-h-[38px] px-3.5 inline-flex items-center justify-center gap-1 rounded-lg bg-[#2A850E] hover:bg-[#216B0A] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Approve</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#E7EBE1]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#172114]">Review &amp; Export</h1>
          <p className="mt-1 text-sm text-[#495446] tabular-nums">
            {counts.pending} pending · {counts.approved} approved · {counts.retake} needs retake
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 mr-1 text-xs text-[#495446] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={organizeByPack}
              onChange={(e) => setOrganizeByPack(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#2A850E]"
            />
            <span>Pack folders</span>
          </label>

          <button
            type="button"
            onClick={() => exportContributorsCsvFile(contributors, recordings)}
            className="min-h-[40px] px-3.5 inline-flex items-center gap-2 text-xs font-semibold text-[#172114] bg-white border border-[#DBE0D4] hover:border-[#2A850E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Releases CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportUpdatedCsvFile(phrases, recordingsByPhrase)}
            className="min-h-[40px] px-3.5 inline-flex items-center gap-2 text-xs font-semibold text-[#172114] bg-white border border-[#DBE0D4] hover:border-[#2A850E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Sheet CSV</span>
          </button>

          <button
            type="button"
            disabled={exportState !== null || counts.all === 0}
            onClick={() => handleExportZip('all_best')}
            className="min-h-[40px] px-4 inline-flex items-center gap-2 text-xs font-semibold text-[#172114] bg-white border border-[#DBE0D4] hover:border-[#2A850E] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {exportState?.mode === 'all_best' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="tabular-nums">
                  {exportState.done}/{exportState.total}
                </span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Best WAVs (.zip)</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={exportState !== null || counts.approved === 0}
            onClick={() => handleExportZip('approved_all')}
            className="min-h-[40px] px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {exportState?.mode === 'approved_all' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="tabular-nums">
                  {exportState.done}/{exportState.total}
                </span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>All approved WAVs (.zip)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Filter & View mode row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-[#EEF1E9] rounded-xl overflow-x-auto max-w-full">
          {(
            [
              ['pending', `Pending (${counts.pending})`],
              ['needs_retake', `Needs retake (${counts.retake})`],
              ['approved', `Approved (${counts.approved})`],
              ['all', `All (${counts.all})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                statusFilter === val
                  ? 'bg-white text-[#172114] shadow-xs'
                  : 'text-[#495446] hover:text-[#172114]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center p-1 bg-[#EEF1E9] rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'compare'
                ? 'bg-white text-[#172114] shadow-xs'
                : 'text-[#495446] hover:text-[#172114]'
            }`}
          >
            Compare by phrase
          </button>
          <button
            type="button"
            onClick={() => setViewMode('flat')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'flat'
                ? 'bg-white text-[#172114] shadow-xs'
                : 'text-[#495446] hover:text-[#172114]'
            }`}
          >
            Individual list
          </button>
        </div>
      </div>

      {/* Review Content */}
      {viewMode === 'compare' ? (
        groupedPhrases.length === 0 ? (
          <div className="bg-white border border-[#DBE0D4] rounded-2xl py-14 px-6 text-center text-sm text-[#637060]">
            <img
              src="/assets/aistudio/Friendly_Tortoise_Mascot_with_Staff_ae06bc6a.png"
              alt="Friendly Igbo tortoise mascot"
              className="w-20 h-24 mx-auto mb-3 object-contain mix-blend-multiply"
            />
            {statusFilter === 'pending'
              ? 'All caught up — no clips waiting for review right now.'
              : 'No recordings in this view yet.'}
          </div>
        ) : (
          <div className="space-y-5">
            {groupedPhrases.map(({ phraseId, phrase, takes }) => {
              const isFlagged =
                phrase?.reviewState === 'needs_tones' || phrase?.reviewState === 'draft';
              return (
                <section
                  key={phraseId}
                  className="bg-white border border-[#DBE0D4] rounded-2xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#EEF1E9]">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#637060] mb-1">
                        {phrase && (
                          <>
                            <span className="tabular-nums font-medium text-[#495446]">
                              Phrase {phrase.order}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatUnitLabel(phrase.unitId)}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="font-mono">{phrase?.expectedFilename ?? phraseId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums font-medium text-[#172114]">
                          {takes.length} {takes.length === 1 ? 'take' : 'takes to compare'}
                        </span>
                        {PILOT_PHRASE_SET.has(phraseId) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#2A850E]">Pilot clip</span>
                          </>
                        )}
                        {isFlagged && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#A85411]">
                              {phrase?.reviewState === 'needs_tones'
                                ? 'Needs tone marks'
                                : 'Draft phrasing'}
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="text-xl font-bold text-[#172114] igbo-phrase">
                        {phrase?.igboReadAloud ?? phraseId}
                      </h2>
                      <p className="text-sm text-[#495446]">{phrase?.englishMeaning}</p>
                    </div>

                    {phrase && (
                      <button
                        type="button"
                        onClick={() => setEditingPhrase(phrase)}
                        className="self-start min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#495446] hover:text-[#2A850E] border border-[#DBE0D4] hover:border-[#2A850E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit text</span>
                      </button>
                    )}
                  </div>

                  {/* Volunteer text/tone flags for this phrase */}
                  {(openFlagsByPhrase.get(phraseId)?.length ?? 0) > 0 && (
                    <div className="space-y-1.5">
                      {(openFlagsByPhrase.get(phraseId) ?? []).map((fl) => (
                        <div
                          key={fl.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FBF2E6] text-xs text-[#A85411]"
                        >
                          <span>
                            <strong>Flag by {fl.contributorName}:</strong> {fl.note}
                            {fl.suggestedIgbo ? ` (Suggested: ${fl.suggestedIgbo})` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleResolveFlag(fl.id)}
                            className="self-start sm:self-auto px-2.5 py-1 rounded-md bg-white border border-[#E6D4B8] text-[#A85411] hover:bg-[#FFF9F0] font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Mark resolved
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Side-by-side grid when multiple takes exist */}
                  <div
                    className={`grid gap-4 ${
                      takes.length >= 2 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {takes.map((rec) => renderTakeCard(rec, true))}
                  </div>
                </section>
              );
            })}
          </div>
        )
      ) : (
        <div className="bg-white border border-[#DBE0D4] rounded-2xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-16 px-6 text-center text-sm text-[#637060]">
              {statusFilter === 'pending'
                ? 'No clips waiting for review right now.'
                : 'No recordings in this view yet.'}
            </div>
          ) : (
            <div className="divide-y divide-[#EEF1E9]">
              {filtered.map((rec) => renderTakeCard(rec, false))}
            </div>
          )}
        </div>
      )}

      {editingPhrase && (
        <PhraseEditorModal
          phrase={editingPhrase}
          onClose={() => setEditingPhrase(null)}
          onSaved={onPhraseOverrideSaved}
          onToast={onToast}
        />
      )}
    </div>
  );
}
