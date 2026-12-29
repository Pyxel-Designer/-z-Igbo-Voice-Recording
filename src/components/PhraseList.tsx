import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Loader2,
  Mic,
  Pencil,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatDuration } from '../lib/audio';
import { formatUnitLabel, pickBestRecordingForPhrase } from '../lib/csv';
import { exportRecordingsZip, exportUpdatedCsvFile } from '../lib/export';
import {
  Phrase,
  PhraseFlag,
  PhraseOverride,
  PILOT_PHRASE_SET,
  RecordingRecord,
} from '../types';
import { AudioPlayButton } from './AudioPlayButton';
import { PhraseEditorModal } from './PhraseEditorModal';

interface PhraseListProps {
  phrases: Phrase[];
  recordingsByPhrase: Map<string, RecordingRecord[]>;
  openFlagsByPhrase: Map<string, PhraseFlag[]>;
  isAdmin: boolean;
  onJumpToRecord: (index: number) => void;
  onPhraseOverrideSaved: (override: PhraseOverride) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function PhraseList({
  phrases,
  recordingsByPhrase,
  openFlagsByPhrase,
  isAdmin,
  onJumpToRecord,
  onPhraseOverrideSaved,
  onToast,
}: PhraseListProps) {
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pilot' | 'missing' | 'needs_voices' | 'needs_tones' | 'flagged' | 'approved'
  >('all');
  const [editingPhrase, setEditingPhrase] = useState<Phrase | null>(null);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);

  const units = useMemo(() => Array.from(new Set(phrases.map((p) => p.unitId))), [phrases]);
  const categories = useMemo(
    () => Array.from(new Set(phrases.map((p) => p.category))).sort(),
    [phrases]
  );

  const totalRecorded = useMemo(() => {
    let n = 0;
    for (const p of phrases) {
      if ((recordingsByPhrase.get(p.phraseId)?.length ?? 0) > 0) n++;
    }
    return n;
  }, [phrases, recordingsByPhrase]);

  const multiVoiceCount = useMemo(() => {
    let n = 0;
    for (const p of phrases) {
      const takes = recordingsByPhrase.get(p.phraseId) ?? [];
      const speakers = new Set(takes.map((t) => `${t.contributorUid}|${t.dialect}`));
      if (speakers.size >= 2) n++;
    }
    return n;
  }, [phrases, recordingsByPhrase]);

  const needsToneCount = useMemo(
    () => phrases.filter((p) => p.reviewState === 'needs_tones' || p.reviewState === 'draft').length,
    [phrases]
  );

  const openFlaggedPhraseCount = useMemo(() => openFlagsByPhrase.size, [openFlagsByPhrase]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return phrases
      .map((phrase, index) => ({ phrase, index }))
      .filter(({ phrase }) => {
        if (unitFilter !== 'all' && phrase.unitId !== unitFilter) return false;
        if (categoryFilter !== 'all' && phrase.category !== categoryFilter) return false;

        const takes = recordingsByPhrase.get(phrase.phraseId) ?? [];
        const hasAny = takes.length > 0;
        const hasApproved = takes.some((t) => t.status === 'approved');
        const speakerCount = new Set(takes.map((t) => `${t.contributorUid}|${t.dialect}`)).size;
        const hasOpenFlag = (openFlagsByPhrase.get(phrase.phraseId)?.length ?? 0) > 0;

        if (statusFilter === 'pilot' && !PILOT_PHRASE_SET.has(phrase.phraseId)) return false;
        if (statusFilter === 'missing' && hasAny) return false;
        if (statusFilter === 'needs_voices' && speakerCount >= 2) return false;
        if (statusFilter === 'flagged' && !hasOpenFlag) return false;
        if (statusFilter === 'approved' && !hasApproved) return false;
        if (
          statusFilter === 'needs_tones' &&
          phrase.reviewState !== 'needs_tones' &&
          phrase.reviewState !== 'draft'
        ) {
          return false;
        }

        if (!q) return true;
        return (
          phrase.igboReadAloud.toLowerCase().includes(q) ||
          phrase.englishMeaning.toLowerCase().includes(q) ||
          phrase.expectedFilename.toLowerCase().includes(q) ||
          phrase.category.toLowerCase().includes(q)
        );
      });
  }, [categoryFilter, openFlagsByPhrase, phrases, recordingsByPhrase, search, statusFilter, unitFilter]);

  const handleExportZip = async () => {
    try {
      const result = await exportRecordingsZip({
        phrases,
        recordingsByPhrase,
        mode: 'all_best',
        organizeByPack: true,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      onToast(`Exported ${result.count} WAV clips to ${result.zipFilename}`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExportProgress(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E7EBE1]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#172114]">
            Recording Sheet
          </h1>
          <p className="mt-1 text-sm text-[#495446] tabular-nums">
            {totalRecorded} of {phrases.length} recorded · {multiVoiceCount} with 2+ voices ·{' '}
            {needsToneCount} tone/draft checks
            {openFlaggedPhraseCount > 0 ? ` · ${openFlaggedPhraseCount} volunteer flags` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportUpdatedCsvFile(phrases, recordingsByPhrase)}
            className="min-h-[40px] px-4 inline-flex items-center gap-2 text-xs font-semibold text-[#172114] bg-white border border-[#DBE0D4] hover:border-[#2A850E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              disabled={exportProgress !== null || totalRecorded === 0}
              onClick={handleExportZip}
              className="min-h-[40px] px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {exportProgress ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="tabular-nums">
                    Packing {exportProgress.done}/{exportProgress.total}
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Export WAVs (.zip)</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="py-5 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#637060] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Igbo, English, or filename…"
            className="w-full min-h-[42px] pl-10 pr-4 text-sm text-[#172114] bg-white border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by unit"
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="min-h-[42px] px-3 text-sm bg-white border border-[#DBE0D4] rounded-xl text-[#172114] focus:outline-none focus:ring-2 focus:ring-[#2A850E]"
          >
            <option value="all">All units</option>
            {units.map((u) => (
              <option key={u} value={u}>
                {formatUnitLabel(u)}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[42px] px-3 text-sm bg-white border border-[#DBE0D4] rounded-xl text-[#172114] focus:outline-none focus:ring-2 focus:ring-[#2A850E]"
          >
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center p-1 bg-[#EEF1E9] rounded-xl overflow-x-auto max-w-full">
            {(
              [
                ['all', 'All'],
                ['pilot', '5-clip pilot'],
                ['missing', 'Missing'],
                ['needs_voices', 'Needs 2nd voice'],
                ['needs_tones', 'Needs tones'],
                ['flagged', openFlaggedPhraseCount > 0 ? `Flagged (${openFlaggedPhraseCount})` : 'Flagged'],
                ['approved', 'Approved'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === val
                    ? 'bg-white text-[#172114] shadow-xs'
                    : 'text-[#495446] hover:text-[#172114]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Clean hairline tabular list */}
      <div className="bg-white border border-[#DBE0D4] rounded-2xl overflow-hidden">
        <div className="hidden md:grid grid-cols-[52px_minmax(0,1.4fr)_minmax(0,1fr)_180px_210px] gap-4 px-5 py-3 text-xs font-medium text-[#637060] border-b border-[#E7EBE1] bg-[#FAFAF7]">
          <span>#</span>
          <span>Phrase</span>
          <span>Details</span>
          <span>Voices</span>
          <span className="text-right">Action</span>
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center text-sm text-[#637060]">
            No phrases match your current filters.
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1E9]">
            {filtered.map(({ phrase, index }) => {
              const takes = recordingsByPhrase.get(phrase.phraseId) ?? [];
              const best = pickBestRecordingForPhrase(takes);
              const dialects = Array.from(
                new Set(takes.map((t) => t.dialect).filter(Boolean))
              );
              const isFlagged =
                phrase.reviewState === 'needs_tones' || phrase.reviewState === 'draft';

              return (
                <div
                  key={phrase.phraseId}
                  className="grid grid-cols-1 md:grid-cols-[52px_minmax(0,1.4fr)_minmax(0,1fr)_180px_210px] gap-3 md:gap-4 px-5 py-4 items-center hover:bg-[#FAFAF7] transition-colors"
                >
                  <span className="hidden md:inline font-mono text-xs text-[#637060] tabular-nums">
                    {phrase.order}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="md:hidden font-mono text-xs text-[#637060] tabular-nums">
                        {phrase.order}.
                      </span>
                      <p className="text-base font-semibold text-[#172114] igbo-phrase">
                        {phrase.igboReadAloud}
                      </p>
                      {PILOT_PHRASE_SET.has(phrase.phraseId) && (
                        <span className="text-[11px] font-semibold text-[#2A850E]">
                          · Pilot
                        </span>
                      )}
                      {isFlagged && (
                        <span className="text-[11px] font-medium text-[#A85411]">
                          · {phrase.reviewState === 'needs_tones' ? 'Needs tones' : 'Draft'}
                        </span>
                      )}
                      {(openFlagsByPhrase.get(phrase.phraseId)?.length ?? 0) > 0 && (
                        <span className="text-[11px] font-semibold text-[#A85411]">
                          · Flagged
                        </span>
                      )}
                      {phrase.reviewState === 'verified' && phrase.isOverridden && (
                        <span className="text-[11px] font-medium text-[#2A850E]">
                          · Verified
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#495446] mt-0.5">{phrase.englishMeaning}</p>
                  </div>

                  <div className="text-xs text-[#637060] min-w-0">
                    <p>
                      {formatUnitLabel(phrase.unitId)} · {phrase.category}
                    </p>
                    <p className="font-mono text-[11px] text-[#637060] truncate mt-0.5">
                      {phrase.expectedFilename}
                    </p>
                  </div>

                  <div className="text-xs">
                    {best ? (
                      <>
                        <div className="flex items-center gap-1.5 text-[#495446]">
                          {best.status === 'approved' ? (
                            <CheckCircle2 className="w-4 h-4 text-[#2A850E] shrink-0" />
                          ) : best.status === 'needs_retake' ? (
                            <AlertCircle className="w-4 h-4 text-[#A85411] shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-[#637060] shrink-0" />
                          )}
                          <span className="font-medium text-[#172114] tabular-nums">
                            {takes.length} {takes.length === 1 ? 'take' : 'takes'}
                          </span>
                          <span className="text-[#637060] tabular-nums">
                            · {formatDuration(best.durationMs)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#637060] truncate mt-0.5">
                          {dialects.length > 0 ? dialects.join(', ') : `by ${best.contributorName}`}
                        </p>
                      </>
                    ) : (
                      <span className="text-[#84918A]">0 takes</span>
                    )}
                  </div>

                  <div className="flex items-center md:justify-end gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setEditingPhrase(phrase)}
                        aria-label={`Edit text and tone marks for ${phrase.igboReadAloud}`}
                        title="Edit text / tone marks"
                        className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[#DBE0D4] text-[#495446] hover:text-[#2A850E] hover:border-[#2A850E] bg-white cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {best && (
                      <AudioPlayButton
                        recordingId={best.id}
                        label=""
                        onError={(m) => onToast(m, 'error')}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onJumpToRecord(index)}
                      className="min-h-[34px] px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg border border-[#DBE0D4] text-[#172114] hover:border-[#2A850E] hover:text-[#2A850E] bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>{best ? 'Add voice' : 'Record'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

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
