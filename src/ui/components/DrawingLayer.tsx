import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Trash2, Undo2 } from 'lucide-react';
import {
  appendStrokeToHistory,
  clearDrawingHistory,
  createDrawingHistory,
  eraseInDrawingHistory,
  loadSessionDrawings,
  saveSessionDrawings,
  undoDrawingHistory,
  type DrawingColor,
  type DrawingHistoryState,
  type DrawingPoint,
  type DrawingStroke,
} from '../utils/drawing-store.js';

export type DrawingTool = 'pen' | 'eraser';

interface DrawingLayerProps {
  sessionId: string | null;
  drawMode: boolean;
  onToggleDrawMode: (next?: boolean) => void;
}

const LOGICAL_WIDTH = 1000;
const LOGICAL_HEIGHT = 700;

function pointsToSvgPath(points: readonly DrawingPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0]!;
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.1).toFixed(1)} ${p.y.toFixed(1)}`;
  }
  return points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
}

export const DrawingLayer: React.FC<DrawingLayerProps> = ({
  sessionId,
  drawMode,
  onToggleDrawMode,
}) => {
  const [tool, setTool] = useState<DrawingTool>('pen');
  const [color, setColor] = useState<DrawingColor>('#153EFF');
  const [history, setHistory] = useState<DrawingHistoryState>(() =>
    createDrawingHistory(sessionId ? loadSessionDrawings(sessionId) : []),
  );
  const [activeStroke, setActiveStroke] = useState<DrawingStroke | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const erasingRef = useRef(false);

  // Sync loaded strokes when active session changes
  useEffect(() => {
    const loaded = sessionId ? loadSessionDrawings(sessionId) : [];
    setHistory(createDrawingHistory(loaded));
    setActiveStroke(null);
  }, [sessionId]);

  const persistHistory = (next: DrawingHistoryState) => {
    setHistory(next);
    if (sessionId) {
      saveSessionDrawings(sessionId, next.strokes);
    }
  };

  const toLogicalPoint = (clientX: number, clientY: number): DrawingPoint => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.round(((clientX - rect.left) / rect.width) * LOGICAL_WIDTH * 10) / 10,
      y: Math.round(((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT * 10) / 10,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawMode) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toLogicalPoint(e.clientX, e.clientY);

    if (tool === 'eraser') {
      erasingRef.current = true;
      persistHistory(eraseInDrawingHistory(history, pt, 22));
      return;
    }

    setActiveStroke({
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      color,
      width: 2.5,
      points: [pt],
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawMode) return;
    const pt = toLogicalPoint(e.clientX, e.clientY);

    if (tool === 'eraser') {
      if (erasingRef.current) {
        persistHistory(eraseInDrawingHistory(history, pt, 22));
      }
      return;
    }

    if (!activeStroke) return;
    setActiveStroke((prev) =>
      prev ? { ...prev, points: [...prev.points, pt] } : prev,
    );
  };

  const finishPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (tool === 'eraser') {
      erasingRef.current = false;
    }
    if (activeStroke && activeStroke.points.length > 0) {
      persistHistory(appendStrokeToHistory(history, activeStroke));
      setActiveStroke(null);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const canUndo = history.undoStack.length > 0 || history.strokes.length > 0;

  return (
    <>
      {/* Interactive SVG stroke layer */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${LOGICAL_WIDTH} ${LOGICAL_HEIGHT}`}
        preserveAspectRatio="none"
        aria-label="Milimetrik kâğıt çizim katmanı"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        className={`absolute inset-0 w-full h-full touch-none select-none z-10 ${
          drawMode
            ? tool === 'eraser'
              ? 'pointer-events-auto cursor-cell'
              : 'pointer-events-auto cursor-crosshair'
            : 'pointer-events-none'
        }`}
      >
        {history.strokes.map((st) => (
          <path
            key={st.id}
            d={pointsToSvgPath(st.points)}
            fill="none"
            stroke={st.color}
            strokeWidth={st.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {activeStroke && (
          <path
            d={pointsToSvgPath(activeStroke.points)}
            fill="none"
            stroke={activeStroke.color}
            strokeWidth={activeStroke.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>

      {/* Top-right floating architectural drawing tools */}
      <div
        role="toolbar"
        aria-label="Çizim araçları"
        className="absolute top-3 right-3 z-20 inline-flex items-center bg-white/95 border border-[#D8E2F8]"
      >
        <button
          type="button"
          onClick={() => {
            if (drawMode && tool === 'pen') {
              onToggleDrawMode(false);
            } else {
              setTool('pen');
              onToggleDrawMode(true);
            }
          }}
          aria-pressed={drawMode && tool === 'pen'}
          aria-label="Kalem aracı"
          title="Kalem"
          className={`p-2 transition-colors ${
            drawMode && tool === 'pen'
              ? 'bg-[#153EFF] text-white'
              : 'text-[#0D0F14] hover:text-[#153EFF]'
          }`}
        >
          <PenTool className="h-4 w-4" aria-hidden="true" />
        </button>

        {drawMode && (
          <button
            type="button"
            onClick={() => setColor(color === '#153EFF' ? '#0D0F14' : '#153EFF')}
            aria-label={color === '#153EFF' ? 'Mürekkep rengini siyah yap' : 'Mürekkep rengini mavi yap'}
            title={color === '#153EFF' ? 'Renk: Mavi' : 'Renk: Siyah'}
            className="px-2 py-2 border-l border-[#D8E2F8] flex items-center justify-center"
          >
            <span
              className="h-3 w-3 rounded-full border border-[#D8E2F8]"
              style={{ backgroundColor: color }}
            />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setTool('eraser');
            onToggleDrawMode(true);
          }}
          aria-pressed={drawMode && tool === 'eraser'}
          aria-label="Silgi aracı"
          title="Silgi"
          className={`p-2 border-l border-[#D8E2F8] transition-colors ${
            drawMode && tool === 'eraser'
              ? 'bg-[#153EFF] text-white'
              : 'text-[#0D0F14] hover:text-[#153EFF]'
          }`}
        >
          <Eraser className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={!canUndo}
          onClick={() => persistHistory(undoDrawingHistory(history))}
          aria-label="Son çizimi geri al"
          title="Geri Al"
          className="p-2 border-l border-[#D8E2F8] text-[#0D0F14] hover:text-[#153EFF] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
        >
          <Undo2 className="h-4 w-4" aria-hidden="true" />
        </button>

        {history.strokes.length > 0 && (
          <button
            type="button"
            onClick={() => persistHistory(clearDrawingHistory(history))}
            aria-label="Tüm çizimleri temizle"
            title="Temizle"
            className="p-2 border-l border-[#D8E2F8] text-[#525B6B] hover:text-[#0D0F14] transition-colors"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </>
  );
};
