import { describe, expect, it, vi } from 'vitest';
import type { LectureGuideDocument } from '../src/core/lecture/guide-schema.js';
import type { SessionRecord } from '../src/core/storage/types.js';
import {
  createEmptyExamStore,
  evaluateAutoAnswer,
  extractExamQuestions,
  loadExamStore,
  parseDeterministicAnswerTarget,
  recordExamOutcome,
  resolveAutoOrSelfEvalSubmission,
  saveExamStore,
  type ExamQuestionItem,
} from '../src/ui/utils/exam-engine.js';

function makeAutoQuestion(
  id: string,
  referenceAnswer: string,
  extra?: Partial<ExamQuestionItem>,
): ExamQuestionItem {
  const target = parseDeterministicAnswerTarget(referenceAnswer);
  return {
    id,
    sessionId: 'ses-reg',
    courseName: 'Lineer Cebir',
    topicId: 'top-1',
    topicTitle: '1. Konu',
    question: 'Test sorusu?',
    referenceAnswer,
    difficulty: 'temel',
    scoringMode:
      target.numeric !== undefined || target.normalized !== undefined
        ? 'auto'
        : 'self_eval',
    ...(target.numeric !== undefined ? { autoExpectedNumeric: target.numeric } : {}),
    ...(target.normalized !== undefined
      ? { autoExpectedNormalized: target.normalized }
      : {}),
    ...(target as Record<string, unknown>),
    sources: [{ type: 'board', ref: 'Tahta #1' }],
    ...extra,
  };
}

function makeSession(): SessionRecord {
  return {
    schemaVersion: 1,
    id: 'ses-reg',
    courseId: 'c1',
    courseName: 'Lineer Cebir',
    title: 'Hafta 4',
    languageHint: 'tr',
    synthesisMode: 'deep',
    audioDenoiseFilter: true,
    createdAt: '2026-12-16T10:00:00.000Z',
    updatedAt: '2026-12-16T10:00:00.000Z',
    audio: null,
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

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
  };
}

describe('Regression 1: parseDeterministicAnswerTarget & evaluateAutoAnswer', () => {
  it('accepts 0.5, 0,5, 1/2, 2/4, \\frac{1}{2}, \\frac{2}{4} bidirectionally', () => {
    const forms = ['0.5', '0,5', '1/2', '2/4', '\\frac{1}{2}', '\\frac{2}{4}'];
    for (const refForm of forms) {
      const target = parseDeterministicAnswerTarget(refForm);
      expect(target.numeric).toBe(0.5);
      const item = makeAutoQuestion(`q-${refForm}`, refForm);
      expect(item.scoringMode).toBe('auto');
      for (const ansForm of forms) {
        expect(evaluateAutoAnswer(item, ansForm)).toBe('auto_correct');
      }
    }
  });

  it('handles signs properly and rejects zero denominators safely', () => {
    const negForms = ['-0.5', '-0,5', '-1/2', '1/-2', '-\\frac{2}{4}'];
    for (const refForm of negForms) {
      const item = makeAutoQuestion(`neg-${refForm}`, refForm);
      expect(item.scoringMode).toBe('auto');
      for (const ansForm of negForms) {
        expect(evaluateAutoAnswer(item, ansForm)).toBe('auto_correct');
      }
      expect(evaluateAutoAnswer(item, '0.5')).toBe('auto_wrong');
    }

    expect(evaluateAutoAnswer(makeAutoQuestion('pos', '0.5'), '-2/-4')).toBe('auto_correct');
    expect(evaluateAutoAnswer(makeAutoQuestion('pos2', '0.5'), '-0.5')).toBe('auto_wrong');

    // Zero denominator MUST NOT resolve as deterministic target or auto_correct
    expect(parseDeterministicAnswerTarget('1/0')).toEqual({});
    expect(parseDeterministicAnswerTarget('0/0')).toEqual({});
    expect(parseDeterministicAnswerTarget('\\frac{3}{0}')).toEqual({});

    const qHalf = makeAutoQuestion('q-half', '0.5');
    const qZero = makeAutoQuestion('q-zero', '0');
    expect(evaluateAutoAnswer(qHalf, '1/0')).toBe('auto_wrong');
    expect(evaluateAutoAnswer(qZero, '0/0')).toBe('auto_wrong');
  });

  it('rejects 0.00009 for exact 0 unless tolerance is explicitly requested', () => {
    const exactZero = makeAutoQuestion('exact-0', '0');
    expect(evaluateAutoAnswer(exactZero, '0')).toBe('auto_correct');
    expect(evaluateAutoAnswer(exactZero, '0.00009')).toBe('auto_wrong');

    // Explicit tolerance enables approximate acceptance
    const approxZero = makeAutoQuestion('approx-0', '0', { autoTolerance: 1e-4 });
    expect(evaluateAutoAnswer(approxZero, '0.00009')).toBe('auto_correct');
    expect(evaluateAutoAnswer(exactZero, '0.00009', { tolerance: 1e-4 })).toBe(
      'auto_correct',
    );
  });

  it('keeps math symbols x and X case-sensitive while normalizing Turkish verbal answers', () => {
    const qLowerX = makeAutoQuestion('q-x', 'x');
    expect(qLowerX.scoringMode).toBe('auto');
    expect(evaluateAutoAnswer(qLowerX, 'x')).toBe('auto_correct');
    expect(evaluateAutoAnswer(qLowerX, 'X')).toBe('auto_wrong');

    const qUpperX = makeAutoQuestion('q-X', 'X');
    expect(qUpperX.scoringMode).toBe('auto');
    expect(evaluateAutoAnswer(qUpperX, 'X')).toBe('auto_correct');
    expect(evaluateAutoAnswer(qUpperX, 'x')).toBe('auto_wrong');

    const qHayir = makeAutoQuestion('q-hayir', 'Hayır');
    expect(qHayir.scoringMode).toBe('auto');
    expect(evaluateAutoAnswer(qHayir, 'hayır')).toBe('auto_correct');
    expect(evaluateAutoAnswer(qHayir, 'HAYIR')).toBe('auto_correct');
    expect(evaluateAutoAnswer(qHayir, 'Evet')).toBe('auto_wrong');

    const qEvet = makeAutoQuestion('q-evet', 'Evet');
    expect(evaluateAutoAnswer(qEvet, 'evet')).toBe('auto_correct');
    expect(evaluateAutoAnswer(qEvet, 'EVET')).toBe('auto_correct');
  });

  it('never grabs RHS of multi-assignment x=1, y=2 and routes unresolvable expressions to self-eval', () => {
    expect(parseDeterministicAnswerTarget('x=1, y=2')).toEqual({});
    expect(parseDeterministicAnswerTarget('\\lambda_1 = 3, \\lambda_2 = 1')).toEqual({});
    expect(parseDeterministicAnswerTarget('sin(pi/6)')).toEqual({});
    expect(parseDeterministicAnswerTarget('2^(-1)')).toEqual({});

    const qTwo = makeAutoQuestion('q-two', '2');
    // Unresolvable / multi-assignment user answers MUST return null (route to self_eval), never wrong/right
    expect(evaluateAutoAnswer(qTwo, 'x=1, y=2')).toBeNull();
    expect(evaluateAutoAnswer(makeAutoQuestion('q-half', '0.5'), 'sin(pi/6)')).toBeNull();
    expect(evaluateAutoAnswer(makeAutoQuestion('q-half2', '0.5'), '2^(-1)')).toBeNull();
    expect(resolveAutoOrSelfEvalSubmission(qTwo, 'x=1, y=2')).toEqual({
      mode: 'self_eval',
      fallbackFromAuto: true,
    });

    // extractExamQuestions must classify "x=1, y=2" as self_eval (not auto=2)
    const guide: LectureGuideDocument = {
      schemaVersion: 1,
      meta: {
        courseName: 'Lineer Cebir',
        lectureTitle: 'Hafta 4',
        language: 'tr',
        estimatedReadMinutes: 5,
        prerequisites: [],
      },
      bigPicture: { coreIdea: 'Sistem', whyItMatters: 'Temel', learningObjectives: [] },
      concepts: [],
      sections: [
        {
          id: 'sec-sys',
          order: 1,
          title: 'Sistem Çözümü',
          narrativeMarkdown: 'İki bilinmeyenli sistem.',
          stepByStepDerivations: [],
          professorHighlights: [],
          linkedBoardIds: [],
          linkedSlidePages: [],
          checkpointQuestion: {
            question: 'Sistemi çözünüz.',
            answer: 'x=1, y=2',
          },
          sources: [{ type: 'board', ref: 'Tahta #1' }],
        },
      ],
      formulaSheet: [],
      workedExamples: [],
      selfTestQuestions: [],
      discrepancies: [],
      gapsAndWarnings: [],
    };
    const qs = extractExamQuestions(makeSession(), guide);
    expect(qs[0]?.scoringMode).toBe('self_eval');
  });
});

describe('Regression 2: recordExamOutcome due-date guard & spaced-repetition invariants', () => {
  it('blocks premature stage advancement at fixed clock, just before due, assisted, and duplicate attempts; preserves other records & reload', () => {
    vi.useFakeTimers();
    const mem = createMemoryStorage();
    (globalThis as unknown as { window: { localStorage: ReturnType<typeof createMemoryStorage> } }).window = {
      localStorage: mem,
    };

    try {
      const t0 = new Date('2026-12-16T12:00:00.000Z');
      vi.setSystemTime(t0);

      const q1 = makeAutoQuestion('q-1', '7');
      const qOther = makeAutoQuestion('q-other', '5', { topicId: 'top-2', topicTitle: '2. Konu' });

      let store = createEmptyExamStore();

      // Pre-populate unrelated item to ensure preservation
      store = recordExamOutcome(
        store,
        qOther,
        {
          questionId: qOther.id,
          topicId: qOther.topicId,
          topicTitle: qOther.topicTitle,
          scoringMode: 'auto',
          userAnswer: '0',
          outcome: 'auto_wrong',
          mistakeReason: 'kavram_eksigi',
          answeredAtIso: t0.toISOString(),
        },
        t0,
      );

      // 1 wrong answer at fixed time t0 -> enters reviewQueue stage 0 due at t0
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '99',
          outcome: 'auto_wrong',
          mistakeReason: 'islem_hatasi',
          answeredAtIso: t0.toISOString(),
        },
        t0,
      );

      // Duplicate wrong submission at same timestamp should not create extra entries or double-count
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '99',
          outcome: 'auto_wrong',
          mistakeReason: 'islem_hatasi',
          answeredAtIso: t0.toISOString(),
        },
        t0,
      );
      expect(store.mistakes).toHaveLength(2);
      expect(store.reviewQueue.filter((i) => i.questionId === q1.id)).toHaveLength(1);
      const afterWrongCount =
        store.reviewQueue.find((i) => i.questionId === q1.id)!.reviewCount;
      expect(afterWrongCount).toBe(1);

      // Consecutive 4 unassisted correct answers at the SAME fixed time t0:
      // 1st correct schedules stage 1 (+1 day). 2nd, 3rd, 4th MUST NOT advance or drop!
      for (let k = 0; k < 4; k += 1) {
        store = recordExamOutcome(
          store,
          q1,
          {
            questionId: q1.id,
            topicId: q1.topicId,
            topicTitle: q1.topicTitle,
            scoringMode: 'auto',
            userAnswer: '7',
            outcome: 'auto_correct',
            assisted: false,
            answeredAtIso: t0.toISOString(),
          },
          t0,
        );
      }

      const expectedDue1 = new Date('2026-12-17T12:00:00.000Z').toISOString();
      const itemAfter4 = store.reviewQueue.find((i) => i.questionId === q1.id);
      expect(itemAfter4).toBeDefined();
      expect(itemAfter4?.stage).toBe(1);
      expect(itemAfter4?.dueAtIso).toBe(expectedDue1);
      expect(itemAfter4?.reviewCount).toBe(afterWrongCount + 1);

      // Just before due (due - 1ms): MUST NOT advance, change due, or drop
      const justBefore = new Date(new Date(expectedDue1).getTime() - 1);
      vi.setSystemTime(justBefore);
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '7',
          outcome: 'auto_correct',
          assisted: false,
          answeredAtIso: justBefore.toISOString(),
        },
        justBefore,
      );
      expect(store.reviewQueue.find((i) => i.questionId === q1.id)?.stage).toBe(1);
      expect(store.reviewQueue.find((i) => i.questionId === q1.id)?.dueAtIso).toBe(
        expectedDue1,
      );

      // At exact due, but ASSISTED: MUST NOT advance or drop
      const exactDue1 = new Date(expectedDue1);
      vi.setSystemTime(exactDue1);
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '7',
          outcome: 'auto_correct',
          assisted: true,
          answeredAtIso: exactDue1.toISOString(),
        },
        exactDue1,
      );
      expect(store.reviewQueue.find((i) => i.questionId === q1.id)?.stage).toBe(1);

      // Unassisted at exact due1 -> advances to stage 2 (+3d)
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '7',
          outcome: 'auto_correct',
          assisted: false,
          answeredAtIso: exactDue1.toISOString(),
        },
        exactDue1,
      );
      const itemStage2 = store.reviewQueue.find((i) => i.questionId === q1.id)!;
      expect(itemStage2.stage).toBe(2);
      expect(itemStage2.intervalDays).toBe(3);

      // Save & reload check -> persists stage 2 & preserves qOther
      saveExamStore(store);
      store = loadExamStore();
      expect(store.reviewQueue.find((i) => i.questionId === q1.id)?.stage).toBe(2);
      expect(store.reviewQueue.find((i) => i.questionId === qOther.id)).toBeDefined();

      // Re-wrong at stage 2 -> resets back to stage 0 due now
      const reWrongTime = new Date('2026-12-18T10:00:00.000Z');
      vi.setSystemTime(reWrongTime);
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '8',
          outcome: 'auto_wrong',
          mistakeReason: 'dikkat_hatasi',
          answeredAtIso: reWrongTime.toISOString(),
        },
        reWrongTime,
      );
      const resetItem = store.reviewQueue.find((i) => i.questionId === q1.id)!;
      expect(resetItem.stage).toBe(0);
      expect(resetItem.dueAtIso).toBe(reWrongTime.toISOString());

      // Walk cleanly through stage 0 -> 1 -> 2 -> 3 -> graduated after due dates
      const stepDates = [
        reWrongTime, // stage 0 -> 1 (+1d)
        new Date(reWrongTime.getTime() + 1 * 86400000 + 3600000), // after due1 -> 2 (+3d)
      ];
      for (const dt of stepDates) {
        vi.setSystemTime(dt);
        store = recordExamOutcome(
          store,
          q1,
          {
            questionId: q1.id,
            topicId: q1.topicId,
            topicTitle: q1.topicTitle,
            scoringMode: 'auto',
            userAnswer: '7',
            outcome: 'auto_correct',
            assisted: false,
            answeredAtIso: dt.toISOString(),
          },
          dt,
        );
      }
      const dueStage2 = new Date(store.reviewQueue.find((i) => i.questionId === q1.id)!.dueAtIso);
      vi.setSystemTime(dueStage2);
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '7',
          outcome: 'auto_correct',
          assisted: false,
          answeredAtIso: dueStage2.toISOString(),
        },
        dueStage2,
      );
      expect(store.reviewQueue.find((i) => i.questionId === q1.id)?.stage).toBe(3);

      const dueStage3 = new Date(store.reviewQueue.find((i) => i.questionId === q1.id)!.dueAtIso);
      vi.setSystemTime(dueStage3);
      store = recordExamOutcome(
        store,
        q1,
        {
          questionId: q1.id,
          topicId: q1.topicId,
          topicTitle: q1.topicTitle,
          scoringMode: 'auto',
          userAnswer: '7',
          outcome: 'auto_correct',
          assisted: false,
          answeredAtIso: dueStage3.toISOString(),
        },
        dueStage3,
      );
      expect(store.reviewQueue.find((i) => i.questionId === q1.id)).toBeUndefined();
      // Unrelated item still untouched
      expect(store.reviewQueue.find((i) => i.questionId === qOther.id)).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
