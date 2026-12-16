import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  FileText,
  FolderPlus,
  Plus,
  Settings,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { SynthesisMode } from '../core/lecture/cache-schemas.js';
import type {
  AppSettings,
  CourseRecord,
  SessionRecord,
} from '../core/storage/types.js';
import {
  api,
  type HealthResponse,
  type SessionArtifactsResponse,
} from './api.js';
import { GuideReader } from './components/GuideReader.js';
import { SettingsModal } from './components/SettingsModal.js';
import { UploadPanel } from './components/UploadPanel.js';

type ActiveTab = 'sources' | 'guide' | 'raw';

export const App: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [artifacts, setArtifacts] = useState<SessionArtifactsResponse | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('sources');
  const [synthesisMode, setSynthesisMode] = useState<SynthesisMode>('deep');
  const [audioDenoiseFilter, setAudioDenoiseFilter] = useState<boolean>(true);
  const [isRunning, setIsRunning] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const [newCourseName, setNewCourseName] = useState('');
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionCourseId, setNewSessionCourseId] = useState('');

  const loadBootstrap = useCallback(async () => {
    try {
      const [h, s, c, sess] = await Promise.all([
        api.getHealth(),
        api.getSettings(),
        api.listCourses(),
        api.listSessions(),
      ]);
      setHealth(h);
      setSettings(s);
      setSynthesisMode(s.defaultSynthesisMode);
      setAudioDenoiseFilter(s.audioDenoiseFilter);
      setCourses(c);
      setSessions(sess);
      if (c.length > 0 && !newSessionCourseId) {
        setNewSessionCourseId(c[0]!.id);
      }
      if (sess.length > 0 && !selectedSessionId) {
        setSelectedSessionId(sess[0]!.id);
      }
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Sunucu bağlantısı kurulamadı.',
      );
    }
  }, [newSessionCourseId, selectedSessionId]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const loadArtifacts = useCallback(async (sessionId: string) => {
    try {
      const res = await api.getArtifacts(sessionId);
      setArtifacts(res);
      setSynthesisMode(res.session.synthesisMode);
      setAudioDenoiseFilter(res.session.audioDenoiseFilter);
      setExportMessage(null);
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Oturum detayları yüklenemedi.',
      );
    }
  }, []);

  useEffect(() => {
    if (selectedSessionId) {
      void loadArtifacts(selectedSessionId);
    } else {
      setArtifacts(null);
    }
  }, [selectedSessionId, loadArtifacts]);

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseName.trim()) return;
    setGlobalError(null);
    try {
      const created = await api.createCourse({ name: newCourseName.trim() });
      setCourses((prev) => [...prev, created]);
      setNewSessionCourseId(created.id);
      setNewCourseName('');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Ders oluşturulamadı.');
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionTitle.trim() || !newSessionCourseId) return;
    setGlobalError(null);
    try {
      const created = await api.createSession({
        courseId: newSessionCourseId,
        title: newSessionTitle.trim(),
        synthesisMode,
      });
      setSessions((prev) => [created, ...prev]);
      setSelectedSessionId(created.id);
      setNewSessionTitle('');
      setActiveTab('sources');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Oturum oluşturulamadı.');
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    setGlobalError(null);
    try {
      await api.deleteSession(sessionId);
      const remaining = sessions.filter((s) => s.id !== sessionId);
      setSessions(remaining);
      if (selectedSessionId === sessionId) {
        setSelectedSessionId(remaining[0]?.id ?? null);
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Oturum silinemedi.');
    }
  };

  const handleSessionUpdated = (updated: SessionRecord) => {
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setArtifacts((prev) => (prev ? { ...prev, session: updated } : prev));
  };

  const handleRunPipeline = async (forceRefresh: boolean) => {
    if (!selectedSessionId) return;
    setGlobalError(null);
    setIsRunning(true);
    try {
      const res = await api.runPipeline(selectedSessionId, {
        synthesisMode,
        audioDenoiseFilter,
        ...(forceRefresh
          ? { forceStages: ['boards', 'slides', 'transcript', 'guide'] }
          : {}),
      });
      setSessions((prev) =>
        prev.map((s) => (s.id === res.session.id ? res.session : s)),
      );
      setArtifacts({
        session: res.session,
        guide: res.guide,
        transcript: res.transcript,
        boards: res.boards,
        slides: res.slides,
      });
      if (res.autoExportedPath) {
        setExportMessage(`Otomatik aktarıldı: ${res.autoExportedPath}`);
      }
      setActiveTab('guide');
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Ders işleme sırasında hata oluştu.',
      );
      await loadArtifacts(selectedSessionId);
    } finally {
      setIsRunning(false);
    }
  };

  const handleExportObsidian = async () => {
    if (!selectedSessionId) return;
    setGlobalError(null);
    setIsExporting(true);
    try {
      const res = await api.exportObsidian(selectedSessionId);
      handleSessionUpdated(res.session);
      setExportMessage(`Aktarıldı (${res.assetCount} görsel): ${res.markdownPath}`);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Obsidian aktarımı başarısız.');
    } finally {
      setIsExporting(false);
    }
  };

  const selectedSession = artifacts?.session ?? null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-80 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-900/50 p-4 flex flex-col gap-5 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight">chalk-cast</h1>
              <p className="text-[11px] text-slate-400">Yerel Ders Asistanı</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            title="Ayarlar"
            className="rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-300 hover:text-white"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>

        {/* Add Course */}
        <form onSubmit={handleCreateCourse} className="space-y-2">
          <label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
            Ders Ekle
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newCourseName}
              onChange={(e) => setNewCourseName(e.target.value)}
              placeholder="Örn: Lineer Cebir"
              className="flex-1 rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <FolderPlus className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Add Session */}
        <form onSubmit={handleCreateSession} className="space-y-2">
          <label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
            Yeni Ders Oturumu
          </label>
          <select
            value={newSessionCourseId}
            onChange={(e) => setNewSessionCourseId(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200"
          >
            {courses.length === 0 && <option value="">Önce ders ekleyin</option>}
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newSessionTitle}
              onChange={(e) => setNewSessionTitle(e.target.value)}
              placeholder="Örn: Hafta 4 — Özdeğerler"
              className="flex-1 rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={!newSessionCourseId || !newSessionTitle.trim()}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-2.5 py-1.5 text-xs text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Session List */}
        <div className="flex-1 overflow-y-auto space-y-1.5">
          <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
            Oturumlar ({sessions.length})
          </p>
          {sessions.map((s) => {
            const active = s.id === selectedSessionId;
            return (
              <div
                key={s.id}
                className={`group rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition ${
                  active
                    ? 'border-indigo-500/50 bg-indigo-950/40 text-white'
                    : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-700'
                }`}
                onClick={() => setSelectedSessionId(s.id)}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{s.title}</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {s.courseName} · {s.boards.length} tahta
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteSession(s.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 p-1"
                  title="Oturumu sil"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 md:p-8 max-w-5xl w-full mx-auto space-y-6">
        {globalError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
            {globalError}
          </div>
        )}

        {!selectedSession ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center space-y-3">
            <UploadCloud className="h-10 w-10 text-indigo-400 mx-auto" />
            <h2 className="text-lg font-semibold">Başlamak için bir ders ve oturum oluşturun</h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Sol panelden ders adını ekledikten sonra yeni bir oturum oluşturup ses kaydı,
              tahta fotoğrafları ve ders slaytlarınızı yükleyebilirsiniz.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <p className="text-xs text-indigo-300 font-medium">
                  {selectedSession.courseName}
                </p>
                <h2 className="text-xl font-bold text-slate-100">
                  {selectedSession.title}
                </h2>
              </div>

              <div className="inline-flex rounded-xl bg-slate-900 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('sources')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    activeTab === 'sources'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Kaynaklar & İşleme
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('guide')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    activeTab === 'guide'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Ders Anlatımı
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('raw')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    activeTab === 'raw'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Transkript & Tahtalar
                </button>
              </div>
            </div>

            {activeTab === 'sources' && (
              <UploadPanel
                session={selectedSession}
                health={health}
                synthesisMode={synthesisMode}
                onChangeSynthesisMode={setSynthesisMode}
                audioDenoiseFilter={audioDenoiseFilter}
                onChangeAudioDenoiseFilter={setAudioDenoiseFilter}
                onSessionUpdated={handleSessionUpdated}
                onRunPipeline={handleRunPipeline}
                isRunning={isRunning}
              />
            )}

            {activeTab === 'guide' && (
              artifacts?.guide ? (
                <GuideReader
                  session={selectedSession}
                  guide={artifacts.guide}
                  onExportObsidian={handleExportObsidian}
                  isExporting={isExporting}
                  exportMessage={exportMessage}
                />
              ) : (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
                  Henüz sentezlenmiş ders anlatımı yok. Kaynakları yükleyip{' '}
                  <strong className="text-slate-200">Dersi İşle ve Anlat</strong> butonuna
                  tıklayın.
                </div>
              )
            )}

            {activeTab === 'raw' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
                  <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-emerald-300" />
                    Ses Transkripti
                  </h3>
                  {artifacts?.transcript ? (
                    <div className="space-y-2 max-h-80 overflow-y-auto text-xs text-slate-300">
                      {artifacts.transcript.segments.map((seg) => (
                        <p key={seg.id} className="leading-relaxed">
                          <span className="text-indigo-300 font-mono mr-2">
                            [{Math.floor(seg.startSec / 60)}:
                            {String(Math.floor(seg.startSec % 60)).padStart(2, '0')}]
                          </span>
                          {seg.text}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">Henüz ses transkripti yok.</p>
                  )}
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
                  <h3 className="text-sm font-semibold text-slate-200">
                    Çözümlenen Tahtalar ({artifacts?.boards?.items.length ?? 0})
                  </h3>
                  {artifacts?.boards?.items.length ? (
                    <div className="space-y-3">
                      {artifacts.boards.items.map((item) => (
                        <div
                          key={item.boardId}
                          className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-1"
                        >
                          <p className="font-semibold text-amber-300">
                            Tahta {item.boardIndex}: {item.document.title} ({item.modelId})
                          </p>
                          <p className="text-slate-400">
                            {item.document.blocks.length} blok · {item.document.warnings.length}{' '}
                            uyarı
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">Henüz tahta OCR çıktısı yok.</p>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {showSettings && settings && (
        <SettingsModal
          settings={settings}
          health={health}
          onSave={async (patch) => {
            const updated = await api.updateSettings(patch);
            setSettings(updated);
            setSynthesisMode(updated.defaultSynthesisMode);
            setAudioDenoiseFilter(updated.audioDenoiseFilter);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};
