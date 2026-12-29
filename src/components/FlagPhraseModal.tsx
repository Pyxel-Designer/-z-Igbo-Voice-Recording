import { Flag, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPhraseFlag } from '../lib/recordings';
import { Phrase, PhraseFlag, VALIDATION } from '../types';

const IGBO_CHARS: { label: string; value: string; title: string }[] = [
  { label: 'ị', value: 'ị', title: 'i with dot below' },
  { label: 'ọ', value: 'ọ', title: 'o with dot below' },
  { label: 'ụ', value: 'ụ', title: 'u with dot below' },
  { label: 'Ị', value: 'Ị', title: 'Capital I with dot below' },
  { label: 'Ọ', value: 'Ọ', title: 'Capital O with dot below' },
  { label: 'Ụ', value: 'Ụ', title: 'Capital U with dot below' },
  { label: 'ṅ', value: 'ṅ', title: 'n with dot above' },
  { label: '́', value: '\u0301', title: 'High tone (acute mark)' },
  { label: '̀', value: '\u0300', title: 'Low tone (grave mark)' },
  { label: '̄', value: '\u0304', title: 'Downstep tone (macron)' },
  { label: '’', value: '’', title: 'Apostrophe' },
];

interface FlagPhraseModalProps {
  phrase: Phrase;
  contributorName: string;
  onClose: () => void;
  onCreated: (flag: PhraseFlag) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function FlagPhraseModal({
  phrase,
  contributorName,
  onClose,
  onCreated,
  onToast,
}: FlagPhraseModalProps) {
  const [suggestedIgbo, setSuggestedIgbo] = useState(phrase.igboReadAloud);
  const [note, setNote] = useState('');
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
      setSuggestedIgbo((prev) => prev + char);
      return;
    }
    const start = input.selectionStart ?? suggestedIgbo.length;
    const end = input.selectionEnd ?? suggestedIgbo.length;
    const next = suggestedIgbo.slice(0, start) + char + suggestedIgbo.slice(end);
    setSuggestedIgbo(next);
    requestAnimationFrame(() => {
      input.focus();
      const pos = start + char.length;
      input.setSelectionRange(pos, pos);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSaving(true);
    try {
      const created = await createPhraseFlag({
        phraseId: phrase.phraseId,
        suggestedIgbo: suggestedIgbo.trim() === phrase.igboReadAloud ? '' : suggestedIgbo.trim(),
        note,
        contributorName,
      });
      onCreated(created);
      onToast('Flagged for reviewer check. Thank you!', 'success');
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not flag phrase.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="flag-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#DBE0D4] overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E7EBE1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#A85411]" />
            <div>
              <h2 id="flag-modal-title" className="text-base font-bold text-[#172114]">
                Flag wording or tone marks
              </h2>
              <p className="text-xs text-[#637060] font-mono">{phrase.expectedFilename}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close flag dialog"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#637060] hover:text-[#172114] hover:bg-[#EEF1E9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 rounded-xl bg-[#F7F8F4] text-xs text-[#495446]">
            Current text:{' '}
            <span className="font-semibold text-[#172114] igbo-phrase">{phrase.igboReadAloud}</span>{' '}
            — {phrase.englishMeaning}
          </div>

          <div>
            <label htmlFor="flag-suggested" className="block text-xs font-medium text-[#495446] mb-1.5">
              Suggested Igbo wording or tone marks (optional)
            </label>
            <input
              ref={igboInputRef}
              id="flag-suggested"
              type="text"
              maxLength={VALIDATION.PHRASE_TEXT_MAX}
              value={suggestedIgbo}
              onChange={(e) => setSuggestedIgbo(e.target.value)}
              className="w-full min-h-[42px] px-3.5 text-base font-semibold igbo-phrase text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {IGBO_CHARS.map((ch) => (
                <button
                  key={ch.title}
                  type="button"
                  title={ch.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertChar(ch.value)}
                  className="min-w-[32px] h-8 px-2 text-sm font-medium bg-[#EEF1E9] hover:bg-[#E1E6E3] text-[#172114] rounded-md cursor-pointer transition-colors"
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
          </div>

          <div>
            <label htmlFor="flag-note" className="block text-xs font-medium text-[#495446] mb-1.5">
              What should the reviewer check?
            </label>
            <textarea
              id="flag-note"
              rows={3}
              required
              maxLength={VALIDATION.NOTES_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Missing dot-below on ụ, or more natural Standard Igbo phrasing is…"
              className="w-full px-3.5 py-2.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white resize-none placeholder:text-[#84918A]"
            />
          </div>

          <div className="pt-1 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 text-sm font-medium text-[#495446] hover:text-[#172114] rounded-xl hover:bg-[#EEF1E9] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !note.trim()}
              className="min-h-[40px] px-5 inline-flex items-center gap-2 text-sm font-semibold text-white bg-[#A85411] hover:bg-[#7E490E] rounded-xl cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Send flag</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
