import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  GitCompare,
  HelpCircle,
  Lightbulb,
  Loader2,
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

interface GuideReaderProps {
  session: SessionRecord;
  guide: LectureGuideDocument;
  onExportObsidian: () => Promise<void>;
  isExporting: boolean;
  exportMessage: string | null;
}

const HIGHLIGHT_STYLES = {
  exam_hint: {
    label: 'Sınav İpucu',
    cls: 'border-amber-500/40 bg-amber-950/30 text-amber-200',
  },
  common_mistake: {
    label: 'Dikkat / Sık Hata',
    cls: 'border-rose-500/40 bg-rose-950/30 text-rose-200',
  },
  emphasis: {
    label: 'Hoca Vurgusu',
    cls: 'border-indigo-500/40 bg-indigo-950/30 text-indigo-200',
  },
  aside: {
    label: 'Yan Not',
    cls: 'border-slate-700 bg-slate-900/70 text-slate-300',
  },
} as const;

const SOURCE_BADGE_STYLES: Record<SourceTag['type'], string> = {
  audio: 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300',
  board: 'border-amber-500/40 bg-amber-950/40 text-amber-300',
  slide: 'border-sky-500/40 bg-sky-950/40 text-sky-300',
  derived_step: 'border-violet-500/40 bg-violet-950/40 text-violet-300',
};

const SourceBadgeList: React.FC<{
  sources: readonly SourceTag[];
  hasAudio: boolean;
  onSeekAudio: (sec: number) => void;
}> = ({ sources, hasAudio, onSeekAudio }) => {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {sources.map((src, idx) => {
        const tsSec =
          src.type === 'audio' ? parseAudioTimestampSec(src.ref) : undefined;
        const canSeek = tsSec !== undefined && hasAudio;
        const cls = `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${SOURCE_BADGE_STYLES[src.type]}`;

        if (canSeek) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSeekAudio(tsSec)}
              title="Ses kaydında bu ana atla"
              className={`${cls} hover:brightness-125 cursor-pointer transition`}
            >
              <Volume2 className="h-3 w-3" />
              <span>{src.ref}</span>
            </button>
          );
        }

        return (
          <span key={idx} className={cls}>
            {src.type === 'derived_step' ? 'Ara Adım: ' : ''}
            {src.ref}
          </span>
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
        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
      >
        <ShieldCheck className="h-3 w-3" />
        <span>✓ Sembolik doğrulandı</span>
      </span>
    );
  }

  const firstMsg = verification.issues[0]?.message ?? 'Matematiksel kontrol uyarısı';
  return (
    <span
      title={verification.issues.map((i) => i.message).join(' | ')}
      className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-950/40 px-2 py-0.5 text-[11px] font-medium text-amber-200"
    >
      <ShieldAlert className="h-3 w-3" />
      <span>⚠ Kontrol et</span>
      <span className="sr-only">{firstMsg}</span>
    </span>
  );
};

export const GuideReader: React.FC<GuideReaderProps> = ({
  session,
  guide,
  onExportObsidian,
  isExporting,
  exportMessage,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [revealedChecks, setRevealedChecks] = useState<Record<number, boolean>>({});
  const [revealedExamples, setRevealedExamples] = useState<Record<number, boolean>>({});

  const seekAudio = (seconds: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, seconds);
    void audioRef.current.play();
  };

  const audioUrl = session.audio
    ? `/api/sessions/${session.id}/files/audio/${encodeURIComponent(session.audio.storedName)}`
    : null;

  const itemStatuses = guide.mathVerification?.itemStatuses ?? {};

  return (
    <div className="space-y-6">
      {/* Header & Manual Obsidian Export */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-indigo-300">
            <BookOpen className="h-4 w-4" />
            <span>{guide.meta.courseName}</span>
            <span>·</span>
            <Clock className="h-3.5 w-3.5" />
            <span>~{guide.meta.estimatedReadMinutes} dk okuma</span>
          </div>
          <h2 className="text-xl font-bold text-slate-100">{guide.meta.lectureTitle}</h2>
          {guide.meta.prerequisites.length > 0 && (
            <p className="text-xs text-slate-400">
              Ön Bilgiler: {guide.meta.prerequisites.join(' · ')}
            </p>
          )}
        </div>

        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={onExportObsidian}
            disabled={isExporting}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white transition"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Obsidian'a Aktar
          </button>
          {exportMessage && (
            <span className="text-[11px] text-emerald-300 max-w-xs text-right">
              {exportMessage}
            </span>
          )}
        </div>
      </div>

      {/* Integrated Audio Player */}
      {audioUrl && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 flex flex-wrap items-center gap-3">
          <Volume2 className="h-4 w-4 text-emerald-300 shrink-0" />
          <span className="text-xs text-slate-300 font-medium truncate max-w-[200px]">
            {session.audio?.fileName}
          </span>
          <audio ref={audioRef} controls src={audioUrl} className="flex-1 h-8 min-w-[220px]" />
        </div>
      )}

      {/* Cross-Source Discrepancies Alert */}
      {guide.discrepancies.length > 0 && (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-950/25 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-amber-200 flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-amber-300 shrink-0" />
            <span>Kaynaklar Arası Çelişki / Hoca Düzeltmesi</span>
          </h3>
          <div className="space-y-2.5">
            {guide.discrepancies.map((d, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-amber-500/30 bg-slate-950/60 p-3.5 text-xs sm:text-sm space-y-1.5"
              >
                <p className="font-semibold text-amber-200">
                  <MathText text={d.topic} />
                </p>
                <p className="text-slate-300">
                  <strong className="text-emerald-300">Ses Kaydı: </strong>
                  <MathText text={d.audioClaim} />
                </p>
                <p className="text-slate-300">
                  <strong className="text-sky-300">Tahta / Slayt: </strong>
                  <MathText text={d.boardOrSlideClaim} />
                </p>
                <p className="text-amber-100/90">
                  <strong>Çözüm / Açıklama: </strong>
                  <MathText text={d.resolutionNote} />
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Big Picture */}
      <section className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-5 space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-indigo-300">
          Büyük Resim
        </h3>
        <p className="text-sm text-slate-200 leading-relaxed">
          <MathText text={guide.bigPicture.coreIdea} />
        </p>
        <p className="text-sm text-slate-300 leading-relaxed">
          <strong className="text-indigo-200">Neden Önemli: </strong>
          <MathText text={guide.bigPicture.whyItMatters} />
        </p>
        {guide.bigPicture.learningObjectives.length > 0 && (
          <ul className="space-y-1 pt-1">
            {guide.bigPicture.learningObjectives.map((obj, idx) => (
              <li key={idx} className="text-xs text-slate-300 flex items-start gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                <MathText text={obj} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Core Concepts */}
      {guide.concepts.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-slate-100">Temel Kavramlar</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {guide.concepts.map((c, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-sm text-indigo-200">{c.term}</h4>
                  <VerificationBadge verification={itemStatuses[`concept:${idx}`]} />
                </div>
                <SourceBadgeList
                  sources={c.sources}
                  hasAudio={Boolean(audioUrl)}
                  onSeekAudio={seekAudio}
                />
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  <MathText text={c.plainExplanation} />
                </p>
                {c.formalDefinitionLatex && (
                  <FormulaBlock latex={c.formalDefinitionLatex} />
                )}
                {c.intuitionAnalogy && (
                  <p className="text-xs text-emerald-300/90 italic">
                    Sezgi: <MathText text={c.intuitionAnalogy} />
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Step-by-Step Sections */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-slate-100">Adım Adım Ders Anlatımı</h3>
        {guide.sections.map((section) => (
          <article
            key={section.id}
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4"
          >
            <div className="space-y-2 border-b border-slate-800 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-semibold text-slate-100">
                  {section.order}. {section.title}
                </h4>
                <div className="flex items-center gap-2">
                  <VerificationBadge verification={itemStatuses[`section:${section.id}`]} />
                  {section.timeRange && (
                    <span className="text-xs rounded-full bg-slate-800 border border-slate-700 px-2.5 py-0.5 text-slate-300">
                      {section.timeRange}
                    </span>
                  )}
                </div>
              </div>
              <SourceBadgeList
                sources={section.sources}
                hasAudio={Boolean(audioUrl)}
                onSeekAudio={seekAudio}
              />
            </div>

            <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
              <MathText text={section.narrativeMarkdown} />
            </div>

            {section.stepByStepDerivations.map((deriv, dIdx) => {
              const derivStatus = itemStatuses[`section:${section.id}:deriv:${dIdx}`];
              return (
                <div
                  key={dIdx}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-xs font-semibold uppercase tracking-wide text-sky-300">
                      {deriv.title}
                    </h5>
                    <VerificationBadge verification={derivStatus} />
                  </div>
                  <ol className="space-y-2.5">
                    {deriv.steps.map((step, sIdx) => (
                      <li key={sIdx} className="space-y-1.5 text-sm text-slate-300">
                        <div>
                          <span className="font-semibold text-slate-200 mr-1.5">
                            {sIdx + 1}.
                          </span>
                          <MathText text={step.explanation} />
                        </div>
                        {step.mathLatex && <FormulaBlock latex={step.mathLatex} />}
                      </li>
                    ))}
                  </ol>
                  {derivStatus?.status === 'warning' && derivStatus.issues.length > 0 && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                      {derivStatus.issues[0]!.message}
                    </div>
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
                      className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm flex items-start justify-between gap-3 ${style.cls}`}
                    >
                      <div className="flex items-start gap-2">
                        <Lightbulb className="h-4 w-4 mt-0.5 shrink-0" />
                        <div>
                          <span className="font-semibold">{style.label}: </span>
                          <MathText text={h.note} />
                        </div>
                      </div>
                      {h.timestampSec !== undefined && audioUrl && (
                        <button
                          type="button"
                          onClick={() => seekAudio(h.timestampSec!)}
                          className="shrink-0 rounded-lg bg-black/30 px-2 py-1 text-[11px] hover:bg-black/50"
                        >
                          {Math.floor(h.timestampSec / 60)}:
                          {String(Math.floor(h.timestampSec % 60)).padStart(2, '0')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {section.checkpointQuestion && (
              <details className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-xs sm:text-sm">
                <summary className="cursor-pointer font-medium text-indigo-300">
                  Ara Kontrol: <MathText text={section.checkpointQuestion.question} />
                </summary>
                <p className="mt-2 text-slate-300">
                  <MathText text={section.checkpointQuestion.answer} />
                </p>
              </details>
            )}
          </article>
        ))}
      </section>

      {/* Formula Sheet */}
      {guide.formulaSheet.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-slate-100">Formül Özeti</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {guide.formulaSheet.map((f, idx) => {
              const fStatus = itemStatuses[`formula:${idx}`];
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold text-sm text-slate-100">{f.name}</h4>
                    <VerificationBadge verification={fStatus} />
                  </div>
                  <SourceBadgeList
                    sources={f.sources}
                    hasAudio={Boolean(audioUrl)}
                    onSeekAudio={seekAudio}
                  />
                  <FormulaBlock latex={f.latex} />
                  {fStatus?.status === 'warning' && fStatus.issues.length > 0 && (
                    <p className="text-[11px] text-amber-300">
                      {fStatus.issues[0]!.message}
                    </p>
                  )}
                  <p className="text-xs text-slate-300">
                    <MathText text={f.meaning} />
                  </p>
                  <p className="text-xs text-slate-400">
                    <strong>Kullanım:</strong> <MathText text={f.whenToUse} />
                  </p>
                  {f.pitfall && (
                    <p className="text-xs text-amber-300/90">
                      <strong>Tuzak:</strong> <MathText text={f.pitfall} />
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
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-slate-100">Çözümlü Örnekler</h3>
          {guide.workedExamples.map((ex, idx) => {
            const open = Boolean(revealedExamples[idx]);
            const exStatus = itemStatuses[`example:${idx}`];
            return (
              <div
                key={idx}
                className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-semibold text-sm text-indigo-200">
                    Örnek {idx + 1}: {ex.title}
                  </h4>
                  <VerificationBadge verification={exStatus} />
                </div>
                <SourceBadgeList
                  sources={ex.sources}
                  hasAudio={Boolean(audioUrl)}
                  onSeekAudio={seekAudio}
                />
                <p className="text-sm text-slate-200">
                  <MathText text={ex.problemMarkdown} />
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setRevealedExamples((prev) => ({ ...prev, [idx]: !open }))
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 hover:text-emerald-200"
                >
                  {open ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                  {open ? 'Çözümü Gizle' : 'Çözümü Göster'}
                </button>
                {open && (
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 space-y-2 text-xs sm:text-sm">
                    <ol className="space-y-1.5 list-decimal list-inside text-slate-300">
                      {ex.steps.map((s, sIdx) => (
                        <li key={sIdx}>
                          <MathText text={s} />
                        </li>
                      ))}
                    </ol>
                    {exStatus?.status === 'warning' && exStatus.issues.length > 0 && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                        {exStatus.issues[0]!.message}
                      </div>
                    )}
                    <p className="font-semibold text-emerald-300">
                      Sonuç: <MathText text={ex.finalAnswer} />
                    </p>
                    <p className="text-xs text-slate-400 italic">
                      Altın Çıkarım: <MathText text={ex.takeaway} />
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Self-Test Questions */}
      {guide.selfTestQuestions.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-indigo-300" />
            <span>Kendini Sına</span>
          </h3>
          <div className="space-y-2.5">
            {guide.selfTestQuestions.map((q, idx) => {
              const revealed = Boolean(revealedChecks[idx]);
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm text-slate-200 font-medium">
                      {idx + 1}. <MathText text={q.question} />
                    </p>
                    <span className="text-[11px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {q.difficulty}
                    </span>
                  </div>
                  {q.hint && (
                    <p className="text-xs text-slate-400">
                      İpucu: <MathText text={q.hint} />
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedChecks((prev) => ({ ...prev, [idx]: !revealed }))
                    }
                    className="text-xs text-indigo-300 hover:text-indigo-200 font-medium"
                  >
                    {revealed ? 'Cevabı Gizle' : 'Cevabı Göster'}
                  </button>
                  {revealed && (
                    <p className="text-xs sm:text-sm text-emerald-200 bg-emerald-950/30 border border-emerald-500/30 rounded-lg p-3">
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
        <section className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" />
            <span>Eksikler ve Güvenilirlik Notları</span>
          </h3>
          <ul className="space-y-1 text-xs text-amber-200/90 list-disc list-inside">
            {guide.gapsAndWarnings.map((w, idx) => (
              <li key={idx}>
                <MathText text={w.message} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
