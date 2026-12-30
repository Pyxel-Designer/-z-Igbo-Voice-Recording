import { AudioQualityWarning, EncodedTake, PeakTargetStatus, VALIDATION } from '../types';

export type PreferredSampleRate = 44100 | 22050 | 16000;

export const STUDIO_SAMPLE_RATE: PreferredSampleRate = 44100;
export const DEFAULT_SAMPLE_RATE: PreferredSampleRate = 44100;
export const BALANCED_SAMPLE_RATE: PreferredSampleRate = 22050;
export const COMPACT_SAMPLE_RATE: PreferredSampleRate = 16000;
export const MAX_CAPTURE_SECONDS = 20;

const SAMPLE_RATE_LADDER: readonly number[] = [44100, 22050, 16000, 12000, 8000];

const BLUETOOTH_MIC_PATTERN =
  /\b(bluetooth|airpods|earbuds|galaxy buds|pixel buds|beats|hands-free|hfp|ag audio|wf-\w+|wh-\w+|bose qc|headset)\b/i;

export function isBluetoothMicLabel(label: string | undefined | null): boolean {
  if (!label) return false;
  return BLUETOOTH_MIC_PATTERN.test(label);
}

function getAudioContext(): AudioContext {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Ctx();
}

export function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return undefined;
}

/**
 * Downmixes an AudioBuffer to mono Float32Array.
 */
function mixToMono(buffer: AudioBuffer): Float32Array<ArrayBuffer> {
  const length = buffer.length;
  const channels = buffer.numberOfChannels;
  const mono = new Float32Array(new ArrayBuffer(length * 4));
  if (channels === 1) {
    mono.set(buffer.getChannelData(0));
    return mono;
  }
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i];
    }
  }
  const inv = 1 / channels;
  for (let i = 0; i < length; i++) {
    mono[i] *= inv;
  }
  return mono;
}

/**
 * Classifies peak dBFS against the Ụzọ Voice Recording Brief target (-6 dB to -3 dB).
 */
export function classifyPeakLevel(peakDb: number, clippedSamples = 0): PeakTargetStatus {
  if (clippedSamples >= 4 || peakDb >= -0.2) return 'clipped';
  if (peakDb > -3.0) return 'hot';
  if (peakDb >= -6.0) return 'ideal';
  if (peakDb >= -18.0) return 'low';
  return 'too_quiet';
}

/**
 * Measures raw pre-normalization peak level, clipping count, background noise floor,
 * SNR, and speech activity.
 */
function analyzeAudioQuality(
  samples: Float32Array<ArrayBuffer>,
  sampleRate: number,
  bluetoothDetected = false
): {
  warnings: AudioQualityWarning[];
  peakDb: number;
  noiseFloorDb: number;
  snrDb: number;
  targetLevelStatus: PeakTargetStatus;
  clippedSamples: number;
} {
  let peak = 0;
  let clippedSamples = 0;
  let activeSamples = 0;

  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
    if (abs >= 0.99) clippedSamples++;
    if (abs >= 0.015) activeSamples++;
  }

  const peakDb = peak > 0.00001 ? 20 * Math.log10(peak) : -100;
  const durationSec = samples.length / sampleRate;
  const activeRatio = samples.length > 0 ? activeSamples / samples.length : 0;

  // Estimate noise floor and SNR using 20ms RMS frames
  const frameLen = Math.max(128, Math.floor(sampleRate * 0.02));
  const frameDb: number[] = [];
  for (let start = 0; start + frameLen <= samples.length; start += frameLen) {
    let sumSq = 0;
    for (let j = start; j < start + frameLen; j++) {
      const s = samples[j];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / frameLen);
    frameDb.push(rms > 0.00001 ? 20 * Math.log10(rms) : -100);
  }
  frameDb.sort((a, b) => a - b);

  const noiseFloorDb =
    frameDb.length > 0 ? frameDb[Math.floor(frameDb.length * 0.1)] : -100;
  const speechRmsDb =
    frameDb.length > 0 ? frameDb[Math.min(frameDb.length - 1, Math.floor(frameDb.length * 0.92))] : -100;
  const snrDb = Math.max(0, speechRmsDb - noiseFloorDb);

  const targetLevelStatus = classifyPeakLevel(peakDb, clippedSamples);
  const warnings: AudioQualityWarning[] = [];

  if (bluetoothDetected) {
    warnings.push({
      code: 'bluetooth_mic',
      message:
        'Recorded with a Bluetooth headset. Wired or built-in phone mics preserve Igbo tones much more clearly.',
    });
  }

  if (targetLevelStatus === 'clipped') {
    warnings.push({
      code: 'clipped',
      message:
        'Audio looks clipped or distorted. Step back slightly (~15–20 cm) and aim slightly off-axis from the mic.',
    });
  } else if (targetLevelStatus === 'too_quiet') {
    warnings.push({
      code: 'too_quiet',
      message:
        'Raw level was below -18 dB (very quiet). Aim for a peak around -6 dB to -3 dB by moving a little closer.',
    });
  }

  if (durationSec >= 1.2 && activeRatio < 0.1) {
    warnings.push({
      code: 'mostly_silence',
      message:
        'Mostly silence was detected. Replay the clip to make sure the full phrase came through clearly.',
    });
  }

  if (durationSec >= 1.2 && activeRatio >= 0.12 && snrDb < 18 && noiseFloorDb > -48) {
    warnings.push({
      code: 'high_noise',
      message:
        'Background noise looks elevated (e.g., fan, AC, or room hum). Recording in a quieter room will help tone clarity.',
    });
  }

  return {
    warnings,
    peakDb: Math.round(peakDb * 10) / 10,
    noiseFloorDb: Math.round(noiseFloorDb * 10) / 10,
    snrDb: Math.round(snrDb * 10) / 10,
    targetLevelStatus,
    clippedSamples,
  };
}

/**
 * Trims leading and trailing dead air while keeping ~0.5s silence padding
 * as requested by the Ụzọ Voice Recording Brief.
 */
function trimSilence(
  samples: Float32Array<ArrayBuffer>,
  sampleRate: number,
  threshold = 0.012,
  padMs = 500
): { samples: Float32Array<ArrayBuffer>; trimmed: boolean } {
  let start = 0;
  let end = samples.length - 1;

  while (start < samples.length && Math.abs(samples[start]) < threshold) {
    start++;
  }
  while (end > start && Math.abs(samples[end]) < threshold) {
    end--;
  }

  if (start >= end) {
    return { samples, trimmed: false };
  }

  const padSamples = Math.floor((padMs / 1000) * sampleRate);
  const paddedStart = Math.max(0, start - padSamples);
  const paddedEnd = Math.min(samples.length, end + padSamples + 1);

  const wasTrimmed =
    paddedStart > Math.floor(sampleRate * 0.12) ||
    samples.length - paddedEnd > Math.floor(sampleRate * 0.12);
  return {
    samples: samples.subarray(paddedStart, paddedEnd),
    trimmed: wasTrimmed,
  };
}

/**
 * Gentle peak normalization targeting -3.0 dB (~0.708) when explicitly enabled
 * (left off in Raw mode so volunteers can submit unprocessed files).
 */
function normalizePeak(
  samples: Float32Array<ArrayBuffer>,
  targetPeak = 0.71
): Float32Array<ArrayBuffer> {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
  }
  if (peak < 0.008 || peak >= targetPeak) {
    return samples;
  }
  const gain = Math.min(targetPeak / peak, 5.0);
  const out = new Float32Array(new ArrayBuffer(samples.length * 4));
  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-1, Math.min(1, samples[i] * gain));
  }
  return out;
}

/**
 * Extracts normalized waveform bar amplitudes (0..1) for crisp UI playback preview.
 */
export function computeWaveformPeaks(samples: Float32Array<ArrayBuffer>, barCount = 56): number[] {
  const peaks: number[] = [];
  if (samples.length === 0) return Array(barCount).fill(0.08);
  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = i === barCount - 1 ? samples.length : Math.min(samples.length, start + blockSize);
    let localPeak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(samples[j]);
      if (abs > localPeak) localPeak = abs;
    }
    peaks.push(localPeak);
    if (localPeak > maxPeak) maxPeak = localPeak;
  }

  return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
}

/**
 * Resamples audio buffer to mono target sample rate via OfflineAudioContext.
 */
async function resampleBuffer(buffer: AudioBuffer, targetRate: number): Promise<AudioBuffer> {
  const monoData = mixToMono(buffer);
  const sourceRate = buffer.sampleRate;
  if (sourceRate === targetRate && buffer.numberOfChannels === 1) {
    return buffer;
  }

  const targetLength = Math.max(1, Math.round(buffer.duration * targetRate));
  const offline = new OfflineAudioContext(1, targetLength, targetRate);
  const srcBuffer = offline.createBuffer(1, monoData.length, sourceRate);
  srcBuffer.copyToChannel(monoData, 0);
  const src = offline.createBufferSource();
  src.buffer = srcBuffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

/**
 * Encodes mono Float32Array PCM samples as standard 16-bit little-endian RIFF/WAVE.
 */
function encodeWav16Mono(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToWavBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const cleaned = base64
    .replace(/^data:[^;]+;base64,/, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

/**
 * Decodes any browser-supported audio Blob into a clean 16-bit mono WAV.
 * Defaults to 44.1 kHz per the Ụzọ brief and steps down automatically only if
 * a longer phrase exceeds Firestore's document size limit.
 */
export async function processAudioToWav(
  inputBlob: Blob,
  options: {
    trimSilence: boolean;
    normalize: boolean;
    sourceLabel: string;
    preferredSampleRate?: PreferredSampleRate;
    bluetoothDetected?: boolean;
  }
): Promise<EncodedTake> {
  const ctx = getAudioContext();
  try {
    const rawBuffer = await inputBlob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(rawBuffer.slice(0));

    if (decoded.duration > 30) {
      throw new Error('Please keep voice clips under 30 seconds (most phrases are 1–6 seconds).');
    }

    const sourceChannels = decoded.numberOfChannels;
    const requestedRate = options.preferredSampleRate ?? DEFAULT_SAMPLE_RATE;
    const startIdx = SAMPLE_RATE_LADDER.indexOf(requestedRate);
    const candidates =
      startIdx >= 0 ? SAMPLE_RATE_LADDER.slice(startIdx) : [...SAMPLE_RATE_LADDER];

    for (const rate of candidates) {
      const resampled = await resampleBuffer(decoded, rate);
      let samples = mixToMono(resampled);

      let trimmed = false;
      if (options.trimSilence) {
        const result = trimSilence(samples, rate, 0.012, 500);
        samples = result.samples;
        trimmed = result.trimmed;
      }

      const durationMs = Math.round((samples.length / rate) * 1000);
      if (durationMs < VALIDATION.DURATION_MIN_MS) {
        throw new Error(
          'That clip was too short. Wait ~0.5s after pressing Record and speak clearly.'
        );
      }

      // Inspect raw quality BEFORE any optional normalization
      const quality = analyzeAudioQuality(samples, rate, options.bluetoothDetected);

      let normalized = false;
      if (options.normalize) {
        const before = samples;
        samples = normalizePeak(samples, 0.71);
        normalized = samples !== before;
      }

      const wavBuffer = encodeWav16Mono(samples, rate);
      if (wavBuffer.byteLength > VALIDATION.BYTE_SIZE_MAX) {
        continue;
      }
      const wavBase64 = arrayBufferToBase64(wavBuffer);
      if (wavBase64.length > VALIDATION.AUDIO_BASE64_MAX) {
        continue;
      }

      return {
        wavBlob: new Blob([wavBuffer], { type: 'audio/wav' }),
        wavBase64,
        byteSize: wavBuffer.byteLength,
        durationMs,
        sampleRate: rate,
        sourceChannels,
        peaks: computeWaveformPeaks(samples),
        sourceLabel: options.sourceLabel,
        trimmed,
        normalized,
        warnings: quality.warnings,
        peakDb: quality.peakDb,
        noiseFloorDb: quality.noiseFloorDb,
        snrDb: quality.snrDb,
        targetLevelStatus: quality.targetLevelStatus,
        clippedSamples: quality.clippedSamples,
        downsampledFrom: rate !== requestedRate ? requestedRate : undefined,
      };
    }

    throw new Error(
      'Recording file is too large to upload. Try selecting 22.05 kHz WAV or recording a shorter clip.'
    );
  } finally {
    ctx.close().catch(() => {});
  }
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatSampleRate(rate: number): string {
  return `${rate % 1000 === 0 ? rate / 1000 : (rate / 1000).toFixed(2).replace(/\.?0+$/, '')} kHz`;
}

export function formatWarningLabel(code: string): string {
  switch (code) {
    case 'clipped':
      return 'Clipped / loud';
    case 'too_quiet':
      return 'Below -18 dB (quiet)';
    case 'mostly_silence':
      return 'Mostly silence';
    case 'high_noise':
      return 'Background noise';
    case 'bluetooth_mic':
      return 'Bluetooth mic';
    default:
      return code;
  }
}

export function formatPeakLevelBadge(status: PeakTargetStatus): string {
  switch (status) {
    case 'ideal':
      return 'Target level (-6 to -3 dB)';
    case 'hot':
      return 'Loud (above -3 dB)';
    case 'clipped':
      return 'Clipping detected';
    case 'low':
      return 'Clean, slightly low';
    case 'too_quiet':
      return 'Too quiet (below -18 dB)';
  }
}
