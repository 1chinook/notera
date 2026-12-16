import React from 'react';
import {
  Camera,
  FileText,
  Info,
  Mic,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { getBlockEditableText } from '../../core/board-ocr/merge.js';
import type {
  BoardsData,
  SlidesData,
  TranscriptData,
} from '../../core/lecture/cache-schemas.js';
import type {
  LectureGuideDocument,
  SourceTag,
} from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';
import { FormulaBlock, MathText } from '../math/index.js';
import {
  formatTimeClock,
  parseBoardNumberFromRef,
  parseSlidePageFromRef,
} from '../utils/workspace.js';

export type InspectorTabId = 'sources' | 'details' | string;

export interface InspectorSelection {
  source: SourceTag;
  contextTitle?: string;
}

/**
 * Extension hook reserved for IS-004 (interactive lecture Q&A assistant).
 * No fake chat UI is rendered unless a real extension tab is passed.
 */
export interface InspectorExtensionTab {
  id: string;
  label: string;
  render: () => React.ReactNode;
}

interface RightBoardSourcesProps {
  session: SessionRecord | null;
  guide: LectureGuideDocument | null;
  transcript: TranscriptData | null;
  boards: BoardsData | null;
  slides: SlidesData | null;
  selection: InspectorSelection | null;
  onSelectSource: (source: SourceTag, contextTitle?: string) => void;
  onClearSelection: () => void;
  currentAudioTimeSec: number;
  onSeekAudio: (seconds: number) => void;
  extraTabs?: readonly InspectorExtensionTab[];
}

export const RightBoardSources: React.FC<RightBoardSourcesProps> = ({
  session,
  guide,
  transcript,
  boards,
  slides,
  selection,
  onSelectSource,
  onClearSelection,
  currentAudioTimeSec,
  onSeekAudio,
  extraTabs = [],
}) => {
  if (!session) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-sm text-[#525B6B]">
        Tahta fotoğrafları, slaytlar ve zaman damgalı ses transkripti için bir oturum seçin.
      </div>
    );
  }

  const renderSelectionEvidence = () => {
    if (!selection) return null;
    const { source, contextTitle } = selection;

    if (source.type === 'board') {
      const boardNum = parseBoardNumberFromRef(source.ref);
      const uploadedBoard =
        (boardNum !== undefined
          ? session.boards.find((b) => b.orderIndex === boardNum)
          : undefined) ?? session.boards[0];
      const ocrItem =
        (boardNum !== undefined
          ? boards?.items.find((b) => b.boardIndex === boardNum)
          : undefined) ?? boards?.items[0];

      return (
        <div className="bg-white border border-[#153EFF] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#153EFF] flex items-center gap-1.5">
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{source.ref}</span>
              {contextTitle ? <span className="text-[#525B6B] font-normal">· {contextTitle}</span> : null}
            </p>
            <button
              type="button"
              onClick={onClearSelection}
              className="text-xs text-[#525B6B] hover:text-[#0D0F14]"
            >
              Tüm Kaynaklar
            </button>
          </div>
          {uploadedBoard ? (
            <img
              src={`/api/sessions/${session.id}/files/boards/${encodeURIComponent(uploadedBoard.storedName)}`}
              alt={source.ref}
              width={960}
              height={540}
              className="w-full h-auto max-h-72 object-contain border border-[#D8E2F8] bg-[#F7FAFF]"
            />
          ) : (
            <p className="text-xs text-[#525B6B]">Tahta görseli bulunamadı.</p>
          )}
          {ocrItem && (
            <div className="border-t border-[#D8E2F8] pt-3 space-y-2 text-xs text-[#0D0F14]">
              <p className="font-semibold">Tahta OCR Çıktısı — {ocrItem.document.title}</p>
              {ocrItem.document.blocks.map((block, idx) => {
                const text = getBlockEditableText(block);
                if (block.type === 'mathBlock') {
                  return <FormulaBlock key={idx} latex={text} />;
                }
                return (
                  <p key={idx} className="leading-relaxed">
                    <MathText text={text} />
                  </p>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (source.type === 'slide') {
      const pageNum = parseSlidePageFromRef(source.ref);
      const pageMeta =
        (pageNum !== undefined
          ? session.slides?.renderedPages.find((p) => p.pageNumber === pageNum)
          : undefined) ?? session.slides?.renderedPages[0];
      const pageAnalysis =
        (pageNum !== undefined
          ? slides?.pages.find((p) => p.pageNumber === pageNum)
          : undefined) ?? slides?.pages[0];

      return (
        <div className="bg-white border border-[#153EFF] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#153EFF] flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{source.ref}</span>
            </p>
            <button
              type="button"
              onClick={onClearSelection}
              className="text-xs text-[#525B6B] hover:text-[#0D0F14]"
            >
              Tüm Kaynaklar
            </button>
          </div>
          {pageMeta && (
            <img
              src={`/api/sessions/${session.id}/files/slide-pages/${encodeURIComponent(pageMeta.storedName)}`}
              alt={source.ref}
              width={pageMeta.width}
              height={pageMeta.height}
              className="w-full h-auto max-h-72 object-contain border border-[#D8E2F8] bg-white"
            />
          )}
          {pageAnalysis && (
            <div className="space-y-1.5 text-xs text-[#0D0F14]">
              <p className="font-semibold">{pageAnalysis.title}</p>
              <p className="text-[#525B6B]">
                <MathText text={pageAnalysis.summary} />
              </p>
              {pageAnalysis.formulasLatex.map((f, idx) => (
                <FormulaBlock key={idx} latex={f} />
              ))}
            </div>
          )}
        </div>
      );
    }

    if (source.type === 'derived_step') {
      return (
        <div className="bg-white border border-[#153EFF] p-5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold text-[#153EFF] flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ara Adım Açılımı: {source.ref}</span>
            </p>
            <button
              type="button"
              onClick={onClearSelection}
              className="text-[#525B6B] hover:text-[#0D0F14]"
            >
              Kapat
            </button>
          </div>
          <p className="text-[#0D0F14] leading-relaxed">
            Bu adım ses veya tahtada kısaltılmış bir geçişi sıfırdan anlaşılır kılmak için asistan tarafından açılan yardımcı ara adımdır.
          </p>
        </div>
      );
    }

    return (
      <div className="bg-white border border-[#153EFF] p-5 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold text-[#153EFF] flex items-center gap-1.5">
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ses Kaydı Referansı: {source.ref}</span>
          </p>
          <button
            type="button"
            onClick={onClearSelection}
            className="text-[#525B6B] hover:text-[#0D0F14]"
          >
            Kapat
          </button>
        </div>
        {contextTitle && <p className="text-[#525B6B]">{contextTitle}</p>}
      </div>
    );
  };

  return (
    <div className="h-full overflow-y-auto p-6 sm:p-8 pr-6 lg:pr-20 space-y-6">
      <div className="max-w-3xl space-y-6">
        {renderSelectionEvidence()}

        {/* Extension tabs reserved for IS-004 (no fake chat) */}
        {extraTabs.map((tab) => (
          <div key={tab.id} className="bg-white border border-[#D8E2F8] p-4">
            <p className="text-xs font-bold text-[#153EFF] mb-2">{tab.label}</p>
            {tab.render()}
          </div>
        ))}

        {/* Boards Grid */}
        <section className="bg-white border border-[#D8E2F8] p-5 space-y-3">
          <h3 className="text-xs font-bold text-[#0D0F14] flex items-center gap-1.5">
            <Camera className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
            <span>Tahta Fotoğrafları ({session.boards.length})</span>
          </h3>
          {session.boards.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {session.boards.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() =>
                    onSelectSource({ type: 'board', ref: `Tahta #${b.orderIndex}` }, 'Tahta Seçimi')
                  }
                  className="text-left border border-[#D8E2F8] hover:border-[#153EFF] bg-white transition-colors overflow-hidden"
                >
                  <img
                    src={`/api/sessions/${session.id}/files/boards/${encodeURIComponent(b.storedName)}`}
                    alt={`Tahta #${b.orderIndex}`}
                    width={480}
                    height={270}
                    className="w-full h-36 object-cover bg-[#F7FAFF]"
                  />
                  <div className="px-3 py-2 text-xs font-semibold text-[#0D0F14] border-t border-[#D8E2F8]">
                    Tahta #{b.orderIndex}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#525B6B]">Bu oturuma henüz tahta fotoğrafı eklenmemiş.</p>
          )}
        </section>

        {/* Slides */}
        <section className="bg-white border border-[#D8E2F8] p-5 space-y-3">
          <h3 className="text-xs font-bold text-[#0D0F14] flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
            <span>Ders Slaytları ({slides?.pages.length ?? 0})</span>
          </h3>
          {slides && slides.pages.length > 0 ? (
            <div className="space-y-3">
              {slides.pages.map((p) => (
                <button
                  key={p.pageNumber}
                  type="button"
                  onClick={() =>
                    onSelectSource({ type: 'slide', ref: `Slayt s. ${p.pageNumber}` }, p.title)
                  }
                  className="w-full text-left border border-[#D8E2F8] hover:border-[#153EFF] p-3 text-xs space-y-1 transition-colors"
                >
                  <p className="font-bold text-[#153EFF]">
                    Slayt s. {p.pageNumber} — {p.title}
                  </p>
                  <p className="text-[#525B6B] leading-relaxed">
                    <MathText text={p.summary} />
                  </p>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#525B6B]">İşlenmiş slayt sayfası yok.</p>
          )}
        </section>

        {/* Timestamped Transcript */}
        <section className="bg-white border border-[#D8E2F8] p-5 space-y-3">
          <h3 className="text-xs font-bold text-[#0D0F14] flex items-center gap-1.5">
            <Volume2 className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
            <span>Zaman Damgalı Transkript</span>
          </h3>
          {transcript && transcript.segments.length > 0 ? (
            <div className="divide-y divide-[#D8E2F8]">
              {transcript.segments.map((seg) => {
                const isActive =
                  currentAudioTimeSec >= seg.startSec &&
                  currentAudioTimeSec <= Math.max(seg.endSec, seg.startSec + 1);
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => onSeekAudio(seg.startSec)}
                    className={`w-full text-left py-2.5 px-2 text-xs leading-relaxed transition-colors ${
                      isActive
                        ? 'bg-[#F2F7FF] border-l-2 border-[#153EFF] text-[#0D0F14] font-medium'
                        : 'hover:bg-[#F7FAFF] text-[#0D0F14]'
                    }`}
                  >
                    <span className="font-mono-tech text-[11px] font-semibold text-[#153EFF] mr-2 tabular-nums">
                      {formatTimeClock(seg.startSec)}
                    </span>
                    <span>{seg.text}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#525B6B]">Ses transkripti henüz oluşturulmamış.</p>
          )}
        </section>

        {/* Math verification summary */}
        {guide?.mathVerification && (
          <section className="bg-white border border-[#D8E2F8] p-5 space-y-2 text-xs">
            <p className="font-bold text-[#0D0F14] flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
              <span>Kesinlik Katmanı — Sembolik Matematik Özeti</span>
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 tabular-nums">
              <div>
                <span className="text-[#525B6B] block">İncelenen</span>
                <strong className="text-[#0D0F14]">{guide.mathVerification.checkedExpressions}</strong>
              </div>
              <div>
                <span className="text-[#525B6B] block">Sembolik Onay</span>
                <strong className="text-[#153EFF]">{guide.mathVerification.symbolicVerifiedCount}</strong>
              </div>
              <div>
                <span className="text-[#525B6B] block">KaTeX Hatası</span>
                <strong className="text-[#0D0F14]">{guide.mathVerification.katexErrorCount}</strong>
              </div>
              <div>
                <span className="text-[#525B6B] block">Çelişki</span>
                <strong className="text-[#0D0F14]">{guide.mathVerification.symbolicMismatchCount}</strong>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
