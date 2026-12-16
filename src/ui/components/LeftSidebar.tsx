import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FolderPlus,
  Hash,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CourseRecord, SessionRecord } from '../../core/storage/types.js';
import type { CourseTreeNode, GuideOutlineItem } from '../utils/workspace.js';
import type { CreateModalKind } from './CreateEntityModal.js';

interface LeftSidebarProps {
  open: boolean;
  onClose: () => void;
  tree: readonly CourseTreeNode[];
  courses: readonly CourseRecord[];
  selectedSessionId: string | null;
  outline: readonly GuideOutlineItem[];
  activeAnchorId: string | null;
  onSelectSession: (session: SessionRecord) => void;
  onDeleteSession: (sessionId: string) => void;
  onJumpToAnchor: (anchorId: string) => void;
  onOpenCreateModal: (kind: CreateModalKind, defaultCourseId?: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  open,
  onClose,
  tree,
  courses,
  selectedSessionId,
  outline,
  activeAnchorId,
  onSelectSession,
  onDeleteSession,
  onJumpToAnchor,
  onOpenCreateModal,
}) => {
  const [expandedCourses, setExpandedCourses] = useState<Record<string, boolean>>({});
  const [expandedWeeks, setExpandedWeeks] = useState<Record<string, boolean>>({});
  const [plusOpen, setPlusOpen] = useState(false);
  const plusRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!plusRef.current?.contains(e.target as Node)) {
        setPlusOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const isCourseExpanded = (courseId: string) =>
    expandedCourses[courseId] ?? true;

  const isWeekExpanded = (weekKey: string) =>
    expandedWeeks[weekKey] ?? true;

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-[#0D0F14]/25 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Dersler ve konu ağacı"
        className="fixed inset-y-0 left-0 z-40 w-80 max-w-[85vw] lg:w-72 h-full bg-white border-r border-[#D8E2F8] text-[#0D0F14] flex flex-col shadow-xl lg:shadow-md select-none overscroll-contain"
      >
        {/* Header with + Ekle menu */}
        <div className="h-[66px] px-4 border-b border-[#153EFF] flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-bold text-[#153EFF]">
            Dersler & Oturumlar
          </span>

          <div className="flex items-center gap-1.5">
            <div ref={plusRef} className="relative">
              <button
                type="button"
                onClick={() => setPlusOpen((v) => !v)}
                aria-expanded={plusOpen}
                aria-haspopup="menu"
                aria-label="Yeni ders veya oturum ekle"
                title="Yeni ders veya oturum ekle"
                className="inline-flex items-center gap-1 border border-[#153EFF] bg-white hover:bg-[#153EFF] hover:text-white text-[#153EFF] px-2.5 py-1 text-xs font-semibold transition-colors"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ekle</span>
              </button>

              {plusOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-44 border border-[#153EFF] bg-white shadow-lg py-1 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusOpen(false);
                      onOpenCreateModal('course');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-[#0D0F14] hover:bg-[#F2F7FF] flex items-center gap-2"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
                    <span>Yeni Ders</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={courses.length === 0}
                    onClick={() => {
                      setPlusOpen(false);
                      onOpenCreateModal('session');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-[#0D0F14] hover:bg-[#F2F7FF] disabled:opacity-40 flex items-center gap-2"
                  >
                    <FilePlus2 className="h-3.5 w-3.5 text-[#153EFF]" aria-hidden="true" />
                    <span>Yeni Oturum</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Menüyü kapat"
              className="p-1.5 text-[#525B6B] hover:text-[#153EFF]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Course -> Week -> Session -> Outline Tree */}
        <nav
          aria-label="Ders çalışma ağacı"
          className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5"
        >
          {tree.length === 0 ? (
            <div className="px-3 py-6 text-center space-y-3">
              <p className="text-xs text-[#525B6B] leading-relaxed">
                Henüz ders eklenmedi. Başlamak için <strong className="text-[#0D0F14]">+ Ekle</strong> menüsünü kullanın.
              </p>
              <button
                type="button"
                onClick={() => onOpenCreateModal('course')}
                className="inline-flex items-center gap-1.5 bg-[#153EFF] hover:bg-[#0F31D9] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>İlk Dersi Ekle</span>
              </button>
            </div>
          ) : (
            tree.map(({ course, weeks, sessionCount }) => {
              const cExpanded = isCourseExpanded(course.id);
              return (
                <div key={course.id} className="space-y-1">
                  <div className="group flex items-center justify-between gap-1 px-1.5 py-1 hover:bg-[#F2F7FF]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCourses((prev) => ({
                          ...prev,
                          [course.id]: !cExpanded,
                        }))
                      }
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                    >
                      {cExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-[#525B6B] shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-[#525B6B] shrink-0" aria-hidden="true" />
                      )}
                      <BookOpen className="h-3.5 w-3.5 text-[#153EFF] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-bold text-[#0D0F14] truncate">
                        {course.code ? `${course.code} · ${course.name}` : course.name}
                      </span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono-tech text-[10px] text-[#525B6B] tabular-nums">
                        {sessionCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenCreateModal('session', course.id)}
                        title={`${course.name} için yeni oturum`}
                        aria-label={`${course.name} için yeni oturum`}
                        className="opacity-75 group-hover:opacity-100 p-0.5 text-[#525B6B] hover:text-[#153EFF]"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {cExpanded && (
                    <div className="pl-3 space-y-1 border-l border-[#D8E2F8] ml-2">
                      {weeks.length === 0 ? (
                        <p className="px-2 py-1 text-[11px] text-[#525B6B]">
                          Henüz oturum yok
                        </p>
                      ) : (
                        weeks.map((week) => {
                          const weekKey = `${course.id}:${week.weekLabel}`;
                          const wExpanded = isWeekExpanded(weekKey);
                          return (
                            <div key={weekKey} className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedWeeks((prev) => ({
                                    ...prev,
                                    [weekKey]: !wExpanded,
                                  }))
                                }
                                className="w-full flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-[#525B6B] hover:text-[#0D0F14]"
                              >
                                {wExpanded ? (
                                  <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                <Calendar className="h-3 w-3 shrink-0 text-[#153EFF]/70" aria-hidden="true" />
                                <span className="truncate">{week.weekLabel}</span>
                              </button>

                              {wExpanded && (
                                <div className="pl-3 space-y-0.5">
                                  {week.sessions.map((session) => {
                                    const isSelected = session.id === selectedSessionId;
                                    const isReady =
                                      session.stages.guide.status === 'completed' ||
                                      session.stages.guide.status === 'cached';

                                    return (
                                      <div key={session.id} className="space-y-1">
                                        <div
                                          className={`group flex items-center justify-between gap-1 px-2 py-1.5 border-l-2 transition-colors ${
                                            isSelected
                                              ? 'border-[#153EFF] bg-[#F2F7FF] text-[#153EFF] font-semibold'
                                              : 'border-transparent text-[#0D0F14] hover:bg-[#F7FAFF]'
                                          }`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => {
                                              onSelectSession(session);
                                              if (
                                                typeof window !== 'undefined' &&
                                                window.innerWidth < 1024
                                              ) {
                                                onClose();
                                              }
                                            }}
                                            className="flex items-center gap-2 min-w-0 flex-1 text-left"
                                          >
                                            <span
                                              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                                isReady ? 'bg-[#153EFF]' : 'bg-[#D8E2F8]'
                                              }`}
                                              aria-hidden="true"
                                            />
                                            <span className="text-xs truncate">
                                              {session.title}
                                            </span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => onDeleteSession(session.id)}
                                            aria-label={`${session.title} oturumunu sil`}
                                            title="Oturumu sil"
                                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#525B6B] hover:text-[#0D0F14]"
                                          >
                                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                                          </button>
                                        </div>

                                        {isSelected && outline.length > 0 && (
                                          <div className="pl-3 ml-2 border-l border-[#D8E2F8] space-y-0.5 py-0.5">
                                            {outline.map((item) => {
                                              const active = activeAnchorId === item.anchorId;
                                              return (
                                                <button
                                                  key={item.id}
                                                  type="button"
                                                  onClick={() => {
                                                    onJumpToAnchor(item.anchorId);
                                                    if (
                                                      typeof window !== 'undefined' &&
                                                      window.innerWidth < 1024
                                                    ) {
                                                      onClose();
                                                    }
                                                  }}
                                                  className={`w-full flex items-center gap-1.5 px-2 py-1 text-left text-[11px] transition-colors ${
                                                    active
                                                      ? 'text-[#153EFF] font-semibold'
                                                      : 'text-[#525B6B] hover:text-[#0D0F14]'
                                                  }`}
                                                >
                                                  <Hash className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
                                                  <span className="truncate">{item.label}</span>
                                                </button>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>
      </aside>
    </>
  );
};
