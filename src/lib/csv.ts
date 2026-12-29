import {
  Phrase,
  PhraseOverride,
  PhraseReviewState,
  RECORDING_SHEET_URL,
  RecordingRecord,
} from '../types';

/**
 * RFC-4180 compliant CSV parser handling quoted commas, escaped quotes, and CRLF.
 */
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  return rows;
}

export function inferInitialPhraseReviewState(phrase: {
  unitId: string;
  recordingNotes: string;
}): PhraseReviewState | undefined {
  const notes = phrase.recordingNotes.toLowerCase();
  const unitNum = Number.parseInt(phrase.unitId.replace(/^unit_/, ''), 10);
  if (
    notes.includes('add tone marks') ||
    notes.includes('from vocabulary csv') ||
    unitNum >= 9
  ) {
    return 'needs_tones';
  }
  if (
    notes.includes('draft') ||
    notes.includes('verify') ||
    notes.includes('confirm')
  ) {
    return 'draft';
  }
  return undefined;
}

export async function loadRecordingSheet(): Promise<Phrase[]> {
  const res = await fetch(RECORDING_SHEET_URL);
  if (!res.ok) {
    throw new Error('Could not load the Igbo recording sheet.');
  }
  const text = await res.text();
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    return [];
  }

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);

  const iOrder = col('order');
  const iPhraseId = col('phrase_id');
  const iUnitId = col('unit_id');
  const iPackId = col('audio_pack_id');
  const iLessonId = col('lesson_id');
  const iFilename = col('expected_filename');
  const iIgbo = col('igbo_read_aloud');
  const iEnglish = col('english_meaning');
  const iCategory = col('category');
  const iNotes = col('recording_notes');
  const iRecordedBy = col('recorded_by');
  const iTakesOk = col('takes_ok');

  return rows
    .slice(1)
    .map((cells) => {
      const unitId = (cells[iUnitId] ?? '').trim();
      const recordingNotes = (cells[iNotes] ?? '').trim();
      return {
        order: Number.parseInt(cells[iOrder] ?? '0', 10) || 0,
        phraseId: (cells[iPhraseId] ?? '').trim(),
        unitId,
        audioPackId: (cells[iPackId] ?? '').trim(),
        lessonId: (cells[iLessonId] ?? '').trim(),
        expectedFilename: (cells[iFilename] ?? '').trim(),
        igboReadAloud: (cells[iIgbo] ?? '').trim(),
        englishMeaning: (cells[iEnglish] ?? '').trim(),
        category: (cells[iCategory] ?? '').trim(),
        recordingNotes,
        recordedBy: (cells[iRecordedBy] ?? '').trim(),
        takesOk: (cells[iTakesOk] ?? '').trim(),
        reviewState: inferInitialPhraseReviewState({ unitId, recordingNotes }),
      };
    })
    .filter((p) => p.phraseId.length > 0 && p.igboReadAloud.length > 0)
    .sort((a, b) => a.order - b.order);
}

export function mergePhraseOverrides(
  basePhrases: Phrase[],
  overrides: Map<string, PhraseOverride>
): Phrase[] {
  if (overrides.size === 0) return basePhrases;
  return basePhrases.map((p) => {
    const ov = overrides.get(p.phraseId);
    if (!ov) return p;
    return {
      ...p,
      igboReadAloud: ov.igboReadAloud,
      englishMeaning: ov.englishMeaning,
      recordingNotes: ov.recordingNotes,
      reviewState: ov.reviewState,
      isOverridden: true,
    };
  });
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatUnitLabel(unitId: string): string {
  const num = unitId.replace(/^unit_/, '');
  return `Unit ${num}`;
}

export function formatLessonLabel(lessonId: string): string {
  const cleaned = lessonId.replace(/^les_/, '').replace(/_/g, '.');
  return `Lesson ${cleaned}`;
}

export function pickBestRecordingForPhrase(
  recordings: RecordingRecord[]
): RecordingRecord | undefined {
  if (recordings.length === 0) return undefined;
  const approved = recordings.find((r) => r.status === 'approved');
  if (approved) return approved;
  const pending = recordings.find((r) => r.status === 'pending');
  if (pending) return pending;
  return recordings[0];
}

export function describeSpeakers(recordings: RecordingRecord[]): string {
  const labels = Array.from(
    new Set(
      recordings.map((r) =>
        r.dialect ? `${r.contributorName} (${r.dialect})` : r.contributorName
      )
    )
  );
  return labels.join('; ');
}

/**
 * Generates an updated CSV preserving the exact schema of recording_sheet__2__7e84cdb2.csv,
 * including reviewer tone-mark edits and multi-voice contributor credit.
 */
export function buildUpdatedCsv(
  phrases: Phrase[],
  recordingsByPhrase: Map<string, RecordingRecord[]>
): string {
  const header = [
    'order',
    'phrase_id',
    'unit_id',
    'audio_pack_id',
    'lesson_id',
    'expected_filename',
    'igbo_read_aloud',
    'english_meaning',
    'category',
    'recording_notes',
    'recorded_by',
    'takes_ok',
  ];

  const lines = [header.join(',')];

  for (const p of phrases) {
    const takes = recordingsByPhrase.get(p.phraseId) ?? [];
    const approvedTakes = takes.filter((t) => t.status === 'approved');
    const sourceTakes = approvedTakes.length > 0 ? approvedTakes : takes;
    const recordedBy = sourceTakes.length > 0 ? describeSpeakers(sourceTakes) : p.recordedBy;

    const takesOk =
      approvedTakes.length > 0
        ? approvedTakes.length > 1
          ? `yes (${approvedTakes.length} voices)`
          : 'yes'
        : takes.some((t) => t.status === 'pending')
          ? 'pending'
          : takes.some((t) => t.status === 'needs_retake')
            ? 'retake'
            : p.takesOk;

    lines.push(
      [
        String(p.order),
        p.phraseId,
        p.unitId,
        p.audioPackId,
        p.lessonId,
        p.expectedFilename,
        p.igboReadAloud,
        p.englishMeaning,
        p.category,
        p.recordingNotes,
        recordedBy,
        takesOk,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // Include UTF-8 BOM so Excel displays Igbo tone marks cleanly
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
