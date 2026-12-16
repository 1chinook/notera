import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  Check,
  Clock,
  FileUp,
  HelpCircle,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  parseAudioTimestampSec,
  type LectureGuideDocument,
  type SourceTag,
} from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';
import { MathText } from '../math/index.js';
import {
  buildDailyStudyDeck,
  clearActiveExamRun,
  extractExamQuestions,
  formatMetricRatio,
  getDueReviewItems,
  getEffectiveIntervals,
  loadActiveExamRun,
  MISTAKE_REASONS,
  recordExamOutcome,
  removeMistakeEntry,
  resolveAutoOrSelfEvalSubmission,
  saveActiveExamRun,
  saveExamStore,
  summarizeExamRun,
  updateExamIntervals,
  type ActiveExamRunState,
  type ExamAnswerOutcome,
  type ExamAnswerRecord,
  type ExamQuestionItem,
  type ExamStoreState,
  type MistakeReasonId,
} from '../utils/exam-engine.js';
import { LearnStudio } from './LearnStudio.js';

export type ExamSubView = 'learn' | 'daily' | 'rehearsal' | 'mistakes' | 'queue';
type ActiveRunStage = 'setup' | 'active' | 'summary';

interface ExamWorkspaceProps {
  session: SessionRecord | null;
  guide: LectureGuideDocument | null;
  examStore: ExamStoreState;
  onUpdateExamStore: (next: ExamStoreState) => void;
  onJumpToSource: (source: SourceTag, contextTitle?: string) => void;
  onJumpToAnchor: (anchorId: string) => void;
  onSeekAudio: (seconds: number) => void;
  onOpenSources: () => void;
}

const DIFFICULTY_LABELS: Record<ExamQuestionItem['difficulty'], string> = {
  temel: 'Temel',
  orta: 'Orta',
  ileri: 'İleri',
};

const SCORING_MODE_LABELS: Record<ExamQuestionItem['scoringMode'], string> = {
  auto: 'Otomatik kontrol',
  self_eval: 'Öz değerlendirme',
  unverifiable: 'Doğrulanamıyor (puan dışı)',
};

function getMistakeLabel(id?: MistakeReasonId): string {
  return MISTAKE_REASONS.find((r) => r.id === id)?.label ?? 'Kavram eksiği';
}

export const ExamWorkspace: React.FC<ExamWorkspaceProps> = ({
  session,
  guide,
  examStore,
  onUpdateExamStore,
  onJumpToSource,
  onJumpToAnchor,
  onSeekAudio,
  onOpenSources,
}) => {
  const [subView, setSubView] = useState<ExamSubView>('daily');
  const [stage, setStage] = useState<ActiveRunStage>('setup');
  const [runMode, setRunMode] = useState<'daily' | 'rehearsal'>('daily');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('ALL');

  const [activeDeck, setActiveDeck] = useState<ExamQuestionItem[]>([]);
  const [hideTopicBeforeReveal, setHideTopicBeforeReveal] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [draftAnswer, setDraftAnswer] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [assistedByQ, setAssistedByQ] = useState<Record<string, boolean>>({});
  const [rehearsalDrafts, setRehearsalDrafts] = useState<Record<string, string>>({});
  const [pendingOutcome, setPendingOutcome] = useState<ExamAnswerOutcome | null>(null);
  const [fallbackSelfEval, setFallbackSelfEval] = useState(false);
  const [selectedReason, setSelectedReason] = useState<MistakeReasonId | null>(null);
  const [answers, setAnswers] = useState<ExamAnswerRecord[]>([]);
  const [resumableRun, setResumableRun] = useState<ActiveExamRunState | null>(null);

  // Interval settings inputs
  const effectiveIntervals = getEffectiveIntervals(examStore);
  const [intervalDraft, setIntervalDraft] =
    useState<[number, number, number]>(effectiveIntervals);

  useEffect(() => {
    setIntervalDraft(getEffectiveIntervals(examStore));
  }, [examStore]);

  useEffect(() => {
    if (!session) {
      setResumableRun(null);
      return;
    }
    setResumableRun(loadActiveExamRun(session.id));
    setStage('setup');
    setAnswers([]);
  }, [session?.id]);

  const allQuestions = useMemo(
    () => (session ? extractExamQuestions(session, guide) : []),
    [session, guide],
  );

  const dailyDeck = useMemo(
    () => buildDailyStudyDeck(session, guide, examStore, new Date()),
    [session, guide, examStore],
  );

  const topics = useMemo(() => {
    const map = new Map<string, string>();
    for (const q of allQuestions) {
      if (!map.has(q.topicId)) {
        map.set(q.topicId, q.topicTitle);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [allQuestions]);

  const filteredQuestions = useMemo(
    () =>
      selectedTopicId === 'ALL'
        ? dailyDeck.items
        : allQuestions.filter((q) => q.topicId === selectedTopicId),
    [allQuestions, dailyDeck.items, selectedTopicId],
  );

  const dueTodayAll = useMemo(
    () => getDueReviewItems(examStore, new Date()),
    [examStore],
  );

  const dueTodaySession = useMemo(
    () => (session ? getDueReviewItems(examStore, new Date(), session.id) : []),
    [examStore, session],
  );

  const currentQuestion = activeDeck[currentIdx] ?? null;

  const commitStore = (next: ExamStoreState) => {
    saveExamStore(next);
    onUpdateExamStore(next);
  };

  const persistProgress = (
    patch: Partial<ActiveExamRunState>,
    overrideSessionId?: string,
  ) => {
    const sid = overrideSessionId ?? session?.id;
    if (!sid) return;
    const deck = patch.deck ?? activeDeck;
    if (deck.length === 0) return;
    const nextRun: ActiveExamRunState = {
      version: 1,
      sessionId: sid,
      mode: patch.mode ?? runMode,
      deck,
      hideTopicBeforeReveal: patch.hideTopicBeforeReveal ?? hideTopicBeforeReveal,
      currentIdx: patch.currentIdx ?? currentIdx,
      answers: patch.answers ?? answers,
      draftAnswer: patch.draftAnswer ?? draftAnswer,
      assistedByQuestionId: patch.assistedByQuestionId ?? assistedByQ,
      rehearsalDrafts: patch.rehearsalDrafts ?? rehearsalDrafts,
      startedAtIso: patch.startedAtIso ?? new Date().toISOString(),
    };
    saveActiveExamRun(nextRun);
    setResumableRun(nextRun);
  };

  const resetQuestionUi = () => {
    setDraftAnswer('');
    setShowHint(false);
    setRevealed(false);
    setPendingOutcome(null);
    setFallbackSelfEval(false);
    setSelectedReason(null);
  };

  const startDailyRun = (deck: ExamQuestionItem[], hideTopics: boolean) => {
    if (deck.length === 0) return;
    setRunMode('daily');
    setSubView('daily');
    setActiveDeck(deck);
    setHideTopicBeforeReveal(hideTopics);
    setCurrentIdx(0);
    setAnswers([]);
    setAssistedByQ({});
    setRehearsalDrafts({});
    resetQuestionUi();
    setStage('active');
    persistProgress({
      mode: 'daily',
      deck,
      hideTopicBeforeReveal: hideTopics,
      currentIdx: 0,
      answers: [],
      draftAnswer: '',
      assistedByQuestionId: {},
      rehearsalDrafts: {},
    });
  };

  const startRehearsalRun = (deck: ExamQuestionItem[]) => {
    if (deck.length === 0) return;
    setRunMode('rehearsal');
    setSubView('rehearsal');
    setActiveDeck(deck);
    setHideTopicBeforeReveal(deck.length > 1 && topics.length >= 2);
    setCurrentIdx(0);
    setAnswers([]);
    setAssistedByQ({});
    setRehearsalDrafts({});
    resetQuestionUi();
    setStage('active');
    persistProgress({
      mode: 'rehearsal',
      deck,
      hideTopicBeforeReveal: deck.length > 1 && topics.length >= 2,
      currentIdx: 0,
      answers: [],
      draftAnswer: '',
      assistedByQuestionId: {},
      rehearsalDrafts: {},
    });
  };

  const resumeSavedRun = (saved: ActiveExamRunState) => {
    setRunMode(saved.mode);
    setSubView(saved.mode);
    setActiveDeck(saved.deck);
    setHideTopicBeforeReveal(saved.hideTopicBeforeReveal);
    setCurrentIdx(saved.currentIdx);
    setAnswers(saved.answers);
    setDraftAnswer(saved.draftAnswer);
    setAssistedByQ(saved.assistedByQuestionId);
    setRehearsalDrafts(saved.rehearsalDrafts);
    setShowHint(false);
    setRevealed(false);
    setPendingOutcome(null);
    setSelectedReason(null);
    setStage('active');
  };

  const startDueQueueReview = () => {
    const dueDeck: ExamQuestionItem[] = dueTodayAll.map((item) => {
      const matched = allQuestions.find((q) => q.id === item.questionId);
      if (matched) return matched;
      return {
        id: item.questionId,
        sessionId: item.sessionId,
        courseName: item.courseName,
        topicId: item.topicId,
        topicTitle: item.topicTitle,
        question: item.question,
        referenceAnswer: item.referenceAnswer,
        difficulty: 'orta',
        scoringMode: 'self_eval',
        sources: item.sources,
        ...(item.sectionAnchorId ? { sectionAnchorId: item.sectionAnchorId } : {}),
      };
    });
    const distinctTopics = new Set(dueDeck.map((d) => d.topicId)).size;
    startDailyRun(dueDeck, distinctTopics >= 2);
  };

  const isCurrentAssisted = currentQuestion ? Boolean(assistedByQ[currentQuestion.id]) : false;

  const markCurrentAssisted = () => {
    if (!currentQuestion) return;
    const nextMap = { ...assistedByQ, [currentQuestion.id]: true };
    setAssistedByQ(nextMap);
    persistProgress({ assistedByQuestionId: nextMap });
  };

  const handleSubmitDailyAnswer = () => {
    if (!currentQuestion) return;
    setRevealed(true);
    const isRepeat = (examStore.seenQuestionIds ?? []).includes(currentQuestion.id);
    const resolution = resolveAutoOrSelfEvalSubmission(currentQuestion, draftAnswer);

    if (resolution.mode === 'unverifiable') {
      setPendingOutcome('unverifiable_reviewed');
      return;
    }

    if (resolution.mode === 'auto') {
      setFallbackSelfEval(false);
      setPendingOutcome(resolution.outcome);
      if (resolution.outcome === 'auto_correct') {
        const rec: ExamAnswerRecord = {
          questionId: currentQuestion.id,
          topicId: currentQuestion.topicId,
          topicTitle: currentQuestion.topicTitle,
          scoringMode: currentQuestion.scoringMode,
          userAnswer: draftAnswer.trim(),
          outcome: 'auto_correct',
          assisted: isCurrentAssisted,
          isRepeatAttempt: isRepeat,
          runMode: 'daily',
          answeredAtIso: new Date().toISOString(),
        };
        commitStore(recordExamOutcome(examStore, currentQuestion, rec));
      }
      return;
    }

    // Either originally self_eval or auto fallback for unresolvable expressions -> route to self_eval
    setFallbackSelfEval(resolution.fallbackFromAuto);
  };

  const handleSkipRevealDaily = () => {
    if (!currentQuestion) return;
    const nextMap = { ...assistedByQ, [currentQuestion.id]: true };
    setAssistedByQ(nextMap);
    setRevealed(true);
    if (currentQuestion.scoringMode === 'unverifiable') {
      setPendingOutcome('unverifiable_reviewed');
    } else if (currentQuestion.scoringMode === 'auto') {
      setPendingOutcome('auto_wrong');
    } else {
      setPendingOutcome('skipped');
    }
    persistProgress({ assistedByQuestionId: nextMap });
  };

  const handleSelectSelfEval = (outcome: 'self_correct' | 'self_partial' | 'self_wrong') => {
    if (!currentQuestion) return;
    setPendingOutcome(outcome);
    const isRepeat = (examStore.seenQuestionIds ?? []).includes(currentQuestion.id);
    if (outcome === 'self_correct') {
      const rec: ExamAnswerRecord = {
        questionId: currentQuestion.id,
        topicId: currentQuestion.topicId,
        topicTitle: currentQuestion.topicTitle,
        scoringMode: fallbackSelfEval ? 'self_eval' : currentQuestion.scoringMode,
        userAnswer: draftAnswer.trim(),
        outcome: 'self_correct',
        assisted: isCurrentAssisted,
        isRepeatAttempt: isRepeat,
        runMode: 'daily',
        answeredAtIso: new Date().toISOString(),
      };
      commitStore(recordExamOutcome(examStore, currentQuestion, rec));
    }
  };

  const handleChooseMistakeReason = (reason: MistakeReasonId) => {
    if (!currentQuestion || !pendingOutcome) return;
    setSelectedReason(reason);
    const isRepeat = (examStore.seenQuestionIds ?? []).includes(currentQuestion.id);
    const rec: ExamAnswerRecord = {
      questionId: currentQuestion.id,
      topicId: currentQuestion.topicId,
      topicTitle: currentQuestion.topicTitle,
      scoringMode: fallbackSelfEval ? 'self_eval' : currentQuestion.scoringMode,
      userAnswer: draftAnswer.trim() || '(Boş bırakıldı)',
      outcome: pendingOutcome,
      mistakeReason: reason,
      assisted: isCurrentAssisted,
      isRepeatAttempt: isRepeat,
      runMode: 'daily',
      answeredAtIso: new Date().toISOString(),
    };
    commitStore(recordExamOutcome(examStore, currentQuestion, rec));
  };

  const needsMistakeReason =
    pendingOutcome === 'auto_wrong' ||
    pendingOutcome === 'self_wrong' ||
    pendingOutcome === 'self_partial';

  const canAdvanceDaily =
    revealed &&
    pendingOutcome !== null &&
    (!needsMistakeReason || selectedReason !== null);

  const handleAdvanceDaily = () => {
    if (!currentQuestion || !pendingOutcome) return;
    const isRepeat = (examStore.seenQuestionIds ?? []).includes(currentQuestion.id);
    const rec: ExamAnswerRecord = {
      questionId: currentQuestion.id,
      topicId: currentQuestion.topicId,
      topicTitle: currentQuestion.topicTitle,
      scoringMode: fallbackSelfEval ? 'self_eval' : currentQuestion.scoringMode,
      userAnswer: draftAnswer.trim() || '(Boş bırakıldı)',
      outcome: pendingOutcome,
      ...(selectedReason ? { mistakeReason: selectedReason } : {}),
      assisted: isCurrentAssisted,
      isRepeatAttempt: isRepeat,
      runMode: 'daily',
      answeredAtIso: new Date().toISOString(),
    };

    const nextAnswers = [...answers, rec];
    setAnswers(nextAnswers);

    if (currentIdx + 1 < activeDeck.length) {
      const nextIdx = currentIdx + 1;
      setCurrentIdx(nextIdx);
      resetQuestionUi();
      persistProgress({ currentIdx: nextIdx, answers: nextAnswers, draftAnswer: '' });
    } else {
      if (session) clearActiveExamRun(session.id);
      setResumableRun(null);
      setStage('summary');
    }
  };

  const handleFinishRehearsal = () => {
    let workingStore = examStore;
    const now = new Date();
    const seenSet = new Set(workingStore.seenQuestionIds ?? []);

    const finalRecords: ExamAnswerRecord[] = activeDeck.map((q) => {
      const rawAns = (rehearsalDrafts[q.id] ?? '').trim();
      const isRepeat = seenSet.has(q.id);
      seenSet.add(q.id);

      let outcome: ExamAnswerOutcome;
      let recordScoringMode = q.scoringMode;
      if (q.scoringMode === 'unverifiable') {
        outcome = 'unverifiable_reviewed';
      } else if (q.scoringMode === 'auto') {
        if (!rawAns) {
          outcome = 'auto_wrong';
        } else {
          const res = resolveAutoOrSelfEvalSubmission(q, rawAns);
          if (res.mode === 'auto') {
            outcome = res.outcome;
          } else {
            outcome = 'skipped';
            recordScoringMode = 'self_eval';
          }
        }
      } else {
        outcome = 'skipped';
      }

      const rec: ExamAnswerRecord = {
        questionId: q.id,
        topicId: q.topicId,
        topicTitle: q.topicTitle,
        scoringMode: recordScoringMode,
        userAnswer: rawAns || '(Boş bırakıldı)',
        outcome,
        assisted: false,
        isRepeatAttempt: isRepeat,
        runMode: 'rehearsal',
        answeredAtIso: now.toISOString(),
      };

      if (outcome === 'auto_correct' || outcome === 'auto_wrong') {
        workingStore = recordExamOutcome(workingStore, q, rec, now);
      } else {
        workingStore = {
          ...workingStore,
          seenQuestionIds: Array.from(seenSet),
        };
      }
      return rec;
    });

    commitStore(workingStore);
    setAnswers(finalRecords);
    if (session) clearActiveExamRun(session.id);
    setResumableRun(null);
    setStage('summary');
  };

  const updatePostRehearsalRecord = (
    questionId: string,
    nextOutcome: ExamAnswerOutcome,
    mistakeReason?: MistakeReasonId,
  ) => {
    const targetQ = activeDeck.find((q) => q.id === questionId);
    if (!targetQ) return;
    const updated = answers.map((a) =>
      a.questionId === questionId
        ? {
            ...a,
            outcome: nextOutcome,
            ...(mistakeReason ? { mistakeReason } : {}),
          }
        : a,
    );
    setAnswers(updated);
    const matched = updated.find((a) => a.questionId === questionId);
    if (matched) {
      commitStore(recordExamOutcome(examStore, targetQ, matched));
    }
  };

  const renderSourceLinks = (
    sources: readonly SourceTag[],
    contextTitle: string,
    sectionAnchorId?: string,
  ) => {
    if (sources.length === 0 && !sectionAnchorId) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
        <span className="text-[#525B6B]">Kaynak:</span>
        {sources.map((src, idx) => {
          const tsSec = src.type === 'audio' ? parseAudioTimestampSec(src.ref) : undefined;
          return (
            <button
              key={`${src.type}-${src.ref}-${idx}`}
              type="button"
              onClick={() => {
                if (tsSec !== undefined) onSeekAudio(tsSec);
                onJumpToSource(src, contextTitle);
              }}
              className="inline-flex items-center gap-1 border-b border-[#153EFF] text-[#153EFF] font-medium hover:text-[#0F31D9] transition-colors"
            >
              {src.type === 'audio' && <Volume2 className="h-3 w-3" aria-hidden="true" />}
              <span>{src.ref}</span>
            </button>
          );
        })}
        {sectionAnchorId && (
          <button
            type="button"
            onClick={() => onJumpToAnchor(sectionAnchorId)}
            className="border-b border-[#525B6B] text-[#0D0F14] hover:border-[#153EFF] hover:text-[#153EFF] transition-colors"
          >
            Rehber bölümüne git
          </button>
        )}
      </div>
    );
  };

  const summary = useMemo(
    () => summarizeExamRun(activeDeck, answers, examStore, new Date()),
    [activeDeck, answers, examStore],
  );

  const countByMode = useMemo(() => {
    let auto = 0;
    let selfEval = 0;
    let unverifiable = 0;
    for (const q of filteredQuestions) {
      if (q.scoringMode === 'auto') auto += 1;
      else if (q.scoringMode === 'self_eval') selfEval += 1;
      else unverifiable += 1;
    }
    return { auto, selfEval, unverifiable };
  }, [filteredQuestions]);

  const showRunInterface = subView === 'daily' || subView === 'rehearsal';

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-8 pr-6 lg:pr-20 space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8E2F8] pb-3 bg-white/90 px-4 py-2.5">
        <div
          role="tablist"
          aria-label="Sınav çalışma görünümleri"
          className="flex flex-wrap items-center gap-4 text-xs font-semibold"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'learn'}
            onClick={() => setSubView('learn')}
            className={`pb-1 border-b-2 transition-colors ${
              subView === 'learn'
                ? 'border-[#153EFF] text-[#153EFF]'
                : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
            }`}
          >
            Öğren
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'daily'}
            onClick={() => {
              setSubView('daily');
              if (runMode !== 'daily') setStage('setup');
            }}
            className={`pb-1 border-b-2 transition-colors ${
              subView === 'daily'
                ? 'border-[#153EFF] text-[#153EFF]'
                : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
            }`}
          >
            Günlük Çalışma
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'rehearsal'}
            onClick={() => {
              setSubView('rehearsal');
              if (runMode !== 'rehearsal') setStage('setup');
            }}
            className={`pb-1 border-b-2 transition-colors ${
              subView === 'rehearsal'
                ? 'border-[#153EFF] text-[#153EFF]'
                : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
            }`}
          >
            Sınav Provası
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'mistakes'}
            onClick={() => setSubView('mistakes')}
            className={`pb-1 border-b-2 tabular-nums transition-colors ${
              subView === 'mistakes'
                ? 'border-[#153EFF] text-[#153EFF]'
                : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
            }`}
          >
            Yanlış Defteri ({examStore.mistakes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'queue'}
            onClick={() => setSubView('queue')}
            className={`pb-1 border-b-2 tabular-nums transition-colors ${
              subView === 'queue'
                ? 'border-[#153EFF] text-[#153EFF]'
                : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
            }`}
          >
            Tekrar Kuyruğu ({dueTodayAll.length} bugün)
          </button>
        </div>

        {session && (
          <span className="text-[11px] text-[#525B6B] truncate max-w-[200px]">
            {session.courseName}
          </span>
        )}
      </div>

      {/* SUBVIEW: LEARN STUDIO */}
      {subView === 'learn' && (
        <LearnStudio
          session={session}
          guide={guide}
          examStore={examStore}
          onUpdateExamStore={onUpdateExamStore}
          onJumpToSource={onJumpToSource}
          onJumpToAnchor={onJumpToAnchor}
          onSeekAudio={onSeekAudio}
          onOpenSources={onOpenSources}
        />
      )}

      {/* SUBVIEW: MISTAKE NOTEBOOK */}
      {subView === 'mistakes' && (
        <div className="max-w-2xl space-y-4 bg-white border border-[#D8E2F8] p-6">
          <div className="flex items-baseline justify-between gap-2 border-b border-[#D8E2F8] pb-3">
            <div>
              <h2 className="text-lg font-bold text-[#0D0F14] flex items-center gap-2">
                <BookMarked className="h-4 w-4 text-[#153EFF]" aria-hidden="true" />
                <span>Yanlış Defteri</span>
              </h2>
              <p className="text-xs text-[#525B6B] mt-1">
                Hatalı veya eksik yanıtladığınız sorular neden etiketi ve kaynak bağlantısıyla burada saklanır.
              </p>
            </div>
          </div>

          {examStore.mistakes.length === 0 ? (
            <p className="text-sm text-[#525B6B] py-4">
              Yanlış defteriniz şu an boş. Çalışmalarda yanlış veya kısmi değerlendirilen sorular otomatik buraya kaydedilir.
            </p>
          ) : (
            <div className="divide-y divide-[#D8E2F8]">
              {examStore.mistakes.map((m) => (
                <div key={m.id} className="py-4 space-y-2 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-semibold text-[#153EFF]">
                        {m.courseName} · {m.topicTitle}
                      </p>
                      <p className="font-semibold text-[#0D0F14]">
                        <MathText text={m.question} />
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => commitStore(removeMistakeEntry(examStore, m.id))}
                      aria-label="Yanlış kaydını sil"
                      title="Kaydı kaldır"
                      className="p-1 text-[#525B6B] hover:text-[#0D0F14]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="text-xs text-[#525B6B]">
                    <strong className="text-[#0D0F14]">Neden:</strong> {getMistakeLabel(m.mistakeReason)} ·{' '}
                    <strong className="text-[#0D0F14]">Yanıtınız:</strong> {m.userAnswer}
                  </p>
                  <p className="text-xs text-[#0D0F14] bg-[#F7FAFF] border-l-2 border-[#153EFF] px-3 py-2">
                    <strong>Doğrulanmış Çözüm:</strong> <MathText text={m.referenceAnswer} />
                  </p>
                  {renderSourceLinks(m.sources, m.topicTitle, m.sectionAnchorId)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW: SPACED REPETITION QUEUE + ADJUSTABLE INTERVALS */}
      {subView === 'queue' && (
        <div className="max-w-2xl space-y-4 bg-white border border-[#D8E2F8] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8E2F8] pb-3">
            <div>
              <h2 className="text-lg font-bold text-[#0D0F14] flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#153EFF]" aria-hidden="true" />
                <span>
                  Aralıklı Tekrar Kuyruğu ({effectiveIntervals.join(' / ')} gün)
                </span>
              </h2>
              <p className="text-xs text-[#525B6B] mt-1">
                Bugün vadesi gelenler ({dueTodayAll.length}) · Toplam kuyruk ({examStore.reviewQueue.length})
              </p>
            </div>
            {dueTodayAll.length > 0 && (
              <button
                type="button"
                onClick={startDueQueueReview}
                className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-3.5 py-2 text-xs font-semibold transition-colors"
              >
                <span>Bugünkünü Tekrar Çöz</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Adjustable 1/3/7 intervals (honest baseline, no universal optimum claim) */}
          <div className="border-l-2 border-[#D8E2F8] bg-[#F7FAFF] p-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#0D0F14]">Tekrar Aralıkları (gün):</span>
              {([0, 1, 2] as const).map((i) => (
                <input
                  key={i}
                  type="number"
                  min={1}
                  max={180}
                  aria-label={`Adım ${i + 1} gün sayısı`}
                  value={intervalDraft[i]}
                  onChange={(e) => {
                    const next: [number, number, number] = [...intervalDraft] as [
                      number,
                      number,
                      number,
                    ];
                    next[i] = Number(e.target.value) || 1;
                    setIntervalDraft(next);
                  }}
                  className="w-14 border border-[#D8E2F8] bg-white px-2 py-1 text-xs tabular-nums text-[#0D0F14]"
                />
              ))}
              <button
                type="button"
                onClick={() => commitStore(updateExamIntervals(examStore, intervalDraft))}
                className="border border-[#153EFF] bg-white hover:bg-[#153EFF] hover:text-white text-[#153EFF] px-2.5 py-1 font-semibold transition-colors"
              >
                Aralıkları Kaydet
              </button>
            </div>
            <p className="text-[11px] text-[#525B6B]">
              1 / 3 / 7 gün varsayılan ve ayarlanabilir başlangıç düzenidir; tek bir evrensel optimum aralık iddiası taşımaz.
            </p>
          </div>

          {examStore.reviewQueue.length === 0 ? (
            <p className="text-sm text-[#525B6B] py-4">
              Tekrar kuyruğunda bekleyen madde yok.
            </p>
          ) : (
            <div className="divide-y divide-[#D8E2F8]">
              {examStore.reviewQueue.map((item) => {
                const isDue = new Date(item.dueAtIso).getTime() <= Date.now();
                return (
                  <div key={item.id} className="py-3.5 space-y-1.5 text-sm">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#153EFF]">
                        {item.courseName} · {item.topicTitle}
                      </span>
                      <span className="font-mono-tech tabular-nums text-[#0D0F14]">
                        {isDue ? 'Bugün vadesi geldi' : `${item.intervalDays} gün aralığı`} · Adım {item.stage}/3
                      </span>
                    </div>
                    <p className="font-medium text-[#0D0F14]">
                      <MathText text={item.question} />
                    </p>
                    {renderSourceLinks(item.sources, item.topicTitle, item.sectionAnchorId)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW: DAILY INTERLEAVED STUDY OR BLIND EXAM REHEARSAL */}
      {showRunInterface && (
        <div className="max-w-2xl space-y-5">
          {!session || !guide ? (
            <div className="bg-white border border-[#D8E2F8] p-6 space-y-4">
              <p className="text-xs font-semibold text-[#153EFF]">Sınava Hazırlık · Boş Durum</p>
              <h2 className="text-xl font-bold text-[#0D0F14]">
                Bu oturumda henüz doğrulanabilir sınav içeriği bulunmuyor.
              </h2>
              <p className="text-sm text-[#525B6B] leading-relaxed">
                Sınav akışı yalnızca ses kaydı, tahta veya slayt kaynaklarından oluşturulmuş rehberlerle çalışır; kaynaksız veya uydurma soru üretmez.
              </p>
              <button
                type="button"
                onClick={onOpenSources}
                className="inline-flex items-center gap-2 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-4 py-2 text-xs font-semibold transition-colors"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kaynak Yüklemeye Git</span>
              </button>
            </div>
          ) : allQuestions.length === 0 ? (
            <div className="bg-white border border-[#D8E2F8] p-6 space-y-3">
              <p className="text-xs font-semibold text-[#153EFF]">Soru Bulunamadı</p>
              <h2 className="text-lg font-bold text-[#0D0F14]">
                Bu ders anlatımında kendini sına, ara kontrol veya çözümlü örnek maddesi yok.
              </h2>
              <p className="text-sm text-[#525B6B]">
                Ders işlendikten sonra bu alan otomatik olarak konuya özel soruları çıkaracaktır.
              </p>
            </div>
          ) : stage === 'setup' ? (
            <div className="bg-white border border-[#D8E2F8] p-6 space-y-5">
              {/* Resume banner if interrupted run exists */}
              {resumableRun && (
                <div className="border-l-2 border-[#153EFF] bg-[#F2F7FF] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-[#0D0F14] tabular-nums">
                      Kaldığın Yerden Devam ({resumableRun.mode === 'rehearsal' ? 'Sınav Provası' : 'Günlük Çalışma'} · Soru {resumableRun.currentIdx + 1} / {resumableRun.deck.length})
                    </p>
                    <p className="text-[#525B6B]">
                      Yarım kalan oturum tarayıcıda korundu.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => resumeSavedRun(resumableRun)}
                      className="inline-flex items-center gap-1 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Kaldığın Yerden Devam Et</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearActiveExamRun(session.id);
                        setResumableRun(null);
                      }}
                      className="border border-[#D8E2F8] bg-white px-2.5 py-1.5 text-xs text-[#525B6B] hover:text-[#0D0F14]"
                    >
                      Temizle
                    </button>
                  </div>
                </div>
              )}

              {/* Due-today callout */}
              {dueTodayAll.length > 0 && (
                <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold text-[#0D0F14] tabular-nums">
                      Bugün Tekrar Edilecekler ({dueTodayAll.length} madde
                      {dueTodaySession.length > 0 ? `, bu dersten ${dueTodaySession.length}` : ''})
                    </p>
                    <p className="text-[#525B6B]">
                      Günlük çalışmada zamanı gelen tekrarlar en önce getirilir.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={startDueQueueReview}
                    className="border border-[#153EFF] bg-white hover:bg-[#153EFF] hover:text-white text-[#153EFF] px-3 py-1.5 text-xs font-semibold transition-colors"
                  >
                    Tekrarı Çalış
                  </button>
                </div>
              )}

              {subView === 'daily' ? (
                <>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#153EFF] tabular-nums">
                      Günlük Çalışma · {dailyDeck.interleaved ? 'Karma (2+ konu dönüşümlü)' : 'Tek Konu'}
                    </p>
                    <h2 className="text-2xl font-bold tracking-tight text-[#0D0F14]">
                      Zamanı gelenleri ve farklı konuları dönüşümlü çalış
                    </h2>
                    {dailyDeck.interleaved ? (
                      <p className="text-xs text-[#525B6B] leading-relaxed">
                        Yöntem seçme becerisi için cevap öncesinde konu/yöntem adı gizlenir; yanıtlayınca kaynak ve konu açılır (Murray vd. 2025).
                      </p>
                    ) : (
                      <p className="text-xs text-[#525B6B] leading-relaxed">
                        {dailyDeck.singleTopicNotice ?? 'Konuyu seçip yanıtlayarak çalışmaya başla.'}
                      </p>
                    )}
                  </div>

                  {/* Topic filter */}
                  <div className="space-y-2">
                    <span className="block text-xs font-semibold text-[#0D0F14]">Konu Seçimi</span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedTopicId('ALL')}
                        className={`px-3 py-1.5 border text-xs font-medium transition-colors ${
                          selectedTopicId === 'ALL'
                            ? 'border-[#153EFF] bg-[#153EFF] text-white'
                            : 'border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#153EFF]'
                        }`}
                      >
                        {dailyDeck.interleaved
                          ? `Karma Sıra (${dailyDeck.items.length})`
                          : `Tüm Sorular (${dailyDeck.items.length})`}
                      </button>
                      {topics.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTopicId(t.id)}
                          className={`px-3 py-1.5 border text-xs font-medium transition-colors ${
                            selectedTopicId === t.id
                              ? 'border-[#153EFF] bg-[#153EFF] text-white'
                              : 'border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#153EFF]'
                          }`}
                        >
                          {t.title}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-[#D8E2F8] pt-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs text-[#525B6B] space-x-3 tabular-nums">
                      <span>Otomatik kontrol: <strong className="text-[#0D0F14]">{countByMode.auto}</strong></span>
                      <span>Öz değerlendirme: <strong className="text-[#0D0F14]">{countByMode.selfEval}</strong></span>
                      {countByMode.unverifiable > 0 && (
                        <span>Puan dışı / uyarı: <strong className="text-[#0D0F14]">{countByMode.unverifiable}</strong></span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={filteredQuestions.length === 0}
                      onClick={() =>
                        startDailyRun(
                          filteredQuestions,
                          selectedTopicId === 'ALL' && dailyDeck.hideTopicBeforeReveal,
                        )
                      }
                      className="inline-flex items-center gap-2 bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-40 text-white px-5 py-2.5 text-xs font-semibold transition-colors"
                    >
                      <span>Günlük Çalışmayı Başlat ({filteredQuestions.length} soru)</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </>
              ) : (
                /* EXAM REHEARSAL SETUP */
                <>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#153EFF]">
                      Sınav Provası · Yardımsız Kör Oturum
                    </p>
                    <h2 className="text-2xl font-bold tracking-tight text-[#0D0F14]">
                      İpucu ve çözüm olmadan tüm soruları yanıtla
                    </h2>
                    <p className="text-xs text-[#525B6B] leading-relaxed">
                      Prova boyunca ipuçları ve çözümler gizli tutulur. Bitimde yeni sorudaki ilk yardımsız deneme ile daha önce görülen sorudaki gecikmeli tekrar başarısı birbirinden ayrı raporlanır.
                    </p>
                  </div>

                  <div className="border-t border-[#D8E2F8] pt-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs text-[#525B6B] tabular-nums">
                      <span>Toplam madde: <strong className="text-[#0D0F14]">{allQuestions.length}</strong></span>
                    </div>
                    <button
                      type="button"
                      onClick={() => startRehearsalRun(dailyDeck.items)}
                      className="inline-flex items-center gap-2 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-5 py-2.5 text-xs font-semibold transition-colors"
                    >
                      <span>Sınav Provasını Başlat ({dailyDeck.items.length} soru)</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : stage === 'active' && currentQuestion && runMode === 'rehearsal' ? (
            /* BLIND REHEARSAL QUESTION VIEW (No hints, no solution until finish) */
            <div className="bg-white border border-[#D8E2F8] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2F8] pb-3">
                <span className="font-mono-tech text-xs font-bold text-[#153EFF] tabular-nums">
                  Sınav Provası · {String(currentIdx + 1).padStart(2, '0')} / {String(activeDeck.length).padStart(2, '0')}
                </span>
                <span className="text-[11px] font-semibold text-[#525B6B]">
                  {hideTopicBeforeReveal ? 'Konu ve yöntem prova sonuna kadar gizli' : currentQuestion.topicTitle}
                </span>
              </div>

              {currentQuestion.scoringMode === 'unverifiable' && currentQuestion.cautionReason && (
                <div className="border-l-2 border-[#0D0F14] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#0D0F14]">
                  <strong>Not:</strong> {currentQuestion.cautionReason}
                </div>
              )}

              <div className="text-base font-semibold text-[#0D0F14] leading-relaxed">
                <MathText text={currentQuestion.question} />
              </div>

              <div>
                <label
                  htmlFor="rehearsal-answer-input"
                  className="block text-xs font-semibold text-[#0D0F14] mb-1.5"
                >
                  Yanıtınız (İpucu ve çözüm prova bitimine kadar kapalıdır)
                </label>
                <textarea
                  id="rehearsal-answer-input"
                  rows={3}
                  value={rehearsalDrafts[currentQuestion.id] ?? ''}
                  onChange={(e) => {
                    const nextDrafts = {
                      ...rehearsalDrafts,
                      [currentQuestion.id]: e.target.value,
                    };
                    setRehearsalDrafts(nextDrafts);
                    persistProgress({ rehearsalDrafts: nextDrafts });
                  }}
                  placeholder="Yardımsız yanıtınızı yazın…"
                  className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-sm text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => {
                    const prev = Math.max(0, currentIdx - 1);
                    setCurrentIdx(prev);
                    persistProgress({ currentIdx: prev });
                  }}
                  className="border border-[#D8E2F8] disabled:opacity-40 px-3.5 py-2 text-xs font-medium text-[#0D0F14]"
                >
                  Önceki Soru
                </button>

                {currentIdx + 1 < activeDeck.length ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = currentIdx + 1;
                      setCurrentIdx(next);
                      persistProgress({ currentIdx: next });
                    }}
                    className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-4 py-2 text-xs font-semibold"
                  >
                    <span>Sonraki Soru</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinishRehearsal}
                    className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-5 py-2 text-xs font-semibold"
                  >
                    <span>Provayı Bitir ve Sonuçları Gör</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ) : stage === 'active' && currentQuestion ? (
            /* DAILY INTERLEAVED STUDY ACTIVE QUESTION */
            <div className="bg-white border border-[#D8E2F8] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2F8] pb-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="font-mono-tech font-bold text-[#153EFF] tabular-nums">
                    {String(currentIdx + 1).padStart(2, '0')} / {String(activeDeck.length).padStart(2, '0')}
                  </span>
                  <span className="text-[#D8E2F8]">|</span>
                  <span className="font-semibold text-[#0D0F14]">
                    {hideTopicBeforeReveal && !revealed
                      ? 'Karma Çalışma · Yöntemi kendin belirle'
                      : currentQuestion.topicTitle}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-[#525B6B]">
                  {isCurrentAssisted && (
                    <span className="font-bold text-[#92400E]">Yardımlı</span>
                  )}
                  <span>{DIFFICULTY_LABELS[currentQuestion.difficulty]}</span>
                  <span>·</span>
                  <span className="text-[#153EFF] font-medium">
                    {SCORING_MODE_LABELS[currentQuestion.scoringMode]}
                  </span>
                </div>
              </div>

              {currentQuestion.scoringMode === 'unverifiable' && currentQuestion.cautionReason && (
                <div className="border-l-2 border-[#0D0F14] bg-[#FFFBEB] px-4 py-3 text-xs text-[#0D0F14] flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#92400E]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Bu soruda kesin puan üretilmez</p>
                    <p className="text-[#525B6B] mt-0.5">{currentQuestion.cautionReason}</p>
                  </div>
                </div>
              )}

              <div className="text-base font-semibold text-[#0D0F14] leading-relaxed">
                <MathText text={currentQuestion.question} />
              </div>

              {currentQuestion.hint && !revealed && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      markCurrentAssisted();
                      setShowHint((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[#153EFF] font-medium hover:underline"
                  >
                    <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {showHint
                        ? 'İpucunu Gizle'
                        : 'İpucu Göster (Yardımlı olarak işaretlenir)'}
                    </span>
                  </button>
                  {showHint && (
                    <p className="font-hand text-xl text-[#153EFF] mt-1">
                      <MathText text={currentQuestion.hint} />
                    </p>
                  )}
                </div>
              )}

              {!revealed ? (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="exam-answer-input"
                      className="block text-xs font-semibold text-[#0D0F14] mb-1.5"
                    >
                      Yanıtınız (çözümü görmeden önce kendi çıkarımınızı yazın)
                    </label>
                    <textarea
                      id="exam-answer-input"
                      rows={3}
                      value={draftAnswer}
                      onChange={(e) => {
                        setDraftAnswer(e.target.value);
                        persistProgress({ draftAnswer: e.target.value });
                      }}
                      placeholder="Örn: 7 veya kısa açıklamanız…"
                      className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-sm text-[#0D0F14] placeholder:text-[#525B6B]/60 focus:border-[#153EFF] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={!draftAnswer.trim()}
                      onClick={handleSubmitDailyAnswer}
                      className="bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-40 text-white px-4 py-2 text-xs font-semibold transition-colors"
                    >
                      Yanıtı Kontrol Et
                    </button>
                    <button
                      type="button"
                      onClick={handleSkipRevealDaily}
                      className="border border-[#D8E2F8] hover:border-[#153EFF] text-[#0D0F14] px-4 py-2 text-xs font-medium transition-colors"
                    >
                      Çözümü Gör (Yardımlı / Boş Geç)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 border-t border-[#D8E2F8] pt-4">
                  {isCurrentAssisted && (
                    <p className="text-xs font-bold text-[#92400E]">
                      Not: Bu soruda ipucu veya çözüm açıldığı için yanıt &quot;Yardımlı&quot; olarak kaydedilir.
                    </p>
                  )}

                  {draftAnswer.trim() && (
                    <div className="text-xs text-[#525B6B]">
                      <strong className="text-[#0D0F14]">Yanıtınız:</strong> {draftAnswer.trim()}
                    </div>
                  )}

                  <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] p-4 space-y-2">
                    <p className="text-xs font-bold text-[#153EFF]">
                      Doğrulanmış Çözüm · Konu: {currentQuestion.topicTitle}
                    </p>
                    {currentQuestion.solutionSteps && currentQuestion.solutionSteps.length > 0 && (
                      <ol className="list-decimal list-inside space-y-1 text-xs text-[#0D0F14]">
                        {currentQuestion.solutionSteps.map((s, idx) => (
                          <li key={idx}>
                            <MathText text={s} />
                          </li>
                        ))}
                      </ol>
                    )}
                    <p className="text-sm font-semibold text-[#0D0F14]">
                      <MathText text={currentQuestion.referenceAnswer} />
                    </p>
                    {renderSourceLinks(
                      currentQuestion.sources,
                      currentQuestion.topicTitle,
                      currentQuestion.sectionAnchorId,
                    )}
                  </div>

                  {currentQuestion.scoringMode === 'auto' && !fallbackSelfEval && (
                    <div aria-live="polite" className="text-xs font-semibold">
                      {pendingOutcome === 'auto_correct' ? (
                        <span className="inline-flex items-center gap-1.5 text-[#153EFF]">
                          <Check className="h-4 w-4" aria-hidden="true" />
                          Otomatik Kontrol: Doğru yanıt
                          {isCurrentAssisted ? ' (Yardımlı)' : ''}
                        </span>
                      ) : (
                        <span className="text-[#0D0F14] border-b-2 border-[#0D0F14] pb-0.5">
                          Otomatik Kontrol: Yanlış veya eksik yanıt — yanlış defterine eklemek için nedeni seçin.
                        </span>
                      )}
                    </div>
                  )}

                  {(currentQuestion.scoringMode === 'self_eval' || fallbackSelfEval) && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#0D0F14]">
                        {fallbackSelfEval
                          ? 'Bu ifade otomatik olarak güvenle çözümlenemediği için öz değerlendirmeye yönlendirildi. Çözümle karşılaştırıp seçin:'
                          : 'Serbest yanıt — otomatik puan verilmez. Çözümle karşılaştırıp öz değerlendirme seçin:'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectSelfEval('self_correct')}
                          className={`px-3 py-1.5 border text-xs font-semibold transition-colors ${
                            pendingOutcome === 'self_correct'
                              ? 'border-[#153EFF] bg-[#153EFF] text-white'
                              : 'border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#153EFF]'
                          }`}
                        >
                          Doğru yaptım
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSelfEval('self_partial')}
                          className={`px-3 py-1.5 border text-xs font-semibold transition-colors ${
                            pendingOutcome === 'self_partial'
                              ? 'border-[#153EFF] bg-[#153EFF] text-white'
                              : 'border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#153EFF]'
                          }`}
                        >
                          Kısmen doğru
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSelfEval('self_wrong')}
                          className={`px-3 py-1.5 border text-xs font-semibold transition-colors ${
                            pendingOutcome === 'self_wrong'
                              ? 'border-[#0D0F14] bg-[#0D0F14] text-white'
                              : 'border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#0D0F14]'
                          }`}
                        >
                          Yanlış / Eksik
                        </button>
                      </div>
                    </div>
                  )}

                  {needsMistakeReason && (
                    <div className="space-y-2 border-t border-[#D8E2F8] pt-3">
                      <p className="text-xs font-bold text-[#0D0F14]">
                        Yanlışın nedeni neydi? (Yanlış Defterine ve {effectiveIntervals.join('/')} gün tekrar kuyruğuna eklenir)
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {MISTAKE_REASONS.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => handleChooseMistakeReason(r.id)}
                            className={`px-3 py-1.5 border text-xs font-medium transition-colors ${
                              selectedReason === r.id
                                ? 'border-[#153EFF] bg-[#153EFF] text-white font-semibold'
                                : 'border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#153EFF]'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      disabled={!canAdvanceDaily}
                      onClick={handleAdvanceDaily}
                      className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-40 text-white px-4 py-2 text-xs font-semibold transition-colors"
                    >
                      <span>
                        {currentIdx + 1 < activeDeck.length ? 'Sonraki Soru' : 'Sonuç Özetini Gör'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* RESULT SUMMARY (STRICT 5-BUCKET SEPARATION + NO FAKE DENOMINATOR) */
            <div className="bg-white border border-[#D8E2F8] p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8E2F8] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#153EFF]">
                    Çalışma Özeti · {runMode === 'rehearsal' ? 'Sınav Provası' : 'Günlük Çalışma'}
                  </p>
                  <h2 className="text-xl font-bold text-[#0D0F14]">
                    Konu Bazında Hatalar ve Tekrar Planı
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setStage('setup')}
                  className="inline-flex items-center gap-1.5 border border-[#D8E2F8] hover:border-[#153EFF] px-3 py-1.5 text-xs font-semibold text-[#0D0F14] transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
                  <span>Yeni Çalışma</span>
                </button>
              </div>

              {/* 5 strictly separated buckets; 0 denominators display "Veri yok" */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs tabular-nums">
                <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] px-3.5 py-2.5">
                  <span className="text-[#525B6B] block">İlk Yardımsız Deneme (Yeni Soru)</span>
                  <strong className="text-base text-[#0D0F14]">
                    {formatMetricRatio(summary.firstUnassistedCorrect, summary.firstUnassistedTotal)}
                  </strong>
                </div>

                <div className="border-l-2 border-[#153EFF]/60 bg-[#F7FAFF] px-3.5 py-2.5">
                  <span className="text-[#525B6B] block">Gecikmeli Yardımsız Başarı (Tekrar)</span>
                  <strong className="text-base text-[#0D0F14]">
                    {formatMetricRatio(summary.delayedUnassistedCorrect, summary.delayedUnassistedTotal)}
                  </strong>
                  <span className="block text-[10px] text-[#525B6B] mt-0.5">
                    Aynı soruyu hatırlama yeni soruya aktarım sayılmaz.
                  </span>
                </div>

                <div className="border-l-2 border-[#92400E] bg-[#FFFBEB] px-3.5 py-2.5">
                  <span className="text-[#525B6B] block">Yardımlı Çalışma (Ayrı)</span>
                  <strong className="text-base text-[#0D0F14]">
                    {summary.assistedCount > 0
                      ? `${summary.assistedCount} madde (${summary.assistedCorrect} doğru)`
                      : 'Veri yok'}
                  </strong>
                </div>

                <div className="border-l-2 border-[#0D0F14] bg-[#F9FAFB] px-3.5 py-2.5">
                  <span className="text-[#525B6B] block">Öz Değerlendirme (Serbest / İspat)</span>
                  <strong className="text-base text-[#0D0F14]">
                    {summary.selfEvalTotal > 0
                      ? `${summary.selfCorrect} doğru · ${summary.selfPartial} kısmi · ${summary.selfWrong} yanlış`
                      : 'Veri yok'}
                  </strong>
                </div>

                <div className="border-l-2 border-[#D8E2F8] bg-white px-3.5 py-2.5">
                  <span className="text-[#525B6B] block">Puan Dışı / Çelişkili</span>
                  <strong className="text-base text-[#0D0F14]">
                    {summary.unverifiableCount > 0
                      ? `${summary.unverifiableCount} madde`
                      : 'Veri yok'}
                  </strong>
                </div>
              </div>

              {/* Post-rehearsal item-by-item solution reveal & self-eval/reason tagging */}
              {runMode === 'rehearsal' && (
                <div className="space-y-3 border-t border-[#D8E2F8] pt-4">
                  <h3 className="text-sm font-bold text-[#0D0F14]">
                    Prova Çözümleri ve Kaynak Karşılaştırması
                  </h3>
                  <div className="divide-y divide-[#D8E2F8] border-t border-b border-[#D8E2F8]">
                    {activeDeck.map((q, idx) => {
                      const rec = answers.find((a) => a.questionId === q.id);
                      return (
                        <div key={q.id} className="py-3.5 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#153EFF]">
                              {idx + 1}. {q.topicTitle}
                            </span>
                            <span className="text-[#525B6B]">
                              {SCORING_MODE_LABELS[q.scoringMode]}
                            </span>
                          </div>
                          <p className="font-semibold text-[#0D0F14]">
                            <MathText text={q.question} />
                          </p>
                          <p className="text-[#525B6B]">
                            <strong>Yanıtınız:</strong> {rec?.userAnswer ?? '(Boş bırakıldı)'}
                          </p>
                          <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] px-3 py-2 space-y-1">
                            <p className="font-semibold text-[#0D0F14]">
                              Çözüm: <MathText text={q.referenceAnswer} />
                            </p>
                            {renderSourceLinks(q.sources, q.topicTitle, q.sectionAnchorId)}
                          </div>

                          {(q.scoringMode === 'self_eval' || rec?.scoringMode === 'self_eval') && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {q.scoringMode === 'auto' && rec?.scoringMode === 'self_eval' && (
                                <span className="w-full text-[11px] font-medium text-[#525B6B]">
                                  Yanıt otomatik çözümlenemediği için öz değerlendirmeye yönlendirildi:
                                </span>
                              )}
                              {(
                                [
                                  ['self_correct', 'Doğru yaptım'],
                                  ['self_partial', 'Kısmen doğru'],
                                  ['self_wrong', 'Yanlış / Eksik'],
                                ] as const
                              ).map(([code, label]) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() =>
                                    updatePostRehearsalRecord(
                                      q.id,
                                      code,
                                      code === 'self_correct' ? undefined : 'kavram_eksigi',
                                    )
                                  }
                                  className={`px-2.5 py-1 border text-xs font-semibold ${
                                    rec?.outcome === code
                                      ? 'border-[#153EFF] bg-[#153EFF] text-white'
                                      : 'border-[#D8E2F8] bg-white text-[#0D0F14]'
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          )}

                          {(rec?.outcome === 'auto_wrong' ||
                            rec?.outcome === 'self_wrong' ||
                            rec?.outcome === 'self_partial') && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="text-[#525B6B]">Hata nedeni:</span>
                              {MISTAKE_REASONS.map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() =>
                                    updatePostRehearsalRecord(q.id, rec.outcome, r.id)
                                  }
                                  className={`px-2 py-0.5 border text-[11px] ${
                                    rec.mistakeReason === r.id
                                      ? 'border-[#153EFF] bg-[#153EFF] text-white font-semibold'
                                      : 'border-[#D8E2F8] bg-white text-[#0D0F14]'
                                  }`}
                                >
                                  {r.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Topic-grouped errors */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[#0D0F14]">Konu Bazında Hatalar</h3>
                {summary.errorsByTopic.length === 0 ? (
                  <p className="text-xs text-[#525B6B]">
                    Bu oturumda hata olarak işaretlenen soru olmadı.
                  </p>
                ) : (
                  <div className="divide-y divide-[#D8E2F8] border-t border-b border-[#D8E2F8]">
                    {summary.errorsByTopic.map((group) => (
                      <div key={group.topicId} className="py-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#0D0F14]">{group.topicTitle}</span>
                          <span className="font-mono-tech text-[#153EFF] tabular-nums">
                            {group.count} hata
                          </span>
                        </div>
                        {group.items.map((item) => {
                          const q = activeDeck.find((d) => d.id === item.questionId);
                          return (
                            <div key={item.questionId} className="pl-3 border-l border-[#D8E2F8] space-y-1">
                              <p className="text-[#0D0F14]">
                                {q ? <MathText text={q.question} /> : item.questionId}
                              </p>
                              <p className="text-[#525B6B]">
                                Neden: <strong className="text-[#0D0F14]">{getMistakeLabel(item.mistakeReason)}</strong>
                              </p>
                              {q && renderSourceLinks(q.sources, q.topicTitle, q.sectionAnchorId)}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Due today review queue */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0D0F14] tabular-nums">
                    Bugün Tekrar Edilecekler ({dueTodayAll.length})
                  </h3>
                  {dueTodayAll.length > 0 && (
                    <button
                      type="button"
                      onClick={startDueQueueReview}
                      className="text-xs font-semibold text-[#153EFF] border-b border-[#153EFF]"
                    >
                      Tekrar Kuyruğunu Çöz
                    </button>
                  )}
                </div>
                {dueTodayAll.length === 0 ? (
                  <p className="text-xs text-[#525B6B]">Bugün için tekrar bekleyen madde yok.</p>
                ) : (
                  <div className="divide-y divide-[#D8E2F8] border-t border-[#D8E2F8]">
                    {dueTodayAll.map((item) => (
                      <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-[#153EFF]">{item.topicTitle}</span>
                          <p className="text-[#0D0F14] truncate max-w-md">
                            <MathText text={item.question} />
                          </p>
                        </div>
                        <span className="font-mono-tech text-[#525B6B] tabular-nums shrink-0">
                          {item.intervalDays} gün döngüsü
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <p className="text-[11px] text-[#525B6B] border-t border-[#D8E2F8] pt-3">
                Not: Bu özet kaynaklara dayalı pekiştirme ve tekrar takibi içindir; gerçek vize veya final sınavı puan tahmini üretmez.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
