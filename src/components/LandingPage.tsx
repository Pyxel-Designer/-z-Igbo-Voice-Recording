import type { User } from 'firebase/auth';
import { ArrowRight, BookOpen, CheckCircle2, ChevronRight, Mic, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { Phrase, PILOT_PHRASE_IDS } from '../types';

interface LandingPageProps {
  phrases: Phrase[];
  recordedPhraseCount: number;
  approvedPhraseCount: number;
  user: User | null;
  onStartPilot: () => void;
  onOpenStudio: () => void;
  onOpenPhrase: (phraseId: string) => void;
  onBrowsePhrases: () => void;
  onOpenGuide: () => void;
  onSignIn: () => void;
}

const FALLBACK_SAMPLES = [
  { phraseId: 'phr_nnoo', igbo: 'Nnọ́ọ́', english: 'Welcome' },
  { phraseId: 'phr_daalu', igbo: 'Daalụ̀', english: 'Thank you / Well done' },
  { phraseId: 'phr_biko', igbo: 'Bíkó', english: 'Please' },
  { phraseId: 'phr_ututu_oma', igbo: 'Ụ̀tụ̀tụ̀ ọ́ma', english: 'Good morning' },
  { phraseId: 'phr_kedu', igbo: 'Kèdú kà ị́ mèrè?', english: 'How are you?' },
];

export function LandingPage({
  phrases,
  recordedPhraseCount,
  approvedPhraseCount,
  user,
  onStartPilot,
  onOpenStudio,
  onOpenPhrase,
  onBrowsePhrases,
  onOpenGuide,
  onSignIn,
}: LandingPageProps) {
  const [sampleIndex, setSampleIndex] = useState(1);

  // Pull live phrase text (including any reviewer tone-mark edits) for the interactive phone card
  const pilotSamples = PILOT_PHRASE_IDS.map((id, i) => {
    const match = phrases.find((p) => p.phraseId === id);
    return match
      ? {
          phraseId: match.phraseId,
          igbo: match.igboReadAloud,
          english: match.englishMeaning,
        }
      : FALLBACK_SAMPLES[i];
  });

  const activeSample = pilotSamples[sampleIndex % pilotSamples.length];
  const totalPhrases = phrases.length || 283;
  const remainingCount = Math.max(0, totalPhrases - recordedPhraseCount);

  return (
    <div className="bg-[#F7F8F4] text-[#172114] overflow-x-clip">
      {/* 1. Playful Duolingo/Busuu-inspired Hero Frame (modeled on reference guide) */}
      <section className="relative bg-gradient-to-b from-[#FFFFFF] via-[#F9FBF7] to-[#F1F6ED] border-b border-[#E7EBE1] overflow-hidden">
        {/* Soft sweeping curved background swoosh arcs */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 760"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-80"
        >
          <path
            d="M-80 280 C 120 20, 420 60, 560 120 C 780 210, 960 60, 1280 180 C 1420 230, 1520 340, 1540 440"
            stroke="#FFFFFF"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M-100 540 C 180 420, 360 620, 680 510 C 980 400, 1180 540, 1520 360"
            stroke="#E3EEDB"
            strokeWidth="8"
            strokeLinecap="round"
          />
        </svg>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-0">
          {/* Centered Expressive Hero Headline with 3 inline circular emblems */}
          <div className="text-center max-w-4xl mx-auto relative z-10">
            <h1
              className="font-display font-bold tracking-[-0.035em] text-[#172114] leading-[1.04] igbo-phrase"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(2.6rem, 6.2vw, 4.9rem)',
              }}
            >
              <span className="block">Give Igbo</span>
              <span className="mt-1 inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
                {/* 3 crisp circular emblems inspired by the reference header */}
                <span className="inline-flex items-center -space-x-1.5 mr-1 align-middle" aria-hidden="true">
                  <span className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-full bg-white border border-[#DCEFD4] shadow-sm inline-flex items-center justify-center">
                    <span className="w-7 h-7 sm:w-8 sm:h-8 md:w-10 md:h-10 rounded-full bg-[#2A850E] inline-flex items-center justify-center text-white">
                      <Mic className="w-4 h-4 md:w-5 md:h-5" />
                    </span>
                  </span>
                  <span className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-full bg-white border border-[#F2D5D5] shadow-sm inline-flex items-center justify-center z-10">
                    <span className="w-7 h-7 sm:w-8 sm:h-8 md:w-10 md:h-10 rounded-full bg-[#D42020] inline-flex items-center justify-center text-white">
                      <Volume2 className="w-4 h-4 md:w-5 md:h-5" />
                    </span>
                  </span>
                  <span className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-full bg-white border border-[#F0DEC4] shadow-sm inline-flex items-center justify-center">
                    <span className="w-7 h-7 sm:w-8 sm:h-8 md:w-10 md:h-10 rounded-full bg-[#D99B26] inline-flex items-center justify-center text-white font-bold text-sm sm:text-base md:text-lg igbo-phrase">
                      ị
                    </span>
                  </span>
                </span>
                <span>lessons</span>
              </span>
              <span className="block">a real voice</span>
            </h1>

            <p className="mt-4 text-sm sm:text-base text-[#495446] max-w-xl mx-auto leading-relaxed">
              Help learners hear warm, natural Standard Igbo for <strong>Ụzọ</strong> — record right from your phone or computer with live level checks and clear tone guidance.
            </p>
          </div>

          {/* 3-Column Reference Composition: Left CTA & Prop | Center Phone Preview | Right Peeking Tortoise */}
          <div className="relative mt-8 sm:mt-10 grid grid-cols-1 lg:grid-cols-[1fr_340px_1fr] items-end gap-8 lg:gap-6">
            {/* Left zone: Floating transparent illustrated mic prop + pitch & primary CTAs */}
            <div className="flex flex-col items-center lg:items-start text-center lg:text-left pb-4 lg:pb-12 order-2 lg:order-1 z-10">
              <img
                src="/src/assets/images/igbo_studio_mic_prop_transparent.png"
                alt="Illustrated green and gold studio microphone"
                referrerPolicy="no-referrer"
                className="hidden lg:block w-36 xl:w-44 h-auto object-contain -ml-2 mb-5 -rotate-6 transition-transform duration-500 hover:rotate-0 drop-shadow-[0_12px_24px_rgba(23,33,20,0.08)]"
              />

              <p className="text-sm text-[#495446] max-w-xs leading-relaxed">
                Start with a quick <strong>5-clip pilot</strong> so we can check sound quality before you record a full unit.
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-3">
                <button
                  type="button"
                  onClick={onStartPilot}
                  className="min-h-[48px] px-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] active:scale-[0.98] text-white text-sm font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-4 h-4" />
                  <span>Start 5-clip pilot</span>
                </button>

                <button
                  type="button"
                  onClick={user ? onOpenStudio : onOpenGuide}
                  className="min-h-[48px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#172114] hover:bg-[#263422] active:scale-[0.98] text-white text-sm font-semibold transition-all cursor-pointer whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{user ? 'Open Studio' : 'How it works'}</span>
                </button>
              </div>
            </div>

            {/* Center zone: Sleek phone mockup displaying an interactive Olu Igbo phrase card */}
            <div className="relative flex justify-center order-1 lg:order-2 z-10">
              <div className="w-[290px] sm:w-[310px] rounded-t-[40px] border-[8px] border-b-0 border-[#172114] bg-white shadow-[0_20px_50px_rgba(23,33,20,0.12)] overflow-hidden">
                {/* Phone notch / status bar */}
                <div className="pt-2.5 pb-1 px-6 flex items-center justify-between text-[10px] font-semibold text-[#172114] bg-gradient-to-b from-[#ECF6E7] to-[#F7FBF4]">
                  <span>9:41</span>
                  <span className="w-20 h-5 rounded-full bg-[#172114]" aria-hidden="true" />
                  <span className="tabular-nums">44.1k</span>
                </div>

                {/* Soft glowing tortoise emblem stage */}
                <div className="px-5 pt-4 pb-6 bg-gradient-to-b from-[#F7FBF4] via-[#ECF6E7] to-[#FBF2E6] flex flex-col items-center">
                  <div className="w-20 h-20 rounded-full bg-white shadow-sm flex items-center justify-center mb-4 p-1.5 border border-[#DCEFD4]">
                    <img
                      src="/assets/aistudio/logo_bae10ff0.png"
                      alt="Olu Igbo tortoise emblem"
                      className="w-full h-full rounded-full object-cover"
                    />
                  </div>

                  {/* Interactive mini recording phrase card inside phone */}
                  <div className="w-full rounded-2xl bg-white border border-[#E7EBE1] shadow-xs p-4 text-left space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold tracking-wide text-[#D42020]">
                        Read aloud · Pilot {sampleIndex + 1}/5
                      </span>
                      <button
                        type="button"
                        onClick={() => setSampleIndex((i) => (i + 1) % pilotSamples.length)}
                        title="See next pilot phrase"
                        aria-label="Next pilot phrase"
                        className="w-7 h-7 rounded-lg bg-[#F7F8F4] hover:bg-[#ECF6E7] text-[#495446] hover:text-[#2A850E] inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div>
                      <p className="text-xl font-bold text-[#172114] igbo-phrase leading-snug">
                        {activeSample.igbo}
                      </p>
                      <p className="text-xs text-[#637060] mt-0.5">{activeSample.english}</p>
                    </div>

                    {/* Decorative crisp waveform bar graphic */}
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-[3px] h-6" aria-hidden="true">
                        {[8, 16, 22, 13, 20, 10, 18, 24, 14, 9, 15, 11].map((h, idx) => (
                          <span
                            key={idx}
                            style={{ height: h }}
                            className={`w-[3px] rounded-full ${
                              idx >= 2 && idx <= 8 ? 'bg-[#D42020]' : 'bg-[#C6CFC0]'
                            }`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenPhrase(activeSample.phraseId)}
                        className="h-8 px-3 rounded-lg bg-[#2A850E] hover:bg-[#216B0A] text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Record</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right balance column on desktop (tortoise itself is anchored flush to the section edge below) */}
            <div className="hidden lg:block order-3" aria-hidden="true" />
          </div>
        </div>

        {/* Peeking tortoise anchored flush to the bottom-right edge of the full-bleed hero section */}
        <div className="flex justify-end lg:block pointer-events-none select-none mt-2 lg:mt-0">
          <img
            src="/src/assets/images/tortoise_hero_peek_transparent.png"
            alt="Friendly Igbo tortoise mascot wearing a red cap and coral beads, smiling warmly"
            referrerPolicy="no-referrer"
            className="w-56 sm:w-64 lg:w-[290px] xl:w-[355px] 2xl:w-[410px] h-auto object-contain object-right-bottom lg:absolute lg:bottom-0 lg:right-0 z-10"
          />
        </div>
      </section>

      {/* 2. Clean Unboxed Stats Strip (Real live numbers from the app) */}
      <section className="bg-white border-b border-[#E7EBE1]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-2 md:grid-cols-4 gap-6 text-center md:text-left">
          <div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-[#172114] tabular-nums">
              {totalPhrases}
            </p>
            <p className="text-xs text-[#637060] mt-0.5">Standard Igbo phrases</p>
          </div>
          <div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-[#2A850E] tabular-nums">
              {recordedPhraseCount}
            </p>
            <p className="text-xs text-[#637060] mt-0.5">
              Recorded so far{approvedPhraseCount > 0 ? ` · ${approvedPhraseCount} approved` : ''}
            </p>
          </div>
          <div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-[#172114] tabular-nums">
              {remainingCount}
            </p>
            <p className="text-xs text-[#637060] mt-0.5">Still open for voices</p>
          </div>
          <div>
            <p className="font-display text-2xl sm:text-3xl font-bold text-[#172114] tabular-nums">
              44.1 kHz
            </p>
            <p className="text-xs text-[#637060] mt-0.5">Raw mono WAV quality</p>
          </div>
        </div>
      </section>

      {/* 3. Alternating Story Rows (Duolingo / Busuu playful warmth with custom tortoise variations) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 space-y-20 sm:space-y-28">
        {/* Step 01: 5-clip pilot */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-16 items-center">
          <div className="space-y-4 order-2 md:order-1">
            <p className="text-xs font-semibold text-[#2A850E]">Step 01 · Five minutes to start</p>
            <h2
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#172114] leading-[1.12]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Send 5 sample clips before recording a unit
            </h2>
            <p className="text-base text-[#495446] leading-relaxed">
              Record <span className="font-medium text-[#172114] igbo-phrase">Nnọ́ọ́</span>,{' '}
              <span className="font-medium text-[#172114] igbo-phrase">Daalụ̀</span>,{' '}
              <span className="font-medium text-[#172114] igbo-phrase">Bíkó</span>,{' '}
              <span className="font-medium text-[#172114] igbo-phrase">Ụ̀tụ̀tụ̀ ọ́ma</span>, and{' '}
              <span className="font-medium text-[#172114] igbo-phrase">Kèdú kà ị́ mèrè?</span> first. That lets us confirm noise floor, volume, and tone clarity right away so none of your time is wasted.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onStartPilot}
                className="min-h-[44px] px-5 inline-flex items-center gap-2 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Launch 5-clip pilot</span>
              </button>
            </div>
          </div>

          <div className="flex justify-center order-1 md:order-2">
            <div className="w-full max-w-sm aspect-square rounded-3xl bg-[#ECF6E7] border border-[#DCEFD4] p-6 flex items-center justify-center">
              <img
                src="/src/assets/images/tortoise_recording_mic_1798578768189.jpg"
                alt="Friendly Igbo tortoise speaking clearly into a wired studio microphone"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain mix-blend-multiply"
              />
            </div>
          </div>
        </div>

        {/* Step 02: Environment, tones & flagging */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-16 items-center">
          <div className="flex justify-center">
            <div className="w-full max-w-sm aspect-square rounded-3xl bg-[#FBF2E6] border border-[#EFE0C9] p-6 flex items-center justify-center">
              <img
                src="/src/assets/images/tortoise_listening_quiet_1798578768047.jpg"
                alt="Friendly Igbo tortoise with a notebook checking tone marks carefully"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain mix-blend-multiply"
              />
            </div>
          </div>

          <div className="space-y-4">
            <p className="text-xs font-semibold text-[#A85411]">Step 02 · Clear Igbo tones</p>
            <h2
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#172114] leading-[1.12]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Warm voice, quiet room, and help fix tone marks
            </h2>
            <p className="text-base text-[#495446] leading-relaxed">
              Speak at a natural conversational pace — the Ụzọ app creates slow-speed playback automatically without changing pitch. Spot a missing dot-below or awkward wording (especially in Units 9–11)? Tap <strong>Flag text</strong> right before recording so reviewers can polish it.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenGuide}
                className="min-h-[44px] px-5 inline-flex items-center gap-2 rounded-xl bg-white border border-[#DBE0D4] hover:border-[#2A850E] text-[#172114] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-4 h-4 text-[#2A850E]" />
                <span>Read recording brief</span>
              </button>
            </div>
          </div>
        </div>

        {/* Step 03: Whole units & attribution */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-16 items-center">
          <div className="space-y-4 order-2 md:order-1">
            <p className="text-xs font-semibold text-[#2A850E]">Step 03 · Cohesive lessons &amp; credit</p>
            <h2
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#172114] leading-[1.12]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Claim a whole unit and get credited in Ụzọ
            </h2>
            <p className="text-base text-[#495446] leading-relaxed">
              When several speakers collaborate, each unit dropdown shows who has already started each pack so lessons sound cohesive. Before submitting your first take, you confirm a simple commercial speech release and choose the credit name (or &ldquo;Anonymous&rdquo;) for the app&apos;s About &amp; Credits screen.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onBrowsePhrases}
                className="min-h-[44px] px-5 inline-flex items-center gap-2 rounded-xl bg-white border border-[#DBE0D4] hover:border-[#2A850E] text-[#172114] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Browse all {totalPhrases} phrases</span>
                <ArrowRight className="w-4 h-4 text-[#2A850E]" />
              </button>
            </div>
          </div>

          <div className="flex justify-center order-1 md:order-2">
            <div className="w-full max-w-sm aspect-square rounded-3xl bg-white border border-[#E7EBE1] p-6 flex items-center justify-center">
              <img
                src="/assets/aistudio/Friendly_Tortoise_Mascot_with_Staff_ae06bc6a.png"
                alt="Friendly Igbo tortoise mascot with wooden staff welcoming contributors"
                className="w-full h-full object-contain mix-blend-multiply"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 4. Clean 4-Point Recording Checklist (Hairline dividers, zero card clutter) */}
      <section className="bg-white border-y border-[#E7EBE1]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="max-w-2xl mb-10">
            <h2
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#172114]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Quick setup checklist before you press Record
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#495446]">
              Everything the studio checks automatically — plus a few simple habits that make every clip shine.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-6 border-t border-[#E7EBE1]">
            <div className="space-y-1.5">
              <p className="font-mono text-xs text-[#2A850E] font-medium">01</p>
              <h3 className="text-base font-bold text-[#172114]">Standard Igbo</h3>
              <p className="text-sm text-[#495446] leading-relaxed">
                Read only the Igbo text warmly, enunciating <strong className="igbo-phrase">ị / ọ / ụ / ṅ</strong> and every tone contrast clearly.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="font-mono text-xs text-[#2A850E] font-medium">02</p>
              <h3 className="text-base font-bold text-[#172114]">Quiet room, wired mic</h3>
              <p className="text-sm text-[#495446] leading-relaxed">
                Turn off fans, AC, and notifications. Use a wired USB/XLR or phone mic — avoid Bluetooth headsets.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="font-mono text-xs text-[#2A850E] font-medium">03</p>
              <h3 className="text-base font-bold text-[#172114]">Distance &amp; breath</h3>
              <p className="text-sm text-[#495446] leading-relaxed">
                Stay ~15–20 cm slightly off-axis for <strong>p / b / kp / gb</strong>, leaving ~0.5s of quiet before and after.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="font-mono text-xs text-[#2A850E] font-medium">04</p>
              <h3 className="text-base font-bold text-[#172114]">Raw 44.1 kHz WAV</h3>
              <p className="text-sm text-[#495446] leading-relaxed">
                Keep raw capture on with peaks around <strong>-6 to -3 dB</strong>. No music, heavy EQ, or noise gates.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Warm Final Call-to-Action Band */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
        <div className="rounded-3xl bg-gradient-to-br from-[#ECF6E7] via-[#F5FAF1] to-[#FBF2E6] border border-[#DCEFD4] px-6 py-12 sm:px-12 sm:py-14 text-center space-y-5">
          <img
            src="/assets/aistudio/logo_bae10ff0.png"
            alt="Olu Igbo logo"
            className="w-16 h-16 rounded-2xl mx-auto object-cover shadow-sm"
          />
          <div className="space-y-2 max-w-xl mx-auto">
            <h2
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#172114]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Ready to record your first 5 phrases?
            </h2>
            <p className="text-sm sm:text-base text-[#495446]">
              You can test your microphone right away. Create a unique username with your gender, age group, and Igbo region whenever you&apos;re ready to save clips to the shared Ụzọ library.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onStartPilot}
              className="min-h-[48px] px-7 inline-flex items-center gap-2 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              <span>Start recording now</span>
            </button>

            {!user && (
              <button
                type="button"
                onClick={onSignIn}
                className="min-h-[48px] px-6 inline-flex items-center rounded-xl bg-white border border-[#DBE0D4] hover:border-[#2A850E] text-[#172114] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Join with username
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
