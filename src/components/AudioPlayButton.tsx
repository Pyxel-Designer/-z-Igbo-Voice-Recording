import { Loader2, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchAudioClipBlob } from '../lib/recordings';
import { LiveWaveformCanvas } from './LiveWaveformCanvas';

// Shared singleton playback controller so only one clip plays at a time
let activeSessionId = 0;
let activeSource: AudioBufferSourceNode | null = null;
let activeAudio: HTMLAudioElement | null = null;
let activeUrl: string | null = null;
let activeCtx: AudioContext | null = null;
let activeStopCallback: (() => void) | null = null;

function createAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    return new Ctx();
  } catch {
    return null;
  }
}

function stopGlobalAudio(bumpSession = true) {
  if (bumpSession) activeSessionId++;

  if (activeSource) {
    try {
      activeSource.onended = null;
      activeSource.stop();
      activeSource.disconnect();
    } catch {
      // ignore already stopped source
    }
    activeSource = null;
  }

  if (activeAudio) {
    const el = activeAudio;
    activeAudio = null;
    // Detach handlers BEFORE clearing src so mobile Chrome doesn't fire a spurious error event
    el.onended = null;
    el.onerror = null;
    el.onpause = null;
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {
      // ignore teardown errors
    }
  }

  if (activeCtx) {
    const ctx = activeCtx;
    activeCtx = null;
    ctx.close().catch(() => {});
  }

  if (activeUrl) {
    const url = activeUrl;
    activeUrl = null;
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore revoke errors
    }
  }

  if (activeStopCallback) {
    const cb = activeStopCallback;
    activeStopCallback = null;
    cb();
  }
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      // not JSON
    }
    if (err.message) return err.message;
  }
  return fallback;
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
  const mySessionRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (mySessionRef.current !== null && mySessionRef.current === activeSessionId) {
        stopGlobalAudio();
      }
    };
  }, []);

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (state === 'playing' || state === 'loading') {
      stopGlobalAudio();
      return;
    }

    stopGlobalAudio(false);
    const sessionId = ++activeSessionId;
    mySessionRef.current = sessionId;

    // Create & unlock AudioContext synchronously inside the click gesture for mobile browsers
    const ctx = createAudioContext();
    if (ctx) {
      activeCtx = ctx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }

    activeStopCallback = () => {
      mySessionRef.current = null;
      if (mountedRef.current) {
        setAnalyser(null);
        setState('idle');
      }
    };

    if (mountedRef.current) setState('loading');

    try {
      const blob = await fetchAudioClipBlob(recordingId);
      if (sessionId !== activeSessionId || !mountedRef.current) return;

      // Primary path: Web Audio decodeAudioData -> AudioBufferSourceNode
      // Reliable across Android Chrome, iOS Safari, and desktop browsers with live waveform analysis
      if (ctx) {
        try {
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }
          const arrayBuffer = await blob.arrayBuffer();
          if (sessionId !== activeSessionId || !mountedRef.current) return;

          const audioBuffer = await new Promise<AudioBuffer>((resolve, reject) => {
            try {
              const maybePromise = ctx.decodeAudioData(
                arrayBuffer.slice(0),
                (decoded) => resolve(decoded),
                (err) => reject(err ?? new Error('decodeAudioData failed'))
              );
              if (maybePromise && typeof maybePromise.then === 'function') {
                maybePromise.then(resolve, reject);
              }
            } catch (err) {
              reject(err);
            }
          });

          if (sessionId !== activeSessionId || !mountedRef.current) return;

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;

          const nextAnalyser = ctx.createAnalyser();
          nextAnalyser.fftSize = 256;
          nextAnalyser.smoothingTimeConstant = 0.72;

          source.connect(nextAnalyser);
          nextAnalyser.connect(ctx.destination);

          activeSource = source;
          source.onended = () => {
            if (sessionId === activeSessionId) {
              stopGlobalAudio();
            }
          };

          source.start(0);
          if (mountedRef.current) {
            setAnalyser(nextAnalyser);
            setState('playing');
          }
          return;
        } catch {
          // Fall through to plain HTMLAudioElement playback below
          if (sessionId !== activeSessionId || !mountedRef.current) return;
          try {
            ctx.close().catch(() => {});
          } catch {
            // ignore
          }
          if (activeCtx === ctx) activeCtx = null;
        }
      }

      // Fallback path: plain HTMLAudioElement WITHOUT createMediaElementSource
      const url = URL.createObjectURL(blob);
      const audio = new Audio();
      audio.preload = 'auto';
      audio.setAttribute('playsinline', 'true');
      (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      audio.src = url;

      activeAudio = audio;
      activeUrl = url;

      audio.onended = () => {
        if (sessionId === activeSessionId) {
          stopGlobalAudio();
        }
      };

      audio.onerror = () => {
        if (sessionId !== activeSessionId) return;
        const code = audio.error?.code;
        stopGlobalAudio();
        onError?.(
          code
            ? `Could not play that audio clip (media error ${code}).`
            : 'Could not play that audio clip.'
        );
      };

      await audio.play();
      if (sessionId === activeSessionId && mountedRef.current) {
        setAnalyser(null);
        setState('playing');
      }
    } catch (err) {
      if (sessionId !== activeSessionId) return;
      stopGlobalAudio();
      const message = extractErrorMessage(err, 'Could not load audio clip.');
      onError?.(message);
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
      aria-label={state === 'playing' ? 'Stop playback' : `${label || 'Play'} recording`}
      className={`inline-flex items-center justify-center font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${sizeClass} ${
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
