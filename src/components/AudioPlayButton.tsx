import { Loader2, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchAudioClipBlob } from '../lib/recordings';
import { LiveWaveformCanvas } from './LiveWaveformCanvas';

// Shared singleton playback controller so only one clip plays at a time
let activeAudio: HTMLAudioElement | null = null;
let activeUrl: string | null = null;
let activeCtx: AudioContext | null = null;
let activeStopCallback: (() => void) | null = null;

function stopGlobalAudio() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = '';
    activeAudio = null;
  }
  if (activeCtx) {
    activeCtx.close().catch(() => {});
    activeCtx = null;
  }
  if (activeUrl) {
    URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }
  if (activeStopCallback) {
    activeStopCallback();
    activeStopCallback = null;
  }
}

function createPlaybackAnalyser(audio: HTMLAudioElement): {
  ctx: AudioContext;
  analyser: AnalyserNode;
} {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const source = ctx.createMediaElementSource(audio);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.72;
  source.connect(analyser);
  analyser.connect(ctx.destination);
  return { ctx, analyser };
}

interface AudioPlayButtonProps {
  recordingId: string;
  label?: string;
  size?: 'sm' | 'md';
  onError?: (msg: string) => void;
}

export function AudioPlayButton({
  recordingId,
  label = 'Play',
  size = 'sm',
  onError,
}: AudioPlayButtonProps) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (state === 'playing') {
      stopGlobalAudio();
      return;
    }

    stopGlobalAudio();
    setState('loading');

    try {
      const blob = await fetchAudioClipBlob(recordingId);
      if (!mountedRef.current) return;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      let nextAnalyser: AnalyserNode | null = null;

      try {
        const wired = createPlaybackAnalyser(audio);
        activeCtx = wired.ctx;
        nextAnalyser = wired.analyser;
        if (wired.ctx.state === 'suspended') {
          await wired.ctx.resume();
        }
      } catch {
        // Fallback: audio still plays cleanly even if Web Audio graph fails
      }

      activeAudio = audio;
      activeUrl = url;
      activeStopCallback = () => {
        if (mountedRef.current) {
          setAnalyser(null);
          setState('idle');
        }
      };

      audio.onended = () => {
        stopGlobalAudio();
      };
      audio.onerror = () => {
        stopGlobalAudio();
        onError?.('Could not play that audio clip.');
      };

      await audio.play();
      if (mountedRef.current) {
        setAnalyser(nextAnalyser);
        setState('playing');
      }
    } catch (err) {
      if (mountedRef.current) {
        setAnalyser(null);
        setState('idle');
      }
      onError?.(err instanceof Error ? err.message : 'Could not load audio clip.');
    }
  };

  const sizeClass =
    size === 'md'
      ? 'min-h-[40px] px-3.5 py-2 text-xs gap-2'
      : 'min-h-[34px] min-w-[34px] px-2.5 py-1.5 text-xs gap-1.5';

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={state === 'loading'}
      aria-label={state === 'playing' ? 'Stop playback' : `${label || 'Play'} recording`}
      className={`inline-flex items-center justify-center font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${sizeClass} ${
        state === 'playing'
          ? 'bg-[#2A850E] text-white border-[#2A850E]'
          : 'bg-white text-[#172114] border-[#DBE0D4] hover:border-[#2A850E] hover:text-[#2A850E]'
      }`}
    >
      {state === 'loading' ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : state === 'playing' ? (
        <LiveWaveformCanvas
          analyser={analyser}
          isActive={true}
          variant="playback"
          compact
          height={14}
        />
      ) : (
        <Play className="w-3.5 h-3.5" />
      )}
      {label && <span>{state === 'playing' ? 'Stop' : label}</span>}
    </button>
  );
}
