import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  GitBranch,
  Lightbulb,
  Volume2,
} from 'lucide-react';
import {
  parseAudioTimestampSec,
  type LectureGuideDocument,
  type SourceTag,
} from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';
import { FormulaBlock, MathText } from '../math/index.js';
import {
  evaluateOpenProofSubmission,
  extractProofChallenges,
  loadConceptProofStore,
  saveConceptProofStore,
  upsertConceptNote,
  upsertProofStepAttempt,
  type ConceptProofStoreState,
} from '../utils/concept-proof-study.js';
import {
  buildLearnWorkedExampleFlow,
  MISTAKE_REASONS,
  recordExamOutcome,
  resolveAutoOrSelfEvalSubmission,
  saveExamStore,
  type ExamAnswerOutcome,
  type ExamAnswerRecord,
  type ExamStoreState,
  type MistakeReasonId,
} from '../utils/exam-engine.js';

export type LearnSectionTab = 'examples' | 'concepts' | 'proofs';

interface LearnStudioProps {
  session: SessionRecord | null;
  guide: LectureGuideDocument | null;
  examStore: ExamStoreState;
  onUpdateExamStore: (next: ExamStoreState) => void;
  onJumpToSource: (source: SourceTag, contextTitle?: string) => void;
  onJumpToAnchor: (anchorId: string) => void;
  onSeekAudio: (seconds: number) => void;
  onOpenSources: () => void;
}

export const LearnStudio: React.FC<LearnStudioProps> = ({
  session,
  guide,
  examStore,
  onUpdateExamStore,
  onJumpToSource,
  onJumpToAnchor,
  onSeekAudio,
  onOpenSources,
}) => {
  const [sectionTab, setSectionTab] = useState<LearnSectionTab>('examples');

  // 3-Stage Worked Example State
  const [exampleIdx, setExampleIdx] = useState(0);
  const [exampleStage, setExampleStage] = useState<1 | 2 | 3>(1);
  const [fadeDraft, setFadeDraft] = useState('');
  const [fadeChecked, setFadeChecked] = useState(false);
  const [fadeAssisted, setFadeAssisted] = useState(false);

  const [indepDraft, setIndepDraft] = useState('');
  const [indepAssisted, setIndepAssisted] = useState(false);
  const [indepShowHint, setIndepShowHint] = useState(false);
  const [indepRevealed, setIndepRevealed] = useState(false);
  const [indepOutcome, setIndepOutcome] = useState<ExamAnswerOutcome | null>(null);
  const [indepFallbackSelfEval, setIndepFallbackSelfEval] = useState(false);
  const [indepReason, setIndepReason] = useState<MistakeReasonId | null>(null);
  const [indepSavedNotice, setIndepSavedNotice] = useState<string | null>(null);

  // Concept & Proof Store
  const [cpStore, setCpStore] = useState<ConceptProofStoreState>(() =>
    loadConceptProofStore(),
  );
  const [selectedConceptIdx, setSelectedConceptIdx] = useState(0);
  const [selectedProofIdx, setSelectedProofIdx] = useState(0);
  const [selectedStepIdx, setSelectedStepIdx] = useState<number | null>(null);

  const workedPlans = useMemo(
    () => buildLearnWorkedExampleFlow(session, guide),
    [session, guide],
  );
  const proofChallenges = useMemo(
    () => extractProofChallenges(session, guide),
    [session, guide],
  );

  const commitCpStore = (next: ConceptProofStoreState) => {
    setCpStore(next);
    saveConceptProofStore(next);
  };

  const renderSourceButtons = (
    sources: readonly SourceTag[],
    contextTitle: string,
    anchorId?: string,
  ) => (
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
            className="inline-flex items-center gap-1 border-b border-[#153EFF] text-[#153EFF] font-medium hover:text-[#0F31D9]"
          >
            {src.type === 'audio' && <Volume2 className="h-3 w-3" aria-hidden="true" />}
            <span>{src.ref}</span>
          </button>
        );
      })}
      {anchorId && (
        <button
          type="button"
          onClick={() => onJumpToAnchor(anchorId)}
          className="border-b border-[#525B6B] text-[#0D0F14] hover:border-[#153EFF] hover:text-[#153EFF]"
        >
          Rehber bölümüne git
        </button>
      )}
    </div>
  );

  if (!session || !guide) {
    return (
      <div className="bg-white border border-[#D8E2F8] p-6 space-y-3 max-w-2xl">
        <p className="text-xs font-semibold text-[#153EFF]">Öğrenme Stüdyosu · Boş Durum</p>
        <h2 className="text-lg font-bold text-[#0D0F14]">
          Henüz işlenmiş ders anlatımı bulunmuyor.
        </h2>
        <p className="text-sm text-[#525B6B]">
          Çözümlü örnekler, kavram karşı örnekleri ve ispat adımları yalnızca ders kaynaklarından üretilir; uydurma veri oluşturulmaz.
        </p>
        <button
          type="button"
          onClick={onOpenSources}
          className="bg-[#153EFF] hover:bg-[#0F31D9] text-white px-4 py-2 text-xs font-semibold"
        >
          Kaynak Yüklemeye Git
        </button>
      </div>
    );
  }

  const activePlan = workedPlans[exampleIdx] ?? null;

  const resetExampleStages = (nextIdx: number) => {
    setExampleIdx(nextIdx);
    setExampleStage(1);
    setFadeDraft('');
    setFadeChecked(false);
    setFadeAssisted(false);
    setIndepDraft('');
    setIndepAssisted(false);
    setIndepShowHint(false);
    setIndepRevealed(false);
    setIndepOutcome(null);
    setIndepFallbackSelfEval(false);
    setIndepReason(null);
    setIndepSavedNotice(null);
  };

  const commitIndependentOutcome = (
    outcome: ExamAnswerOutcome,
    assisted: boolean,
    reason?: MistakeReasonId,
  ) => {
    if (!activePlan?.independentQuestion) return;
    const q = activePlan.independentQuestion;
    const isRepeat = (examStore.seenQuestionIds ?? []).includes(q.id);
    const rec: ExamAnswerRecord = {
      questionId: q.id,
      topicId: q.topicId,
      topicTitle: q.topicTitle,
      scoringMode: q.scoringMode,
      userAnswer: indepDraft.trim() || '(Boş bırakıldı)',
      outcome,
      ...(reason ? { mistakeReason: reason } : {}),
      assisted,
      isRepeatAttempt: isRepeat,
      runMode: 'learn',
      answeredAtIso: new Date().toISOString(),
    };
    const nextStore = recordExamOutcome(examStore, q, rec);
    saveExamStore(nextStore);
    onUpdateExamStore(nextStore);
    setIndepSavedNotice(
      assisted
        ? 'Deneme YARDIMLI olarak kaydedildi; yardımsız başarı skoruna eklenmez.'
        : 'Deneme yardımsız olarak kaydedildi.',
    );
  };

  const concepts = guide.concepts;
  const activeConcept = concepts[selectedConceptIdx] ?? null;
  const conceptKey = activeConcept ? `${session.id}:concept:${selectedConceptIdx}` : '';
  const conceptNote = conceptKey
    ? cpStore.conceptNotes[conceptKey] ?? {
        conceptKey,
        sessionId: session.id,
        term: activeConcept!.term,
        definitionDraft: '',
        exampleDraft: '',
        counterexampleDraft: '',
        comparedWithSource: false,
        updatedAtIso: '',
      }
    : null;

  const activeProof = proofChallenges[selectedProofIdx] ?? null;
  const currentCritStep =
    activeProof && selectedStepIdx !== null
      ? activeProof.criticalSteps.find((s) => s.stepIndex === selectedStepIdx) ??
        activeProof.criticalSteps[0] ??
        null
      : activeProof?.criticalSteps[0] ?? null;
  const proofAttemptKey =
    activeProof && currentCritStep
      ? `${activeProof.id}:${currentCritStep.stepIndex}`
      : '';
  const currentProofAttempt =
    activeProof && currentCritStep
      ? cpStore.proofAttempts[proofAttemptKey] ?? {
          challengeId: activeProof.id,
          stepIndex: currentCritStep.stepIndex,
          justificationDraft: '',
          comparedWithSource: false,
          updatedAtIso: '',
        }
      : null;

  return (
    <div className="max-w-2xl space-y-5">
      {/* Inner Learn Mode Selector */}
      <div className="bg-white border border-[#D8E2F8] px-4 py-3 flex flex-wrap items-center gap-4 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setSectionTab('examples')}
          className={`pb-1 border-b-2 transition-colors ${
            sectionTab === 'examples'
              ? 'border-[#153EFF] text-[#153EFF]'
              : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
          }`}
        >
          Çözümlü Örnekler (3 Aşama)
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('concepts')}
          className={`pb-1 border-b-2 transition-colors ${
            sectionTab === 'concepts'
              ? 'border-[#153EFF] text-[#153EFF]'
              : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
          }`}
        >
          Kavramlar ({concepts.length})
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('proofs')}
          className={`pb-1 border-b-2 transition-colors ${
            sectionTab === 'proofs'
              ? 'border-[#153EFF] text-[#153EFF]'
              : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
          }`}
        >
          İspat & Türetme ({proofChallenges.length})
        </button>
      </div>

      {/* 1. FADED WORKED EXAMPLES (3 STAGES) */}
      {sectionTab === 'examples' && (
        <div className="bg-white border border-[#D8E2F8] p-6 space-y-5">
          {!activePlan ? (
            <div className="space-y-2 text-sm">
              <p className="font-bold text-[#0D0F14]">
                Bu oturumda çözümlü örnek bulunmuyor.
              </p>
              <p className="text-xs text-[#525B6B]">
                Eksik veri olduğunda yapay çözümlü örnek veya alternatif soru uydurulmaz.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2F8] pb-3">
                <div>
                  <p className="text-[11px] font-mono-tech font-bold text-[#153EFF] tabular-nums">
                    Aşama {exampleStage} / 3 · Barbieri vd. (2023)
                  </p>
                  <h3 className="text-base font-bold text-[#0D0F14]">
                    {activePlan.title}
                  </h3>
                </div>
                {workedPlans.length > 1 && (
                  <div className="flex items-center gap-1">
                    {workedPlans.map((p, idx) => (
                      <button
                        key={p.exampleIndex}
                        type="button"
                        onClick={() => resetExampleStages(idx)}
                        className={`px-2 py-1 border text-xs tabular-nums ${
                          idx === exampleIdx
                            ? 'border-[#153EFF] bg-[#153EFF] text-white'
                            : 'border-[#D8E2F8] text-[#0D0F14]'
                        }`}
                      >
                        #{idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Step pills */}
              <div className="grid grid-cols-3 gap-2 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setExampleStage(1)}
                  className={`py-1.5 px-2 border text-left ${
                    exampleStage === 1
                      ? 'border-[#153EFF] bg-[#F2F7FF] text-[#153EFF]'
                      : 'border-[#D8E2F8] text-[#525B6B]'
                  }`}
                >
                  1. Tam Çözüm
                </button>
                <button
                  type="button"
                  onClick={() => setExampleStage(2)}
                  className={`py-1.5 px-2 border text-left ${
                    exampleStage === 2
                      ? 'border-[#153EFF] bg-[#F2F7FF] text-[#153EFF]'
                      : 'border-[#D8E2F8] text-[#525B6B]'
                  }`}
                >
                  2. Son Adımı Tamamla
                </button>
                <button
                  type="button"
                  onClick={() => setExampleStage(3)}
                  className={`py-1.5 px-2 border text-left ${
                    exampleStage === 3
                      ? 'border-[#153EFF] bg-[#F2F7FF] text-[#153EFF]'
                      : 'border-[#D8E2F8] text-[#525B6B]'
                  }`}
                >
                  3. Yardımsız Farklı Soru
                </button>
              </div>

              {/* STAGE 1: Full Worked Example */}
              {exampleStage === 1 && (
                <div className="space-y-4">
                  <div className="text-sm font-medium text-[#0D0F14]">
                    <MathText text={activePlan.problemMarkdown} />
                  </div>
                  <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] p-4 space-y-2 text-xs sm:text-sm">
                    <p className="text-xs font-bold text-[#153EFF]">Doğru Tam Çözüm</p>
                    <ol className="list-decimal list-inside space-y-1.5 text-[#0D0F14]">
                      {activePlan.fullSteps.map((s, i) => (
                        <li key={i}>
                          <MathText text={s} />
                        </li>
                      ))}
                    </ol>
                    <p className="font-bold text-[#0D0F14]">
                      Sonuç: <MathText text={activePlan.finalAnswer} />
                    </p>
                    <p className="text-xs text-[#525B6B]">
                      <MathText text={activePlan.takeaway} />
                    </p>
                    {renderSourceButtons(
                      activePlan.sources,
                      activePlan.title,
                      activePlan.sectionAnchorId,
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setExampleStage(2)}
                    className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-4 py-2 text-xs font-semibold"
                  >
                    <span>2. Aşamaya Geç (Son Adımı Tamamla)</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* STAGE 2: Faded Final Step (product decision) */}
              {exampleStage === 2 && (
                <div className="space-y-4">
                  <p className="text-[11px] text-[#525B6B]">
                    Son adımı gizleme ürün kararıdır: Ara adımları gördükten sonra son adımı kendiniz tamamlayın.
                  </p>
                  <div className="text-sm font-medium text-[#0D0F14]">
                    <MathText text={activePlan.problemMarkdown} />
                  </div>
                  {activePlan.visibleStepsWhenFaded.length > 0 && (
                    <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm bg-[#F7FAFF] border-l-2 border-[#D8E2F8] p-3 text-[#0D0F14]">
                      {activePlan.visibleStepsWhenFaded.map((s, i) => (
                        <li key={i}>
                          <MathText text={s} />
                        </li>
                      ))}
                    </ol>
                  )}

                  {!fadeChecked ? (
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="faded-step-input"
                          className="block text-xs font-semibold text-[#0D0F14] mb-1"
                        >
                          Gizlenen son adım ve final sonucu nedir?
                        </label>
                        <input
                          id="faded-step-input"
                          type="text"
                          value={fadeDraft}
                          onChange={(e) => setFadeDraft(e.target.value)}
                          placeholder="Sonucu yazın…"
                          className="w-full border border-[#D8E2F8] px-3 py-2 text-sm text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!fadeDraft.trim()}
                          onClick={() => setFadeChecked(true)}
                          className="bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-40 text-white px-4 py-2 text-xs font-semibold"
                        >
                          Adımı Kontrol Et
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFadeAssisted(true);
                            setFadeChecked(true);
                          }}
                          className="border border-[#D8E2F8] hover:border-[#153EFF] text-[#0D0F14] px-3.5 py-2 text-xs font-medium"
                        >
                          Son Adımı Göster (Yardımlı)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 border-l-2 border-[#153EFF] bg-[#F7FAFF] p-3.5 text-xs sm:text-sm">
                      {fadeAssisted && (
                        <p className="font-bold text-[#92400E]">
                          Yardımlı çalışma: Çözüm ipucu açıldığı için yardımsız tamamlanmış sayılmaz.
                        </p>
                      )}
                      <p className="text-[#0D0F14]">
                        <strong>Gizlenen Son Adım:</strong>{' '}
                        <MathText text={activePlan.hiddenFinalStep} />
                      </p>
                      <p className="font-bold text-[#153EFF]">
                        Sonuç: <MathText text={activePlan.finalAnswer} />
                      </p>
                      <button
                        type="button"
                        onClick={() => setExampleStage(3)}
                        className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-4 py-2 text-xs font-semibold"
                      >
                        <span>Çözümü Kapat ve Farklı Soru Dene</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* STAGE 3: Close Worked Example & Attempt Independent Question */}
              {exampleStage === 3 && (
                <div className="space-y-4">
                  <div className="border-b border-[#D8E2F8] pb-2 text-xs text-[#525B6B]">
                    Örnek çözümü kapatıldı — şimdi farklı bir soruyu yardımsız deneyin.
                  </div>

                  {!activePlan.independentQuestion ? (
                    <div className="border-l-2 border-[#0D0F14] bg-[#F9FAFB] p-4 space-y-1 text-xs">
                      <p className="font-bold text-[#0D0F14]">
                        Alternatif bağımsız soru bulunamadı.
                      </p>
                      <p className="text-[#525B6B]">
                        Bu oturumda çözümlü örnekten bağımsız, doğrulanabilir ikinci bir soru mevcut değil; eksik veri için soru uydurulmadı.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="text-sm font-semibold text-[#0D0F14]">
                        <MathText text={activePlan.independentQuestion.question} />
                      </div>

                      {activePlan.independentQuestion.hint && !indepRevealed && (
                        <div>
                          <button
                            type="button"
                            onClick={() => {
                              setIndepAssisted(true);
                              setIndepShowHint(true);
                            }}
                            className="inline-flex items-center gap-1 text-xs text-[#153EFF] font-medium hover:underline"
                          >
                            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>İpucu Göster (Yardımlı olarak işaretle)</span>
                          </button>
                          {indepShowHint && (
                            <p className="font-hand text-xl text-[#153EFF] mt-1">
                              <MathText text={activePlan.independentQuestion.hint} />
                            </p>
                          )}
                        </div>
                      )}

                      {!indepRevealed ? (
                        <div className="space-y-2.5">
                          <textarea
                            rows={2}
                            value={indepDraft}
                            onChange={(e) => setIndepDraft(e.target.value)}
                            aria-label="Bağımsız soru yanıtınız"
                            placeholder="Yardımsız yanıtınızı yazın…"
                            className="w-full border border-[#D8E2F8] px-3 py-2 text-sm text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={!indepDraft.trim()}
                              onClick={() => {
                                const q = activePlan.independentQuestion!;
                                setIndepRevealed(true);
                                const res = resolveAutoOrSelfEvalSubmission(q, indepDraft);
                                if (res.mode === 'auto') {
                                  setIndepFallbackSelfEval(false);
                                  setIndepOutcome(res.outcome);
                                  if (res.outcome === 'auto_correct') {
                                    commitIndependentOutcome(res.outcome, indepAssisted);
                                  }
                                } else if (res.mode === 'self_eval') {
                                  setIndepFallbackSelfEval(res.fallbackFromAuto);
                                }
                              }}
                              className="bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-40 text-white px-4 py-2 text-xs font-semibold"
                            >
                              Yanıtı Kontrol Et
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIndepAssisted(true);
                                setIndepRevealed(true);
                                setIndepOutcome('skipped');
                                commitIndependentOutcome('skipped', true);
                              }}
                              className="border border-[#D8E2F8] hover:border-[#153EFF] text-[#0D0F14] px-3.5 py-2 text-xs font-medium"
                            >
                              Çözümü Aç (Yardımlı)
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3 border-l-2 border-[#153EFF] bg-[#F7FAFF] p-3.5 text-xs">
                          <p className="font-bold text-[#153EFF]">Doğrulanmış Çözüm</p>
                          <p className="text-sm font-semibold text-[#0D0F14]">
                            <MathText text={activePlan.independentQuestion.referenceAnswer} />
                          </p>
                          {renderSourceButtons(
                            activePlan.independentQuestion.sources,
                            activePlan.independentQuestion.topicTitle,
                            activePlan.independentQuestion.sectionAnchorId,
                          )}

                          {activePlan.independentQuestion.scoringMode === 'auto' &&
                            indepOutcome === 'auto_wrong' &&
                            !indepReason && (
                              <div className="space-y-1.5 pt-2 border-t border-[#D8E2F8]">
                                <p className="font-bold text-[#0D0F14]">
                                  Yanlış nedeni seç (Tekrar kuyruğuna eklenir):
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {MISTAKE_REASONS.map((r) => (
                                    <button
                                      key={r.id}
                                      type="button"
                                      onClick={() => {
                                        setIndepReason(r.id);
                                        commitIndependentOutcome(
                                          'auto_wrong',
                                          indepAssisted,
                                          r.id,
                                        );
                                      }}
                                      className="border border-[#D8E2F8] bg-white hover:border-[#153EFF] px-2.5 py-1 text-xs"
                                    >
                                      {r.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                          {(activePlan.independentQuestion.scoringMode === 'self_eval' ||
                            indepFallbackSelfEval) &&
                            !indepOutcome && (
                              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#D8E2F8]">
                                {indepFallbackSelfEval && (
                                  <span className="w-full text-[11px] text-[#525B6B]">
                                    Bu ifade otomatik olarak güvenle çözümlenemediği için öz değerlendirmeye yönlendirildi:
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIndepOutcome('self_correct');
                                    commitIndependentOutcome('self_correct', indepAssisted);
                                  }}
                                  className="border border-[#153EFF] bg-white px-3 py-1 font-semibold text-[#153EFF]"
                                >
                                  Doğru yaptım
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIndepOutcome('self_wrong');
                                    commitIndependentOutcome(
                                      'self_wrong',
                                      indepAssisted,
                                      'kavram_eksigi',
                                    );
                                  }}
                                  className="border border-[#0D0F14] bg-white px-3 py-1 font-semibold text-[#0D0F14]"
                                >
                                  Yanlış / Eksik
                                </button>
                              </div>
                            )}

                          {indepSavedNotice && (
                            <p className="font-semibold text-[#0D0F14] pt-1">
                              {indepSavedNotice}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 2. CONCEPT DEFINITION / EXAMPLE / COUNTEREXAMPLE */}
      {sectionTab === 'concepts' && (
        <div className="bg-white border border-[#D8E2F8] p-6 space-y-4">
          {!activeConcept || !conceptNote ? (
            <p className="text-sm text-[#525B6B]">
              Bu oturumda kavram kartı bulunmuyor; yapay kavram eklenmedi.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2F8] pb-3">
                <div>
                  <p className="text-[11px] font-semibold text-[#153EFF]">
                    Kavram İnşası (Öz Değerlendirme)
                  </p>
                  <h3 className="text-base font-bold text-[#0D0F14]">
                    {activeConcept.term}
                  </h3>
                </div>
                {concepts.length > 1 && (
                  <div className="flex gap-1">
                    {concepts.map((c, idx) => (
                      <button
                        key={c.term}
                        type="button"
                        onClick={() => setSelectedConceptIdx(idx)}
                        className={`px-2 py-1 border text-xs ${
                          idx === selectedConceptIdx
                            ? 'border-[#153EFF] bg-[#153EFF] text-white'
                            : 'border-[#D8E2F8] text-[#0D0F14]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label htmlFor="concept-def-input" className="block font-semibold text-[#0D0F14] mb-1">
                    1. Kendi cümlelerinle Tanım
                  </label>
                  <textarea
                    id="concept-def-input"
                    rows={2}
                    value={conceptNote.definitionDraft}
                    onChange={(e) =>
                      commitCpStore(
                        upsertConceptNote(cpStore, {
                          ...conceptNote,
                          definitionDraft: e.target.value,
                          updatedAtIso: new Date().toISOString(),
                        }),
                      )
                    }
                    placeholder="Tanımı kendi sözcüklerinizle yazın…"
                    className="w-full border border-[#D8E2F8] px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="concept-ex-input" className="block font-semibold text-[#0D0F14] mb-1">
                    2. Uygun Bir Örnek
                  </label>
                  <input
                    id="concept-ex-input"
                    type="text"
                    value={conceptNote.exampleDraft}
                    onChange={(e) =>
                      commitCpStore(
                        upsertConceptNote(cpStore, {
                          ...conceptNote,
                          exampleDraft: e.target.value,
                          updatedAtIso: new Date().toISOString(),
                        }),
                      )
                    }
                    placeholder="Koşulu sağlayan bir örnek yazın…"
                    className="w-full border border-[#D8E2F8] px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="concept-cex-input" className="block font-semibold text-[#0D0F14] mb-1">
                    3. Koşulu Bozan Karşı Örnek
                  </label>
                  <input
                    id="concept-cex-input"
                    type="text"
                    value={conceptNote.counterexampleDraft}
                    onChange={(e) =>
                      commitCpStore(
                        upsertConceptNote(cpStore, {
                          ...conceptNote,
                          counterexampleDraft: e.target.value,
                          updatedAtIso: new Date().toISOString(),
                        }),
                      )
                    }
                    placeholder="Örn: v = (0; 0) koşulu bozar çünkü…"
                    className="w-full border border-[#D8E2F8] px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  commitCpStore(
                    upsertConceptNote(cpStore, {
                      ...conceptNote,
                      comparedWithSource: true,
                      updatedAtIso: new Date().toISOString(),
                    }),
                  )
                }
                className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-4 py-2 text-xs font-semibold"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kaynağı Aç ve Karşılaştır</span>
              </button>

              {conceptNote.comparedWithSource && (
                <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] p-4 space-y-2 text-xs">
                  <p className="font-bold text-[#153EFF]">Kaynak Tanımı (Otomatik puan verilmez)</p>
                  <p className="text-[#0D0F14] leading-relaxed">
                    <MathText text={activeConcept.plainExplanation} />
                  </p>
                  {activeConcept.formalDefinitionLatex && (
                    <FormulaBlock latex={activeConcept.formalDefinitionLatex} />
                  )}
                  {renderSourceButtons(
                    activeConcept.sources,
                    activeConcept.term,
                    `concept-${selectedConceptIdx}`,
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        commitCpStore(
                          upsertConceptNote(cpStore, {
                            ...conceptNote,
                            selfEval: 'understood',
                            updatedAtIso: new Date().toISOString(),
                          }),
                        )
                      }
                      className={`px-3 py-1 border font-semibold ${
                        conceptNote.selfEval === 'understood'
                          ? 'border-[#153EFF] bg-[#153EFF] text-white'
                          : 'border-[#D8E2F8] bg-white text-[#0D0F14]'
                      }`}
                    >
                      Kavradım (Öz Değerlendirme)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitCpStore(
                          upsertConceptNote(cpStore, {
                            ...conceptNote,
                            selfEval: 'needs_review',
                            updatedAtIso: new Date().toISOString(),
                          }),
                        )
                      }
                      className={`px-3 py-1 border font-semibold ${
                        conceptNote.selfEval === 'needs_review'
                          ? 'border-[#0D0F14] bg-[#0D0F14] text-white'
                          : 'border-[#D8E2F8] bg-white text-[#0D0F14]'
                      }`}
                    >
                      Tekrar Gerekli
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 3. PROOF & DERIVATION CRITICAL STEP EXPLANATION */}
      {sectionTab === 'proofs' && (
        <div className="bg-white border border-[#D8E2F8] p-6 space-y-4">
          {!activeProof || !currentCritStep || !currentProofAttempt ? (
            <p className="text-sm text-[#525B6B]">
              Bu oturumda adım adım ispat veya türetme zinciri bulunmuyor.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2F8] pb-3">
                <div>
                  <p className="text-[11px] font-semibold text-[#153EFF] flex items-center gap-1">
                    <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>İspat & Türetme Anlama · Hodds vd. (2014)</span>
                  </p>
                  <h3 className="text-base font-bold text-[#0D0F14]">
                    {activeProof.derivationTitle}
                  </h3>
                </div>
                {proofChallenges.length > 1 && (
                  <div className="flex gap-1">
                    {proofChallenges.map((ch, idx) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setSelectedProofIdx(idx);
                          setSelectedStepIdx(null);
                        }}
                        className={`px-2 py-1 border text-xs ${
                          idx === selectedProofIdx
                            ? 'border-[#153EFF] bg-[#153EFF] text-white'
                            : 'border-[#D8E2F8] text-[#0D0F14]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Assumption & Goal */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="border-l-2 border-[#D8E2F8] bg-[#F7FAFF] p-3">
                  <span className="font-bold text-[#153EFF] block mb-1">Varsayım</span>
                  <MathText text={activeProof.assumption} />
                </div>
                <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] p-3">
                  <span className="font-bold text-[#153EFF] block mb-1">Hedef</span>
                  <MathText text={activeProof.goal} />
                </div>
              </div>

              {/* Critical Step Selector (without forcing every routine step) */}
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#0D0F14]">
                    Seçili Kritik Geçiş Adımı:
                  </span>
                  <span className="text-[11px] text-[#525B6B]">
                    Rutin cebirsel işlemleri tek tek açıklamak zorunlu değildir.
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeProof.criticalSteps.map((cs) => (
                    <button
                      key={cs.stepIndex}
                      type="button"
                      onClick={() => setSelectedStepIdx(cs.stepIndex)}
                      className={`px-2.5 py-1 border font-semibold ${
                        cs.stepIndex === currentCritStep.stepIndex
                          ? 'border-[#153EFF] bg-[#153EFF] text-white'
                          : 'border-[#D8E2F8] text-[#0D0F14]'
                      }`}
                    >
                      Adım {cs.stepIndex + 1} (Kritik Geçiş)
                    </button>
                  ))}
                </div>

                <div className="border border-[#D8E2F8] p-3 space-y-2 bg-white">
                  <p className="text-[#0D0F14]">
                    <MathText text={currentCritStep.explanation} />
                  </p>
                  {currentCritStep.mathLatex && (
                    <FormulaBlock latex={currentCritStep.mathLatex} />
                  )}
                </div>
              </div>

              {/* Self-explanation prompt */}
              <div className="space-y-2 text-xs">
                <label
                  htmlFor="proof-justification-input"
                  className="block font-bold text-[#153EFF]"
                >
                  {currentCritStep.promptQuestion}
                </label>
                <textarea
                  id="proof-justification-input"
                  rows={2}
                  value={currentProofAttempt.justificationDraft}
                  onChange={(e) => {
                    evaluateOpenProofSubmission(e.target.value);
                    commitCpStore(
                      upsertProofStepAttempt(cpStore, {
                        ...currentProofAttempt,
                        justificationDraft: e.target.value,
                        updatedAtIso: new Date().toISOString(),
                      }),
                    );
                  }}
                  placeholder="Dayandığı tanım, teorem veya sıfır olmayan çözüm koşulunu yazın…"
                  className="w-full border border-[#D8E2F8] px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                />
                <p className="text-[11px] text-[#525B6B]">
                  Serbest ispat açıklamaları otomatik doğru sayılmaz; kaynağı açıp kendi öz değerlendirmenizi yapın.
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  commitCpStore(
                    upsertProofStepAttempt(cpStore, {
                      ...currentProofAttempt,
                      comparedWithSource: true,
                      updatedAtIso: new Date().toISOString(),
                    }),
                  )
                }
                className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-4 py-2 text-xs font-semibold"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kaynağı Aç ve Karşılaştır</span>
              </button>

              {currentProofAttempt.comparedWithSource && (
                <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] p-4 space-y-2 text-xs">
                  <p className="font-bold text-[#153EFF]">
                    Rehberdeki Tam Geçiş ve Kaynak (Otomatik puan verilmez)
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-[#0D0F14]">
                    {activeProof.allSteps.map((s) => (
                      <li key={s.stepIndex}>
                        <MathText text={s.explanation} />
                      </li>
                    ))}
                  </ol>
                  {renderSourceButtons(
                    activeProof.sources,
                    activeProof.derivationTitle,
                    activeProof.sectionAnchorId,
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        commitCpStore(
                          upsertProofStepAttempt(cpStore, {
                            ...currentProofAttempt,
                            selfEval: 'understood',
                            updatedAtIso: new Date().toISOString(),
                          }),
                        )
                      }
                      className={`inline-flex items-center gap-1 px-3 py-1 border font-semibold ${
                        currentProofAttempt.selfEval === 'understood'
                          ? 'border-[#153EFF] bg-[#153EFF] text-white'
                          : 'border-[#D8E2F8] bg-white text-[#0D0F14]'
                      }`}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>Gerekçe Doğru / Anladım</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitCpStore(
                          upsertProofStepAttempt(cpStore, {
                            ...currentProofAttempt,
                            selfEval: 'needs_review',
                            updatedAtIso: new Date().toISOString(),
                          }),
                        )
                      }
                      className={`px-3 py-1 border font-semibold ${
                        currentProofAttempt.selfEval === 'needs_review'
                          ? 'border-[#0D0F14] bg-[#0D0F14] text-white'
                          : 'border-[#D8E2F8] bg-white text-[#0D0F14]'
                      }`}
                    >
                      Eksik / Tekrar Et
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
