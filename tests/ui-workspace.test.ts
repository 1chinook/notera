import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { TranscriptData } from '../src/core/lecture/cache-schemas.js';
import type { LectureGuideDocument } from '../src/core/lecture/guide-schema.js';
import type { CourseRecord, SessionRecord } from '../src/core/storage/types.js';
import { GuideReader } from '../src/ui/components/GuideReader.js';
import {
  buildCourseTree,
  buildGuideOutline,
  extractAudioTimelineMarkers,
  extractWeekLabel,
  formatTimeClock,
  parseBoardNumberFromRef,
  parseSlidePageFromRef,
  searchLectureWorkspace,
} from '../src/ui/utils/workspace.js';

function makeSession(id: string, courseId: string, title: string): SessionRecord {
  return {
    schemaVersion: 1,
    id,
    courseId,
    courseName: 'Lineer Cebir',
    title,
    languageHint: 'tr',
    synthesisMode: 'deep',
    audioDenoiseFilter: true,
    createdAt: '2026-12-16T10:00:00.000Z',
    updatedAt: '2026-12-16T10:00:00.000Z',
    audio: {
      id: 'aud-1',
      fileName: 'ders4.wav',
      storedName: 'aud-1.wav',
      mimeType: 'audio/wav',
      sizeBytes: 1024,
      sha256: 'abc',
      uploadedAt: '2026-12-16T10:00:00.000Z',
    },
    boards: [],
    slides: null,
    stages: {
      boards: { status: 'completed' },
      slides: { status: 'skipped' },
      transcript: { status: 'completed' },
      guide: { status: 'completed' },
    },
    lastExport: null,
  };
}

const SAMPLE_GUIDE: LectureGuideDocument = {
  schemaVersion: 1,
  meta: {
    courseName: 'Lineer Cebir',
    lectureTitle: 'Hafta 4 — Özdeğerler ve Köşegenleştirme',
    language: 'tr',
    estimatedReadMinutes: 14,
    prerequisites: ['Determinant hesabı'],
  },
  bigPicture: {
    coreIdea: 'Özvektörler doğrusal dönüşümde yönünü korur.',
    whyItMatters: 'Matris kuvvetleri ve diferansiyel sistemlerde temeldir.',
    learningObjectives: ['Özdeğer bulmak'],
  },
  concepts: [
    {
      term: 'Özdeğer',
      plainExplanation: 'Ölçekleme katsayısıdır.',
      formalDefinitionLatex: 'A\\mathbf{v} = \\lambda \\mathbf{v}',
      sources: [{ type: 'board', ref: 'Tahta #1' }],
    },
  ],
  sections: [
    {
      id: 'sec-char',
      order: 1,
      title: 'Karakteristik Denklem',
      timeRange: '02:15 - 12:30',
      narrativeMarkdown: 'Burada $\\det(A - \\lambda I) = 0$ denklemini çözüyoruz.',
      stepByStepDerivations: [
        {
          title: 'Adım Adım Açılım',
          steps: [
            {
              explanation: 'İfadeyi düzenleyelim.',
              mathLatex: '(x+1)^2 = x^2 + 2x + 1',
            },
          ],
        },
      ],
      professorHighlights: [
        {
          kind: 'exam_hint',
          note: 'Vizede 3x3 matris sorulur.',
          timestampSec: 260,
        },
      ],
      linkedBoardIds: [],
      linkedSlidePages: [],
      sources: [
        { type: 'audio', ref: 'Ses 02:15' },
        { type: 'derived_step', ref: 'Ara Adım Açılımı' },
      ],
    },
  ],
  formulaSheet: [
    {
      name: 'Tam Kare Özdeşliği',
      latex: '(x+1)^2 = x^2 + 2x + 1',
      meaning: 'Polinom açılımı.',
      whenToUse: 'Sadeleştirmede.',
      sources: [{ type: 'slide', ref: 'Slayt s. 3' }],
    },
    {
      name: 'Kontrol Uyarılı Formül',
      latex: '(x+1)^2 = x^2 + 1',
      meaning: 'Hatalı açılım testi.',
      whenToUse: 'Test.',
      sources: [{ type: 'derived_step', ref: 'Ara Adım' }],
    },
  ],
  workedExamples: [],
  selfTestQuestions: [],
  discrepancies: [
    {
      topic: 'İşaret Düzeltmesi',
      audioClaim: 'Hoca sözlü olarak eksi (-) dedi.',
      boardOrSlideClaim: 'Tahta #1 üzerinde + yazıyordu.',
      resolutionNote: 'Doğrusu eksi (-) işaretidir.',
    },
  ],
  gapsAndWarnings: [],
  mathVerification: {
    checkedExpressions: 4,
    katexErrorCount: 0,
    katexWarningCount: 0,
    symbolicVerifiedCount: 2,
    symbolicMismatchCount: 1,
    repaired: false,
    issues: [
      {
        itemKey: 'formula:1',
        location: 'Formül 2',
        kind: 'symbolic_mismatch',
        severity: 'error',
        expression: '(x+1)^2 = x^2 + 1',
        message: 'Cebirsel eşitlik tutmuyor.',
      },
    ],
    itemStatuses: {
      'formula:0': {
        status: 'verified',
        checkedCount: 1,
        verifiedCount: 1,
        issues: [],
      },
      'formula:1': {
        status: 'warning',
        checkedCount: 1,
        verifiedCount: 0,
        issues: [
          {
            itemKey: 'formula:1',
            location: 'Formül 2',
            kind: 'symbolic_mismatch',
            severity: 'error',
            expression: '(x+1)^2 = x^2 + 1',
            message: 'Cebirsel eşitlik tutmuyor.',
          },
        ],
      },
    },
  },
};

const SAMPLE_TRANSCRIPT: TranscriptData = {
  audioId: 'aud-1',
  fileName: 'ders4.wav',
  totalDurationSec: 900,
  chunkDurationSec: 900,
  overlapSec: 0,
  usedFfmpeg: false,
  wordTimestampsEnabled: true,
  customVocabularyCount: 2,
  chunkCount: 1,
  fullText: 'Bugün karakteristik polinom ve özdeğerleri inceliyoruz.',
  segments: [
    {
      id: 'seg-0',
      chunkIndex: 0,
      startSec: 135,
      endSec: 155,
      text: 'Şimdi karakteristik polinom hesabına geçelim.',
    },
  ],
  warnings: [],
};

describe('Notera UI workspace helpers & GuideReader', () => {
  it('groups courses -> weeks -> sessions and builds outline + markers', () => {
    expect(extractWeekLabel({ title: 'Hafta 4 — Özdeğerler' })).toEqual({
      label: 'Hafta 4',
      order: 4,
    });
    expect(extractWeekLabel({ title: '5. Hafta Tekrarı' })).toEqual({
      label: 'Hafta 5',
      order: 5,
    });
    expect(extractWeekLabel({ title: 'Genel Giriş' })).toEqual({
      label: 'Genel',
      order: 9999,
    });

    const courses: CourseRecord[] = [
      { id: 'c1', code: 'MAT204', name: 'Lineer Cebir', instructor: '', createdAt: '2026-12-16' },
      { id: 'c2', code: '', name: 'Kalkülüs II', instructor: '', createdAt: '2026-12-16' },
    ];
    const sessions: SessionRecord[] = [
      makeSession('s1', 'c1', 'Hafta 4 — Özdeğerler'),
      makeSession('s2', 'c1', 'Hafta 2 — Matrisler'),
    ];

    const tree = buildCourseTree(courses, sessions);
    expect(tree).toHaveLength(2);
    expect(tree[0]?.weeks.map((w) => w.weekLabel)).toEqual(['Hafta 2', 'Hafta 4']);
    expect(tree[1]?.sessionCount).toBe(0);

    const outline = buildGuideOutline(SAMPLE_GUIDE);
    expect(outline.map((o) => o.anchorId)).toContain('section-sec-char');

    const markers = extractAudioTimelineMarkers(SAMPLE_GUIDE);
    expect(markers).toHaveLength(2);
    expect(markers[0]?.seconds).toBe(135);
    expect(markers[1]?.seconds).toBe(260);
    expect(formatTimeClock(260)).toBe('04:20');
    expect(parseBoardNumberFromRef('Tahta #2')).toBe(2);
    expect(parseSlidePageFromRef('Slayt s. 5')).toBe(5);
  });

  it('searches across Turkish guide notes and timestamped transcript', () => {
    const hits = searchLectureWorkspace('karakteristik', SAMPLE_GUIDE, SAMPLE_TRANSCRIPT);
    expect(hits.some((h) => h.kind === 'section' && h.anchorId === 'section-sec-char')).toBe(
      true,
    );
    expect(hits.some((h) => h.kind === 'transcript' && h.timestampSec === 135)).toBe(true);
  });

  it('renders redesigned GuideReader with discrepancies, source badges, and verification badges', () => {
    const session = makeSession('s1', 'c1', 'Hafta 4 — Özdeğerler');
    const html = renderToStaticMarkup(
      React.createElement(GuideReader, {
        session,
        guide: SAMPLE_GUIDE,
      }),
    );

    expect(html).toContain('Kaynaklar Arası Çelişki / Hoca Düzeltmesi');
    expect(html).toContain('Ses 02:15');
    expect(html).toContain('Tahta #1');
    expect(html).toContain('Slayt s. 3');
    expect(html).toContain('Ara Adım: Ara Adım Açılımı');
    expect(html).toContain('✓ Sembolik doğrulandı');
    expect(html).toContain('⚠ Kontrol et');
    expect(html).toContain('overflow-x-auto');
  });
});
