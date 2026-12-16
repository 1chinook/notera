import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  GitCompare,
  HelpCircle,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import {
  parseAudioTimestampSec,
  type LectureGuideDocument,
  type MathItemVerification,
  type SourceTag,
} from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';
import { FormulaBlock, MathText } from '../math/index.js';
import { formatTimeClock } from '../utils/workspace.js';

export interface GuideReaderProps {
  session: SessionRecord;
  guide: LectureGuideDocument;
  onSeekAudio?: (seconds: number) => void;
  onSelectSource?: (source: SourceTag, contextTitle?: string) => void;
}

const HIGHLIGHT_STYLES = {
  exam_hint: {
    label: 'Sınav İpucu',
    cls: 'border-l-2 border-[#153EFF] bg-[#F7FAFF] text-[#0D0F14]',
  },
  common_mistake: {
    label: 'Dikkat / Sık Hata',
    cls: 'border-l-2 border-[#0D0F14] bg-[#F9FAFB] text-[#0D0F14]',
  },
  emphasis: {
    label: 'Hoca Vurgusu',
    cls: 'border-l-2 border-[#153EFF] bg-white text-[#0D0F14]',
  },
  aside: {
    label: 'Yan Not',
    cls: 'border-l-2 border-[#D8E2F8] bg-white text-[#525B6B]',
  },
} as const;

const SourceBadgeList: React.FC<{
  sources: readonly SourceTag[];
  contextTitle: string;
  hasAudio: boolean;
  onSeekAudio?: (sec: number) => void;
  onSelectSource?: (source: SourceTag, contextTitle?: string) => void;
}> = ({ sources, contextTitle, hasAudio, onSeekAudio, onSelectSource }) => {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
      {sources.map((src, idx) => {
        const tsSec =
          src.type === 'audio' ? parseAudioTimestampSec(src.ref) : undefined;
        const canSeek = tsSec !== undefined && hasAudio && Boolean(onSeekAudio);
        const label =
          src.type === 'derived_step' ? `Ara Adım: ${src.ref}` : src.ref;

        return (
          <button
            key={idx}
            type="button"
            onClick={() => {
              if (canSeek && tsSec !== undefined) {
                onSeekAudio?.(tsSec);
              }
              onSelectSource?.(src, contextTitle);
            }}
            title={
              canSeek
                ? 'Ses kaydında bu ana atla ve kaynağı incele'
                : 'Tahta/Kaynaklar sekmesinde kaynağı incele'
            }
            className={`inline-flex items-center gap-1 border-b pb-0.5 font-medium transition-colors cursor-pointer ${
              src.type === 'derived_step'
                ? 'border-dashed border-[#525B6B] text-[#525B6B] hover:text-[#153EFF] hover:border-[#153EFF]'
                : 'border-[#153EFF]/45 text-[#153EFF] hover:border-[#153EFF] hover:text-[#0F31D9]'
            }`}
          >
            {src.type === 'audio' && <Volume2 className="h-3 w-3 shrink-0" aria-hidden="true" />}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
};

const VerificationBadge: React.FC<{
  verification?: MathItemVerification;
}> = ({ verification }) => {
  if (!verification || verification.status === 'unverifiable') return null;

  if (verification.status === 'verified') {
    return (
      <span
        title={`${verification.verifiedCount} sembolik eşitlik doğrulandı`}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#153EFF]"
      >
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        <span>✓ Sembolik doğrulandı</span>
      </span>
    );
  }

  const firstMsg = verification.issues[0]?.message ?? 'Matematiksel kontrol uyarısı';
  return (
    <span
      title={verification.issues.map((i) => i.message).join(' | ')}
      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#92400E] border-b border-[#92400E]/40"
    >
      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
      <span>⚠ Kontrol et</span>
      <span className="sr-only">{firstMsg}</span>
    </span>
  );
};

export const GuideReader: React.FC<GuideReaderProps> = ({
  session,
  guide,
  onSeekAudio,
  onSelectSource,
}) => {
  const [revealedChecks, setRevealedChecks] = useState<Record<number, boolean>>({});
  const [revealedExamples, setRevealedExamples] = useState<Record<number, boolean>>({});

  const hasAudio = Boolean(session.audio);
  const itemStatuses = guide.mathVerification?.itemStatuses ?? {};
  const totalSections = guide.sections.length;

  return (
    <article className="notera-prose space-y-10 text-[#0D0F14]">
      {/* Document Title Header */}
      <header className="space-y-3 border-b border-[#D8E2F8] pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#153EFF] font-semibold">
          <span>{guide.meta.courseName}</span>
          <span className="text-[#D8E2F8]">/</span>
          <Clock className="h-3.5 w-3.5 text-[#525B6B]" aria-hidden="true" />
          <span className="text-[#525B6B] font-normal tabular-nums">
            ~{guide.meta.estimatedReadMinutes} dk okuma
          </span>
        </div>

        <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-[-0.025em] text-[#0D0F14] leading-[1.15]">
          {guide.meta.lectureTitle}
        </h1>

        {guide.meta.prerequisites.length > 0 && (
          <p className="text-xs text-[#525B6B]">
            <strong className="text-[#0D0F14]">Ön Bilgiler: </strong>
            {guide.meta.prerequisites.join(' · ')}
          </p>
        )}
      </header>

      {/* Cross-Source Discrepancies Alert */}
      {guide.discrepancies.length > 0 && (
        <section
          aria-label="Kaynaklar arası çelişki ve hoca düzeltmeleri"
          className="border-l-2 border-[#0D0F14] bg-[#FFFBEB] p-4 space-y-3"
        >
          <h2 className="text-xs font-bold text-[#0D0F14] flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-[#92400E] shrink-0" aria-hidden="true" />
            <span>Kaynaklar Arası Çelişki / Hoca Düzeltmesi</span>
          </h2>
          <div className="space-y-3 divide-y divide-[#FDE68A]">
            {guide.discrepancies.map((d, idx) => (
              <div key={idx} className={idx > 0 ? 'pt-3 space-y-1 text-xs' : 'space-y-1 text-xs'}>
                <p className="font-bold text-[#0D0F14]">
                  <MathText text={d.topic} />
                </p>
                <p className="text-[#0D0F14]">
                  <strong className="text-[#153EFF]">Ses Kaydı: </strong>
                  <MathText text={d.audioClaim} />
                </p>
                <p className="text-[#0D0F14]">
                  <strong className="text-[#525B6B]">Tahta / Slayt: </strong>
                  <MathText text={d.boardOrSlideClaim} />
                </p>
                <p className="text-[#92400E] font-medium">
                  <strong>Çözüm / Açıklama: </strong>
                  <MathText text={d.resolutionNote} />
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Big Picture */}
      <section
        id="anchor-big-picture"
        className="scroll-mt-6 space-y-3 border-l-2 border-[#153EFF] pl-4"
      >
        <h2 className="text-xs font-bold text-[#153EFF]">Büyük Resim</h2>
        <p className="text-[15px] text-[#0D0F14] leading-[1.75]">
          <MathText text={guide.bigPicture.coreIdea} />
        </p>
        <p className="text-sm text-[#525B6B] leading-relaxed">
          <strong className="text-[#0D0F14]">Neden Önemli: </strong>
          <MathText text={guide.bigPicture.whyItMatters} />
        </p>
        {guide.bigPicture.learningObjectives.length > 0 && (
          <ul className="space-y-1.5 pt-1">
            {guide.bigPicture.learningObjectives.map((obj, idx) => (
              <li
                key={idx}
                className="text-xs sm:text-sm text-[#0D0F14] flex items-start gap-2 leading-relaxed"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#153EFF] mt-1 shrink-0" aria-hidden="true" />
                <MathText text={obj} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Core Concepts */}
      {guide.concepts.length > 0 && (
        <section
          id="anchor-concepts"
          className="scroll-mt-6 space-y-5 border-t border-[#D8E2F8] pt-8"
        >
          <h2 className="text-lg font-extrabold tracking-tight text-[#0D0F14]">
            Temel Kavramlar
          </h2>
          <div className="space-y-6 divide-y divide-[#D8E2F8]">
            {guide.concepts.map((c, idx) => (
              <div
                key={idx}
                id={`concept-${idx}`}
                className={`scroll-mt-6 space-y-2 ${idx > 0 ? 'pt-6' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#0D0F14]">{c.term}</h3>
                  <VerificationBadge verification={itemStatuses[`concept:${idx}`]} />
                </div>
                <SourceBadgeList
                  sources={c.sources}
                  contextTitle={`Kavram: ${c.term}`}
                  hasAudio={hasAudio}
                  onSeekAudio={onSeekAudio}
                  onSelectSource={onSelectSource}
                />
                <p className="text-[14.5px] text-[#0D0F14] leading-[1.75]">
                  <MathText text={c.plainExplanation} />
                </p>
                {c.formalDefinitionLatex && (
                  <FormulaBlock latex={c.formalDefinitionLatex} />
                )}
                {c.intuitionAnalogy && (
                  <div className="pt-1">
                    <p className="font-hand text-xl text-[#153EFF] leading-snug">
                      Sezgi: <MathText text={c.intuitionAnalogy} />
                    </p>
                    <div className="h-px w-28 bg-[#153EFF]/45 mt-1" aria-hidden="true" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Step-by-Step Sections */}
      <section className="space-y-10 border-t border-[#D8E2F8] pt-8">
        {guide.sections.map((section, secIdx) => (
          <div
            key={section.id}
            id={`section-${section.id}`}
            className="scroll-mt-6 space-y-4 border-b border-[#D8E2F8] pb-8 last:border-b-0 last:pb-0"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-xs font-semibold text-[#153EFF] tabular-nums">
                  {String(secIdx + 1).padStart(2, '0')} / {String(totalSections).padStart(2, '0')}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <VerificationBadge verification={itemStatuses[`section:${section.id}`]} />
                  {section.timeRange && (
                    <span className="font-mono-tech text-[11px] text-[#525B6B] tabular-nums">
                      {section.timeRange}
                    </span>
                  )}
                </div>
              </div>

              <h2 className="text-xl font-extrabold tracking-[-0.02em] text-[#0D0F14] leading-snug">
                {section.title}
              </h2>

              <SourceBadgeList
                sources={section.sources}
                contextTitle={`${section.order}. ${section.title}`}
                hasAudio={hasAudio}
                onSeekAudio={onSeekAudio}
                onSelectSource={onSelectSource}
              />
            </div>

            <div className="text-[14.5px] text-[#0D0F14] leading-[1.8] whitespace-pre-line">
              <MathText text={section.narrativeMarkdown} />
            </div>

            {section.stepByStepDerivations.map((deriv, dIdx) => {
              const derivStatus = itemStatuses[`section:${section.id}:deriv:${dIdx}`];
              return (
                <div
                  key={dIdx}
                  className="border-l-2 border-[#D8E2F8] pl-4 py-1 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#153EFF]">{deriv.title}</h3>
                    <VerificationBadge verification={derivStatus} />
                  </div>
                  <ol className="space-y-2.5">
                    {deriv.steps.map((step, sIdx) => (
                      <li
                        key={sIdx}
                        className="space-y-1.5 text-sm text-[#0D0F14] leading-relaxed"
                      >
                        <div>
                          <span className="font-mono-tech text-xs font-bold text-[#153EFF] mr-2 tabular-nums">
                            {sIdx + 1}.
                          </span>
                          <MathText text={step.explanation} />
                        </div>
                        {step.mathLatex && <FormulaBlock latex={step.mathLatex} />}
                      </li>
                    ))}
                  </ol>
                  {derivStatus?.status === 'warning' && derivStatus.issues.length > 0 && (
                    <p className="text-xs text-[#92400E] font-medium">
                      {derivStatus.issues[0]!.message}
                    </p>
                  )}
                </div>
              );
            })}

            {section.professorHighlights.length > 0 && (
              <div className="space-y-2">
                {section.professorHighlights.map((h, hIdx) => {
                  const style = HIGHLIGHT_STYLES[h.kind];
                  return (
                    <div
                      key={hIdx}
                      className={`px-3.5 py-2.5 text-xs sm:text-sm flex items-start justify-between gap-3 ${style.cls}`}
                    >
                      <div className="flex items-start gap-2">
                        <Lightbulb className="h-4 w-4 mt-0.5 shrink-0 text-[#153EFF]" aria-hidden="true" />
                        <div className="leading-relaxed">
                          <strong className="font-semibold">{style.label}: </strong>
                          <MathText text={h.note} />
                        </div>
                      </div>
                      {h.timestampSec !== undefined && hasAudio && onSeekAudio && (
                        <button
                          type="button"
                          onClick={() => onSeekAudio(h.timestampSec!)}
                          className="shrink-0 font-mono-tech text-[11px] font-semibold text-[#153EFF] border-b border-[#153EFF] tabular-nums"
                        >
                          {formatTimeClock(h.timestampSec)}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {section.checkpointQuestion && (
              <details className="border-t border-b border-[#D8E2F8] py-2.5 text-sm">
                <summary className="cursor-pointer font-semibold text-[#153EFF] select-none">
                  Ara Kontrol: <MathText text={section.checkpointQuestion.question} />
                </summary>
                <p className="mt-2 text-xs sm:text-sm text-[#0D0F14] leading-relaxed pl-3 border-l-2 border-[#153EFF]">
                  <MathText text={section.checkpointQuestion.answer} />
                </p>
              </details>
            )}
          </div>
        ))}
      </section>

      {/* Formula Sheet */}
      {guide.formulaSheet.length > 0 && (
        <section
          id="anchor-formulas"
          className="scroll-mt-6 space-y-5 border-t border-[#D8E2F8] pt-8"
        >
          <h2 className="text-lg font-extrabold tracking-tight text-[#0D0F14]">
            Formül Özeti
          </h2>
          <div className="space-y-6 divide-y divide-[#D8E2F8]">
            {guide.formulaSheet.map((f, idx) => {
              const fStatus = itemStatuses[`formula:${idx}`];
              return (
                <div
                  key={idx}
                  id={`formula-${idx}`}
                  className={`scroll-mt-6 space-y-2 ${idx > 0 ? 'pt-6' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-[#0D0F14]">{f.name}</h3>
                    <VerificationBadge verification={fStatus} />
                  </div>
                  <SourceBadgeList
                    sources={f.sources}
                    contextTitle={`Formül: ${f.name}`}
                    hasAudio={hasAudio}
                    onSeekAudio={onSeekAudio}
                    onSelectSource={onSelectSource}
                  />
                  <FormulaBlock latex={f.latex} />
                  {fStatus?.status === 'warning' && fStatus.issues.length > 0 && (
                    <p className="text-xs font-medium text-[#92400E]">
                      {fStatus.issues[0]!.message}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm text-[#0D0F14] leading-relaxed">
                    <MathText text={f.meaning} />
                  </p>
                  <p className="text-xs text-[#525B6B] leading-relaxed">
                    <strong className="text-[#0D0F14]">Ne zaman kullanılır: </strong>
                    <MathText text={f.whenToUse} />
                  </p>
                  {f.pitfall && (
                    <p className="text-xs text-[#92400E] leading-relaxed">
                      <strong>Tuzak: </strong>
                      <MathText text={f.pitfall} />
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Worked Examples */}
      {guide.workedExamples.length > 0 && (
        <section
          id="anchor-examples"
          className="scroll-mt-6 space-y-5 border-t border-[#D8E2F8] pt-8"
        >
          <h2 className="text-lg font-extrabold tracking-tight text-[#0D0F14]">
            Çözümlü Örnekler
          </h2>
          <div className="space-y-6 divide-y divide-[#D8E2F8]">
            {guide.workedExamples.map((ex, idx) => {
              const open = Boolean(revealedExamples[idx]);
              const exStatus = itemStatuses[`example:${idx}`];
              return (
                <div
                  key={idx}
                  id={`example-${idx}`}
                  className={`scroll-mt-6 space-y-2.5 ${idx > 0 ? 'pt-6' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-[#0D0F14]">
                      Örnek {idx + 1}: {ex.title}
                    </h3>
                    <VerificationBadge verification={exStatus} />
                  </div>
                  <SourceBadgeList
                    sources={ex.sources}
                    contextTitle={`Örnek ${idx + 1}: ${ex.title}`}
                    hasAudio={hasAudio}
                    onSeekAudio={onSeekAudio}
                    onSelectSource={onSelectSource}
                  />
                  <div className="text-sm text-[#0D0F14] leading-relaxed">
                    <MathText text={ex.problemMarkdown} />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedExamples((prev) => ({ ...prev, [idx]: !open }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#153EFF] hover:underline"
                  >
                    {open ? (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{open ? 'Çözümü Gizle' : 'Çözümü Göster'}</span>
                  </button>
                  {open && (
                    <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] p-3.5 space-y-2 text-xs sm:text-sm">
                      <ol className="space-y-1.5 list-decimal list-inside text-[#0D0F14] leading-relaxed">
                        {ex.steps.map((s, sIdx) => (
                          <li key={sIdx}>
                            <MathText text={s} />
                          </li>
                        ))}
                      </ol>
                      {exStatus?.status === 'warning' && exStatus.issues.length > 0 && (
                        <p className="text-xs font-medium text-[#92400E]">
                          {exStatus.issues[0]!.message}
                        </p>
                      )}
                      <p className="font-bold text-[#153EFF]">
                        Sonuç: <MathText text={ex.finalAnswer} />
                      </p>
                      <p className="text-xs text-[#525B6B] italic">
                        Altın Çıkarım: <MathText text={ex.takeaway} />
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Self-Test Questions */}
      {guide.selfTestQuestions.length > 0 && (
        <section
          id="anchor-selftest"
          className="scroll-mt-6 space-y-5 border-t border-[#D8E2F8] pt-8"
        >
          <h2 className="text-lg font-extrabold tracking-tight text-[#0D0F14] flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#153EFF]" aria-hidden="true" />
            <span>Kendini Sına</span>
          </h2>
          <div className="space-y-5 divide-y divide-[#D8E2F8]">
            {guide.selfTestQuestions.map((q, idx) => {
              const revealed = Boolean(revealedChecks[idx]);
              return (
                <div
                  key={idx}
                  className={`space-y-2 ${idx > 0 ? 'pt-5' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm text-[#0D0F14] font-semibold leading-relaxed">
                      {idx + 1}. <MathText text={q.question} />
                    </p>
                    <span className="text-[11px] font-medium text-[#525B6B] shrink-0">
                      {q.difficulty}
                    </span>
                  </div>
                  {q.hint && (
                    <p className="font-hand text-xl text-[#153EFF]">
                      İpucu: <MathText text={q.hint} />
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedChecks((prev) => ({ ...prev, [idx]: !revealed }))
                    }
                    className="text-xs font-semibold text-[#153EFF] border-b border-[#153EFF] pb-0.5"
                  >
                    {revealed ? 'Cevabı Gizle' : 'Cevabı Göster'}
                  </button>
                  {revealed && (
                    <p className="text-xs sm:text-sm text-[#0D0F14] bg-[#F7FAFF] border-l-2 border-[#153EFF] p-3 leading-relaxed">
                      <MathText text={q.answer} />
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Gaps & Warnings */}
      {guide.gapsAndWarnings.length > 0 && (
        <section className="border-l-2 border-[#92400E] bg-[#FFFBEB] p-4 space-y-2">
          <h2 className="text-xs font-bold text-[#92400E] flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>Eksikler ve Güvenilirlik Notları</span>
          </h2>
          <ul className="space-y-1 text-xs text-[#0D0F14] list-disc list-inside leading-relaxed">
            {guide.gapsAndWarnings.map((w, idx) => (
              <li key={idx}>
                <MathText text={w.message} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
};
