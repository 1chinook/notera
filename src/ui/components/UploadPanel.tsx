import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cpu,
  FileText,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import { formatBytes } from '../../core/board-ocr/merge.js';
import type { SynthesisMode } from '../../core/lecture/cache-schemas.js';
import { parsePageRange } from '../../core/pdf/page-range.js';
import { openPdfDocument, renderPdfPagesCompact } from '../../core/pdf/renderer.js';
import type { SessionRecord, StageStatus } from '../../core/storage/types.js';
import { api, type HealthResponse } from '../api.js';
import { ensurePdfWorkerConfigured } from '../pdf/initWorker.js';

interface UploadPanelProps {
  session: SessionRecord;
  health: HealthResponse | null;
  synthesisMode: SynthesisMode;
  onChangeSynthesisMode: (mode: SynthesisMode) => void;
  audioDenoiseFilter: boolean;
  onChangeAudioDenoiseFilter: (enabled: boolean) => void;
  onSessionUpdated: (session: SessionRecord) => void;
  onRunPipeline: (forceRefresh: boolean) => Promise<void>;
  isRunning: boolean;
}

const STATUS_LABELS: Record<StageStatus, { label: string; cls: string }> = {
  idle: { label: 'Bekliyor', cls: 'text-[#525B6B]' },
  running: { label: 'Çalışıyor', cls: 'text-[#153EFF]' },
  completed: { label: 'Hazır', cls: 'text-[#153EFF]' },
  cached: { label: 'Önbellekten', cls: 'text-[#153EFF]' },
  skipped: { label: 'Atlandı', cls: 'text-[#525B6B]' },
  failed: { label: 'Hata', cls: 'text-[#92400E]' },
};

export const UploadPanel: React.FC<UploadPanelProps> = ({
  session,
  health,
  synthesisMode,
  onChangeSynthesisMode,
  audioDenoiseFilter,
  onChangeAudioDenoiseFilter,
  onSessionUpdated,
  onRunPipeline,
  isRunning,
}) => {
  const [uploading, setUploading] = useState<string | null>(null);
  const [pageRange, setPageRange] = useState(session.slides?.pageRange || '1-10');
  const [forceRefresh, setForceRefresh] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAudioChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploading('Ses dosyası yükleniyor…');
    try {
      const updated = await api.uploadAudio(session.id, file);
      onSessionUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ses yüklenemedi.');
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  const handleBoardsChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    setErrorMsg(null);
    setUploading(`${files.length} tahta fotoğrafı yükleniyor…`);
    try {
      const updated = await api.uploadBoards(session.id, files);
      onSessionUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tahta fotoğrafları yüklenemedi.');
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  const handlePdfChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploading('PDF yükleniyor ve sayfalar işleniyor…');
    try {
      ensurePdfWorkerConfigured();
      await api.uploadSlidesPdf(session.id, file, pageRange);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdfDoc = await openPdfDocument({ type: 'bytes', data: bytes });
      const effectiveRange = pageRange.trim() || `1-${Math.min(12, pdfDoc.numPages)}`;
      const pageNums = parsePageRange(effectiveRange, pdfDoc.numPages);
      const targetPages =
        pageNums.length > 0
          ? pageNums
          : Array.from(
              { length: Math.min(12, pdfDoc.numPages) },
              (_, idx) => idx + 1,
            );
      const rendered = await renderPdfPagesCompact(pdfDoc, targetPages, {
        maxWidth: 1280,
        jpegQuality: 0.8,
      });
      const updated = await api.saveRenderedSlidePages(
        session.id,
        effectiveRange,
        rendered.map((r) => ({
          pageNumber: r.pageNumber,
          base64Data: r.base64Data,
          mimeType: r.mimeType,
          width: r.width,
          height: r.height,
        })),
      );
      onSessionUpdated(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF işlenemedi.');
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  const hasAnyInput =
    Boolean(session.audio) ||
    session.boards.length > 0 ||
    (session.slides?.renderedPages.length ?? 0) > 0;

  const uiPort =
    typeof window !== 'undefined' && window.location.port
      ? window.location.port
      : '3004';

  return (
    <div className="space-y-6 text-[#0D0F14]">
      <div className="space-y-1.5 border-b border-[#D8E2F8] pb-4">
        <p className="text-xs font-semibold text-[#153EFF]">{session.courseName}</p>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#0D0F14]">
          {session.title}
        </h1>
        <p className="text-xs text-[#525B6B] leading-relaxed">
          Ses kaydı, tahta fotoğrafları veya ders PDF&apos;ini yükleyip ders anlatımını oluşturun.
        </p>
      </div>

      {health && health.lanUrls.length > 0 && (
        <div className="border-l-2 border-[#153EFF] bg-[#F7FAFF] px-4 py-3 space-y-1">
          <div className="flex items-start gap-2.5 text-xs">
            <Smartphone className="h-4 w-4 text-[#153EFF] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="font-bold text-[#0D0F14]">Telefondan Yerel Ağ Yüklemesi</p>
              <p className="text-[#525B6B] break-words">
                Aynı Wi-Fi ağında telefon tarayıcısından{' '}
                {health.lanUrls.map((u) => (
                  <code
                    key={u}
                    translate="no"
                    className="font-mono-tech text-[#153EFF] break-all mr-1"
                  >
                    {u.replace(`:${health.port}`, `:${uiPort}`)}
                  </code>
                ))}{' '}
                adresini açıp ses ve tahta fotoğrafı gönderebilirsiniz.
              </p>
              <p className="text-[11px] text-[#525B6B]">
                ffmpeg: {health.ffmpegAvailable ? 'Hazır (20 dk parçalama)' : 'Yok (tek parça)'}
              </p>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="border-l-2 border-[#92400E] bg-[#FFFBEB] px-4 py-3 text-xs text-[#0D0F14]">
          {errorMsg}
        </div>
      )}

      {uploading && (
        <div aria-live="polite" className="border-l-2 border-[#153EFF] bg-[#F2F7FF] px-4 py-3 text-xs text-[#153EFF] flex items-center gap-2 font-medium">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{uploading}</span>
        </div>
      )}

      {/* Clean horizontal sections for Audio, Boards, PDF (no card clutter) */}
      <div className="divide-y divide-[#D8E2F8] border-t border-b border-[#D8E2F8]">
        {/* Audio */}
        <div className="py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0D0F14]">
              <Mic className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
              <span>Ders Ses Kaydı</span>
              <span className={`font-semibold ${STATUS_LABELS[session.stages.transcript.status].cls}`}>
                · {STATUS_LABELS[session.stages.transcript.status].label}
              </span>
            </div>
            {session.audio ? (
              <p className="text-xs text-[#525B6B] truncate">
                {session.audio.fileName} ({formatBytes(session.audio.sizeBytes)})
              </p>
            ) : (
              <p className="text-xs text-[#525B6B]">.m4a, .mp3, .wav veya .ogg ses dosyası seçin.</p>
            )}
          </div>
          <label className="cursor-pointer border border-[#153EFF] bg-white hover:bg-[#153EFF] hover:text-white text-[#153EFF] px-3 py-1.5 text-xs font-semibold transition-colors">
            {session.audio ? 'Ses Kaydını Değiştir' : 'Ses Dosyası Seç'}
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={handleAudioChange}
              disabled={Boolean(uploading) || isRunning}
            />
          </label>
        </div>

        {/* Boards */}
        <div className="py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0D0F14]">
              <Camera className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
              <span>Tahta Fotoğrafları ({session.boards.length})</span>
              <span className={`font-semibold ${STATUS_LABELS[session.stages.boards.status].cls}`}>
                · {STATUS_LABELS[session.stages.boards.status].label}
              </span>
            </div>
            <p className="text-xs text-[#525B6B]">
              {session.boards.length > 0
                ? `${session.boards.length} fotoğraf EXIF sırasıyla hazır.`
                : 'Tahta fotoğrafları EXIF zamanına göre otomatik sıralanır.'}
            </p>
          </div>
          <label className="cursor-pointer border border-[#153EFF] bg-white hover:bg-[#153EFF] hover:text-white text-[#153EFF] px-3 py-1.5 text-xs font-semibold transition-colors">
            Fotoğraf Ekle ({session.boards.length})
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleBoardsChange}
              disabled={Boolean(uploading) || isRunning}
            />
          </label>
        </div>

        {/* PDF Slides */}
        <div className="py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0D0F14]">
                <FileText className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
                <span>Ders PDF / Slayt</span>
                <span className={`font-semibold ${STATUS_LABELS[session.stages.slides.status].cls}`}>
                  · {STATUS_LABELS[session.stages.slides.status].label}
                </span>
              </div>
              {session.slides && (
                <p className="text-xs text-[#525B6B] truncate">
                  {session.slides.fileName} · {session.slides.renderedPages.length} sayfa hazır
                </p>
              )}
            </div>
            <label className="cursor-pointer border border-[#153EFF] bg-white hover:bg-[#153EFF] hover:text-white text-[#153EFF] px-3 py-1.5 text-xs font-semibold transition-colors">
              {session.slides ? 'PDF Güncelle' : 'PDF Seç'}
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={handlePdfChange}
                disabled={Boolean(uploading) || isRunning}
              />
            </label>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="pdf-page-range" className="text-[#525B6B] shrink-0">
              Sayfa Aralığı:
            </label>
            <input
              id="pdf-page-range"
              type="text"
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              placeholder="1-12"
              className="w-32 border-b border-[#D8E2F8] bg-transparent px-1 py-0.5 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Synthesis Mode & Run Controls */}
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#0D0F14] flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
            <span>Sentez Modeli</span>
          </div>
          <div className="inline-flex border border-[#D8E2F8] bg-white">
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('deep')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                synthesisMode === 'deep'
                  ? 'bg-[#153EFF] text-white'
                  : 'text-[#525B6B] hover:text-[#0D0F14]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Derin (gemini-4-neon)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('fast')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border-l border-[#D8E2F8] transition-colors ${
                synthesisMode === 'fast'
                  ? 'bg-[#153EFF] text-white'
                  : 'text-[#525B6B] hover:text-[#0D0F14]'
              }`}
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hızlı (gemini-4-hydrogen)</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 text-xs text-[#0D0F14]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={audioDenoiseFilter}
              onChange={(e) => onChangeAudioDenoiseFilter(e.target.checked)}
              className="accent-[#153EFF]"
            />
            <span>Amfi ses temizleme filtresi</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
              className="accent-[#153EFF]"
            />
            <RefreshCw className="h-3.5 w-3.5 text-[#525B6B]" aria-hidden="true" />
            <span>Önbelleği yoksay</span>
          </label>
        </div>

        <button
          type="button"
          disabled={!hasAnyInput || isRunning || Boolean(uploading)}
          onClick={() => onRunPipeline(forceRefresh)}
          className="w-full inline-flex items-center justify-center gap-2 bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-40 disabled:cursor-not-allowed px-5 py-2.5 text-xs font-semibold text-white transition-colors"
        >
          {isRunning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>İşleniyor…</span>
            </>
          ) : (
            <>
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>Dersi İşle ve Anlat</span>
            </>
          )}
        </button>
      </div>

      {/* Stage summary row */}
      <div className="grid grid-cols-2 gap-3 text-xs border-t border-[#D8E2F8] pt-4">
        {(['boards', 'slides', 'transcript', 'guide'] as const).map((stage) => {
          const info = session.stages[stage];
          const titles = {
            boards: 'Tahta OCR',
            slides: 'Slayt Analizi',
            transcript: 'Ses Transkripti',
            guide: 'Ders Anlatımı',
          };
          return (
            <div key={stage} className="border-l-2 border-[#D8E2F8] pl-2.5 py-0.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[#525B6B]">{titles[stage]}</p>
                <p className="text-[#0D0F14] font-medium truncate">
                  {info.detail || info.error || STATUS_LABELS[info.status].label}
                </p>
              </div>
              {info.status === 'completed' || info.status === 'cached' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#153EFF] shrink-0" aria-hidden="true" />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};
