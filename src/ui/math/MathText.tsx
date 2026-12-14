import React from 'react';
import katex from 'katex';

export interface MathTextProps {
  text: string;
  className?: string;
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  if (!text) return null;

  // Split by $$...$$ (display) or $...$ (inline)
  const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
          const expr = part.slice(2, -2).trim();
          const html = katex.renderToString(expr, {
            displayMode: true,
            throwOnError: false,
          });
          return <span key={idx} dangerouslySetInnerHTML={{ __html: html }} />;
        }
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
          const expr = part.slice(1, -1).trim();
          const html = katex.renderToString(expr, {
            displayMode: false,
            throwOnError: false,
          });
          return <span key={idx} dangerouslySetInnerHTML={{ __html: html }} />;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};

export interface FormulaBlockProps {
  latex: string;
  className?: string;
}

export const FormulaBlock: React.FC<FormulaBlockProps> = ({ latex, className = '' }) => {
  const cleaned = latex.replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').trim();
  const looksLikeLatex = /[\\^_{}=<>+*/\d]/.test(cleaned);

  if (!looksLikeLatex) {
    return (
      <div
        className={`rounded-lg bg-slate-900/90 border border-slate-800 px-4 py-3 text-indigo-200 font-medium text-sm ${className}`.trim()}
      >
        {cleaned}
      </div>
    );
  }

  const html = katex.renderToString(cleaned, {
    displayMode: true,
    throwOnError: false,
  });

  return (
    <div
      className={`rounded-lg bg-slate-900/90 border border-slate-800 px-4 py-2 text-indigo-100 overflow-x-auto ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
