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

const STATUS_BADGES: Record<StageStatus, { label: string; cls: string }> = {
  idle: { label: 'Bekliyor', cls: 'bg-slate-800 text-slate-300 border-slate-700' },
  running: {
    label: 'Çalışıyor',
    cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  completed: {
    label: 'Tamamlandı',
    cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  cached: {
    label: 'Önbellekten',
    cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
  skipped: { label: 'Atlandı', cls: 'bg-slate-800/70 text-slate-400 border-slate-700' },
  failed: { label: 'Hata', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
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
    setUploading('Ses dosyası yükleniyor...');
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
    setUploading(`${files.length} tahta fotoğrafı yükleniyor...`);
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
    setUploading('PDF yükleniyor ve sayfalar işleniyor...');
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

  return (
    <div className="space-y-6">
      {health && health.lanUrls.length > 0 && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Smartphone className="h-5 w-5 text-indigo-300 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-medium text-indigo-200">
                Telefondan Yerel Ağ Yüklemesi:
              </span>{' '}
              <span className="text-slate-300">
                Aynı Wi-Fi ağında telefon tarayıcısından{' '}
                {health.lanUrls.map((u) => (
                  <code
                    key={u}
                    className="mx-1 rounded bg-slate-900 px-1.5 py-0.5 text-indigo-300"
                  >
                    {u.replace(`:${health.port}`, ':5173')}
                  </code>
                ))}{' '}
                adresini açıp ses ve tahta fotoğrafı gönderebilirsiniz.
              </span>
            </div>
          </div>
          <span className="text-xs text-slate-400">
            ffmpeg: {health.ffmpegAvailable ? 'Hazır (20 dk parçalama)' : 'Yok (tek parça)'}
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {uploading && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-950/30 px-4 py-3 text-sm text-sky-200 flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          {uploading}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Audio card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-300 font-medium text-sm">
                <Mic className="h-4 w-4" />
                <span>Ders Ses Kaydı</span>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_BADGES[session.stages.transcript.status].cls}`}
              >
                {STATUS_BADGES[session.stages.transcript.status].label}
              </span>
            </div>
            {session.audio ? (
              <div className="text-xs text-slate-300 space-y-1">
                <p className="font-medium truncate">{session.audio.fileName}</p>
                <p className="text-slate-400">{formatBytes(session.audio.sizeBytes)}</p>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                .m4a, .mp3, .wav veya .ogg formatında ders kaydı yükleyin.
              </p>
            )}
          </div>
          <label className="cursor-pointer inline-flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition">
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

        {/* Boards card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-300 font-medium text-sm">
                <Camera className="h-4 w-4" />
                <span>Tahta Fotoğrafları</span>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_BADGES[session.stages.boards.status].cls}`}
              >
                {STATUS_BADGES[session.stages.boards.status].label}
              </span>
            </div>
            {session.boards.length > 0 ? (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {session.boards.slice(0, 6).map((b) => (
                  <img
                    key={b.id}
                    src={`/api/sessions/${session.id}/files/boards/${encodeURIComponent(b.storedName)}`}
                    alt={`Tahta ${b.orderIndex}`}
                    className="h-14 w-full object-cover rounded-lg border border-slate-700"
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Tahta fotoğrafları EXIF zamanına göre otomatik sıralanır.
              </p>
            )}
          </div>
          <label className="cursor-pointer inline-flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition">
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

        {/* Slides PDF card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sky-300 font-medium text-sm">
                <FileText className="h-4 w-4" />
                <span>Ders PDF / Slayt</span>
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border ${STATUS_BADGES[session.stages.slides.status].cls}`}
              >
                {STATUS_BADGES[session.stages.slides.status].label}
              </span>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Sayfa Aralığı (örn. 1-12, 15)
              </label>
              <input
                type="text"
                value={pageRange}
                onChange={(e) => setPageRange(e.target.value)}
                placeholder="1-12"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
              />
            </div>
            {session.slides && (
              <p className="text-xs text-slate-300 truncate">
                {session.slides.fileName} · {session.slides.renderedPages.length} sayfa hazır
              </p>
            )}
          </div>
          <label className="cursor-pointer inline-flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition">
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
      </div>

      {/* Synthesis Mode & Run Controls */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5" />
            <span>Sentez Modeli Seçimi</span>
          </div>
          <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('deep')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                synthesisMode === 'deep'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Derin (gemini-4-neon)
            </button>
            <button
              type="button"
              onClick={() => onChangeSynthesisMode('fast')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                synthesisMode === 'fast'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Hızlı (gemini-4-hydrogen)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label
            className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer"
            title="ffmpeg kuruluysa amfi gürültü filtresi ve ses dengeleme uygular"
          >
            <input
              type="checkbox"
              checked={audioDenoiseFilter}
              onChange={(e) => onChangeAudioDenoiseFilter(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-emerald-500"
            />
            <span>Amfi ses temizleme filtresi</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-indigo-500"
            />
            <RefreshCw className="h-3.5 w-3.5 text-slate-400" />
            Önbelleği Yoksay
          </label>

          <button
            type="button"
            disabled={!hasAnyInput || isRunning || Boolean(uploading)}
            onClick={() => onRunPipeline(forceRefresh)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition"
          >
            {isRunning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                İşleniyor...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Dersi İşle ve Anlat
              </>
            )}
          </button>
        </div>
      </div>

      {/* Stage summary row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        {(['boards', 'slides', 'transcript', 'guide'] as const).map((stage) => {
          const info = session.stages[stage];
          const titles = {
            boards: 'Tahta OCR',
            slides: 'Slayt Analizi',
            transcript: 'Ses Transkripti',
            guide: 'Ders Anlatımı',
          };
          return (
            <div
              key={stage}
              className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 flex items-center justify-between gap-2"
            >
              <div className="truncate">
                <p className="text-slate-400">{titles[stage]}</p>
                <p className="text-slate-200 truncate">
                  {info.detail || info.error || STATUS_BADGES[info.status].label}
                </p>
              </div>
              {info.status === 'completed' || info.status === 'cached' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};
