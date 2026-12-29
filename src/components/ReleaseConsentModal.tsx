import { Loader2, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { VALIDATION } from '../types';

interface ReleaseConsentModalProps {
  defaultCreditName: string;
  defaultMicSetup: string;
  onClose: () => void;
  onAccept: (params: { creditName: string; micSetup: string }) => Promise<void>;
}

export function ReleaseConsentModal({
  defaultCreditName,
  defaultMicSetup,
  onClose,
  onAccept,
}: ReleaseConsentModalProps) {
  const [creditName, setCreditName] = useState(defaultCreditName);
  const [micSetup, setMicSetup] = useState(defaultMicSetup);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreed) {
      setError('Please tick the box to confirm the voice recording release.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onAccept({
        creditName: creditName.trim(),
        micSetup: micSetup.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save release agreement.');
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#DBE0D4] overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E7EBE1] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#2A850E] shrink-0" />
            <h2 id="release-modal-title" className="text-base font-bold text-[#172114]">
              Voice release &amp; attribution
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close release agreement"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#637060] hover:text-[#172114] hover:bg-[#EEF1E9] cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-sm text-[#495446] leading-relaxed">
            Before submitting your first voice clip, please confirm this one-time permission release. Your recorded take stays safely queued and will submit right after.
          </p>

          <div>
            <label htmlFor="release-credit" className="block text-xs font-medium text-[#495446] mb-1.5">
              Name to show in Ụzọ&apos;s About &amp; Credits screen
            </label>
            <input
              id="release-credit"
              type="text"
              maxLength={VALIDATION.CREDIT_NAME_MAX}
              value={creditName}
              onChange={(e) => setCreditName(e.target.value)}
              placeholder='e.g., Amaka O. or "Anonymous"'
              className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white placeholder:text-[#84918A]"
            />
          </div>

          <div>
            <label htmlFor="release-mic" className="block text-xs font-medium text-[#495446] mb-1.5">
              Microphone &amp; room note (optional)
            </label>
            <input
              id="release-mic"
              type="text"
              maxLength={VALIDATION.MIC_SETUP_MAX}
              value={micSetup}
              onChange={(e) => setMicSetup(e.target.value)}
              placeholder="e.g., Wired USB condenser in quiet bedroom"
              className="w-full min-h-[42px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white placeholder:text-[#84918A]"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F7F8F4] border border-[#E7EBE1] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => {
                setAgreed(e.target.checked);
                if (e.target.checked) setError(null);
              }}
              className="mt-0.5 w-4 h-4 accent-[#2A850E] shrink-0"
            />
            <span className="text-xs text-[#172114] leading-relaxed">
              I confirm these recordings are my own original human speech and grant <strong>Ụzọ</strong> a license to use them commercially inside the app — including audio bundling, offline downloads, and pitch-preserved slow playback.
            </span>
          </label>

          {error && (
            <p role="alert" className="text-xs text-[#B01919] font-medium">
              {error}
            </p>
          )}

          <div className="pt-1 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[42px] px-4 text-sm font-medium text-[#495446] hover:text-[#172114] rounded-xl hover:bg-[#EEF1E9] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !agreed}
              className="min-h-[42px] px-5 inline-flex items-center gap-2 text-sm font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-xl cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Accept &amp; submit clip</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
