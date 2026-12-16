import { ComputeEngine } from '@cortex-js/compute-engine';
import katex from 'katex';
import type {
  LectureGuideDocument,
  MathItemStatus,
  MathItemVerification,
  MathVerificationIssue,
  MathVerificationReport,
} from './guide-schema.js';

let cachedCe: ComputeEngine | null = null;

function getComputeEngine(): ComputeEngine {
  if (!cachedCe) {
    cachedCe = new ComputeEngine();
  }
  return cachedCe;
}

interface ExtractedLatexSegment {
  latex: string;
  displayMode: boolean;
}

/**
 * Extracts all `$...$` and `$$...$$` math expressions from prose/Markdown.
 */
export function extractLatexFromMarkdown(text: string): ExtractedLatexSegment[] {
  if (!text) return [];
  const results: ExtractedLatexSegment[] = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  for (const match of text.matchAll(regex)) {
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$') && token.length > 4) {
      const expr = token.slice(2, -2).trim();
      if (expr) results.push({ latex: expr, displayMode: true });
    } else if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      const expr = token.slice(1, -1).trim();
      if (expr) results.push({ latex: expr, displayMode: false });
    }
  }
  return results;
}

function stripOuterDelimiters(latex: string): string {
  return latex.replace(/^\$\$|\$\$$/g, '').replace(/^\$|\$$/g, '').trim();
}

interface KatexCheckResult {
  syntaxError?: string;
  strictWarnings: string[];
}

function checkKatexStrict(latex: string, displayMode: boolean): KatexCheckResult {
  const strictWarnings: string[] = [];
  try {
    katex.renderToString(latex, {
      displayMode,
      throwOnError: true,
      strict: (errorCode, errorMsg) => {
        strictWarnings.push(`${errorCode}: ${errorMsg}`);
        return 'ignore';
      },
    });
    return { strictWarnings };
  } catch (err) {
    return {
      syntaxError: err instanceof Error ? err.message : String(err),
      strictWarnings,
    };
  }
}

/**
 * Splits a LaTeX expression by top-level `=` signs, ignoring nested braces,
 * environments (`\begin{...}...\end{...}`), and multi-character operators (`<=`, `>=`, `:=`, `!=`, `==`).
 */
export function splitTopLevelEqualities(latex: string): string[] {
  const parts: string[] = [];
  let braceDepth = 0;
  let envDepth = 0;
  let lastIdx = 0;

  for (let i = 0; i < latex.length; i += 1) {
    const ch = latex[i]!;
    if (ch === '\\') {
      if (latex.startsWith('\\begin{', i)) {
        envDepth += 1;
      } else if (latex.startsWith('\\end{', i)) {
        envDepth = Math.max(0, envDepth - 1);
      }
      i += 1; // skip escaped char
      continue;
    }

    if (ch === '{') {
      braceDepth += 1;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }

    if (ch === '=' && braceDepth === 0 && envDepth === 0) {
      const prev = i > 0 ? latex[i - 1] : '';
      const next = i + 1 < latex.length ? latex[i + 1] : '';
      if (
        prev === '<' ||
        prev === '>' ||
        prev === '!' ||
        prev === ':' ||
        prev === '=' ||
        next === '=' ||
        next === '>'
      ) {
        continue;
      }
      parts.push(latex.slice(lastIdx, i).trim());
      lastIdx = i + 1;
    }
  }

  parts.push(latex.slice(lastIdx).trim());
  return parts;
}

const SKIP_SYMBOLIC_PATTERN =
  /\\(begin\{|mathbf|vec|hat|bar|tilde|det|ker|dim|lim|int|iint|iiint|oint|sum|prod|partial|nabla|equiv|neq|leq|geq|approx|cong|subset|subseteq|in|notin|forall|exists|Rightarrow|implies|mapsto|to\b)/;

const BARE_HEADER_PATTERN = /^[A-Za-z](?:_[A-Za-z0-9{}]+)?(?:\([A-Za-z0-9,\s]+\))?$/;

const SOLVE_CONTEXT_PATTERN =
  /\b(çöz|denklem|bulun|hesaplay|olsun|verilsin|verilen|sağlayan|solve|equation|given)\b/i;

type PairSymbolicOutcome =
  | { status: 'verified' }
  | { status: 'mismatch'; detail: string }
  | { status: 'undefined'; detail: string }
  | { status: 'unverifiable' };

type Expr = NonNullable<ReturnType<ComputeEngine['parse']>>;

function sameVariableSets(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((v) => setB.has(v));
}

function checkUndefinedExpression(expr: Expr): boolean {
  const txt = expr.toString();
  return txt === 'NaN' || txt === 'ComplexInfinity' || expr.isNaN === true;
}

function evaluateDiffSpotCheck(
  diff: Expr,
  vars: readonly string[],
): boolean {
  if (vars.length === 0) {
    const val = diff.N().valueOf();
    return typeof val === 'number' && Number.isFinite(val) && Math.abs(val) > 1e-7;
  }

  const testPoints = [1.73, 2.71];
  let nonZeroCount = 0;
  for (let pIdx = 0; pIdx < testPoints.length; pIdx += 1) {
    const subsMap: Record<string, number> = {};
    vars.forEach((v, vIdx) => {
      subsMap[v] = testPoints[pIdx]! + vIdx * 0.37;
    });
    try {
      const val = diff.subs(subsMap).N().valueOf();
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        return false;
      }
      if (Math.abs(val) > 1e-6) {
        nonZeroCount += 1;
      }
    } catch {
      return false;
    }
  }
  return nonZeroCount === testPoints.length;
}

function verifyEqualityPair(
  lhsRaw: string,
  rhsRaw: string,
  options: { allowAlgebraicMismatch: boolean; contextText?: string },
): PairSymbolicOutcome {
  const lhs = lhsRaw.trim();
  const rhs = rhsRaw.trim();
  if (!lhs || !rhs) return { status: 'unverifiable' };
  if (SKIP_SYMBOLIC_PATTERN.test(lhs) || SKIP_SYMBOLIC_PATTERN.test(rhs)) {
    return { status: 'unverifiable' };
  }

  const ce = getComputeEngine();
  let l: Expr | null;
  let r: Expr | null;
  try {
    l = ce.parse(lhs);
    r = ce.parse(rhs);
  } catch {
    return { status: 'unverifiable' };
  }

  if (!l || !r || !l.isValid || !r.isValid || l.errors.length > 0 || r.errors.length > 0) {
    return { status: 'unverifiable' };
  }

  let lSimp: Expr;
  let rSimp: Expr;
  let diff: Expr;
  try {
    lSimp = l.simplify();
    rSimp = r.simplify();
    if (checkUndefinedExpression(lSimp) || checkUndefinedExpression(rSimp)) {
      return {
        status: 'undefined',
        detail: `İfade tanımsız/belirsiz değer üretiyor (${lhs} = ${rhs}).`,
      };
    }
    diff = ce.box(['Expand', l.sub(r)]).evaluate().simplify();
  } catch {
    return { status: 'unverifiable' };
  }

  if (
    diff.isSame(0) ||
    diff.isEqual(0) === true ||
    lSimp.isEqual(rSimp) === true
  ) {
    return { status: 'verified' };
  }

  if (!options.allowAlgebraicMismatch) {
    return { status: 'unverifiable' };
  }

  const lVars = lSimp.freeVariables;
  const rVars = rSimp.freeVariables;

  // Constant/numeric inequality (e.g. 2 + 3 = 6 or 1/2 = 1/3)
  if (lVars.length === 0 && rVars.length === 0) {
    if (lSimp.isEqual(rSimp) === false || evaluateDiffSpotCheck(diff, [])) {
      return {
        status: 'mismatch',
        detail: `Sayısal eşitlik sağlanmıyor: "${lhs}" (${lSimp.toString()}) ≠ "${rhs}" (${rSimp.toString()}).`,
      };
    }
    return { status: 'unverifiable' };
  }

  // Algebraic identity mismatch with matching free variables (and not a "solve for x" equation)
  if (
    sameVariableSets(lVars, rVars) &&
    lVars.length > 0 &&
    !SOLVE_CONTEXT_PATTERN.test(options.contextText ?? '')
  ) {
    if (diff.isValid && diff.errors.length === 0 && evaluateDiffSpotCheck(diff, lVars)) {
      return {
        status: 'mismatch',
        detail: `Cebirsel eşitlik tutmuyor: "${lhs}" ≠ "${rhs}" (fark ≈ ${diff.toString()}).`,
      };
    }
  }

  return { status: 'unverifiable' };
}

interface ItemAccumulator {
  checkedCount: number;
  verifiedCount: number;
  issues: MathVerificationIssue[];
}

/**
 * Verifies every LaTeX expression and algebraic step in a LectureGuideDocument
 * using KaTeX strict parsing and Cortex Compute Engine symbolic evaluation.
 */
export function verifyLectureGuideMath(
  guide: LectureGuideDocument,
): MathVerificationReport {
  const issues: MathVerificationIssue[] = [];
  const itemMap = new Map<string, ItemAccumulator>();

  let checkedExpressions = 0;
  let katexErrorCount = 0;
  let katexWarningCount = 0;
  let symbolicVerifiedCount = 0;
  let symbolicMismatchCount = 0;

  const getAcc = (itemKey: string): ItemAccumulator => {
    let acc = itemMap.get(itemKey);
    if (!acc) {
      acc = { checkedCount: 0, verifiedCount: 0, issues: [] };
      itemMap.set(itemKey, acc);
    }
    return acc;
  };

  const recordIssue = (issue: MathVerificationIssue) => {
    issues.push(issue);
    getAcc(issue.itemKey).issues.push(issue);
  };

  const checkKatexExpr = (
    itemKey: string,
    location: string,
    rawLatex: string,
    displayMode: boolean,
  ): string => {
    const clean = stripOuterDelimiters(rawLatex);
    if (!clean) return '';
    checkedExpressions += 1;
    getAcc(itemKey).checkedCount += 1;

    const katexRes = checkKatexStrict(clean, displayMode);
    if (katexRes.syntaxError) {
      katexErrorCount += 1;
      recordIssue({
        itemKey,
        location,
        kind: 'katex_syntax',
        severity: 'error',
        expression: clean,
        message: katexRes.syntaxError,
      });
    } else if (katexRes.strictWarnings.length > 0) {
      katexWarningCount += 1;
      recordIssue({
        itemKey,
        location,
        kind: 'katex_strict_warning',
        severity: 'warning',
        expression: clean,
        message: katexRes.strictWarnings[0]!,
      });
    }
    return clean;
  };

  const checkEqualitiesInExpr = (
    itemKey: string,
    location: string,
    cleanLatex: string,
    options: { isStepChain: boolean; contextText?: string },
  ) => {
    if (!cleanLatex) return;
    const parts = splitTopLevelEqualities(cleanLatex);
    if (parts.length < 2) return;

    // Skip single `f(x) = ...` definition headers; verify subsequent chained equalities
    for (let idx = 0; idx < parts.length - 1; idx += 1) {
      const lhs = parts[idx]!;
      const rhs = parts[idx + 1]!;
      if (idx === 0 && BARE_HEADER_PATTERN.test(lhs)) {
        continue;
      }

      const outcome = verifyEqualityPair(lhs, rhs, {
        allowAlgebraicMismatch: options.isStepChain || parts.length >= 3 || idx > 0,
        ...(options.contextText ? { contextText: options.contextText } : {}),
      });

      if (outcome.status === 'verified') {
        symbolicVerifiedCount += 1;
        getAcc(itemKey).verifiedCount += 1;
      } else if (outcome.status === 'mismatch') {
        symbolicMismatchCount += 1;
        recordIssue({
          itemKey,
          location,
          kind: 'symbolic_mismatch',
          severity: 'error',
          expression: `${lhs} = ${rhs}`,
          message: outcome.detail,
        });
      } else if (outcome.status === 'undefined') {
        symbolicMismatchCount += 1;
        recordIssue({
          itemKey,
          location,
          kind: 'symbolic_undefined',
          severity: 'error',
          expression: `${lhs} = ${rhs}`,
          message: outcome.detail,
        });
      }
    }
  };

  const checkMarkdownField = (
    itemKey: string,
    location: string,
    text: string,
    verifyEqualities: boolean,
  ) => {
    const segments = extractLatexFromMarkdown(text);
    for (const seg of segments) {
      const clean = checkKatexExpr(itemKey, location, seg.latex, seg.displayMode);
      if (verifyEqualities) {
        checkEqualitiesInExpr(itemKey, location, clean, {
          isStepChain: true,
          contextText: text,
        });
      }
    }
  };

  // 1. Big Picture
  checkMarkdownField('bigPicture', 'Büyük Resim', guide.bigPicture.coreIdea, false);
  checkMarkdownField('bigPicture', 'Neden Önemli', guide.bigPicture.whyItMatters, false);

  // 2. Concepts
  guide.concepts.forEach((concept, cIdx) => {
    const itemKey = `concept:${cIdx}`;
    const loc = `Kavram: ${concept.term}`;
    checkMarkdownField(itemKey, loc, concept.plainExplanation, false);
    if (concept.formalDefinitionLatex) {
      const clean = checkKatexExpr(itemKey, loc, concept.formalDefinitionLatex, true);
      checkEqualitiesInExpr(itemKey, loc, clean, {
        isStepChain: false,
        contextText: concept.plainExplanation,
      });
    }
  });

  // 3. Sections & Step-by-Step Derivations
  for (const section of guide.sections) {
    const secKey = `section:${section.id}`;
    checkMarkdownField(
      secKey,
      `Bölüm ${section.order}: ${section.title}`,
      section.narrativeMarkdown,
      false,
    );

    section.stepByStepDerivations.forEach((deriv, dIdx) => {
      const derivKey = `section:${section.id}:deriv:${dIdx}`;
      let prevRhs: string | undefined;

      deriv.steps.forEach((step, sIdx) => {
        const stepLoc = `Bölüm ${section.order} · ${deriv.title} (Adım ${sIdx + 1})`;
        checkMarkdownField(derivKey, stepLoc, step.explanation, true);

        if (step.mathLatex) {
          const clean = checkKatexExpr(derivKey, stepLoc, step.mathLatex, true);
          if (clean.startsWith('=') && prevRhs) {
            const rhsOnly = clean.slice(1).trim();
            checkEqualitiesInExpr(derivKey, stepLoc, `${prevRhs} = ${rhsOnly}`, {
              isStepChain: true,
              contextText: step.explanation,
            });
            const parts = splitTopLevelEqualities(rhsOnly);
            prevRhs = parts[parts.length - 1];
          } else {
            checkEqualitiesInExpr(derivKey, stepLoc, clean, {
              isStepChain: true,
              contextText: step.explanation,
            });
            const parts = splitTopLevelEqualities(clean);
            if (parts.length > 0) {
              prevRhs = parts[parts.length - 1];
            }
          }
        }
      });
    });

    if (section.checkpointQuestion) {
      checkMarkdownField(
        secKey,
        `Bölüm ${section.order} Ara Kontrol`,
        `${section.checkpointQuestion.question}\n${section.checkpointQuestion.answer}`,
        false,
      );
    }
  }

  // 4. Formula Sheet
  guide.formulaSheet.forEach((formula, fIdx) => {
    const itemKey = `formula:${fIdx}`;
    const loc = `Formül ${fIdx + 1}: ${formula.name}`;
    const clean = checkKatexExpr(itemKey, loc, formula.latex, true);
    checkEqualitiesInExpr(itemKey, loc, clean, {
      isStepChain: true,
      contextText: `${formula.name} ${formula.meaning}`,
    });
    checkMarkdownField(itemKey, loc, formula.meaning, false);
  });

  // 5. Worked Examples
  guide.workedExamples.forEach((example, exIdx) => {
    const itemKey = `example:${exIdx}`;
    const locBase = `Örnek ${exIdx + 1}: ${example.title}`;
    checkMarkdownField(itemKey, locBase, example.problemMarkdown, false);
    example.steps.forEach((step, sIdx) => {
      checkMarkdownField(itemKey, `${locBase} (Adım ${sIdx + 1})`, step, true);
    });
    checkMarkdownField(itemKey, `${locBase} (Sonuç)`, example.finalAnswer, false);
  });

  // 6. Self-Test Questions
  guide.selfTestQuestions.forEach((q, qIdx) => {
    const itemKey = `selftest:${qIdx}`;
    const loc = `Kendini Sına ${qIdx + 1}`;
    checkMarkdownField(itemKey, loc, q.question, false);
    checkMarkdownField(itemKey, loc, q.answer, false);
  });

  const itemStatuses: Record<string, MathItemVerification> = {};
  for (const [key, acc] of itemMap.entries()) {
    let status: MathItemStatus = 'unverifiable';
    if (acc.issues.length > 0) {
      status = 'warning';
    } else if (acc.verifiedCount > 0) {
      status = 'verified';
    }
    itemStatuses[key] = {
      status,
      checkedCount: acc.checkedCount,
      verifiedCount: acc.verifiedCount,
      issues: acc.issues,
    };
  }

  return {
    checkedExpressions,
    katexErrorCount,
    katexWarningCount,
    symbolicVerifiedCount,
    symbolicMismatchCount,
    repaired: false,
    issues,
    itemStatuses,
  };
}

/**
 * Counts critical math failures that trigger a targeted LLM repair turn.
 */
export function countCriticalMathIssues(report: MathVerificationReport): number {
  return report.issues.filter((i) => i.severity === 'error').length;
}
