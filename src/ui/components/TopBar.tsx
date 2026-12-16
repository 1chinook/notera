import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeft,
  PenTool,
  Search,
  Settings,
  UploadCloud,
  X,
} from 'lucide-react';
import type { SessionRecord } from '../../core/storage/types.js';
import { extractWeekLabel, type SearchHit } from '../utils/workspace.js';

export type CenterMode = 'guide' | 'sources';

interface TopBarProps {
  session: SessionRecord | null;
  hasGuide: boolean;
  centerMode: CenterMode;
  onChangeCenterMode: (mode: CenterMode) => void;
  leftOpen: boolean;
  onToggleLeft: () => void;
  drawMode: boolean;
  onToggleDrawMode: () => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  searchHits: readonly SearchHit[];
  onSelectSearchHit: (hit: SearchHit) => void;
  onExportObsidian: () => Promise<void>;
  isExporting: boolean;
  exportMessage: string | null;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  session,
  hasGuide,
  centerMode,
  onChangeCenterMode,
  leftOpen,
  onToggleLeft,
  drawMode,
  onToggleDrawMode,
  focusMode,
  onToggleFocusMode,
  searchQuery,
  onChangeSearchQuery,
  searchHits,
  onSelectSearchHit,
  onExportObsidian,
  isExporting,
  exportMessage,
  onOpenSettings,
}) => {
  const [searchFocused, setSearchFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape' && searchFocused) {
        setSearchFocused(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchFocused]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const showSearchResults = searchFocused && searchQuery.trim().length >= 2;
  const weekLabel = session ? extractWeekLabel(session).label : '';

  return (
    <header className="h-[66px] shrink-0 bg-white border-b border-[#153EFF] px-4 sm:px-6 flex items-center justify-between gap-3 z-30">
      {/* Left: Tree toggle, bold lowercase electric blue logo, divider, course / week */}
      <div className="flex items-center gap-3 min-w-0">
        {!focusMode && (
          <button
            type="button"
            onClick={onToggleLeft}
            aria-expanded={leftOpen}
            aria-label="Ders ve konu ağacını aç/kapat"
            title="Ders ve Konu Ağacı"
            className={`p-1.5 transition-colors ${
              leftOpen ? 'text-[#153EFF]' : 'text-[#0D0F14] hover:text-[#153EFF]'
            }`}
          >
            <PanelLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <span
          translate="no"
          className="text-[24px] sm:text-[26px] font-extrabold tracking-[-0.04em] leading-none text-[#153EFF] lowercase select-none shrink-0"
        >
          notera
        </span>

        {session && (
          <>
            <span className="hidden sm:inline-block h-5 w-px bg-[#D8E2F8] shrink-0" aria-hidden="true" />
            <div className="hidden sm:flex items-center gap-1.5 text-xs min-w-0">
              <span className="font-semibold text-[#0D0F14] truncate max-w-[160px]">
                {session.courseName}
              </span>
              <span className="text-[#525B6B]">/</span>
              <span className="text-[#525B6B] truncate max-w-[150px]">
                {weekLabel === 'Genel' ? session.title : weekLabel}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Center: Quiet Architectural Live Search */}
      <div ref={containerRef} className="relative flex-1 max-w-xs sm:max-w-sm min-w-0">
        <div className="relative flex items-center border-b border-[#D8E2F8] focus-within:border-[#153EFF] transition-colors">
          <Search className="h-3.5 w-3.5 text-[#525B6B] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              onChangeSearchQuery(e.target.value);
              setSearchFocused(true);
            }}
            placeholder="Notlarda ara… (Ctrl+K)"
            aria-label="Notlarda ve transkriptte ara"
            className="w-full bg-transparent pl-2 pr-6 py-1.5 text-xs text-[#0D0F14] placeholder:text-[#525B6B]/70 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearchQuery('')}
              aria-label="Aramayı temizle"
              className="absolute right-0 p-1 text-[#525B6B] hover:text-[#0D0F14]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {showSearchResults && (
          <div
            role="listbox"
            aria-label="Arama sonuçları"
            className="absolute left-0 right-0 mt-1.5 max-h-80 overflow-y-auto border border-[#153EFF] bg-white shadow-lg divide-y divide-[#D8E2F8] z-50"
          >
            {searchHits.length === 0 ? (
              <p className="px-3.5 py-3 text-xs text-[#525B6B]">
                "{searchQuery}" için eşleşme bulunamadı.
              </p>
            ) : (
              searchHits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    onSelectSearchHit(hit);
                    setSearchFocused(false);
                  }}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#F2F7FF] transition-colors flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0D0F14] truncate">
                      {hit.title}
                    </span>
                    <span className="text-[10px] font-semibold text-[#153EFF] shrink-0">
                      {hit.kindLabel}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#525B6B] line-clamp-1">
                    {hit.snippet}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right: Line-icon Çiz, Odak, thin divider, and compact workspace tools */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {exportMessage && (
          <span
            aria-live="polite"
            title={exportMessage}
            className="hidden xl:inline-block text-[11px] font-medium text-[#153EFF] max-w-[160px] truncate"
          >
            {exportMessage}
          </span>
        )}

        <button
          type="button"
          onClick={onToggleDrawMode}
          aria-pressed={drawMode}
          aria-label="Çizim aracını aç/kapat"
          title="Çiz"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border transition-colors ${
            drawMode
              ? 'border-[#153EFF] bg-[#153EFF] text-white'
              : 'border-transparent text-[#0D0F14] hover:text-[#153EFF]'
          }`}
        >
          <PenTool className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Çiz</span>
        </button>

        <button
          type="button"
          onClick={onToggleFocusMode}
          aria-pressed={focusMode}
          aria-label={focusMode ? 'Odak modundan çık' : 'Odak modunu aç'}
          title={focusMode ? 'Odak Modundan Çık (Esc)' : 'Odak'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border transition-colors ${
            focusMode
              ? 'border-[#153EFF] bg-[#153EFF] text-white'
              : 'border-transparent text-[#0D0F14] hover:text-[#153EFF]'
          }`}
        >
          {focusMode ? (
            <Minimize2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">{focusMode ? 'Çık' : 'Odak'}</span>
        </button>

        <span className="h-5 w-px bg-[#D8E2F8]" aria-hidden="true" />

        {session && (
          <button
            type="button"
            onClick={() =>
              onChangeCenterMode(centerMode === 'guide' ? 'sources' : 'guide')
            }
            aria-label={
              centerMode === 'guide' ? 'Kaynak yükleme ekranını aç' : 'Ders anlatımına dön'
            }
            title={centerMode === 'guide' ? 'Kaynaklar & Yükleme' : 'Ders Anlatımı'}
            className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium transition-colors ${
              centerMode === 'sources'
                ? 'text-[#153EFF] underline underline-offset-4'
                : 'text-[#525B6B] hover:text-[#0D0F14]'
            }`}
          >
            {centerMode === 'guide' ? (
              <>
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">Kaynaklar</span>
              </>
            ) : (
              <>
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">Anlatım</span>
              </>
            )}
          </button>
        )}

        {session && hasGuide && (
          <button
            type="button"
            onClick={onExportObsidian}
            disabled={isExporting}
            aria-label="Obsidian kasasına aktar"
            title="Obsidian'a Aktar"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#0D0F14] hover:text-[#153EFF] disabled:opacity-45 transition-colors"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#153EFF]" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">Obsidian</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Ayarlar"
          title="Ayarlar"
          className="p-1.5 text-[#525B6B] hover:text-[#153EFF] transition-colors"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};
