import { useEffect, useRef } from 'react';

interface LiveWaveformCanvasProps {
  analyser: AnalyserNode | null;
  isActive: boolean;
  variant: 'recording' | 'playback';
  peaks?: number[];
  progress?: number; // 0..1
  onSeek?: (ratio: number) => void;
  height?: number;
  compact?: boolean;
}

/**
 * Real-time HTML5 Canvas audio waveform visualizer.
 * Draws both a live time-domain oscilloscope wave and voice-reactive bars
 * from a Web Audio API AnalyserNode, with optional peak envelope & seek scrubbing.
 */
export function LiveWaveformCanvas({
  analyser,
  isActive,
  variant,
  peaks,
  progress = 0,
  onSeek,
  height = 76,
  compact = false,
}: LiveWaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const stateRef = useRef({ analyser, isActive, variant, peaks, progress, compact });

  stateRef.current = { analyser, isActive, variant, peaks, progress, compact };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let freqData = new Uint8Array(64);
    let timeData = new Uint8Array(256);

    const drawFrame = () => {
      const {
        analyser: node,
        isActive: active,
        variant: mode,
        peaks: envelope,
        progress: prog,
        compact: isCompact,
      } = stateRef.current;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        if (active && !prefersReducedMotion) {
          rafRef.current = requestAnimationFrame(drawFrame);
        }
        return;
      }

      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const width = rect.width;
      const h = rect.height;
      const midY = h / 2;

      const activeColor = mode === 'recording' ? '#D42020' : '#2A850E';
      const activeSoft = mode === 'recording' ? 'rgba(212, 32, 32, 0.22)' : 'rgba(42, 133, 14, 0.22)';
      const mutedBar = mode === 'recording' ? '#E4C7C7' : '#C6CFC0';
      const baselineColor = mode === 'recording' ? 'rgba(212, 32, 32, 0.18)' : 'rgba(21, 27, 24, 0.10)';

      if (isCompact) {
        // Compact inline bar visualizer for AudioPlayButton
        const bars = 5;
        const gap = 2;
        const barW = Math.max(2, (width - gap * (bars - 1)) / bars);

        if (active && node && !prefersReducedMotion) {
          if (freqData.length !== node.frequencyBinCount) {
            freqData = new Uint8Array(node.frequencyBinCount);
          }
          node.getByteFrequencyData(freqData);
        }

        for (let i = 0; i < bars; i++) {
          let level = 0.28;
          if (active && node && !prefersReducedMotion) {
            const bin = Math.min(freqData.length - 1, Math.floor((i + 1) * (freqData.length / (bars + 4))));
            level = Math.max(0.22, freqData[bin] / 255);
          }
          const barH = Math.max(3, level * (h - 2));
          const x = i * (barW + gap);
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.roundRect(x, midY - barH / 2, barW, barH, 999);
          ctx.fill();
        }

        if (active && !prefersReducedMotion) {
          rafRef.current = requestAnimationFrame(drawFrame);
        }
        return;
      }

      const padX = 14;
      const innerW = Math.max(10, width - padX * 2);

      // Subtle center guide line
      ctx.strokeStyle = baselineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, midY);
      ctx.lineTo(width - padX, midY);
      ctx.stroke();

      // 1. Static clip envelope (used during playback preview for seeking & context)
      if (envelope && envelope.length > 0) {
        const count = envelope.length;
        const gap = 3;
        const barW = Math.max(2, (innerW - gap * (count - 1)) / count);
        for (let i = 0; i < count; i++) {
          const ratio = (i + 0.5) / count;
          const played = ratio <= prog;
          const amp = envelope[i];
          const barH = Math.max(4, amp * (h - 18));
          const x = padX + i * (barW + gap);
          ctx.fillStyle = active
            ? played
              ? activeSoft
              : 'rgba(198, 207, 192, 0.58)'
            : played
              ? activeColor
              : mutedBar;
          ctx.beginPath();
          ctx.roundRect(x, midY - barH / 2, barW, barH, 999);
          ctx.fill();
        }

        // Playhead line when scrubbed or playing
        if (prog > 0 && prog < 1) {
          const px = padX + prog * innerW;
          ctx.strokeStyle = activeColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px, 8);
          ctx.lineTo(px, h - 8);
          ctx.stroke();
        }
      }

      // 2. Live Web Audio API waveform overlay (frequency bars for recording, time-domain wave for both)
      if (active && node && !prefersReducedMotion) {
        if (freqData.length !== node.frequencyBinCount) {
          freqData = new Uint8Array(node.frequencyBinCount);
        }
        if (timeData.length !== node.fftSize) {
          timeData = new Uint8Array(node.fftSize);
        }
        node.getByteFrequencyData(freqData);
        node.getByteTimeDomainData(timeData);

        if (!envelope || envelope.length === 0) {
          // Symmetric live voice-level bars when recording (no static envelope yet)
          const bars = 44;
          const gap = 4;
          const barW = Math.max(2, (innerW - gap * (bars - 1)) / bars);
          for (let i = 0; i < bars; i++) {
            const dist = Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
            const binIdx = Math.min(
              freqData.length - 1,
              Math.floor(dist * (freqData.length * 0.55))
            );
            const val = freqData[binIdx] / 255;
            const barH = Math.max(4, val * (h - 20));
            const x = padX + i * (barW + gap);
            ctx.fillStyle = val > 0.12 ? activeSoft : mutedBar;
            ctx.beginPath();
            ctx.roundRect(x, midY - barH / 2, barW, barH, 999);
            ctx.fill();
          }
        }

        // Smooth real-time time-domain oscilloscope wave
        ctx.strokeStyle = activeColor;
        ctx.lineWidth = 2.25;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();

        const step = innerW / (timeData.length - 1);
        for (let i = 0; i < timeData.length; i++) {
          const v = (timeData[i] - 128) / 128; // -1..1
          const x = padX + i * step;
          const y = midY + v * (h * 0.44);
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            const prevX = padX + (i - 1) * step;
            const prevV = (timeData[i - 1] - 128) / 128;
            const prevY = midY + prevV * (h * 0.44);
            const cx = (prevX + x) / 2;
            ctx.quadraticCurveTo(prevX, prevY, cx, (prevY + y) / 2);
          }
        }
        ctx.stroke();

        rafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    const handleResize = () => {
      if (!stateRef.current.isActive) {
        drawFrame();
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [analyser, isActive, variant, peaks, progress, compact]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const padX = 14;
    const innerW = Math.max(10, rect.width - padX * 2);
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - padX) / innerW));
    onSeek(ratio);
  };

  if (compact) {
    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ width: 22, height }}
        className="block shrink-0"
      />
    );
  }

  const interactive = Boolean(onSeek);
  const bgClass =
    variant === 'recording' ? 'bg-[#FEF4F4]' : 'bg-[#F7F8F4]';

  return (
    <div
      role={interactive ? 'slider' : undefined}
      aria-label={interactive ? 'Audio playback progress' : variant === 'recording' ? 'Live microphone waveform' : 'Audio waveform'}
      aria-valuemin={interactive ? 0 : undefined}
      aria-valuemax={interactive ? 100 : undefined}
      aria-valuenow={interactive ? Math.round(progress * 100) : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? handleClick : undefined}
      onKeyDown={
        interactive && onSeek
          ? (e) => {
              if (e.key === 'ArrowRight') onSeek(Math.min(1, progress + 0.1));
              if (e.key === 'ArrowLeft') onSeek(Math.max(0, progress - 0.1));
            }
          : undefined
      }
      style={{ height }}
      className={`w-full rounded-xl overflow-hidden select-none ${bgClass} ${
        interactive
          ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A850E]'
          : ''
      }`}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
