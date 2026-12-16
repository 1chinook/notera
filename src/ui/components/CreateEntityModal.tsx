import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { SynthesisMode } from '../../core/lecture/cache-schemas.js';
import type { CourseRecord } from '../../core/storage/types.js';

export type CreateModalKind = 'course' | 'session';

interface CreateEntityModalProps {
  kind: CreateModalKind;
  courses: readonly CourseRecord[];
  defaultCourseId?: string;
  defaultSynthesisMode: SynthesisMode;
  onCreateCourse: (input: {
    name: string;
    code?: string;
    instructor?: string;
  }) => Promise<void>;
  onCreateSession: (input: {
    courseId: string;
    title: string;
    languageHint: 'tr' | 'en' | 'mixed';
    synthesisMode: SynthesisMode;
  }) => Promise<void>;
  onClose: () => void;
}

export const CreateEntityModal: React.FC<CreateEntityModalProps> = ({
  kind,
  courses,
  defaultCourseId,
  defaultSynthesisMode,
  onCreateCourse,
  onCreateSession,
  onClose,
}) => {
  const [courseName, setCourseName] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [instructor, setInstructor] = useState('');

  const [selectedCourseId, setSelectedCourseId] = useState(
    defaultCourseId || courses[0]?.id || '',
  );
  const [sessionTitle, setSessionTitle] = useState('');
  const [languageHint, setLanguageHint] = useState<'tr' | 'en' | 'mixed'>('tr');
  const [synthesisMode, setSynthesisMode] =
    useState<SynthesisMode>(defaultSynthesisMode);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (kind === 'course') {
        if (!courseName.trim()) {
          setErrorMsg('Ders adı gereklidir.');
          return;
        }
        await onCreateCourse({
          name: courseName.trim(),
          ...(courseCode.trim() ? { code: courseCode.trim() } : {}),
          ...(instructor.trim() ? { instructor: instructor.trim() } : {}),
        });
      } else {
        if (!selectedCourseId) {
          setErrorMsg('Lütfen önce bir ders seçin veya oluşturun.');
          return;
        }
        if (!sessionTitle.trim()) {
          setErrorMsg('Oturum başlığı gereklidir.');
          return;
        }
        await onCreateSession({
          courseId: selectedCourseId,
          title: sessionTitle.trim(),
          languageHint,
          synthesisMode,
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Kayıt oluşturulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0D0F14]/35 flex items-center justify-center p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label={kind === 'course' ? 'Yeni Ders Oluştur' : 'Yeni Ders Oturumu Oluştur'}
    >
      <div className="w-full max-w-md border border-[#153EFF] bg-white p-6 space-y-5 shadow-xl text-[#0D0F14]">
        <div className="flex items-center justify-between border-b border-[#D8E2F8] pb-3">
          <h2 className="text-base font-bold text-[#0D0F14]">
            {kind === 'course' ? 'Yeni Ders Ekle' : 'Yeni Ders Oturumu'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1 text-[#525B6B] hover:text-[#153EFF]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {errorMsg && (
          <div role="alert" className="border-l-2 border-[#92400E] bg-[#FFFBEB] px-3 py-2 text-xs text-[#0D0F14]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {kind === 'course' ? (
            <>
              <div>
                <label htmlFor="course-name-input" className="block text-xs font-semibold text-[#0D0F14] mb-1.5">
                  Ders Adı
                </label>
                <input
                  id="course-name-input"
                  type="text"
                  autoComplete="off"
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="Örn: Lineer Cebir…"
                  className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-sm text-[#0D0F14] placeholder:text-[#525B6B]/60 focus:border-[#153EFF] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="course-code-input" className="block text-xs text-[#525B6B] mb-1.5">
                    Ders Kodu (opsiyonel)
                  </label>
                  <input
                    id="course-code-input"
                    type="text"
                    autoComplete="off"
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="MAT 204…"
                    className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] placeholder:text-[#525B6B]/60 focus:border-[#153EFF] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="course-instructor-input" className="block text-xs text-[#525B6B] mb-1.5">
                    Öğretim Üyesi
                  </label>
                  <input
                    id="course-instructor-input"
                    type="text"
                    autoComplete="off"
                    value={instructor}
                    onChange={(e) => setInstructor(e.target.value)}
                    placeholder="Prof. Dr.…"
                    className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] placeholder:text-[#525B6B]/60 focus:border-[#153EFF] focus:outline-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="session-course-select" className="block text-xs font-semibold text-[#0D0F14] mb-1.5">
                  Ders
                </label>
                <select
                  id="session-course-select"
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-sm text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                >
                  {courses.length === 0 && (
                    <option value="">Önce bir ders oluşturun</option>
                  )}
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code ? `${c.code} · ${c.name}` : c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="session-title-input" className="block text-xs font-semibold text-[#0D0F14] mb-1.5">
                  Oturum Başlığı
                </label>
                <input
                  id="session-title-input"
                  type="text"
                  autoComplete="off"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="Örn: Hafta 4 — Özdeğerler…"
                  className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-sm text-[#0D0F14] placeholder:text-[#525B6B]/60 focus:border-[#153EFF] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="session-lang-select" className="block text-xs text-[#525B6B] mb-1.5">
                    Ders Dili
                  </label>
                  <select
                    id="session-lang-select"
                    value={languageHint}
                    onChange={(e) =>
                      setLanguageHint(e.target.value as 'tr' | 'en' | 'mixed')
                    }
                    className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                  >
                    <option value="tr">Türkçe</option>
                    <option value="mixed">Türkçe + İngilizce Terimler</option>
                    <option value="en">İngilizce</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="session-mode-select" className="block text-xs text-[#525B6B] mb-1.5">
                    Sentez Modu
                  </label>
                  <select
                    id="session-mode-select"
                    value={synthesisMode}
                    onChange={(e) =>
                      setSynthesisMode(e.target.value as SynthesisMode)
                    }
                    className="w-full border border-[#D8E2F8] bg-white px-3 py-2 text-xs text-[#0D0F14] focus:border-[#153EFF] focus:outline-none"
                  >
                    <option value="deep">Derin (gemini-4-neon)</option>
                    <option value="fast">Hızlı (gemini-4-hydrogen)</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="border border-[#D8E2F8] px-4 py-2 text-xs font-medium text-[#525B6B] hover:border-[#153EFF] hover:text-[#0D0F14]"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="bg-[#153EFF] hover:bg-[#0F31D9] disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white"
            >
              {submitting ? 'Oluşturuluyor…' : 'Oluştur'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
