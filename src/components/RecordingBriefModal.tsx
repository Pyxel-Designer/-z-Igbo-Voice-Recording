import { CheckCircle2, Mic, ShieldCheck, SlidersHorizontal, Volume2, X } from 'lucide-react';
import { useEffect } from 'react';

interface RecordingBriefModalProps {
  onClose: () => void;
  onStartPilot: () => void;
  pilotRecordedCount: number;
  pilotTotal: number;
}

export function RecordingBriefModal({
  onClose,
  onStartPilot,
  pilotRecordedCount,
  pilotTotal,
}: RecordingBriefModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="brief-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col bg-white rounded-t-3xl sm:rounded-2xl border border-[#DBE0D4] overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E7EBE1] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="brief-modal-title" className="text-lg font-bold text-[#172114]">
              Ụzọ Igbo Voice Recording Brief
            </h2>
            <p className="text-xs text-[#637060] mt-0.5">
              283 phrases · Please flag wording or tone fixes (especially Units 9–11) before recording.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recording brief"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-[#637060] hover:text-[#172114] hover:bg-[#EEF1E9] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-6 text-sm text-[#495446] leading-relaxed">
          {/* Tortoise Mascot Welcome Greeting Card */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-[#ECF6E7] via-[#F7FAF4] to-[#FBF2E6] border border-[#DCEFD4] flex flex-col sm:flex-row items-center gap-5">
            <img
              src="/assets/aistudio/Friendly_Tortoise_Mascot_with_Staff_ae06bc6a.png"
              alt="Friendly Igbo tortoise mascot holding a wooden staff and wearing coral beads"
              className="w-24 sm:w-28 h-auto object-contain shrink-0 mix-blend-multiply"
            />
            <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
              <div>
                <p className="font-display text-lg font-bold text-[#172114] igbo-phrase">
                  Nnọọ, Daalụ for lending your voice!
                </p>
                <p className="text-xs sm:text-sm text-[#495446] mt-1 leading-relaxed">
                  Every clear, warm phrase you record helps learners hear natural Standard Igbo tones and speak with confidence inside <strong>Ụzọ</strong>.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-white/80 border border-[#DBE0D4] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs text-[#495446]">
                  <strong className="text-[#172114]">5-clip pilot first:</strong>{' '}
                  <span className="font-mono">phr_nnoo</span>,{' '}
                  <span className="font-mono">phr_daalu</span>,{' '}
                  <span className="font-mono">phr_biko</span>,{' '}
                  <span className="font-mono">phr_ututu_oma</span>,{' '}
                  <span className="font-mono">phr_kedu</span>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onStartPilot();
                    onClose();
                  }}
                  className="self-center sm:self-auto min-h-[36px] px-4 inline-flex items-center gap-1.5 rounded-lg bg-[#2A850E] hover:bg-[#216B0A] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {pilotRecordedCount >= pilotTotal
                      ? 'Review pilot'
                      : `Start pilot (${pilotRecordedCount}/${pilotTotal})`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* 1. Language & Speaking Style */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#172114]">
              <Volume2 className="w-4 h-4 text-[#2A850E]" />
              <span>1. Language &amp; speaking style</span>
            </h3>
            <ul className="space-y-1.5 pl-6 list-disc text-xs sm:text-sm">
              <li>
                <strong className="text-[#172114]">Variety:</strong> Standard Igbo (Igbo Izugbe) understood broadly across Igbo-speaking regions.
              </li>
              <li>
                <strong className="text-[#172114]">Clarity &amp; tone:</strong> Pronounce every vowel and tone clearly (especially <strong>ị / ọ / ụ / ṅ</strong> and high/low/downstep contrasts).
              </li>
              <li>
                <strong className="text-[#172114]">Pace:</strong> Natural conversational pace — not rushed and not artificially slow (the app builds slow playback automatically without changing pitch).
              </li>
              <li>
                <strong className="text-[#172114]">Delivery:</strong> Warm, friendly, and consistent. Read <em>only</em> the Igbo phrase — never the English meaning or phrase number.
              </li>
              <li>
                <strong className="text-[#172114]">Unit consistency:</strong> When multiple speakers record, try to complete whole units (<span className="font-mono text-xs">pack_unit_1</span>, <span className="font-mono text-xs">pack_unit_2</span>, etc.) so lessons sound cohesive.
              </li>
            </ul>
          </section>

          {/* 2. Recording Environment & Technique */}
          <section className="space-y-2 pt-4 border-t border-[#EEF1E9]">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#172114]">
              <Mic className="w-4 h-4 text-[#2A850E]" />
              <span>2. Environment &amp; microphone technique</span>
            </h3>
            <ul className="space-y-1.5 pl-6 list-disc text-xs sm:text-sm">
              <li>Record in a quiet room with soft surfaces (curtains, carpet, or a closet) to avoid echo.</li>
              <li>Turn off fans, AC, TVs, and phone notifications; avoid wind and traffic noise.</li>
              <li>Use a wired USB/XLR mic or a steady phone mic — <strong className="text-[#172114]">do not use Bluetooth headsets</strong>.</li>
              <li>Stay ~15–20 cm (6–8 in) away, slightly off-axis to reduce popping on <strong>p / b / kp / gb</strong>.</li>
              <li>Leave ~0.5 seconds of quiet before speaking and after finishing each phrase.</li>
            </ul>
          </section>

          {/* 3. Audio File Specs */}
          <section className="space-y-2 pt-4 border-t border-[#EEF1E9]">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#172114]">
              <SlidersHorizontal className="w-4 h-4 text-[#2A850E]" />
              <span>3. Audio specs (raw, unprocessed)</span>
            </h3>
            <ul className="space-y-1.5 pl-6 list-disc text-xs sm:text-sm">
              <li>
                <strong className="text-[#172114]">Format:</strong> Uncompressed mono WAV (default <strong>44.1 kHz, 16-bit</strong>). Uploading WAV or FLAC works directly.
              </li>
              <li>
                <strong className="text-[#172114]">Levels:</strong> Aim for peaks around <strong>-6 dB to -3 dB</strong> on the studio meter with zero clipping.
              </li>
              <li>
                <strong className="text-[#172114]">No processing:</strong> Keep Raw capture on — no music, reverb, heavy EQ, noise gates, or aggressive noise reduction. Our pipeline handles final trimming, -16 LUFS loudness normalization, and MP3 export.
              </li>
              <li>
                <strong className="text-[#172114]">Phone tip:</strong> Use lossless/high-quality Voice Memo settings with background noise suppression turned off.
              </li>
            </ul>
          </section>

          {/* 4. Rights & Attribution */}
          <section className="space-y-2 pt-4 border-t border-[#EEF1E9]">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#172114]">
              <ShieldCheck className="w-4 h-4 text-[#2A850E]" />
              <span>4. Rights &amp; attribution</span>
            </h3>
            <p className="text-xs sm:text-sm">
              Before your first submission, we ask you to confirm that your recordings are original human speech licensed for commercial use inside <strong>Ụzọ</strong> (including bundling, offline downloads, and pitch-preserved slow playback) and to enter the credit name (if any) you want shown on the app&apos;s About &amp; Credits screen.
            </p>
          </section>
        </div>

        <div className="px-6 py-3.5 border-t border-[#E7EBE1] flex justify-end shrink-0 bg-[#FAFAF7]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 rounded-xl bg-[#172114] hover:bg-[#2A342E] text-white text-xs font-semibold cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
