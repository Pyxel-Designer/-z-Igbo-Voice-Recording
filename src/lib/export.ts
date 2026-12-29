import JSZip from 'jszip';
import { ContributorProfile, Phrase, PhraseFlag, RecordingRecord } from '../types';
import { buildUpdatedCsv, pickBestRecordingForPhrase } from './csv';
import { fetchAudioClipBlob } from './recordings';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportUpdatedCsvFile(
  phrases: Phrase[],
  recordingsByPhrase: Map<string, RecordingRecord[]>
): void {
  const csv = buildUpdatedCsv(phrases, recordingsByPhrase);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `uzo_igbo_recording_sheet_${dateStamp}.csv`);
}

export function exportContributorsCsvFile(
  contributors: ContributorProfile[],
  recordings: RecordingRecord[]
): void {
  const clipCountByUid = new Map<string, { total: number; approved: number }>();
  for (const r of recordings) {
    const entry = clipCountByUid.get(r.contributorUid) ?? { total: 0, approved: 0 };
    entry.total++;
    if (r.status === 'approved') entry.approved++;
    clipCountByUid.set(r.contributorUid, entry);
  }

  const header = [
    'uid',
    'username',
    'display_name',
    'about_credits_name',
    'region_dialect',
    'gender',
    'age_group',
    'mic_setup',
    'release_accepted',
    'release_version',
    'release_accepted_at',
    'clips_submitted',
    'clips_approved',
  ];
  const lines = [header.join(',')];

  for (const c of contributors) {
    const counts = clipCountByUid.get(c.uid) ?? { total: 0, approved: 0 };
    const acceptedIso = c.releaseAcceptedAt?.toDate?.()?.toISOString?.() ?? '';
    lines.push(
      [
        c.uid,
        c.username || '',
        c.displayName,
        c.creditName || c.displayName,
        c.dialect || '',
        c.voiceType || '',
        c.ageGroup || '',
        c.micSetup || '',
        c.releaseAccepted ? 'yes' : 'no',
        c.releaseVersion || '',
        acceptedIso,
        String(counts.total),
        String(counts.approved),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const csv = '\uFEFF' + lines.join('\r\n') + '\r\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `uzo_contributors_releases_${dateStamp}.csv`);
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
}

export async function exportRecordingsZip(options: {
  phrases: Phrase[];
  recordingsByPhrase: Map<string, RecordingRecord[]>;
  flags?: PhraseFlag[];
  mode: 'approved_all' | 'approved_one' | 'all_best';
  organizeByPack: boolean;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ count: number; zipFilename: string }> {
  const { phrases, recordingsByPhrase, flags = [], mode, organizeByPack, onProgress } = options;

  const selected: { phrase: Phrase; recording: RecordingRecord; exportName: string }[] = [];
  const usedPaths = new Set<string>();

  for (const phrase of phrases) {
    const takes = recordingsByPhrase.get(phrase.phraseId) ?? [];
    if (takes.length === 0) continue;

    if (mode === 'approved_all') {
      const approvedList = takes.filter((t) => t.status === 'approved');
      if (approvedList.length === 0) continue;
      const base = phrase.expectedFilename.replace(/\.wav$/i, '');

      for (const rec of approvedList) {
        let filename = phrase.expectedFilename;
        if (approvedList.length > 1) {
          const tagParts = [rec.contributorName, rec.dialect, rec.voiceType || '']
            .map((part) => slugify(part))
            .filter(Boolean);
          const suffix = tagParts.length > 0 ? tagParts.join('_') : rec.id.slice(-4);
          filename = `${base}__${suffix}.wav`;
        }
        let candidatePath = organizeByPack ? `${phrase.audioPackId}/${filename}` : filename;
        let counter = 2;
        while (usedPaths.has(candidatePath)) {
          const deduped = `${filename.replace(/\.wav$/i, '')}_${counter}.wav`;
          candidatePath = organizeByPack ? `${phrase.audioPackId}/${deduped}` : deduped;
          counter++;
        }
        usedPaths.add(candidatePath);
        selected.push({ phrase, recording: rec, exportName: candidatePath });
      }
    } else if (mode === 'approved_one') {
      const approved = takes.find((t) => t.status === 'approved');
      if (approved) {
        const exportName = organizeByPack
          ? `${phrase.audioPackId}/${phrase.expectedFilename}`
          : phrase.expectedFilename;
        selected.push({ phrase, recording: approved, exportName });
      }
    } else {
      const best = pickBestRecordingForPhrase(takes);
      if (best) {
        const exportName = organizeByPack
          ? `${phrase.audioPackId}/${phrase.expectedFilename}`
          : phrase.expectedFilename;
        selected.push({ phrase, recording: best, exportName });
      }
    }
  }

  if (selected.length === 0) {
    throw new Error(
      mode === 'all_best'
        ? 'No recordings available to export yet.'
        : 'No approved recordings yet. Approve at least one clip or export all recorded clips.'
    );
  }

  const zip = new JSZip();
  let done = 0;
  onProgress?.(0, selected.length);

  const batchSize = 5;
  for (let i = 0; i < selected.length; i += batchSize) {
    const chunk = selected.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async ({ recording, exportName }) => {
        const blob = await fetchAudioClipBlob(recording.id);
        zip.file(exportName, blob);
        done++;
        onProgress?.(done, selected.length);
      })
    );
  }

  const csv = buildUpdatedCsv(phrases, recordingsByPhrase);
  zip.file('recording_sheet_updated.csv', csv);

  if (flags.length > 0) {
    const flagLines = ['phrase_id,status,contributor,suggested_igbo,note'];
    for (const f of flags) {
      flagLines.push(
        [f.phraseId, f.status, f.contributorName, f.suggestedIgbo, f.note]
          .map(escapeCsvCell)
          .join(',')
      );
    }
    zip.file('phrase_flags.csv', '\uFEFF' + flagLines.join('\r\n') + '\r\n');
  }

  const modeLabel =
    mode === 'approved_all'
      ? 'All approved takes (multi-voice)'
      : mode === 'approved_one'
        ? 'One approved take per phrase'
        : 'Best available take per phrase';

  const readme = [
    'Ụzọ Igbo Voice Recording Studio — Audio Export',
    `Exported: ${new Date().toISOString()}`,
    `Mode: ${modeLabel}`,
    `Files included: ${selected.length} WAV clips (mono 16-bit PCM, default 44.1 kHz)`,
    `Layout: ${organizeByPack ? 'Grouped by audio_pack_id folders' : 'Flat folder'}`,
    '',
    'Single approved takes use the exact expected_filename from recording_sheet.csv.',
    'When exporting multiple approved voices per phrase, filenames add __speaker_dialect_voice.',
    'Clips exceeding cloud upload limits automatically step down from 44.1 kHz to 22.05 / 16 / 12 / 8 kHz.',
    'Ready for your post-processing pipeline (trim, -16 LUFS loudness normalize, MP3 convert).',
  ].join('\n');
  zip.file('README.txt', readme);

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const zipFilename = `uzo_igbo_audio_${mode}_${dateStamp}.zip`;
  downloadBlob(zipBlob, zipFilename);

  return { count: selected.length, zipFilename };
}
