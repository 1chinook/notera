export type DrawingColor = '#153EFF' | '#0D0F14';

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingStroke {
  id: string;
  color: DrawingColor;
  width: number;
  points: DrawingPoint[];
}

export interface DrawingHistoryState {
  strokes: DrawingStroke[];
  undoStack: DrawingStroke[][];
}

const STORAGE_PREFIX = 'notera:drawings:v1:';

export function createDrawingHistory(initialStrokes: readonly DrawingStroke[] = []): DrawingHistoryState {
  return {
    strokes: [...initialStrokes],
    undoStack: [],
  };
}

export function appendStrokeToHistory(
  state: DrawingHistoryState,
  stroke: DrawingStroke,
): DrawingHistoryState {
  if (stroke.points.length === 0) return state;
  return {
    strokes: [...state.strokes, stroke],
    undoStack: [...state.undoStack, state.strokes],
  };
}

export function appendStroke(
  strokes: readonly DrawingStroke[],
  stroke: DrawingStroke,
): DrawingStroke[] {
  if (stroke.points.length === 0) return [...strokes];
  return [...strokes, stroke];
}

export function undoLastStroke(strokes: readonly DrawingStroke[]): DrawingStroke[] {
  if (strokes.length === 0) return [];
  return strokes.slice(0, -1);
}

export function undoDrawingHistory(state: DrawingHistoryState): DrawingHistoryState {
  if (state.undoStack.length === 0) {
    if (state.strokes.length === 0) return state;
    return { strokes: undoLastStroke(state.strokes), undoStack: [] };
  }
  const previous = state.undoStack[state.undoStack.length - 1]!;
  return {
    strokes: previous,
    undoStack: state.undoStack.slice(0, -1),
  };
}

function pointToSegmentDistSq(p: DrawingPoint, a: DrawingPoint, b: DrawingPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) {
    const ex = p.x - a.x;
    const ey = p.y - a.y;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const rx = p.x - projX;
  const ry = p.y - projY;
  return rx * rx + ry * ry;
}

/**
 * Removes any stroke passing within `radius` viewBox units of `point`.
 */
export function eraseStrokesNearPoint(
  strokes: readonly DrawingStroke[],
  point: DrawingPoint,
  radius = 18,
): DrawingStroke[] {
  const rSq = radius * radius;
  return strokes.filter((stroke) => {
    if (stroke.points.length === 0) return false;
    if (stroke.points.length === 1) {
      const p0 = stroke.points[0]!;
      const dx = p0.x - point.x;
      const dy = p0.y - point.y;
      return dx * dx + dy * dy > rSq;
    }
    for (let i = 0; i < stroke.points.length - 1; i += 1) {
      if (pointToSegmentDistSq(point, stroke.points[i]!, stroke.points[i + 1]!) <= rSq) {
        return false;
      }
    }
    return true;
  });
}

export function eraseInDrawingHistory(
  state: DrawingHistoryState,
  point: DrawingPoint,
  radius = 18,
): DrawingHistoryState {
  const next = eraseStrokesNearPoint(state.strokes, point, radius);
  if (next.length === state.strokes.length) return state;
  return {
    strokes: next,
    undoStack: [...state.undoStack, state.strokes],
  };
}

export function clearDrawingHistory(state: DrawingHistoryState): DrawingHistoryState {
  if (state.strokes.length === 0) return state;
  return {
    strokes: [],
    undoStack: [...state.undoStack, state.strokes],
  };
}

function isValidStroke(candidate: unknown): candidate is DrawingStroke {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  if (typeof obj['id'] !== 'string' || !Array.isArray(obj['points'])) return false;
  if (obj['color'] !== '#153EFF' && obj['color'] !== '#0D0F14') return false;
  if (typeof obj['width'] !== 'number') return false;
  return obj['points'].every(
    (p) =>
      p &&
      typeof p === 'object' &&
      typeof (p as Record<string, unknown>)['x'] === 'number' &&
      typeof (p as Record<string, unknown>)['y'] === 'number',
  );
}

export function loadSessionDrawings(sessionId: string): DrawingStroke[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${sessionId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidStroke);
  } catch {
    return [];
  }
}

export function saveSessionDrawings(
  sessionId: string,
  strokes: readonly DrawingStroke[],
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (strokes.length === 0) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${sessionId}`);
      return;
    }
    window.localStorage.setItem(`${STORAGE_PREFIX}${sessionId}`, JSON.stringify(strokes));
  } catch {
    // ignore storage quota errors
  }
}
