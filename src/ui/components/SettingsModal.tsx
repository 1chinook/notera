import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { AppSettings } from '../../core/storage/types.js';
import type { HealthResponse } from '../api.js';

interface SettingsModalProps {
  settings: AppSettings;
  health: HealthResponse | null;
  onSave: (patch: Partial<AppSettings>) => Promise<void>;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  health,
  onSave,
  onClose,
}) => {
  const [vaultDir, setVaultDir] = useState(settings.obsidianVaultDir);
  const [autoExport, setAutoExport] = useState(settings.autoExportObsidian);
  const [defaultMode, setDefaultMode] = useState(settings.defaultSynthesisMode);
  const [chunkMinutes, setChunkMinutes] = useState(settings.audioChunkMinutes);
  const [overlapSec, setOverlapSec] = useState(settings.audioOverlapSec);
  const [audioDenoiseFilter, setAudioDenoiseFilter] = useState(
    settings.audioDenoiseFilter,
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        obsidianVaultDir: vaultDir.trim(),
        autoExportObsidian: autoExport,
        defaultSynthesisMode: defaultMode,
        audioChunkMinutes: chunkMinutes,
        audioOverlapSec: overlapSec,
        audioDenoiseFilter,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-100">Uygulama Ayarları</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Obsidian Kasa Klasörü (Vault Path)
            </label>
            <input
              type="text"
              value={vaultDir}
              onChange={(e) => setVaultDir(e.target.value)}
              placeholder="C:\Users\...\Documents\ObsidianVault"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200"
            />
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-slate-200">
                Sentez bitince otomatik aktar
              </p>
              <p className="text-[11px] text-slate-400">
                Kapalıyken Obsidian ihracı yalnızca tek tıkla manuel yapılır.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoExport}
              onChange={(e) => setAutoExport(e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-indigo-500"
            />
          </label>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Varsayılan Sentez Modu
            </label>
            <select
              value={defaultMode}
              onChange={(e) => setDefaultMode(e.target.value as 'fast' | 'deep')}
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200"
            >
              <option value="deep">Derin (gemini-4-neon)</option>
              <option value="fast">Hızlı (gemini-4-hydrogen)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Ses Parça Süresi (dk)
              </label>
              <input
                type="number"
                min={5}
                max={28}
                value={chunkMinutes}
                onChange={(e) => setChunkMinutes(Number(e.target.value))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Parça Örtüşmesi (sn)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={overlapSec}
                onChange={(e) => setOverlapSec(Number(e.target.value))}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-medium text-slate-200">
                Amfi ses temizleme filtresi
              </p>
              <p className="text-[11px] text-slate-400">
                ffmpeg ile dip gürültüsünü azaltır ve ses seviyesini dengeler (16 kHz mono).
              </p>
            </div>
            <input
              type="checkbox"
              checked={audioDenoiseFilter}
              onChange={(e) => setAudioDenoiseFilter(e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-indigo-500"
            />
          </label>

          {health && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 flex items-center justify-between">
              <span>GEMINI_API_KEY: {health.hasApiKey ? 'Tanımlı' : 'Eksik (.env)'}</span>
              <span>ffmpeg: {health.ffmpegAvailable ? 'Mevcut' : 'Bulunamadı'}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? 'Kaydediliyor...' : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
