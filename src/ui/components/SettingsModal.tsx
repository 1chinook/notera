import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
    <div
      className="fixed inset-0 z-50 bg-[#0D0F14]/35 flex items-center justify-center p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label="Uygulama Ayarları"
    >
      <div className="w-full max-w-lg border border-[#153EFF] bg-white p-6 space-y-5 shadow-xl text-[#0D0F14]">
        <div className="flex items-center justify-between border-b border-[#D8E2F8] pb-3">
          <h2 className="text-base font-bold text-[#0D0F14]">Uygulama Ayarları</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Ayarları kapat"
            className="text-[#525B6B] hover:text-[#153EFF]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div>
            <label htmlFor="settings-vault-dir" className="block text-xs font-semibold text-[#0D0F14] mb-1">
              Obsidian Kasa Klasörü (Vault Path)
            </label>
            <input
              id="settings-vault-dir"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={vaultDir}
              onChange={(e) => setVaultDir(e.target.value)}
              placeholder="C:\Users\...\Documents\ObsidianVault…"
              className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
            />
          </div>

          <label className="flex items-center justify-between gap-3 border-l-2 border-[#D8E2F8] bg-[#F7FAFF] px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-[#0D0F14]">
                Sentez bitince otomatik aktar
              </p>
              <p className="text-[11px] text-[#525B6B]">
                Kapalıyken Obsidian ihracı yalnızca tek tıkla manuel yapılır.
              </p>
            </div>
            <input
              type="checkbox"
              checked={autoExport}
              onChange={(e) => setAutoExport(e.target.checked)}
              className="h-4 w-4 accent-[#153EFF]"
            />
          </label>

          <div>
            <label htmlFor="settings-default-mode" className="block text-xs font-semibold text-[#0D0F14] mb-1">
              Varsayılan Sentez Modu
            </label>
            <select
              id="settings-default-mode"
              value={defaultMode}
              onChange={(e) => setDefaultMode(e.target.value as 'fast' | 'deep')}
              className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
            >
              <option value="deep">Derin (gemini-4-neon)</option>
              <option value="fast">Hızlı (gemini-4-hydrogen)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="settings-chunk-min" className="block text-xs text-[#525B6B] mb-1">
                Ses Parça Süresi (dk)
              </label>
              <input
                id="settings-chunk-min"
                type="number"
                min={5}
                max={28}
                value={chunkMinutes}
                onChange={(e) => setChunkMinutes(Number(e.target.value))}
                className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] tabular-nums focus:border-[#153EFF] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="settings-overlap-sec" className="block text-xs text-[#525B6B] mb-1">
                Parça Örtüşmesi (sn)
              </label>
              <input
                id="settings-overlap-sec"
                type="number"
                min={0}
                max={60}
                value={overlapSec}
                onChange={(e) => setOverlapSec(Number(e.target.value))}
                className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] tabular-nums focus:border-[#153EFF] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 border-l-2 border-[#D8E2F8] bg-[#F7FAFF] px-3.5 py-2.5 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-[#0D0F14]">
                Amfi ses temizleme filtresi
              </p>
              <p className="text-[11px] text-[#525B6B]">
                ffmpeg ile dip gürültüsünü azaltır ve ses seviyesini dengeler (16 kHz mono).
              </p>
            </div>
            <input
              type="checkbox"
              checked={audioDenoiseFilter}
              onChange={(e) => setAudioDenoiseFilter(e.target.checked)}
              className="h-4 w-4 accent-[#153EFF]"
            />
          </label>

          {health && (
            <div className="border-t border-[#D8E2F8] pt-3 text-[11px] text-[#525B6B] flex items-center justify-between">
              <span translate="no">GEMINI_API_KEY: {health.hasApiKey ? 'Tanımlı' : 'Eksik (.env)'}</span>
              <span>ffmpeg: {health.ffmpegAvailable ? 'Mevcut' : 'Bulunamadı'}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="border border-[#D8E2F8] px-4 py-2 text-xs text-[#525B6B] hover:border-[#153EFF] hover:text-[#0D0F14]"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
