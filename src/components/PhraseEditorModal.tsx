import { Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { savePhraseOverride } from '../lib/recordings';
import { Phrase, PhraseOverride, PhraseReviewState, VALIDATION } from '../types';

const IGBO_CHARS: { label: string; value: string; title: string }[] = [
  { label: 'ị', value: 'ị', title: 'i with dot below' },
  { label: 'ọ', value: 'ọ', title: 'o with dot below' },
  { label: 'ụ', value: 'ụ', title: 'u with dot below' },
  { label: 'Ị', value: 'Ị', title: 'Capital I with dot below' },
  { label: 'Ọ', value: 'Ọ', title: 'Capital O with dot below' },
  { label: 'Ụ', value: 'Ụ', title: 'Capital U with dot below' },
  { label: 'ṅ', value: 'ṅ', title: 'n with dot above' },
  { label: 'ñ', value: 'ñ', title: 'n with tilde' },
  { label: '́', value: '\u0301', title: 'High tone (acute mark)' },
  { label: '̀', value: '\u0300', title: 'Low tone (grave mark)' },
  { label: '̄', value: '\u0304', title: 'Downstep tone (macron)' },
  { label: '’', value: '’', title: 'Apostrophe' },
];

interface PhraseEditorModalProps {
  phrase: Phrase;
  onClose: () => void;
  onSaved: (override: PhraseOverride) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function PhraseEditorModal({
  phrase,
  onClose,
  onSaved,
  onToast,
}: PhraseEditorModalProps) {
  const [igbo, setIgbo] = useState(phrase.igboReadAloud);
  const [english, setEnglish] = useState(phrase.englishMeaning);
  const [notes, setNotes] = useState(phrase.recordingNotes);
  const [reviewState, setReviewState] = useState<PhraseReviewState>(
    phrase.reviewState ?? 'verified'
  );
  const [saving, setSaving] = useState(false);
  const igboInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const insertChar = (char: string) => {
    const input = igboInputRef.current;
    if (!input) {
      setIgbo((prev) => prev + char);
      return;
    }
    const start = input.selectionStart ?? igbo.length;
    const end = input.selectionEnd ?? igbo.length;
    const next = igbo.slice(0, start) + char + igbo.slice(end);
    setIgbo(next);
    requestAnimationFrame(() => {
      input.focus();
      const pos = start + char.length;
      input.setSelectionRange(pos, pos);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await savePhraseOverride({
        phraseId: phrase.phraseId,
        igboReadAloud: igbo,
        englishMeaning: english,
        recordingNotes: notes,
        reviewState,
      });
      onSaved(saved);
      onToast(`Updated "${saved.igboReadAloud}"`, 'success');
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save phrase edits.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="phrase-editor-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#DBE0D4] overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E7EBE1] flex items-center justify-between gap-4">
          <div>
            <h2 id="phrase-editor-title" className="text-base font-bold text-[#172114]">
              Edit phrase &amp; tone marks
            </h2>
            <p className="text-xs text-[#637060] font-mono mt-0.5">{phrase.expectedFilename}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#637060] hover:text-[#172114] hover:bg-[#EEF1E9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label htmlFor="edit-igbo" className="block text-xs font-medium text-[#495446] mb-1.5">
              Igbo phrase (read aloud)
            </label>
            <input
              ref={igboInputRef}
              id="edit-igbo"
              type="text"
              required
              maxLength={VALIDATION.PHRASE_TEXT_MAX}
              value={igbo}
              onChange={(e) => setIgbo(e.target.value)}
              className="w-full min-h-[44px] px-3.5 text-lg font-semibold igbo-phrase text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {IGBO_CHARS.map((ch) => (
                <button
                  key={ch.title}
                  type="button"
                  title={ch.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertChar(ch.value)}
                  className="min-w-[34px] h-8 px-2 text-sm font-medium bg-[#EEF1E9] hover:bg-[#E1E6E3] text-[#172114] rounded-md cursor-pointer transition-colors"
                >
                  {ch.label === '\u0301'
                    ? 'á'
                    : ch.label === '\u0300'
                      ? 'à'
                      : ch.label === '\u0304'
                        ? 'ā'
                        : ch.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-[#637060]">
              Tap a diacritic button above to insert at the cursor. Use the tone keys right after a vowel.
            </p>
          </div>

          <div>
            <label htmlFor="edit-english" className="block text-xs font-medium text-[#495446] mb-1.5">
              English meaning
            </label>
            <input
              id="edit-english"
              type="text"
              required
              maxLength={VALIDATION.PHRASE_TEXT_MAX}
              value={english}
              onChange={(e) => setEnglish(e.target.value)}
              className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="edit-notes" className="block text-xs font-medium text-[#495446] mb-1.5">
              Recording notes
            </label>
            <textarea
              id="edit-notes"
              rows={2}
              maxLength={VALIDATION.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white resize-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#495446] mb-1.5">
              Text review status
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['needs_tones', 'Needs tones'],
                  ['draft', 'Draft phrasing'],
                  ['verified', 'Verified'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setReviewState(val)}
                  className={`min-h-[38px] px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    reviewState === val
                      ? val === 'verified'
                        ? 'bg-[#ECF6E7] border-[#2A850E] text-[#2A850E]'
                        : 'bg-[#FBF2E6] border-[#A85411] text-[#A85411]'
                      : 'bg-white border-[#DBE0D4] text-[#495446] hover:bg-[#F7F8F4]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 text-sm font-medium text-[#495446] hover:text-[#172114] rounded-xl hover:bg-[#EEF1E9] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 inline-flex items-center gap-2 text-sm font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-xl cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save changes</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
