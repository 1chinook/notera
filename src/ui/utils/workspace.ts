import type { TranscriptData } from '../../core/lecture/cache-schemas.js';
import type { LectureGuideDocument } from '../../core/lecture/guide-schema.js';
import type { CourseRecord, SessionRecord } from '../../core/storage/types.js';

export interface WeekGroup {
  weekLabel: string;
  weekOrder: number;
  sessions: SessionRecord[];
}

export interface CourseTreeNode {
  course: CourseRecord;
  weeks: WeekGroup[];
  sessionCount: number;
}

export interface GuideOutlineItem {
  id: string;
  anchorId: string;
  label: string;
  timeRange?: string;
}

export interface AudioTimelineMarker {
  id: string;
  seconds: number;
  label: string;
  kind: 'section' | 'highlight';
}

export interface SearchHit {
  id: string;
  kind: 'section' | 'concept' | 'formula' | 'example' | 'selftest' | 'transcript';
  kindLabel: string;
  title: string;
  snippet: string;
  anchorId?: string;
  timestampSec?: number;
}

const LAST_SESSION_STORAGE_KEY = 'notera:last-session-id';
const SCROLL_STORAGE_PREFIX = 'notera:scroll:';

/**
 * Extracts a normalized Turkish week group label ("Hafta 4", "Genel", etc.) from a session title.
 */
export function extractWeekLabel(session: Pick<SessionRecord, 'title'>): {
  label: string;
  order: number;
} {
  const title = session.title.trim();
  const frontMatch = /\bhafta\s*[-:#.]?\s*(\d{1,2})\b/i.exec(title);
  if (frontMatch?.[1]) {
    const num = Number.parseInt(frontMatch[1], 10);
    return { label: `Hafta ${num}`, order: num };
  }
  const suffixMatch = /\b(\d{1,2})\s*\.?\s*hafta\b/i.exec(title);
  if (suffixMatch?.[1]) {
    const num = Number.parseInt(suffixMatch[1], 10);
    return { label: `Hafta ${num}`, order: num };
  }
  const enMatch = /\bweek\s*[-:#.]?\s*(\d{1,2})\b/i.exec(title);
  if (enMatch?.[1]) {
    const num = Number.parseInt(enMatch[1], 10);
    return { label: `Hafta ${num}`, order: num };
  }
  return { label: 'Genel', order: 9999 };
}

/**
 * Builds a Course -> Week -> Session tree, preserving courses with zero sessions.
 */
export function buildCourseTree(
  courses: readonly CourseRecord[],
  sessions: readonly SessionRecord[],
): CourseTreeNode[] {
  const sessionsByCourse = new Map<string, SessionRecord[]>();
  for (const s of sessions) {
    const list = sessionsByCourse.get(s.courseId) ?? [];
    list.push(s);
    sessionsByCourse.set(s.courseId, list);
  }

  const nodes: CourseTreeNode[] = [];
  const seenCourses = new Set<string>();

  for (const course of courses) {
    seenCourses.add(course.id);
    const courseSessions = sessionsByCourse.get(course.id) ?? [];
    nodes.push({
      course,
      weeks: groupSessionsByWeek(courseSessions),
      sessionCount: courseSessions.length,
    });
  }

  // Fallback for orphan sessions whose course was removed
  for (const [courseId, courseSessions] of sessionsByCourse.entries()) {
    if (seenCourses.has(courseId) || courseSessions.length === 0) continue;
    nodes.push({
      course: {
        id: courseId,
        code: '',
        name: courseSessions[0]!.courseName,
        instructor: '',
        createdAt: courseSessions[0]!.createdAt,
      },
      weeks: groupSessionsByWeek(courseSessions),
      sessionCount: courseSessions.length,
    });
  }

  return nodes;
}

function groupSessionsByWeek(sessions: readonly SessionRecord[]): WeekGroup[] {
  const map = new Map<string, WeekGroup>();
  for (const session of sessions) {
    const { label, order } = extractWeekLabel(session);
    const existing = map.get(label);
    if (existing) {
      existing.sessions.push(session);
    } else {
      map.set(label, { weekLabel: label, weekOrder: order, sessions: [session] });
    }
  }

  const groups = Array.from(map.values()).sort((a, b) => a.weekOrder - b.weekOrder);
  for (const g of groups) {
    g.sessions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return groups;
}

/**
 * Builds document outline items for the left navigation tree.
 */
export function buildGuideOutline(guide: LectureGuideDocument | null): GuideOutlineItem[] {
  if (!guide) return [];
  const items: GuideOutlineItem[] = [
    { id: 'big-picture', anchorId: 'anchor-big-picture', label: 'Büyük Resim' },
  ];

  if (guide.concepts.length > 0) {
    items.push({
      id: 'concepts',
      anchorId: 'anchor-concepts',
      label: 'Temel Kavramlar',
    });
  }

  for (const sec of guide.sections) {
    items.push({
      id: `sec-${sec.id}`,
      anchorId: `section-${sec.id}`,
      label: `${sec.order}. ${sec.title}`,
      ...(sec.timeRange ? { timeRange: sec.timeRange } : {}),
    });
  }

  if (guide.formulaSheet.length > 0) {
    items.push({
      id: 'formulas',
      anchorId: 'anchor-formulas',
      label: 'Formül Özeti',
    });
  }

  if (guide.workedExamples.length > 0) {
    items.push({
      id: 'examples',
      anchorId: 'anchor-examples',
      label: 'Çözümlü Örnekler',
    });
  }

  if (guide.selfTestQuestions.length > 0) {
    items.push({
      id: 'selftest',
      anchorId: 'anchor-selftest',
      label: 'Kendini Sına',
    });
  }

  return items;
}

export function formatTimeClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function parseStartSecondsFromTimeRange(timeRange: string | undefined): number | undefined {
  if (!timeRange) return undefined;
  const hms = /(\d{1,2}):(\d{2}):(\d{2})/.exec(timeRange);
  if (hms) {
    return (
      Number.parseInt(hms[1]!, 10) * 3600 +
      Number.parseInt(hms[2]!, 10) * 60 +
      Number.parseInt(hms[3]!, 10)
    );
  }
  const ms = /(\d{1,3}):(\d{2})/.exec(timeRange);
  if (ms) {
    return Number.parseInt(ms[1]!, 10) * 60 + Number.parseInt(ms[2]!, 10);
  }
  return undefined;
}

/**
 * Collects clickable audio timeline markers from section start times and professor highlights.
 */
export function extractAudioTimelineMarkers(
  guide: LectureGuideDocument | null,
): AudioTimelineMarker[] {
  if (!guide) return [];
  const markers: AudioTimelineMarker[] = [];

  for (const sec of guide.sections) {
    const startSec = parseStartSecondsFromTimeRange(sec.timeRange);
    if (startSec !== undefined) {
      markers.push({
        id: `m-sec-${sec.id}`,
        seconds: startSec,
        label: `${sec.order}. ${sec.title}`,
        kind: 'section',
      });
    }
    sec.professorHighlights.forEach((h, idx) => {
      if (h.timestampSec !== undefined) {
        markers.push({
          id: `m-hl-${sec.id}-${idx}`,
          seconds: h.timestampSec,
          label: h.note,
          kind: 'highlight',
        });
      }
    });
  }

  return markers.sort((a, b) => a.seconds - b.seconds);
}

/**
 * Parses board index (e.g. "Tahta #2" -> 2).
 */
export function parseBoardNumberFromRef(ref: string): number | undefined {
  const match = /#?\s*(\d{1,3})\b/.exec(ref);
  if (!match?.[1]) return undefined;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) && n >= 1 ? n : undefined;
}

/**
 * Parses slide page number (e.g. "Slayt s. 5" -> 5).
 */
export function parseSlidePageFromRef(ref: string): number | undefined {
  const match = /(?:s\.|sayfa|page)?\s*(\d{1,4})\b/i.exec(ref);
  if (!match?.[1]) return undefined;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) && n >= 1 ? n : undefined;
}

function makeSnippet(text: string, normQuery: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const idx = normalized.toLocaleLowerCase('tr-TR').indexOf(normQuery);
  if (idx < 0) return normalized.slice(0, 96);
  const start = Math.max(0, idx - 32);
  const end = Math.min(normalized.length, idx + normQuery.length + 60);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < normalized.length ? '…' : '';
  return `${prefix}${normalized.slice(start, end)}${suffix}`;
}

/**
 * Searches the active guide and transcript in Turkish locale, returning jump targets.
 */
export function searchLectureWorkspace(
  query: string,
  guide: LectureGuideDocument | null,
  transcript: TranscriptData | null,
  limit = 16,
): SearchHit[] {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const q = trimmed.toLocaleLowerCase('tr-TR');
  const hits: SearchHit[] = [];

  const pushHit = (hit: SearchHit) => {
    if (hits.length < limit) hits.push(hit);
  };

  if (guide) {
    for (const sec of guide.sections) {
      const hay = [
        sec.title,
        sec.narrativeMarkdown,
        ...sec.professorHighlights.map((h) => h.note),
        ...sec.stepByStepDerivations.flatMap((d) => [
          d.title,
          ...d.steps.map((s) => `${s.explanation} ${s.mathLatex ?? ''}`),
        ]),
      ].join(' ');
      if (hay.toLocaleLowerCase('tr-TR').includes(q)) {
        pushHit({
          id: `hit-sec-${sec.id}`,
          kind: 'section',
          kindLabel: 'Bölüm',
          title: `${sec.order}. ${sec.title}`,
          snippet: makeSnippet(hay, q),
          anchorId: `section-${sec.id}`,
        });
      }
    }

    guide.concepts.forEach((c, idx) => {
      const hay = `${c.term} ${c.plainExplanation} ${c.formalDefinitionLatex ?? ''}`;
      if (hay.toLocaleLowerCase('tr-TR').includes(q)) {
        pushHit({
          id: `hit-con-${idx}`,
          kind: 'concept',
          kindLabel: 'Kavram',
          title: c.term,
          snippet: makeSnippet(c.plainExplanation, q),
          anchorId: `concept-${idx}`,
        });
      }
    });

    guide.formulaSheet.forEach((f, idx) => {
      const hay = `${f.name} ${f.latex} ${f.meaning} ${f.whenToUse}`;
      if (hay.toLocaleLowerCase('tr-TR').includes(q)) {
        pushHit({
          id: `hit-frm-${idx}`,
          kind: 'formula',
          kindLabel: 'Formül',
          title: f.name,
          snippet: makeSnippet(f.meaning, q),
          anchorId: `formula-${idx}`,
        });
      }
    });

    guide.workedExamples.forEach((ex, idx) => {
      const hay = `${ex.title} ${ex.problemMarkdown} ${ex.steps.join(' ')} ${ex.finalAnswer}`;
      if (hay.toLocaleLowerCase('tr-TR').includes(q)) {
        pushHit({
          id: `hit-ex-${idx}`,
          kind: 'example',
          kindLabel: 'Örnek',
          title: ex.title,
          snippet: makeSnippet(ex.problemMarkdown, q),
          anchorId: `example-${idx}`,
        });
      }
    });

    guide.selfTestQuestions.forEach((sq, idx) => {
      const hay = `${sq.question} ${sq.answer}`;
      if (hay.toLocaleLowerCase('tr-TR').includes(q)) {
        pushHit({
          id: `hit-sq-${idx}`,
          kind: 'selftest',
          kindLabel: 'Soru',
          title: `Kendini Sına #${idx + 1}`,
          snippet: makeSnippet(sq.question, q),
          anchorId: 'anchor-selftest',
        });
      }
    });
  }

  if (transcript) {
    for (const seg of transcript.segments) {
      if (seg.text.toLocaleLowerCase('tr-TR').includes(q)) {
        pushHit({
          id: `hit-tr-${seg.id}`,
          kind: 'transcript',
          kindLabel: `Ses ${formatTimeClock(seg.startSec)}`,
          title: `Transkript (${formatTimeClock(seg.startSec)})`,
          snippet: makeSnippet(seg.text, q),
          timestampSec: seg.startSec,
        });
      }
    }
  }

  return hits;
}

export function loadLastSessionId(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(LAST_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveLastSessionId(sessionId: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (sessionId) {
      window.localStorage.setItem(LAST_SESSION_STORAGE_KEY, sessionId);
    } else {
      window.localStorage.removeItem(LAST_SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota/private mode errors
  }
}

export function loadScrollPosition(sessionId: string): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(`${SCROLL_STORAGE_PREFIX}${sessionId}`);
    const parsed = raw ? Number.parseFloat(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function saveScrollPosition(sessionId: string, scrollTop: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      `${SCROLL_STORAGE_PREFIX}${sessionId}`,
      String(Math.max(0, Math.round(scrollTop))),
    );
  } catch {
    // ignore
  }
}
