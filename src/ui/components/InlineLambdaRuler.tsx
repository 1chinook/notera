import React, { useRef, useState } from 'react';
import {
  LAMBDA_STEP,
  MAX_LAMBDA,
  MIN_LAMBDA,
  normalizeLambda,
} from '../utils/eigenvector-lab.js';

interface InlineLambdaRulerProps {
  lambda: number;
  onChange: (nextLambda: number) => void;
}

const TICKS = [-3, -2, -1, 0, 1, 2, 3] as const;

export const InlineLambdaRuler: React.FC<InlineLambdaRulerProps> = ({
  lambda,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = MIN_LAMBDA + ratio * (MAX_LAMBDA - MIN_LAMBDA);
    onChange(normalizeLambda(raw));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const delta = e.shiftKey ? 0.5 : LAMBDA_STEP;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(normalizeLambda(lambda + delta));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(normalizeLambda(lambda - delta));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(MIN_LAMBDA);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(MAX_LAMBDA);
    } else if (e.key === '0') {
      e.preventDefault();
      onChange(0);
    }
  };

  const percent = ((lambda - MIN_LAMBDA) / (MAX_LAMBDA - MIN_LAMBDA)) * 100;
  const displayLambda = lambda === 0 ? '0' : lambda.toFixed(1).replace('.', ',');

  return (
    <span className="inline-flex flex-wrap items-center gap-2 align-baseline mx-1">
      <span className="font-mono-tech text-[13px] font-semibold text-[#153EFF] tabular-nums border-b-2 border-[#153EFF] px-1">
        λ = {displayLambda}
      </span>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Özdeğer lambda cetveli"
        aria-valuemin={MIN_LAMBDA}
        aria-valuemax={MAX_LAMBDA}
        aria-valuenow={lambda}
        aria-valuetext={`lambda eşittir ${displayLambda}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDown={handleKeyDown}
        className="relative inline-flex items-end h-7 w-40 sm:w-44 px-1 border-b border-[#153EFF]/70 bg-[#F2F7FF]/70 cursor-ew-resize select-none touch-none"
        title="Sürükleyin veya ok tuşlarıyla değiştirin"
      >
        {/* Millimeter ticks */}
        <span className="relative w-full h-3.5 block pointer-events-none" aria-hidden="true">
          {TICKS.map((t) => {
            const leftPct = ((t - MIN_LAMBDA) / (MAX_LAMBDA - MIN_LAMBDA)) * 100;
            return (
              <span
                key={t}
                style={{ left: `${leftPct}%` }}
                className={`absolute bottom-0 -translate-x-1/2 w-px ${
                  t === 0 ? 'h-3 bg-[#153EFF]' : 'h-2 bg-[#153EFF]/45'
                }`}
              />
            );
          })}
          {/* Fine 0.5 subticks */}
          {[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((t) => {
            const leftPct = ((t - MIN_LAMBDA) / (MAX_LAMBDA - MIN_LAMBDA)) * 100;
            return (
              <span
                key={t}
                style={{ left: `${leftPct}%` }}
                className="absolute bottom-0 -translate-x-1/2 w-px h-1 bg-[#153EFF]/30"
              />
            );
          })}
          {/* Thumb */}
          <span
            style={{ left: `${percent}%` }}
            className="absolute bottom-0 -translate-x-1/2 translate-y-1/2 h-3.5 w-2 border border-[#153EFF] bg-white"
          />
        </span>
      </div>
    </span>
  );
};
