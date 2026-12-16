import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BookOpen, FolderPlus, Plus } from 'lucide-react';
import type { SynthesisMode } from '../core/lecture/cache-schemas.js';
import type { SourceTag } from '../core/lecture/guide-schema.js';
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
import {
  AudioPlayerBar,
  type AudioPlayerHandle,
} from './components/AudioPlayerBar.js';
import { CourseStudyCanvas } from './components/CourseStudyCanvas.js';
import {
  CreateEntityModal,
  type CreateModalKind,
} from './components/CreateEntityModal.js';
import { DrawingLayer } from './components/DrawingLayer.js';
import { EigenvectorCanvas } from './components/EigenvectorCanvas.js';
import { ExamWorkspace } from './components/ExamWorkspace.js';
import { ExperimentPredictBar } from './components/ExperimentPredictBar.js';
import { GuideReader } from './components/GuideReader.js';
import { InlineLambdaRuler } from './components/InlineLambdaRuler.js';
import { LeftSidebar } from './components/LeftSidebar.js';
import {
  RightBoardSources,
  type InspectorSelection,
} from './components/RightBoardSources.js';
import { SettingsModal } from './components/SettingsModal.js';
import { TopBar, type CenterMode } from './components/TopBar.js';
import { UploadPanel } from './components/UploadPanel.js';
import { FormulaBlock, MathText } from './math/index.js';
import {
  DEFAULT_LAMBDA,
  evaluateEigenvectorState,
  isEigenvectorSession,
  type EigenvectorPreset,
} from './utils/eigenvector-lab.js';
import { loadExamStore, type ExamStoreState } from './utils/exam-engine.js';
import {
  buildCourseTree,
  buildGuideOutline,
  extractAudioTimelineMarkers,
  loadLastSessionId,
  loadScrollPosition,
  saveLastSessionId,
  saveScrollPosition,
  searchLectureWorkspace,
  type SearchHit,
} from './utils/workspace.js';

export type RightNotebookTab = 'experiment' | 'board' | 'exam';

export const App: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [artifacts, setArtifacts] = useState<SessionArtifactsResponse | null>(
    null,
  );

  const [centerMode, setCenterMode] = useState<CenterMode>('sources');
  const [rightTab, setRightTab] = useState<RightNotebookTab>('experiment');
  const [synthesisMode, setSynthesisMode] = useState<SynthesisMode>('deep');
  const [audioDenoiseFilter, setAudioDenoiseFilter] = useState<boolean>(true);
  const [isRunning, setIsRunning] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);

  const [leftOpen, setLeftOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [drawMode, setDrawMode] = useState(false);

  const [lambda, setLambda] = useState<number>(DEFAULT_LAMBDA);
  const [preset, setPreset] = useState<EigenvectorPreset>('oblique');

  const [examStore, setExamStore] = useState<ExamStoreState>(() => loadExamStore());
  const [boardSelection, setBoardSelection] =
    useState<InspectorSelection | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeAnchorId, setActiveAnchorId] = useState<string | null>(null);
  const [currentAudioTimeSec, setCurrentAudioTimeSec] = useState(0);

  const [showSettings, setShowSettings] = useState(false);
  const [createModal, setCreateModal] = useState<{
    kind: CreateModalKind;
    defaultCourseId?: string;
  } | null>(null);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const audioPlayerRef = useRef<AudioPlayerHandle | null>(null);
  const bootstrappedRef = useRef(false);

  // Restore/load initial bootstrap once
  useEffect(() => {
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    const run = async () => {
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

        const rememberedId = loadLastSessionId();
        const readyFallback = sess.find(
          (item) =>
            item.stages.guide.status === 'completed' ||
            item.stages.guide.status === 'cached',
        );
        const initialSession =
          (rememberedId && sess.find((item) => item.id === rememberedId)) ||
          readyFallback ||
          sess[0] ||
          null;
        if (initialSession) {
          setSelectedSessionId(initialSession.id);
        }
      } catch (err) {
        setGlobalError(
          err instanceof Error ? err.message : 'Sunucu bağlantısı kurulamadı.',
        );
      }
    };
    void run();
  }, []);

  const loadArtifacts = useCallback(async (sessionId: string) => {
    try {
      const res = await api.getArtifacts(sessionId);
      setArtifacts(res);
      setSynthesisMode(res.session.synthesisMode);
      setAudioDenoiseFilter(res.session.audioDenoiseFilter);
      setExportMessage(null);
      setBoardSelection(null);
      setCenterMode(res.guide ? 'guide' : 'sources');
      setLambda(DEFAULT_LAMBDA);
      saveLastSessionId(sessionId);

      // Restore remembered reading scroll position once content renders
      requestAnimationFrame(() => {
        if (mainScrollRef.current && res.guide) {
          mainScrollRef.current.scrollTop = loadScrollPosition(sessionId);
        } else if (mainScrollRef.current) {
          mainScrollRef.current.scrollTop = 0;
        }
      });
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

  // Esc exits focus mode if no modal is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusMode && !showSettings && !createModal) {
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode, showSettings, createModal]);

  const handleMainScroll = () => {
    if (!selectedSessionId || centerMode !== 'guide' || !mainScrollRef.current) {
      return;
    }
    saveScrollPosition(selectedSessionId, mainScrollRef.current.scrollTop);
  };

  const courseTree = useMemo(
    () => buildCourseTree(courses, sessions),
    [courses, sessions],
  );

  const guide = artifacts?.guide ?? null;
  const transcript = artifacts?.transcript ?? null;
  const boards = artifacts?.boards ?? null;
  const slides = artifacts?.slides ?? null;
  const selectedSession = artifacts?.session ?? null;

  const eigenvectorActive = useMemo(
    () => isEigenvectorSession(selectedSession, guide),
    [selectedSession, guide],
  );

  const eigenEval = useMemo(
    () => evaluateEigenvectorState(lambda, preset),
    [lambda, preset],
  );

  const outline = useMemo(() => buildGuideOutline(guide), [guide]);
  const audioMarkers = useMemo(
    () => extractAudioTimelineMarkers(guide),
    [guide],
  );
  const searchHits = useMemo(
    () => searchLectureWorkspace(searchQuery, guide, transcript),
    [searchQuery, guide, transcript],
  );

  const jumpToAnchor = useCallback((anchorId: string) => {
    setCenterMode('guide');
    setActiveAnchorId(anchorId);
    requestAnimationFrame(() => {
      const target = document.getElementById(anchorId);
      if (!target) return;
      const desktopPane = mainScrollRef.current;
      const mobilePane = splitContainerRef.current;
      const container =
        desktopPane && desktopPane.scrollHeight > desktopPane.clientHeight + 2
          ? desktopPane
          : mobilePane;
      if (container) {
        const cRect = container.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        const nextTop = container.scrollTop + (tRect.top - cRect.top) - 16;
        container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      }
    });
  }, []);

  const handleSeekAudio = useCallback((seconds: number) => {
    audioPlayerRef.current?.seekTo(seconds, true);
  }, []);

  const handleSelectSource = useCallback(
    (source: SourceTag, contextTitle?: string) => {
      setBoardSelection({
        source,
        ...(contextTitle ? { contextTitle } : {}),
      });
      setFocusMode(false);
      setDrawMode(false);
      setRightTab('board');
    },
    [],
  );

  const handleSelectSearchHit = useCallback(
    (hit: SearchHit) => {
      if (hit.anchorId) {
        jumpToAnchor(hit.anchorId);
      }
      if (hit.timestampSec !== undefined) {
        handleSeekAudio(hit.timestampSec);
        setFocusMode(false);
        setDrawMode(false);
        setRightTab('board');
      }
    },
    [handleSeekAudio, jumpToAnchor],
  );

  const handleCreateCourse = async (input: {
    name: string;
    code?: string;
    instructor?: string;
  }) => {
    setGlobalError(null);
    const created = await api.createCourse(input);
    setCourses((prev) => [...prev, created]);
  };

  const handleCreateSession = async (input: {
    courseId: string;
    title: string;
    languageHint: 'tr' | 'en' | 'mixed';
    synthesisMode: SynthesisMode;
  }) => {
    setGlobalError(null);
    const created = await api.createSession(input);
    setSessions((prev) => [created, ...prev]);
    setSelectedSessionId(created.id);
    setCenterMode('sources');
  };

  const handleDeleteSession = async (sessionId: string) => {
    setGlobalError(null);
    try {
      await api.deleteSession(sessionId);
      const remaining = sessions.filter((s) => s.id !== sessionId);
      setSessions(remaining);
      if (selectedSessionId === sessionId) {
        const nextId = remaining[0]?.id ?? null;
        setSelectedSessionId(nextId);
        saveLastSessionId(nextId);
      }
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'Oturum silinemedi.',
      );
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
      setCenterMode('guide');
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
      setGlobalError(
        err instanceof Error ? err.message : 'Obsidian aktarımı başarısız.',
      );
    } finally {
      setIsExporting(false);
    }
  };

  const audioSrc =
    selectedSession?.audio
      ? `/api/sessions/${selectedSession.id}/files/audio/${encodeURIComponent(selectedSession.audio.storedName)}`
      : null;

  const notebookTabs: Array<{ id: RightNotebookTab; label: string }> = [
    { id: 'experiment', label: 'Deney' },
    { id: 'board', label: 'Tahta' },
    { id: 'exam', label: 'Sınav' },
  ];

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-white text-[#0D0F14]">
      <TopBar
        session={selectedSession}
        hasGuide={Boolean(guide)}
        centerMode={centerMode}
        onChangeCenterMode={setCenterMode}
        leftOpen={leftOpen}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        drawMode={drawMode}
        onToggleDrawMode={() => {
          setDrawMode((prev) => {
            const next = !prev;
            if (next) setRightTab('experiment');
            return next;
          });
        }}
        focusMode={focusMode}
        onToggleFocusMode={() => setFocusMode((v) => !v)}
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        searchHits={searchHits}
        onSelectSearchHit={handleSelectSearchHit}
        onExportObsidian={handleExportObsidian}
        isExporting={isExporting}
        exportMessage={exportMessage}
        onOpenSettings={() => setShowSettings(true)}
      />

      {!focusMode && (
        <LeftSidebar
          open={leftOpen}
          onClose={() => setLeftOpen(false)}
          tree={courseTree}
          courses={courses}
          selectedSessionId={selectedSessionId}
          outline={outline}
          activeAnchorId={activeAnchorId}
          onSelectSession={(s) => setSelectedSessionId(s.id)}
          onDeleteSession={(id) => void handleDeleteSession(id)}
          onJumpToAnchor={jumpToAnchor}
          onOpenCreateModal={(kind, defaultCourseId) =>
            setCreateModal({
              kind,
              ...(defaultCourseId ? { defaultCourseId } : {}),
            })
          }
        />
      )}

      {/* Split Workspace: 36% White Editorial Left / 64% Millimeter Graph Paper Right */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden"
      >
        {/* Left Editorial White Page */}
        <main
          ref={mainScrollRef}
          onScroll={handleMainScroll}
          className={`w-full shrink-0 bg-white lg:overflow-y-auto px-5 sm:px-8 py-6 sm:py-8 ${
            focusMode
              ? 'lg:flex-1 lg:max-w-3xl lg:mx-auto'
              : 'lg:w-[36%] lg:min-w-[400px] lg:max-w-[560px] lg:border-r lg:border-[#D8E2F8]'
          }`}
        >
          {globalError && (
            <div role="alert" className="mb-6 border-l-2 border-[#92400E] bg-[#FFFBEB] px-4 py-3 text-xs text-[#0D0F14]">
              {globalError}
            </div>
          )}

          {!selectedSession ? (
            <div className="py-16 space-y-5 max-w-md">
              <div className="h-10 w-10 border border-[#153EFF] flex items-center justify-center text-[#153EFF]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-[#0D0F14]">
                  notera Çalışma Alanı
                </h1>
                <p className="text-sm text-[#525B6B] leading-relaxed">
                  Ses kayıtlarınızı, tahta fotoğraflarınızı ve ders slaytlarınızı adım adım doğrulanmış bir çalışma notuna dönüştürün.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCreateModal({ kind: 'course' })}
                  className="inline-flex items-center gap-2 bg-[#153EFF] hover:bg-[#0F31D9] px-4 py-2 text-xs font-semibold text-white transition-colors"
                >
                  <FolderPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Yeni Ders Ekle</span>
                </button>
                {courses.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCreateModal({ kind: 'session' })}
                    className="inline-flex items-center gap-2 border border-[#D8E2F8] hover:border-[#153EFF] px-4 py-2 text-xs font-semibold text-[#0D0F14] transition-colors"
                  >
                    <Plus className="h-4 w-4 text-[#153EFF]" aria-hidden="true" />
                    <span>Yeni Oturum Oluştur</span>
                  </button>
                )}
              </div>
            </div>
          ) : centerMode === 'guide' && guide ? (
            <div className="space-y-10 pb-8">
              {/* Interactive Eigenvector Editorial Lead (shown ONLY when eigenvector-relevant) */}
              {eigenvectorActive && (
                <section
                  aria-label="Etkileşimli özvektör deneyi"
                  className="border-b border-[#153EFF] pb-8 space-y-4"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-tech font-semibold text-[#153EFF] tabular-nums">
                      03 / 06 · Etkileşimli Deney
                    </span>
                    {rightTab !== 'experiment' && (
                      <button
                        type="button"
                        onClick={() => setRightTab('experiment')}
                        className="text-xs font-semibold text-[#153EFF] border-b border-[#153EFF]"
                      >
                        Düzleme Dön
                      </button>
                    )}
                  </div>

                  <h2 className="text-[26px] sm:text-[28px] font-extrabold tracking-[-0.03em] leading-[1.1] text-[#0D0F14]">
                    Özvektörün yönü
                    <br />
                    nasıl değişir?
                  </h2>

                  <p className="text-sm text-[#525B6B] leading-relaxed">
                    Doğrusal dönüşüm altında sıfırdan farklı bir{' '}
                    <MathText text="$\mathbf{v}$" /> özvektörü yalnızca kendi doğrultusu boyunca ölçeklenir:
                  </p>

                  <FormulaBlock latex="A(\lambda)\mathbf{v} = \lambda\mathbf{v}, \quad \mathbf{v} \neq \mathbf{0}" />

                  <div className="text-sm text-[#0D0F14] leading-[1.9]">
                    <span>Ölçek katsayısını </span>
                    <InlineLambdaRuler lambda={lambda} onChange={setLambda} />
                    <span> olarak ayarladığınızda </span>
                    <span
                      aria-live="polite"
                      className="border-b-2 border-[#153EFF] pb-0.5 font-semibold text-[#0D0F14] tabular-nums"
                    >
                      {eigenEval.resultText}
                    </span>
                    <span>.</span>
                  </div>

                  <div className="pt-1 space-y-1">
                    <p className="font-hand text-[22px] text-[#153EFF] leading-snug">
                      İpucu: Sıfıra indirdiğinizde vektör kaybolur; negatif tarafta yön tam tersine döner.
                    </p>
                    <div className="h-px w-36 bg-[#153EFF]/50" aria-hidden="true" />
                  </div>

                  <ExperimentPredictBar
                    onChangeLambda={setLambda}
                    onChangePreset={setPreset}
                    onSelectSource={handleSelectSource}
                  />
                </section>
              )}

              <GuideReader
                session={selectedSession}
                guide={guide}
                onSeekAudio={handleSeekAudio}
                onSelectSource={handleSelectSource}
              />
            </div>
          ) : (
            <div className="pb-8">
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
            </div>
          )}
        </main>

        {/* Right Continuous Ice-Blue Millimeter Graph Paper (64%) + Vertical Index Tabs */}
        {!focusMode && (
          <section
            aria-label="Milimetrik kâğıt çalışma düzlemi"
            className="flex-1 min-w-0 min-h-[500px] lg:min-h-0 aydinger-grid relative flex flex-col lg:flex-row border-t lg:border-t-0 border-[#153EFF]"
          >
            {/* Mobile horizontal notebook tabs */}
            <div
              role="tablist"
              aria-label="Çalışma sekmeleri"
              className="lg:hidden flex items-stretch border-b border-[#D8E2F8] bg-white shrink-0"
            >
              {notebookTabs.map((tab) => {
                const active = rightTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setRightTab(tab.id);
                      if (tab.id !== 'experiment') setDrawMode(false);
                    }}
                    className={`flex-1 py-2.5 text-xs font-bold border-b-2 transition-colors ${
                      active
                        ? 'border-[#153EFF] bg-[#F2F7FF] text-[#153EFF]'
                        : 'border-transparent text-[#525B6B] hover:text-[#0D0F14]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Active surface inside millimeter paper */}
            <div className="flex-1 min-w-0 relative lg:overflow-hidden">
              {rightTab === 'experiment' && (
                <div className="relative h-full w-full">
                  <DrawingLayer
                    sessionId={selectedSessionId}
                    drawMode={drawMode}
                    onToggleDrawMode={(next) =>
                      setDrawMode((prev) => (next !== undefined ? next : !prev))
                    }
                  />
                  {eigenvectorActive ? (
                    <EigenvectorCanvas
                      lambda={lambda}
                      preset={preset}
                      onChangeLambda={setLambda}
                      onChangePreset={setPreset}
                    />
                  ) : (
                    <CourseStudyCanvas
                      session={selectedSession}
                      guide={guide}
                      onOpenSources={() => setCenterMode('sources')}
                      onEnableDraw={() => setDrawMode(true)}
                    />
                  )}
                </div>
              )}

              {rightTab === 'board' && (
                <RightBoardSources
                  session={selectedSession}
                  guide={guide}
                  transcript={transcript}
                  boards={boards}
                  slides={slides}
                  selection={boardSelection}
                  onSelectSource={handleSelectSource}
                  onClearSelection={() => setBoardSelection(null)}
                  currentAudioTimeSec={currentAudioTimeSec}
                  onSeekAudio={handleSeekAudio}
                />
              )}

              {rightTab === 'exam' && (
                <ExamWorkspace
                  session={selectedSession}
                  guide={guide}
                  examStore={examStore}
                  onUpdateExamStore={setExamStore}
                  onJumpToSource={handleSelectSource}
                  onJumpToAnchor={jumpToAnchor}
                  onSeekAudio={handleSeekAudio}
                  onOpenSources={() => setCenterMode('sources')}
                />
              )}
            </div>

            {/* Desktop vertical notebook edge tabs */}
            <div
              role="tablist"
              aria-label="Defter sekmeleri"
              aria-orientation="vertical"
              className="hidden lg:flex flex-col shrink-0 w-11 border-l border-[#D8E2F8] bg-white/95 z-20"
            >
              {notebookTabs.map((tab) => {
                const active = rightTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setRightTab(tab.id);
                      if (tab.id !== 'experiment') setDrawMode(false);
                    }}
                    className={`flex-1 flex items-center justify-center border-b last:border-b-0 border-[#D8E2F8] border-l-2 transition-colors ${
                      active
                        ? 'border-l-[#153EFF] bg-[#F2F7FF] text-[#153EFF] font-extrabold'
                        : 'border-l-transparent text-[#525B6B] hover:text-[#0D0F14] font-semibold'
                    }`}
                  >
                    <span className="writing-vertical-rl text-xs tracking-wide select-none">
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Non-overlapping 72px Fixed Bottom Audio Player Bar */}
      {audioSrc && selectedSession?.audio && (
        <AudioPlayerBar
          ref={audioPlayerRef}
          src={audioSrc}
          fileName={selectedSession.audio.fileName}
          markers={audioMarkers}
          onTimeUpdate={setCurrentAudioTimeSec}
        />
      )}

      {createModal && (
        <CreateEntityModal
          kind={createModal.kind}
          courses={courses}
          defaultCourseId={createModal.defaultCourseId}
          defaultSynthesisMode={settings?.defaultSynthesisMode ?? 'deep'}
          onCreateCourse={handleCreateCourse}
          onCreateSession={handleCreateSession}
          onClose={() => setCreateModal(null)}
        />
      )}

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
