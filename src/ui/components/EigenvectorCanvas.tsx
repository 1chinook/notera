import React, { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_LAMBDA,
  evaluateEigenvectorState,
  LAMBDA_STEP,
  MAX_LAMBDA,
  MIN_LAMBDA,
  normalizeLambda,
  projectPointToLambda,
  type EigenvectorPreset,
} from '../utils/eigenvector-lab.js';

interface EigenvectorCanvasProps {
  lambda: number;
  preset: EigenvectorPreset;
  onChangeLambda: (nextLambda: number) => void;
  onChangePreset: (nextPreset: EigenvectorPreset) => void;
}

const VIEW_WIDTH = 720;
const VIEW_HEIGHT = 480;
const ORIGIN_X = VIEW_WIDTH / 2;
const ORIGIN_Y = VIEW_HEIGHT / 2;
// 50px matches the major millimeter grid square
const UNIT_PX = 50;

function toSvg(x: number, y: number): { sx: number; sy: number } {
  return {
    sx: ORIGIN_X + x * UNIT_PX,
    sy: ORIGIN_Y - y * UNIT_PX,
  };
}

function toWorld(sx: number, sy: number): { wx: number; wy: number } {
  return {
    wx: (sx - ORIGIN_X) / UNIT_PX,
    wy: (ORIGIN_Y - sy) / UNIT_PX,
  };
}

function formatShort(n: number): string {
  const clean = Math.abs(n) < 1e-9 ? 0 : Math.round(n * 100) / 100;
  return Number.isInteger(clean) ? String(clean) : clean.toFixed(1).replace('.', ',');
}

const QUICK_VALUES = [-2, -1, 0, 1, 2] as const;

export const EigenvectorCanvas: React.FC<EigenvectorCanvasProps> = ({
  lambda,
  preset,
  onChangeLambda,
  onChangePreset,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingTip, setDraggingTip] = useState(false);

  const evalState = evaluateEigenvectorState(lambda, preset);
  const vTip = toSvg(evalState.eigenvector.x, evalState.eigenvector.y);
  const avTip = toSvg(evalState.resultant.x, evalState.resultant.y);

  // Eigenspace guide line across viewport along v
  const dirLen = Math.hypot(evalState.eigenvector.x, evalState.eigenvector.y) || 1;
  const ux = evalState.eigenvector.x / dirLen;
  const uy = evalState.eigenvector.y / dirLen;
  const lineStart = toSvg(-ux * 8, -uy * 8);
  const lineEnd = toSvg(ux * 8, uy * 8);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((clientX - rect.left) / rect.width) * VIEW_WIDTH;
    const sy = ((clientY - rect.top) / rect.height) * VIEW_HEIGHT;
    const { wx, wy } = toWorld(sx, sy);
    onChangeLambda(projectPointToLambda(wx, wy, evalState.eigenvector));
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingTip(true);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingTip) return;
    updateFromPointer(e.clientX, e.clientY);
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingTip) return;
    setDraggingTip(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 0.5 : LAMBDA_STEP;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChangeLambda(normalizeLambda(lambda + step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChangeLambda(normalizeLambda(lambda - step));
    } else if (e.key === '0') {
      e.preventDefault();
      onChangeLambda(0);
    } else if (e.key.toLowerCase() === 'r') {
      e.preventDefault();
      onChangeLambda(DEFAULT_LAMBDA);
    }
  };

  const isZero = evalState.directionState === 'undefined_zero';

  return (
    <div className="h-full flex flex-col justify-between p-4 sm:p-6 gap-4 min-h-[380px]">
      {/* Top minimal legend without cards */}
      <div className="flex flex-wrap items-center justify-between gap-3 pr-28 sm:pr-36 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[#0D0F14]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-0.5 w-4 bg-[#153EFF]" aria-hidden="true" />
            <span>
              v = ({evalState.eigenvector.x}; {evalState.eigenvector.y})
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0D0F14]">
            <span
              className="inline-block h-0.5 w-4 bg-[#E63B1F]"
              aria-hidden="true"
            />
            <span className="tabular-nums">
              Av = ({formatShort(evalState.resultant.x)}; {formatShort(evalState.resultant.y)})
            </span>
          </span>
        </div>

        <span className="font-mono-tech text-[11px] text-[#525B6B] tabular-nums">
          {evalState.matrixReadout}
        </span>
      </div>

      {/* Live interactive SVG on millimeter paper */}
      <div className="relative flex-1 min-h-[260px] flex items-center justify-center">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          role="slider"
          tabIndex={0}
          aria-label="Özvektör yönü etkileşimli koordinat düzlemi"
          aria-valuemin={MIN_LAMBDA}
          aria-valuemax={MAX_LAMBDA}
          aria-valuenow={evalState.lambda}
          aria-valuetext={evalState.resultText}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onKeyDown={handleKeyDown}
          className="w-full h-full max-h-[520px] select-none touch-none cursor-crosshair focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#153EFF]"
        >
          <defs>
            <marker
              id="arrow-v-blue"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9.5 5 L 0 8.5 z" fill="#153EFF" />
            </marker>
            <marker
              id="arrow-av-crimson"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9.5 5 L 0 8.5 z" fill="#E63B1F" />
            </marker>
          </defs>

          {/* Axes */}
          <line
            x1={24}
            y1={ORIGIN_Y}
            x2={VIEW_WIDTH - 24}
            y2={ORIGIN_Y}
            stroke="#153EFF"
            strokeOpacity="0.45"
            strokeWidth="1.25"
          />
          <line
            x1={ORIGIN_X}
            y1={24}
            x2={ORIGIN_X}
            y2={VIEW_HEIGHT - 24}
            stroke="#153EFF"
            strokeOpacity="0.45"
            strokeWidth="1.25"
          />

          {/* Integer axis ticks */}
          {[-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].map((u) => {
            const px = ORIGIN_X + u * UNIT_PX;
            return (
              <g key={`tx-${u}`}>
                <line
                  x1={px}
                  y1={ORIGIN_Y - 4}
                  x2={px}
                  y2={ORIGIN_Y + 4}
                  stroke="#153EFF"
                  strokeOpacity="0.55"
                  strokeWidth="1"
                />
                {u % 2 === 0 && (
                  <text
                    x={px}
                    y={ORIGIN_Y + 17}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#525B6B"
                  >
                    {u}
                  </text>
                )}
              </g>
            );
          })}
          {[-4, -3, -2, -1, 1, 2, 3, 4].map((u) => {
            const py = ORIGIN_Y - u * UNIT_PX;
            return (
              <g key={`ty-${u}`}>
                <line
                  x1={ORIGIN_X - 4}
                  y1={py}
                  x2={ORIGIN_X + 4}
                  y2={py}
                  stroke="#153EFF"
                  strokeOpacity="0.55"
                  strokeWidth="1"
                />
                {u % 2 === 0 && (
                  <text
                    x={ORIGIN_X - 12}
                    y={py + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill="#525B6B"
                  >
                    {u}
                  </text>
                )}
              </g>
            );
          })}

          {/* Eigenspace span{v} dashed line */}
          <line
            x1={lineStart.sx}
            y1={lineStart.sy}
            x2={lineEnd.sx}
            y2={lineEnd.sy}
            stroke="#153EFF"
            strokeOpacity="0.28"
            strokeWidth="1.25"
            strokeDasharray="6 6"
          />

          {/* Shared Origin point */}
          <circle cx={ORIGIN_X} cy={ORIGIN_Y} r="4" fill="#0D0F14" />

          {/* Resultant vector Av = λv (strictly crimson-orange #E63B1F) */}
          {!isZero ? (
            <>
              <line
                x1={ORIGIN_X}
                y1={ORIGIN_Y}
                x2={avTip.sx}
                y2={avTip.sy}
                stroke="#E63B1F"
                strokeWidth="3.5"
                strokeLinecap="round"
                markerEnd="url(#arrow-av-crimson)"
              />
              <circle
                cx={avTip.sx}
                cy={avTip.sy}
                r="8"
                fill="#FFFFFF"
                fillOpacity="0.85"
                stroke="#E63B1F"
                strokeWidth="2"
                className="cursor-grab active:cursor-grabbing"
              />
              <text
                x={avTip.sx + (evalState.lambda < 0 ? -12 : 12)}
                y={avTip.sy + (evalState.lambda < 0 ? 22 : -14)}
                textAnchor={evalState.lambda < 0 ? 'end' : 'start'}
                fontSize="13"
                fontWeight="700"
                fill="#E63B1F"
              >
                Av = λv
              </text>
            </>
          ) : (
            <g>
              <circle
                cx={ORIGIN_X}
                cy={ORIGIN_Y}
                r="9"
                fill="none"
                stroke="#E63B1F"
                strokeWidth="2.5"
              />
              <text
                x={ORIGIN_X + 14}
                y={ORIGIN_Y + 24}
                fontSize="13"
                fontWeight="700"
                fill="#E63B1F"
              >
                λ = 0 → (0; 0) yön tanımsız
              </text>
            </g>
          )}

          {/* Fixed eigenvector v (pure #153EFF) drawn after so it remains crisp when overlapping */}
          <line
            x1={ORIGIN_X}
            y1={ORIGIN_Y}
            x2={vTip.sx}
            y2={vTip.sy}
            stroke="#153EFF"
            strokeWidth="2.5"
            strokeLinecap="round"
            markerEnd="url(#arrow-v-blue)"
          />
          <text
            x={vTip.sx + 10}
            y={vTip.sy - 10}
            fontSize="13"
            fontWeight="700"
            fill="#153EFF"
          >
            v
          </text>
        </svg>
      </div>

      {/* Bottom crisp architectural control bar (no card wrappers, no crimson outside Av) */}
      <div className="border-t border-[#153EFF]/25 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[#525B6B] mr-1">λ seç:</span>
          {QUICK_VALUES.map((val) => {
            const active = Math.abs(evalState.lambda - val) < 0.05;
            return (
              <button
                key={val}
                type="button"
                onClick={() => onChangeLambda(val)}
                className={`px-2.5 py-1 border font-mono-tech tabular-nums transition-colors ${
                  active
                    ? 'border-[#153EFF] bg-[#153EFF] text-white font-semibold'
                    : 'border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#153EFF]'
                }`}
              >
                {val > 0 ? `+${val}` : val}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onChangeLambda(DEFAULT_LAMBDA)}
            title="Başlangıç değerine sıfırla (λ = -2)"
            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#D8E2F8] bg-white text-[#0D0F14] hover:border-[#153EFF] hover:text-[#153EFF] transition-colors"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Sıfırla</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex border border-[#D8E2F8] bg-white" role="group" aria-label="Matris ailesi">
            <button
              type="button"
              onClick={() => onChangePreset('oblique')}
              className={`px-2.5 py-1 transition-colors ${
                preset === 'oblique'
                  ? 'bg-[#153EFF] text-white font-semibold'
                  : 'text-[#525B6B] hover:text-[#0D0F14]'
              }`}
            >
              v = (2; 1)
            </button>
            <button
              type="button"
              onClick={() => onChangePreset('axis')}
              className={`px-2.5 py-1 transition-colors ${
                preset === 'axis'
                  ? 'bg-[#153EFF] text-white font-semibold'
                  : 'text-[#525B6B] hover:text-[#0D0F14]'
              }`}
            >
              diag(λ, 1)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
