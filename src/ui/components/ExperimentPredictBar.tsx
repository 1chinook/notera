import React, { useState } from 'react';
import { ArrowRight, Check, Eye, RotateCcw } from 'lucide-react';
import type { SourceTag } from '../../core/lecture/guide-schema.js';
import { MathText } from '../math/index.js';
import {
  EIGENVECTOR_PREDICTION_CHALLENGES,
  evaluateExperimentPrediction,
  type EigenvectorPreset,
  type ExperimentPredictionEvaluation,
} from '../utils/eigenvector-lab.js';

interface ExperimentPredictBarProps {
  onChangeLambda: (nextLambda: number) => void;
  onChangePreset: (nextPreset: EigenvectorPreset) => void;
  onSelectSource: (source: SourceTag, contextTitle?: string) => void;
}

export const ExperimentPredictBar: React.FC<ExperimentPredictBarProps> = ({
  onChangeLambda,
  onChangePreset,
  onSelectSource,
}) => {
  const [challengeIdx, setChallengeIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<'A' | 'B' | 'C' | null>(null);
  const [evaluation, setEvaluation] =
    useState<ExperimentPredictionEvaluation | null>(null);
  const [justification, setJustification] = useState('');
  const [justificationSaved, setJustificationSaved] = useState(false);

  const challenge = EIGENVECTOR_PREDICTION_CHALLENGES[challengeIdx]!;

  const handleLockAndReveal = () => {
    if (!selectedOpt) return;
    onChangePreset(challenge.preset);
    onChangeLambda(challenge.revealLambda);
    setEvaluation(evaluateExperimentPrediction(challenge, selectedOpt));
  };

  const handleNextSimilar = () => {
    const nextIdx = challengeIdx + 1;
    if (nextIdx >= EIGENVECTOR_PREDICTION_CHALLENGES.length) return;
    const nextChallenge = EIGENVECTOR_PREDICTION_CHALLENGES[nextIdx]!;
    setChallengeIdx(nextIdx);
    setSelectedOpt(null);
    setEvaluation(null);
    setJustification('');
    setJustificationSaved(false);
    onChangePreset(nextChallenge.preset);
    onChangeLambda(nextChallenge.startLambda);
  };

  const handleResetAll = () => {
    const first = EIGENVECTOR_PREDICTION_CHALLENGES[0]!;
    setChallengeIdx(0);
    setSelectedOpt(null);
    setEvaluation(null);
    setJustification('');
    setJustificationSaved(false);
    onChangePreset(first.preset);
    onChangeLambda(first.startLambda);
  };

  return (
    <div className="border border-[#D8E2F8] bg-[#F7FAFF]/70 p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech font-bold text-[#153EFF] tabular-nums">
          Tahmin Et → Gör → Gerekçelendir ({challenge.order} / {EIGENVECTOR_PREDICTION_CHALLENGES.length})
        </span>
        <button
          type="button"
          onClick={handleResetAll}
          className="inline-flex items-center gap-1 text-[#525B6B] hover:text-[#153EFF] transition-colors"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Başa Al</span>
        </button>
      </div>

      <p className="font-semibold text-[#0D0F14] leading-relaxed">
        {challenge.prompt}
      </p>

      {/* Options */}
      <div className="space-y-1.5" role="radiogroup" aria-label="Tahmin seçenekleri">
        {challenge.options.map((opt) => {
          const picked = selectedOpt === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={Boolean(evaluation)}
              onClick={() => setSelectedOpt(opt.id)}
              className={`w-full text-left px-3 py-2 border transition-colors flex items-start gap-2 ${
                picked
                  ? 'border-[#153EFF] bg-white font-semibold text-[#0D0F14]'
                  : 'border-[#D8E2F8] bg-white/80 text-[#0D0F14] hover:border-[#153EFF]'
              } disabled:cursor-default`}
            >
              <span className="font-mono-tech font-bold text-[#153EFF] shrink-0">
                {opt.id})
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {!evaluation ? (
        <button
          type="button"
          disabled={!selectedOpt}
          onClick={handleLockAndReveal}
          className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-40 text-white px-3.5 py-2 font-semibold transition-colors"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tahmini Kilitle ve Düzlemde Gör</span>
        </button>
      ) : (
        <div className="space-y-3 border-t border-[#D8E2F8] pt-3" aria-live="polite">
          {evaluation.isCorrect ? (
            <p className="font-semibold text-[#153EFF] flex items-center gap-1.5">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Tahminin düzlemdeki sonuçla tutarlı.</span>
            </p>
          ) : (
            <div className="border-l-2 border-[#0D0F14] bg-white px-3 py-2 space-y-1">
              <p className="font-bold text-[#0D0F14]">Neden bu sonuç çıkmaz? (Hata Nedeni)</p>
              <p className="text-[#0D0F14] leading-relaxed">
                {evaluation.errorReason ?? 'Seçilen durum özvektör ölçeklemesiyle uyuşmuyor.'}
              </p>
            </div>
          )}

          {/* Grounded explanatory solution + source */}
          <div className="border-l-2 border-[#153EFF] bg-white px-3 py-2 space-y-1">
            <p className="font-bold text-[#153EFF]">Kaynaklı Açıklama</p>
            <p className="text-[#0D0F14] leading-relaxed">
              <MathText text={evaluation.sourceSolution} />
            </p>
            <button
              type="button"
              onClick={() =>
                onSelectSource(evaluation.sourceRef, 'Deney Tahmini Doğrulama')
              }
              className="border-b border-[#153EFF] text-[#153EFF] font-semibold"
            >
              Kaynağı Gör: {evaluation.sourceRef.ref}
            </button>
          </div>

          {/* Justify observation */}
          <div className="space-y-1.5">
            <label
              htmlFor={`predict-justify-${challenge.id}`}
              className="block font-semibold text-[#0D0F14]"
            >
              Düzlemde gördüğün sonucu tek cümleyle gerekçelendir:
            </label>
            <textarea
              id={`predict-justify-${challenge.id}`}
              rows={2}
              value={justification}
              onChange={(e) => {
                setJustification(e.target.value);
                setJustificationSaved(false);
              }}
              placeholder="Örn: Skaler sıfır olduğunda çarpım sıfır vektörü üretir ve yön kaybolur…"
              className="w-full border border-[#D8E2F8] bg-white px-2.5 py-1.5 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={!justification.trim()}
                onClick={() => setJustificationSaved(true)}
                className="border border-[#153EFF] text-[#153EFF] hover:bg-[#153EFF] hover:text-white disabled:opacity-40 px-3 py-1 font-semibold transition-colors"
              >
                {justificationSaved ? 'Gerekçe Kaydedildi' : 'Gerekçeyi Kaydet'}
              </button>

              {evaluation.hasFollowUp && (
                <button
                  type="button"
                  onClick={handleNextSimilar}
                  className="inline-flex items-center gap-1 bg-[#153EFF] hover:bg-[#0F31D9] text-white px-3 py-1 font-semibold transition-colors"
                >
                  <span>Benzer İkinci Soruyu Dene</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
