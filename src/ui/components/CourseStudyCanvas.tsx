import React from 'react';
import { FileUp, PenTool } from 'lucide-react';
import type { LectureGuideDocument } from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';
import { FormulaBlock, MathText } from '../math/index.js';

interface CourseStudyCanvasProps {
  session: SessionRecord | null;
  guide: LectureGuideDocument | null;
  onOpenSources: () => void;
  onEnableDraw: () => void;
}

/**
 * Rendered inside the `Deney` tab for any course that is not specifically
 * demonstrating eigenvalues/eigenvectors, using the lecture's own formulas
 * and concepts on the millimeter graph paper instead of forcing unrelated demos.
 */
export const CourseStudyCanvas: React.FC<CourseStudyCanvasProps> = ({
  session,
  guide,
  onOpenSources,
  onEnableDraw,
}) => {
  if (!session) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-center">
        <p className="text-sm text-[#525B6B] max-w-sm leading-relaxed">
          Çalışma kâğıdını açmak için sol taraftan bir ders oturumu seçin veya oluşturun.
        </p>
      </div>
    );
  }

  if (!guide) {
    return (
      <div className="h-full flex flex-col items-start justify-center p-6 sm:p-10 max-w-lg space-y-4">
        <p className="text-xs font-semibold text-[#153EFF] tabular-nums">
          Çalışma Kâğıdı · {session.courseName}
        </p>
        <h2 className="text-2xl font-bold tracking-tight text-[#0D0F14] leading-snug">
          Bu oturum için henüz işlenmiş ders notu yok.
        </h2>
        <p className="text-sm text-[#525B6B] leading-relaxed">
          Soldaki kaynak yükleme alanından ses kaydı, tahta fotoğrafı veya PDF ekleyip dersi işleyebilir; isterseniz bu milimetrik kâğıtta serbest el çizimi yapabilirsiniz.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex items-center gap-2 border border-[#153EFF] bg-[#153EFF] text-white px-4 py-2 text-xs font-semibold hover:bg-[#0F31D9] transition-colors"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kaynak Yüklemeye Git</span>
          </button>
          <button
            type="button"
            onClick={onEnableDraw}
            className="inline-flex items-center gap-2 border border-[#D8E2F8] bg-white text-[#0D0F14] px-4 py-2 text-xs font-semibold hover:border-[#153EFF] transition-colors"
          >
            <PenTool className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
            <span>Kâğıda Çiz</span>
          </button>
        </div>
      </div>
    );
  }

  const primaryFormulas = guide.formulaSheet.slice(0, 3);
  const firstConcept = guide.concepts[0];
  const firstSection = guide.sections[0];

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-10 pr-28 sm:pr-36 space-y-6">
      <div className="space-y-1.5 border-b border-[#153EFF]/20 pb-4 max-w-2xl">
        <p className="text-xs font-semibold text-[#153EFF]">
          Ders Çalışma Kâğıdı · {guide.meta.courseName}
        </p>
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0D0F14]">
          {guide.meta.lectureTitle}
        </h2>
        <p className="font-hand text-xl text-[#153EFF]">
          Kalem aracını seçip formüllerin yanına kendi çözüm adımlarınızı yazabilirsiniz.
        </p>
      </div>

      {primaryFormulas.length > 0 ? (
        <div className="space-y-5 max-w-2xl">
          {primaryFormulas.map((f, idx) => (
            <div key={idx} className="space-y-1.5 bg-white/85 border border-[#D8E2F8] p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0D0F14]">{f.name}</h3>
                <span className="font-mono-tech text-[11px] text-[#153EFF] tabular-nums">
                  {String(idx + 1).padStart(2, '0')}
                </span>
              </div>
              <FormulaBlock latex={f.latex} />
              <p className="text-xs text-[#525B6B] leading-relaxed">
                <MathText text={f.meaning} />
              </p>
            </div>
          ))}
        </div>
      ) : firstConcept ? (
        <div className="max-w-xl bg-white/85 border border-[#D8E2F8] p-5 space-y-2">
          <h3 className="text-sm font-bold text-[#0D0F14]">{firstConcept.term}</h3>
          <p className="text-sm text-[#0D0F14] leading-relaxed">
            <MathText text={firstConcept.plainExplanation} />
          </p>
          {firstConcept.formalDefinitionLatex && (
            <FormulaBlock latex={firstConcept.formalDefinitionLatex} />
          )}
        </div>
      ) : firstSection ? (
        <div className="max-w-xl bg-white/85 border border-[#D8E2F8] p-5 space-y-2">
          <h3 className="text-sm font-bold text-[#0D0F14]">
            {firstSection.order}. {firstSection.title}
          </h3>
          <p className="text-sm text-[#525B6B] leading-relaxed">
            <MathText text={firstSection.narrativeMarkdown} />
          </p>
        </div>
      ) : null}
    </div>
  );
};
