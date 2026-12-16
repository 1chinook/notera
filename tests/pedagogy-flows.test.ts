import { describe, expect, it } from 'vitest';
import type { LectureGuideDocument } from '../src/core/lecture/guide-schema.js';
import type { SessionRecord } from '../src/core/storage/types.js';
import {
  evaluateOpenProofSubmission,
  extractProofChallenges,
  loadConceptProofStore,
  saveConceptProofStore,
  upsertConceptNote,
  upsertProofStepAttempt,
  createEmptyConceptProofStore,
} from '../src/ui/utils/concept-proof-study.js';
import {
  EIGENVECTOR_PREDICTION_CHALLENGES,
  evaluateExperimentPrediction,
} from '../src/ui/utils/eigenvector-lab.js';
import {
  buildDailyStudyDeck,
  buildLearnWorkedExampleFlow,
  clearActiveExamRun,
  createEmptyExamStore,
  extractExamQuestions,
  formatMetricRatio,
  getDueReviewItems,
  loadActiveExamRun,
  recordExamOutcome,
  saveActiveExamRun,
  summarizeExamRun,
  updateExamIntervals,
} from '../src/ui/utils/exam-engine.js';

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

function makeSession(id: string, title: string): SessionRecord {
  return {
    schemaVersion: 1,
    id,
    courseId: 'c-lin',
    courseName: 'Lineer Cebir',
    title,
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

const MULTI_TOPIC_GUIDE: LectureGuideDocument = {
  schemaVersion: 1,
  meta: {
    courseName: 'Lineer Cebir',
    lectureTitle: 'Hafta 4 — Özdeğerler ve Köşegenleştirme',
    language: 'tr',
    estimatedReadMinutes: 12,
    prerequisites: ['Determinant'],
  },
  bigPicture: {
    coreIdea: 'Özvektörler doğrusal dönüşüm altında doğrultusunu korur.',
    whyItMatters: 'Matris kuvvetlerini hızlı almada kullanılır.',
    learningObjectives: ['Özdeğer bulmak', 'Köşegenleştirmek'],
  },
  concepts: [
    {
      term: 'Özvektör',
      plainExplanation: 'Sıfırdan farklı olup A ile çarpılınca doğrultu koruyan vektör.',
      formalDefinitionLatex: 'A\\mathbf{v} = \\lambda\\mathbf{v},\\; \\mathbf{v} \\neq \\mathbf{0}',
      sources: [{ type: 'board', ref: 'Tahta #1' }],
    },
  ],
  sections: [
    {
      id: 'sec-1',
      order: 1,
      title: 'Karakteristik Denklem',
      narrativeMarkdown: 'Homojen sistemin sıfırdan farklı çözümü için determinant sıfır olmalıdır.',
      stepByStepDerivations: [
        {
          title: 'Determinant Koşulu',
          steps: [
            { explanation: 'Av = λv eşitliğini tek tarafa alalım.' },
            {
              explanation: 'Homojen sistem gereği determinant sıfır olmalıdır.',
              mathLatex: '\\det(A - \\lambda I) = 0',
            },
          ],
        },
      ],
      professorHighlights: [],
      linkedBoardIds: [],
      linkedSlidePages: [],
      checkpointQuestion: {
        question: 'Sıfır vektörü neden özvektör olamaz?',
        answer: 'Tanım gereği tüm λ değerleri için sıfır çıkacağından dışlanır.',
      },
      sources: [{ type: 'board', ref: 'Tahta #1' }],
    },
    {
      id: 'sec-2',
      order: 2,
      title: 'Köşegenleştirme ve İz',
      narrativeMarkdown: 'Özdeğerlerin toplamı matrisin izini verir.',
      stepByStepDerivations: [],
      professorHighlights: [],
      linkedBoardIds: [],
      linkedSlidePages: [],
      checkpointQuestion: {
        question: 'Özdeğerleri 2 ve 5 olan matrisin izi kaçtır?',
        answer: '7',
      },
      sources: [{ type: 'slide', ref: 'Slayt s. 5' }],
    },
  ],
  formulaSheet: [],
  workedExamples: [
    {
      title: '2x2 Özdeğer Çarpımı',
      problemMarkdown: 'Özdeğerleri 3 ve 1 olan matrisin determinantı kaçtır?',
      steps: ['$\\det(A) = \\lambda_1 \\cdot \\lambda_2$', '$3 \\cdot 1 = 3$'],
      finalAnswer: '3',
      takeaway: 'Determinant özdeğerlerin çarpımıdır.',
      sources: [{ type: 'board', ref: 'Tahta #2' }],
    },
  ],
  selfTestQuestions: [],
  discrepancies: [],
  gapsAndWarnings: [],
};

const SINGLE_TOPIC_EX_ONLY: LectureGuideDocument = {
  ...MULTI_TOPIC_GUIDE,
  sections: [
    {
      id: 'sec-only',
      order: 1,
      title: 'Tek Konu',
      narrativeMarkdown: 'Yalnızca tek konu.',
      stepByStepDerivations: [],
      professorHighlights: [],
      linkedBoardIds: [],
      linkedSlidePages: [],
      sources: [{ type: 'board', ref: 'Tahta #1' }],
    },
  ],
};

describe('Literature-grounded pedagogy & exam protections', () => {
  it('interleaves 2+ topics while preserving IDs/sources and falls back cleanly on single topic', () => {
    const sess = makeSession('s1', 'Hafta 4');
    const store = createEmptyExamStore();
    const deck = buildDailyStudyDeck(sess, MULTI_TOPIC_GUIDE, store, new Date('2026-12-16T12:00:00.000Z'));

    expect(deck.distinctTopicCount).toBeGreaterThanOrEqual(2);
    expect(deck.interleaved).toBe(true);
    expect(deck.hideTopicBeforeReveal).toBe(true);
    expect(deck.items.length).toBe(3);

    // Consecutive items start from distinct topics
    expect(deck.items[0]?.topicId).not.toBe(deck.items[1]?.topicId);

    // IDs and sources preserved identically
    const direct = extractExamQuestions(sess, MULTI_TOPIC_GUIDE);
    for (const item of deck.items) {
      const orig = direct.find((d) => d.id === item.id);
      expect(orig).toBeDefined();
      expect(item.sources).toEqual(orig?.sources);
      expect(item.sectionAnchorId).toBe(orig?.sectionAnchorId);
    }

    // Single topic guide must NOT force interleaving or hide topic needlessly
    const singleDeck = buildDailyStudyDeck(sess, SINGLE_TOPIC_EX_ONLY, store);
    expect(singleDeck.interleaved).toBe(false);
    expect(singleDeck.hideTopicBeforeReveal).toBe(false);
    expect(singleDeck.singleTopicNotice).toContain('iki bağımsız konu');
  });

  it('respects due date boundaries and adjustable intervals', () => {
    const sess = makeSession('s1', 'Hafta 4');
    const items = extractExamQuestions(sess, MULTI_TOPIC_GUIDE);
    const traceQ = items.find((q) => q.scoringMode === 'auto')!;

    let store = updateExamIntervals(createEmptyExamStore(), [2, 5, 10]);
    const t0 = new Date('2026-12-16T12:00:00.000Z');

    // Wrong answer makes it immediately due at t0
    store = recordExamOutcome(
      store,
      traceQ,
      {
        questionId: traceQ.id,
        topicId: traceQ.topicId,
        topicTitle: traceQ.topicTitle,
        scoringMode: 'auto',
        userAnswer: '99',
        outcome: 'auto_wrong',
        mistakeReason: 'islem_hatasi',
        answeredAtIso: t0.toISOString(),
      },
      t0,
    );
    expect(getDueReviewItems(store, t0)).toHaveLength(1);
    expect(getDueReviewItems(store, new Date('2026-12-16T11:59:59.000Z'))).toHaveLength(0);

    // Unassisted correct answer schedules +2 days (custom interval[0])
    store = recordExamOutcome(
      store,
      traceQ,
      {
        questionId: traceQ.id,
        topicId: traceQ.topicId,
        topicTitle: traceQ.topicTitle,
        scoringMode: 'auto',
        userAnswer: '7',
        outcome: 'auto_correct',
        assisted: false,
        answeredAtIso: t0.toISOString(),
      },
      t0,
    );
    const queued = store.reviewQueue.find((q) => q.questionId === traceQ.id)!;
    expect(queued.intervalDays).toBe(2);
    expect(getDueReviewItems(store, new Date('2026-12-18T11:59:59.000Z'))).toHaveLength(0);
    expect(getDueReviewItems(store, new Date('2026-12-18T12:00:00.000Z'))).toHaveLength(1);
  });

  it('prevents assisted attempts from leaking into unassisted metrics and formats 0 denominators as Veri yok', () => {
    expect(formatMetricRatio(0, 0)).toBe('Veri yok');
    expect(formatMetricRatio(1, 2)).toBe('1 / 2');

    const sess = makeSession('s1', 'Hafta 4');
    const items = extractExamQuestions(sess, MULTI_TOPIC_GUIDE);
    const qTrace = items.find((q) => q.id.includes('checkpoint:sec-2'))!;
    const qDet = items.find((q) => q.id.includes('example:0'))!;

    const t0 = new Date('2026-12-16T12:00:00.000Z');
    let store = createEmptyExamStore();

    // Put qTrace into queue first via wrong answer
    store = recordExamOutcome(
      store,
      qTrace,
      {
        questionId: qTrace.id,
        topicId: qTrace.topicId,
        topicTitle: qTrace.topicTitle,
        scoringMode: 'auto',
        userAnswer: '10',
        outcome: 'auto_wrong',
        mistakeReason: 'islem_hatasi',
        answeredAtIso: t0.toISOString(),
      },
      t0,
    );

    // Assisted correct attempt MUST NOT advance queue stage or count as unassisted!
    store = recordExamOutcome(
      store,
      qTrace,
      {
        questionId: qTrace.id,
        topicId: qTrace.topicId,
        topicTitle: qTrace.topicTitle,
        scoringMode: 'auto',
        userAnswer: '7',
        outcome: 'auto_correct',
        assisted: true,
        isRepeatAttempt: true,
        answeredAtIso: t0.toISOString(),
      },
      t0,
    );
    expect(store.reviewQueue.find((q) => q.questionId === qTrace.id)?.stage).toBe(0);

    const summary = summarizeExamRun(
      [qTrace, qDet],
      [
        {
          questionId: qTrace.id,
          topicId: qTrace.topicId,
          topicTitle: qTrace.topicTitle,
          scoringMode: 'auto',
          userAnswer: '7',
          outcome: 'auto_correct',
          assisted: true,
          isRepeatAttempt: true,
          answeredAtIso: t0.toISOString(),
        },
        {
          questionId: qDet.id,
          topicId: qDet.topicId,
          topicTitle: qDet.topicTitle,
          scoringMode: 'auto',
          userAnswer: '3',
          outcome: 'auto_correct',
          assisted: false,
          isRepeatAttempt: false,
          answeredAtIso: t0.toISOString(),
        },
      ],
      store,
      t0,
    );

    // Assisted item MUST stay strictly in assistedCount, never in firstUnassisted or delayedUnassisted
    expect(summary.assistedCount).toBe(1);
    expect(summary.assistedCorrect).toBe(1);
    expect(summary.firstUnassistedTotal).toBe(1);
    expect(summary.firstUnassistedCorrect).toBe(1);
    expect(summary.delayedUnassistedTotal).toBe(0);
    expect(formatMetricRatio(summary.delayedUnassistedCorrect, summary.delayedUnassistedTotal)).toBe(
      'Veri yok',
    );
  });

  it('never fabricates missing independent questions and handles empty guides cleanly', () => {
    const sess = makeSession('s1', 'Hafta 4');
    const singleFlows = buildLearnWorkedExampleFlow(sess, SINGLE_TOPIC_EX_ONLY);
    expect(singleFlows).toHaveLength(1);
    expect(singleFlows[0]?.independentQuestion).toBeNull();

    const multiFlows = buildLearnWorkedExampleFlow(sess, MULTI_TOPIC_GUIDE);
    expect(multiFlows[0]?.independentQuestion).not.toBeNull();
    expect(multiFlows[0]?.independentQuestion?.id).not.toBe(`${sess.id}:example:0`);

    expect(buildLearnWorkedExampleFlow(sess, null)).toEqual([]);
    expect(buildDailyStudyDeck(sess, null, createEmptyExamStore()).items).toEqual([]);
  });

  it('never auto-grades open proofs and persists concept/proof study drafts', () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { window: { localStorage: ReturnType<typeof createMemoryStorage> } }).window = {
      localStorage: mem,
    };

    const sess = makeSession('s1', 'Hafta 4');
    const proofs = extractProofChallenges(sess, MULTI_TOPIC_GUIDE);
    expect(proofs).toHaveLength(1);
    expect(proofs[0]?.criticalSteps.length).toBeGreaterThanOrEqual(1);
    expect(proofs[0]?.criticalSteps[0]?.promptQuestion).toBe(
      'Bu geçiş hangi tanım veya teoreme dayanıyor?',
    );

    const evalRes = evaluateOpenProofSubmission('Homojen sistem teoremi gereği');
    expect(evalRes.autoGraded).toBe(false);
    expect(evalRes.scoringMode).toBe('self_eval');

    let cp = createEmptyConceptProofStore();
    cp = upsertConceptNote(cp, {
      conceptKey: 's1:concept:0',
      sessionId: 's1',
      term: 'Özvektör',
      definitionDraft: 'Yönü değişmeyen sıfır dışı vektör',
      exampleDraft: 'v = (1, 0)',
      counterexampleDraft: 'v = (0, 0) olamaz',
      comparedWithSource: true,
      selfEval: 'understood',
      updatedAtIso: '2026-12-16T12:00:00.000Z',
    });
    cp = upsertProofStepAttempt(cp, {
      challengeId: proofs[0]!.id,
      stepIndex: proofs[0]!.criticalSteps[0]!.stepIndex,
      justificationDraft: 'Determinant sıfır olmalı',
      comparedWithSource: true,
      selfEval: 'understood',
      updatedAtIso: '2026-12-16T12:00:00.000Z',
    });
    saveConceptProofStore(cp);
    const loaded = loadConceptProofStore();
    expect(loaded.conceptNotes['s1:concept:0']?.counterexampleDraft).toContain('(0, 0)');
    expect(Object.keys(loaded.proofAttempts)).toHaveLength(1);
  });

  it('provides distractor-specific error feedback on wrong experiment prediction and supports resume persistence', () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { window: { localStorage: ReturnType<typeof createMemoryStorage> } }).window = {
      localStorage: mem,
    };

    const ch1 = EIGENVECTOR_PREDICTION_CHALLENGES[0]!;
    const wrong = evaluateExperimentPrediction(ch1, 'A');
    expect(wrong.isCorrect).toBe(false);
    expect(wrong.errorReason).toContain('0 · v');
    expect(wrong.sourceSolution).toContain('sıfır vektörü');
    expect(wrong.hasFollowUp).toBe(true);

    const sess = makeSession('s1', 'Hafta 4');
    const deck = buildDailyStudyDeck(sess, MULTI_TOPIC_GUIDE, createEmptyExamStore());
    saveActiveExamRun({
      version: 1,
      sessionId: 's1',
      mode: 'rehearsal',
      deck: deck.items,
      hideTopicBeforeReveal: deck.hideTopicBeforeReveal,
      currentIdx: 1,
      answers: [],
      draftAnswer: '',
      assistedByQuestionId: {},
      rehearsalDrafts: { [deck.items[0]!.id]: '3' },
      startedAtIso: '2026-12-16T12:00:00.000Z',
    });

    const resumed = loadActiveExamRun('s1');
    expect(resumed).not.toBeNull();
    expect(resumed?.mode).toBe('rehearsal');
    expect(resumed?.currentIdx).toBe(1);
    expect(resumed?.rehearsalDrafts[deck.items[0]!.id]).toBe('3');

    clearActiveExamRun('s1');
    expect(loadActiveExamRun('s1')).toBeNull();
  });
});
