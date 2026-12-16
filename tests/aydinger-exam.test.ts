import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LectureGuideDocument } from '../src/core/lecture/guide-schema.js';
import type { SessionRecord } from '../src/core/storage/types.js';
import { CourseStudyCanvas } from '../src/ui/components/CourseStudyCanvas.js';
import { EigenvectorCanvas } from '../src/ui/components/EigenvectorCanvas.js';
import { ExamWorkspace } from '../src/ui/components/ExamWorkspace.js';
import {
  appendStrokeToHistory,
  clearDrawingHistory,
  createDrawingHistory,
  eraseInDrawingHistory,
  loadSessionDrawings,
  saveSessionDrawings,
  undoDrawingHistory,
  type DrawingStroke,
} from '../src/ui/utils/drawing-store.js';
import {
  DEFAULT_LAMBDA,
  evaluateEigenvectorState,
  isEigenvectorSession,
  projectPointToLambda,
} from '../src/ui/utils/eigenvector-lab.js';
import {
  createEmptyExamStore,
  evaluateAutoAnswer,
  extractExamQuestions,
  getDueReviewItems,
  loadExamStore,
  recordExamOutcome,
  saveExamStore,
  summarizeExamRun,
} from '../src/ui/utils/exam-engine.js';

function makeSession(
  id: string,
  courseName: string,
  title: string,
  ready = true,
): SessionRecord {
  return {
    schemaVersion: 1,
    id,
    courseId: 'c1',
    courseName,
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
      boards: { status: ready ? 'completed' : 'idle' },
      slides: { status: 'skipped' },
      transcript: { status: ready ? 'completed' : 'idle' },
      guide: { status: ready ? 'completed' : 'idle' },
    },
    lastExport: null,
  };
}

const EIGEN_GUIDE: LectureGuideDocument = {
  schemaVersion: 1,
  meta: {
    courseName: 'Lineer Cebir',
    lectureTitle: 'Hafta 4 — Özdeğerler ve Özvektörler',
    language: 'tr',
    estimatedReadMinutes: 12,
    prerequisites: ['Determinant'],
  },
  bigPicture: {
    coreIdea: 'Özvektörler dönüşüm altında doğrultusunu korur.',
    whyItMatters: 'Matris kuvvetlerini kolaylaştırır.',
    learningObjectives: ['Özdeğer bulmak'],
  },
  concepts: [
    {
      term: 'Özdeğer ve Özvektör',
      plainExplanation: 'Doğrultu korunur.',
      formalDefinitionLatex: 'A\\mathbf{v} = \\lambda\\mathbf{v}',
      sources: [{ type: 'board', ref: 'Tahta #1' }],
    },
  ],
  sections: [
    {
      id: 'karakteristik',
      order: 1,
      title: 'Karakteristik Denklem ve Determinant',
      timeRange: '00:01 - 05:00',
      narrativeMarkdown: 'Burada $A - \\lambda I$ matrisinin determinantı sıfıra eşitlenir.',
      stepByStepDerivations: [],
      professorHighlights: [],
      linkedBoardIds: [],
      linkedSlidePages: [],
      checkpointQuestion: {
        question: 'Sıfır vektörü özvektör kabul edilir mi ve nedeni nedir?',
        answer: 'Hayır, her skaler için önemsiz çözüm vereceğinden tanım gereği v sıfır olamaz.',
      },
      sources: [
        { type: 'audio', ref: 'Ses 00:01' },
        { type: 'board', ref: 'Tahta #1' },
      ],
    },
  ],
  formulaSheet: [],
  workedExamples: [
    {
      title: 'Determinant Özdeğer Çarpımı',
      problemMarkdown: 'Özdeğerleri 3 ve 1 olan matrisin determinantı kaçtır?',
      steps: ['$\\det(A) = 3 \\cdot 1 = 3$'],
      finalAnswer: '3',
      takeaway: 'Determinant özdeğerlerin çarpımıdır.',
      sources: [{ type: 'board', ref: 'Tahta #2' }],
    },
  ],
  selfTestQuestions: [
    {
      question: 'Özdeğerleri $2$ ve $5$ olan matrisin izi (trace) kaçtır?',
      hint: 'Özdeğerlerin toplamına eşittir.',
      answer: '$2 + 5 = 7$',
      difficulty: 'temel',
    },
    {
      question: 'Karakteristik matris işareti $A + \\lambda I$ mı yoksa $A - \\lambda I$ mı olmalıdır?',
      answer: 'A - \\lambda I şeklindedir.',
      difficulty: 'temel',
    },
  ],
  discrepancies: [
    {
      topic: 'Karakteristik Matris İşareti',
      audioClaim: 'Hoca sözlü olarak "A - lambda I" dedi.',
      boardOrSlideClaim: 'Tahta üzerinde "A + lambda I" yazıyordu.',
      resolutionNote: 'Doğrusu A - \\lambda I işaretidir.',
    },
  ],
  gapsAndWarnings: [],
};

const CALC_GUIDE: LectureGuideDocument = {
  schemaVersion: 1,
  meta: {
    courseName: 'Kalkülüs II',
    lectureTitle: 'Hafta 3 — Çok Katlı İntegraller',
    language: 'tr',
    estimatedReadMinutes: 10,
    prerequisites: ['Tek katlı integral'],
  },
  bigPicture: {
    coreIdea: 'İki katlı integraller hacim hesabında kullanılır.',
    whyItMatters: 'Kütle merkezi ve alan hesaplar.',
    learningObjectives: ['Fubini teoremini uygulamak'],
  },
  concepts: [],
  sections: [
    {
      id: 'fubini',
      order: 1,
      title: 'Fubini Teoremi',
      narrativeMarkdown: 'Sürekli fonksiyonlarda integral sırası değiştirilebilir.',
      stepByStepDerivations: [],
      professorHighlights: [],
      linkedBoardIds: [],
      linkedSlidePages: [],
      sources: [{ type: 'slide', ref: 'Slayt s. 2' }],
    },
  ],
  formulaSheet: [
    {
      name: 'Fubini Teoremi',
      latex: '\\iint_R f(x,y)\\,dA = \\int_a^b \\int_c^d f(x,y)\\,dy\\,dx',
      meaning: 'İki katlı integralin iterasyonlu integrale dönüşümü.',
      whenToUse: 'Dikdörtgen bölgede.',
      sources: [{ type: 'slide', ref: 'Slayt s. 2' }],
    },
  ],
  workedExamples: [],
  selfTestQuestions: [],
  discrepancies: [],
  gapsAndWarnings: [],
};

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

describe('Eigenvector lab math & course gating', () => {
  it('satisfies A(λ)v = λv across negative, zero, and positive λ for oblique and axis presets', () => {
    expect(DEFAULT_LAMBDA).toBe(-2);

    for (const preset of ['oblique', 'axis'] as const) {
      for (const lam of [-2, -0.5, 0, 0.5, 2]) {
        const res = evaluateEigenvectorState(lam, preset);
        expect(Math.abs(res.resultant.x - res.lambdaV.x)).toBeLessThan(1e-12);
        expect(Math.abs(res.resultant.y - res.lambdaV.y)).toBeLessThan(1e-12);
      }
    }

    const neg = evaluateEigenvectorState(-2, 'oblique');
    expect(neg.directionState).toBe('opposite');
    expect(neg.scaleFactor).toBe(2);

    const zero = evaluateEigenvectorState(0, 'oblique');
    expect(zero.directionState).toBe('undefined_zero');
    expect(zero.directionLabel.toLowerCase()).toContain('yön tanımsız');
    expect(zero.resultant).toEqual({ x: 0, y: 0 });

    const pos = evaluateEigenvectorState(1.5, 'axis');
    expect(pos.directionState).toBe('same');
    expect(pos.resultant).toEqual({ x: 1.5, y: 0 });

    expect(projectPointToLambda(4, 2, { x: 2, y: 1 })).toBe(2);
    expect(projectPointToLambda(0.01, 0.01, { x: 2, y: 1 })).toBe(0);
  });

  it('activates eigenvector demo only for eigenvector sessions and never forces it on Calculus II', () => {
    const eigenSess = makeSession('s-lin', 'Lineer Cebir', 'Hafta 4 — Özdeğerler');
    const calcSess = makeSession('s-calc', 'Kalkülüs II', 'Hafta 3 — Çok Katlı İntegraller');
    expect(isEigenvectorSession(eigenSess, EIGEN_GUIDE)).toBe(true);
    expect(isEigenvectorSession(calcSess, CALC_GUIDE)).toBe(false);
    expect(isEigenvectorSession(null, null)).toBe(false);
  });
});

describe('Drawing store undo, erase & session persistence', () => {
  it('supports append, undo, erase+undo restore, clear and session isolation', () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { window: { localStorage: ReturnType<typeof createMemoryStorage> } }).window = {
      localStorage: mem,
    };

    const s1: DrawingStroke = {
      id: 'st-1',
      color: '#153EFF',
      width: 2.5,
      points: [
        { x: 10, y: 10 },
        { x: 40, y: 10 },
      ],
    };
    const s2: DrawingStroke = {
      id: 'st-2',
      color: '#0D0F14',
      width: 2.5,
      points: [
        { x: 200, y: 200 },
        { x: 240, y: 240 },
      ],
    };

    let h = createDrawingHistory();
    h = appendStrokeToHistory(h, s1);
    h = appendStrokeToHistory(h, s2);
    expect(h.strokes).toHaveLength(2);

    // Erase first stroke near (20, 10)
    h = eraseInDrawingHistory(h, { x: 20, y: 10 }, 15);
    expect(h.strokes).toHaveLength(1);
    expect(h.strokes[0]?.id).toBe('st-2');

    // Undo restores erased stroke
    h = undoDrawingHistory(h);
    expect(h.strokes).toHaveLength(2);

    saveSessionDrawings('sess-a', h.strokes);
    expect(loadSessionDrawings('sess-a')).toHaveLength(2);
    expect(loadSessionDrawings('sess-b')).toHaveLength(0);

    h = clearDrawingHistory(h);
    expect(h.strokes).toHaveLength(0);
    h = undoDrawingHistory(h);
    expect(h.strokes).toHaveLength(2);
  });
});

describe('Exam engine: grounding, discrepancy guard, auto vs self-eval, mistake book & spaced repetition', () => {
  it('marks conflicting items as unverifiable and separates auto from self-eval scores', () => {
    const sess = makeSession('s-lin', 'Lineer Cebir', 'Hafta 4 — Özdeğerler');
    const items = extractExamQuestions(sess, EIGEN_GUIDE);

    expect(items.length).toBeGreaterThanOrEqual(4);

    // Item referencing trace=7 should be auto-scorable with primary source
    const autoItem = items.find((q) => q.question.includes('izi (trace)'));
    expect(autoItem?.scoringMode).toBe('auto');
    expect(evaluateAutoAnswer(autoItem!, '7')).toBe('auto_correct');
    expect(evaluateAutoAnswer(autoItem!, '9')).toBe('auto_wrong');

    // Conceptual open-ended checkpoint should be self_eval (not deterministic auto)
    const selfItem = items.find((q) => q.question.includes('Sıfır vektörü'));
    expect(selfItem?.scoringMode).toBe('self_eval');
    expect(evaluateAutoAnswer(selfItem!, 'Hayır')).toBeNull();

    // Discrepancy overlapping question MUST be unverifiable
    const conflictItem = items.find((q) => q.question.includes('Karakteristik matris işareti'));
    expect(conflictItem?.scoringMode).toBe('unverifiable');
    expect(conflictItem?.cautionReason).toContain('Karakteristik Matris İşareti');

    // Unsourced guide item MUST also be unverifiable
    const unsourcedGuide: LectureGuideDocument = {
      ...EIGEN_GUIDE,
      discrepancies: [],
      sections: [
        {
          id: 'unsourced',
          order: 1,
          title: 'Kaynaksız Bölüm',
          narrativeMarkdown: 'Test.',
          stepByStepDerivations: [],
          professorHighlights: [],
          linkedBoardIds: [],
          linkedSlidePages: [],
          checkpointQuestion: {
            question: 'Kayıtsız soru?',
            answer: '5',
          },
          sources: [],
        },
      ],
      workedExamples: [],
      selfTestQuestions: [],
    };
    const unsourcedItems = extractExamQuestions(sess, unsourcedGuide);
    expect(unsourcedItems[0]?.scoringMode).toBe('unverifiable');
  });

  it('persists mistakes and advances 1 -> 3 -> 7 day spaced repetition queue across reloads', () => {
    const mem = createMemoryStorage();
    (globalThis as unknown as { window: { localStorage: ReturnType<typeof createMemoryStorage> } }).window = {
      localStorage: mem,
    };

    const sess = makeSession('s-lin', 'Lineer Cebir', 'Hafta 4 — Özdeğerler');
    const items = extractExamQuestions(sess, EIGEN_GUIDE);
    const autoItem = items.find((q) => q.scoringMode === 'auto')!;
    const selfItem = items.find((q) => q.scoringMode === 'self_eval')!;

    const t0 = new Date('2026-12-16T12:00:00.000Z');
    let store = createEmptyExamStore();

    // Wrong auto answer with mistake reason
    store = recordExamOutcome(
      store,
      autoItem,
      {
        questionId: autoItem.id,
        topicId: autoItem.topicId,
        topicTitle: autoItem.topicTitle,
        scoringMode: 'auto',
        userAnswer: '12',
        outcome: 'auto_wrong',
        mistakeReason: 'islem_hatasi',
        answeredAtIso: t0.toISOString(),
      },
      t0,
    );

    // Partial self-eval answer
    store = recordExamOutcome(
      store,
      selfItem,
      {
        questionId: selfItem.id,
        topicId: selfItem.topicId,
        topicTitle: selfItem.topicTitle,
        scoringMode: 'self_eval',
        userAnswer: 'Kısmi yanıt',
        outcome: 'self_partial',
        mistakeReason: 'kavram_eksigi',
        answeredAtIso: t0.toISOString(),
      },
      t0,
    );

    saveExamStore(store);
    const reloaded = loadExamStore();
    expect(reloaded.mistakes).toHaveLength(2);
    expect(reloaded.mistakes.find((m) => m.questionId === autoItem.id)?.mistakeReason).toBe(
      'islem_hatasi',
    );
    expect(getDueReviewItems(reloaded, t0)).toHaveLength(2);

    const summary = summarizeExamRun(
      [autoItem, selfItem],
      [
        {
          questionId: autoItem.id,
          topicId: autoItem.topicId,
          topicTitle: autoItem.topicTitle,
          scoringMode: 'auto',
          userAnswer: '12',
          outcome: 'auto_wrong',
          mistakeReason: 'islem_hatasi',
          answeredAtIso: t0.toISOString(),
        },
        {
          questionId: selfItem.id,
          topicId: selfItem.topicId,
          topicTitle: selfItem.topicTitle,
          scoringMode: 'self_eval',
          userAnswer: 'Kısmi',
          outcome: 'self_partial',
          mistakeReason: 'kavram_eksigi',
          answeredAtIso: t0.toISOString(),
        },
      ],
      reloaded,
      t0,
    );
    expect(summary.autoWrong).toBe(1);
    expect(summary.selfPartial).toBe(1);
    expect(summary.errorsByTopic).toHaveLength(1);
    expect(summary.dueToday).toHaveLength(2);
    expect('predictedExamScore' in summary).toBe(false);

    // Advance review 1 -> 3 -> 7 days on correct answers
    let advanced = recordExamOutcome(
      reloaded,
      autoItem,
      {
        questionId: autoItem.id,
        topicId: autoItem.topicId,
        topicTitle: autoItem.topicTitle,
        scoringMode: 'auto',
        userAnswer: '7',
        outcome: 'auto_correct',
        answeredAtIso: t0.toISOString(),
      },
      t0,
    );
    const q1 = advanced.reviewQueue.find((q) => q.questionId === autoItem.id)!;
    expect(q1.stage).toBe(1);
    expect(q1.intervalDays).toBe(1);

    const t1 = new Date(q1.dueAtIso);
    advanced = recordExamOutcome(
      advanced,
      autoItem,
      {
        questionId: autoItem.id,
        topicId: autoItem.topicId,
        topicTitle: autoItem.topicTitle,
        scoringMode: 'auto',
        userAnswer: '7',
        outcome: 'auto_correct',
        answeredAtIso: t1.toISOString(),
      },
      t1,
    );
    const q2 = advanced.reviewQueue.find((q) => q.questionId === autoItem.id)!;
    expect(q2.stage).toBe(2);
    expect(q2.intervalDays).toBe(3);

    const t2 = new Date(q2.dueAtIso);
    advanced = recordExamOutcome(
      advanced,
      autoItem,
      {
        questionId: autoItem.id,
        topicId: autoItem.topicId,
        topicTitle: autoItem.topicTitle,
        scoringMode: 'auto',
        userAnswer: '7',
        outcome: 'auto_correct',
        answeredAtIso: t2.toISOString(),
      },
      t2,
    );
    const q3 = advanced.reviewQueue.find((q) => q.questionId === autoItem.id)!;
    expect(q3.stage).toBe(3);
    expect(q3.intervalDays).toBe(7);
  });
});

describe('SSR sanity for Aydınger 2.0 interactive & exam components', () => {
  it('renders EigenvectorCanvas, CourseStudyCanvas, and honest empty ExamWorkspace', () => {
    const eigenHtml = renderToStaticMarkup(
      React.createElement(EigenvectorCanvas, {
        lambda: 0,
        preset: 'oblique',
        onChangeLambda: () => {},
        onChangePreset: () => {},
      }),
    );
    expect(eigenHtml).toContain('yön tanımsız');
    expect(eigenHtml).toContain('Sıfırla');

    const calcSession = makeSession('s-calc', 'Kalkülüs II', 'Hafta 3');
    const calcHtml = renderToStaticMarkup(
      React.createElement(CourseStudyCanvas, {
        session: calcSession,
        guide: CALC_GUIDE,
        onOpenSources: () => {},
        onEnableDraw: () => {},
      }),
    );
    expect(calcHtml).toContain('Fubini Teoremi');
    expect(calcHtml).not.toContain('Özvektör');

    const emptySession = makeSession('s-empty', 'Lineer Cebir', 'Hafta 5', false);
    const emptyExamHtml = renderToStaticMarkup(
      React.createElement(ExamWorkspace, {
        session: emptySession,
        guide: null,
        examStore: createEmptyExamStore(),
        onUpdateExamStore: () => {},
        onJumpToSource: () => {},
        onJumpToAnchor: () => {},
        onSeekAudio: () => {},
        onOpenSources: () => {},
      }),
    );
    expect(emptyExamHtml).toContain('doğrulanabilir sınav içeriği bulunmuyor');
    expect(emptyExamHtml).toContain('Kaynak Yüklemeye Git');
  });
});
