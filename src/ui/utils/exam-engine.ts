import type {
  DiscrepancyItem,
  LectureGuideDocument,
  MathItemVerification,
  SourceTag,
} from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';

export type ExamScoringMode = 'auto' | 'self_eval' | 'unverifiable';

export type MistakeReasonId =
  | 'kavram_eksigi'
  | 'islem_hatasi'
  | 'formul_isaret'
  | 'dikkat_hatasi'
  | 'kaynak_okuma';

export interface MistakeReasonOption {
  id: MistakeReasonId;
  label: string;
}

export const MISTAKE_REASONS: readonly MistakeReasonOption[] = [
  { id: 'kavram_eksigi', label: 'Kavram eksiği' },
  { id: 'islem_hatasi', label: 'İşlem hatası' },
  { id: 'formul_isaret', label: 'Formül / işaret karıştırma' },
  { id: 'dikkat_hatasi', label: 'Dikkat hatası' },
  { id: 'kaynak_okuma', label: 'Kaynak okumada atlama' },
] as const;

export type AutoExpectedKind = 'rational' | 'math_symbol' | 'verbal_tr';

export interface ExactRationalSpec {
  num: string;
  den: string;
}

export interface DeterministicAnswerTarget {
  kind?: AutoExpectedKind;
  rational?: ExactRationalSpec;
  numeric?: number;
  normalized?: string;
}

export interface ExamQuestionItem {
  id: string;
  sessionId: string;
  courseName: string;
  topicId: string;
  topicTitle: string;
  question: string;
  hint?: string;
  referenceAnswer: string;
  solutionSteps?: string[];
  difficulty: 'temel' | 'orta' | 'ileri';
  scoringMode: ExamScoringMode;
  autoExpectedKind?: AutoExpectedKind;
  autoExpectedRational?: ExactRationalSpec;
  autoExpectedNumeric?: number;
  autoExpectedNormalized?: string;
  autoTolerance?: number;
  sources: SourceTag[];
  sectionAnchorId?: string;
  cautionReason?: string;
}

export type ExamAnswerOutcome =
  | 'auto_correct'
  | 'auto_wrong'
  | 'self_correct'
  | 'self_partial'
  | 'self_wrong'
  | 'unverifiable_reviewed'
  | 'skipped';

export type ExamRunMode = 'learn' | 'daily' | 'rehearsal';

export interface ExamAnswerRecord {
  questionId: string;
  topicId: string;
  topicTitle: string;
  scoringMode: ExamScoringMode;
  userAnswer: string;
  outcome: ExamAnswerOutcome;
  mistakeReason?: MistakeReasonId;
  assisted?: boolean;
  isRepeatAttempt?: boolean;
  runMode?: ExamRunMode;
  answeredAtIso: string;
}

export interface MistakeNotebookEntry {
  id: string;
  questionId: string;
  sessionId: string;
  courseName: string;
  topicId: string;
  topicTitle: string;
  question: string;
  userAnswer: string;
  referenceAnswer: string;
  mistakeReason: MistakeReasonId;
  sources: SourceTag[];
  sectionAnchorId?: string;
  createdAtIso: string;
}

export const SPACED_INTERVALS_DAYS = [1, 3, 7] as const;

export interface SpacedRepetitionItem {
  id: string;
  questionId: string;
  sessionId: string;
  courseName: string;
  topicId: string;
  topicTitle: string;
  question: string;
  referenceAnswer: string;
  sources: SourceTag[];
  sectionAnchorId?: string;
  mistakeReason?: MistakeReasonId;
  stage: 0 | 1 | 2 | 3;
  intervalDays: number;
  dueAtIso: string;
  lastReviewedAtIso: string;
  reviewCount: number;
}

export interface ExamStoreState {
  version: 1;
  mistakes: MistakeNotebookEntry[];
  reviewQueue: SpacedRepetitionItem[];
  intervalsDays?: [number, number, number];
  seenQuestionIds?: string[];
}

export interface TopicErrorGroup {
  topicId: string;
  topicTitle: string;
  count: number;
  items: ExamAnswerRecord[];
}

export interface ExamRunSummary {
  totalQuestions: number;
  autoTotal: number;
  autoCorrect: number;
  autoWrong: number;
  firstUnassistedTotal: number;
  firstUnassistedCorrect: number;
  delayedUnassistedTotal: number;
  delayedUnassistedCorrect: number;
  assistedCount: number;
  assistedCorrect: number;
  selfEvalTotal: number;
  selfCorrect: number;
  selfPartial: number;
  selfWrong: number;
  unverifiableCount: number;
  skippedCount: number;
  errorsByTopic: TopicErrorGroup[];
  dueToday: SpacedRepetitionItem[];
}

export const EXAM_STORAGE_KEY = 'notera:exam-store:v1';

const PRIMARY_SOURCE_TYPES = new Set<SourceTag['type']>(['audio', 'board', 'slide']);

function normalizeText(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/[$\\{}()[\],.;:!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeSignificant(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((tok) => tok.length >= 4);
}

function overlapsDiscrepancy(
  text: string,
  discrepancies: readonly DiscrepancyItem[],
): DiscrepancyItem | undefined {
  if (discrepancies.length === 0) return undefined;
  const hay = normalizeText(text);
  for (const d of discrepancies) {
    const topicTokens = tokenizeSignificant(d.topic);
    const claimTokens = tokenizeSignificant(`${d.audioClaim} ${d.boardOrSlideClaim}`);
    const strongMatches = topicTokens.filter((t) => hay.includes(t)).length;
    if (topicTokens.length > 0 && strongMatches >= Math.min(2, topicTokens.length)) {
      return d;
    }
    const rawFragments = [
      ...extractSymbolicPhrases(d.audioClaim),
      ...extractSymbolicPhrases(d.boardOrSlideClaim),
    ];
    if (rawFragments.some((frag) => frag.length >= 4 && hay.includes(normalizeText(frag)))) {
      return d;
    }
    if (claimTokens.length > 0 && claimTokens.filter((t) => hay.includes(t)).length >= 3) {
      return d;
    }
  }
  return undefined;
}

function extractSymbolicPhrases(text: string): string[] {
  const matches = text.match(/"([^"]+)"/g) ?? [];
  return matches.map((m) => m.slice(1, -1));
}

function hasPrimarySource(sources: readonly SourceTag[]): boolean {
  return sources.some((s) => PRIMARY_SOURCE_TYPES.has(s.type));
}

type RationalParseResult =
  | { kind: 'rational'; num: bigint; den: bigint }
  | { kind: 'zero_denominator' }
  | { kind: 'unparsed' };

function absBigInt(n: bigint): bigint {
  return n < 0n ? -n : n;
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = absBigInt(a);
  let y = absBigInt(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function reduceRational(num: bigint, den: bigint): RationalParseResult {
  if (den === 0n) return { kind: 'zero_denominator' };
  if (num === 0n) return { kind: 'rational', num: 0n, den: 1n };
  const sign = den < 0n ? -1n : 1n;
  const sNum = num * sign;
  const sDen = absBigInt(den);
  const g = gcdBigInt(sNum, sDen);
  return { kind: 'rational', num: sNum / g, den: sDen / g };
}

function parsePlainDecimalToRational(raw: string): RationalParseResult {
  const cleaned = raw.trim();
  const m = /^([+-]?)\s*(\d+)(?:[.,](\d+))?$/.exec(cleaned);
  if (!m) return { kind: 'unparsed' };
  const neg = m[1] === '-';
  const intPart = m[2]!;
  const fracPart = m[3] ?? '';
  const digits = BigInt(`${intPart}${fracPart}`);
  const den = 10n ** BigInt(fracPart.length);
  return reduceRational(neg ? -digits : digits, den);
}

/**
 * Parses integers, `.` / `,` decimals, slash fractions `a/b`, and LaTeX `\frac{a}{b}`
 * using exact BigInt arithmetic (never uses eval or Function).
 */
export function parseExactRational(rawInput: string): RationalParseResult {
  const cleaned = rawInput
    .replace(/\$/g, '')
    .replace(/\\left|\\right/g, '')
    .replace(/\.$/, '')
    .trim();

  if (!cleaned) return { kind: 'unparsed' };

  const direct = parsePlainDecimalToRational(cleaned);
  if (direct.kind !== 'unparsed') return direct;

  // LaTeX fraction: optional leading sign + \frac{num}{den} or \dfrac{num}{den}
  const latexFrac = /^([+-]?)\s*\\d?frac\s*\{\s*([^{}]+?)\s*\}\s*\{\s*([^{}]+?)\s*\}$/.exec(
    cleaned,
  );
  if (latexFrac) {
    const outerNeg = latexFrac[1] === '-';
    const nRes = parsePlainDecimalToRational(latexFrac[2]!);
    const dRes = parsePlainDecimalToRational(latexFrac[3]!);
    if (nRes.kind !== 'rational' || dRes.kind !== 'rational') {
      return { kind: 'unparsed' };
    }
    if (dRes.num === 0n) return { kind: 'zero_denominator' };
    const signedNum = (outerNeg ? -nRes.num : nRes.num) * dRes.den;
    const combinedDen = nRes.den * dRes.num;
    return reduceRational(signedNum, combinedDen);
  }

  // Slash fraction a/b (only single slash)
  const slashParts = cleaned.split('/');
  if (slashParts.length === 2) {
    const nRes = parsePlainDecimalToRational(slashParts[0]!);
    const dRes = parsePlainDecimalToRational(slashParts[1]!);
    if (nRes.kind !== 'rational' || dRes.kind !== 'rational') {
      return { kind: 'unparsed' };
    }
    if (dRes.num === 0n) return { kind: 'zero_denominator' };
    return reduceRational(nRes.num * dRes.den, nRes.den * dRes.num);
  }

  return { kind: 'unparsed' };
}

const TURKISH_VERBAL_WORDS = new Set([
  'evet',
  'hayır',
  'doğru',
  'yanlış',
  'var',
  'yok',
  'sıfır',
  'tanımsız',
  'sonsuz',
  'tekil',
  'tersinir',
  'simetrik',
  'ortogonal',
  'pozitif',
  'negatif',
  'mümkün',
  'mümkün değil',
]);

const ATOMIC_MATH_SYMBOL_RE =
  /^(?:[A-Za-z](?:_\{?[A-Za-z0-9]+\}?)?|\\(?:alpha|beta|gamma|delta|epsilon|theta|lambda|mu|pi|rho|sigma|tau|phi|psi|omega))$/;

function hasClauseSeparator(text: string): boolean {
  if (text.includes(';')) return true;
  if (/\b(?:ve|veya|and|or)\b/i.test(text)) return true;
  // Detect any comma NOT serving purely as a single Turkish decimal separator between digits
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === ',') {
      const prev = text[i - 1] ?? '';
      const next = text[i + 1] ?? '';
      if (!/\d/.test(prev) || !/\d/.test(next)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Attempts to parse an unambiguous deterministic target (exact rational, atomic math symbol,
 * or recognized Turkish verbal keyword). Multi-assignments (`x=1, y=2`), zero denominators,
 * and unresolvable expressions return `{}` so they safely route to `self_eval`.
 */
export function parseDeterministicAnswerTarget(
  referenceAnswer: string,
): DeterministicAnswerTarget {
  const stripped = referenceAnswer
    .replace(/\$/g, '')
    .replace(/\\cdot/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\.$/, '')
    .trim();

  if (!stripped || hasClauseSeparator(stripped)) {
    return {};
  }

  // Handle scalar equality chains like "3 * 1 = 3" or "det = 0.5", but never multi-variable assignments
  const eqParts = stripped.split('=');
  if (eqParts.length >= 2) {
    for (let i = 0; i < eqParts.length - 1; i += 1) {
      if (hasClauseSeparator(eqParts[i]!)) return {};
    }
  }
  const candidate = (eqParts[eqParts.length - 1] ?? stripped).trim();
  if (!candidate || hasClauseSeparator(candidate)) {
    return {};
  }

  const rat = parseExactRational(candidate);
  if (rat.kind === 'zero_denominator') {
    return {};
  }
  if (rat.kind === 'rational') {
    const numeric = Number(rat.num) / Number(rat.den);
    return {
      kind: 'rational',
      rational: { num: rat.num.toString(), den: rat.den.toString() },
      ...(Number.isFinite(numeric) ? { numeric } : {}),
      normalized: `${rat.num}/${rat.den}`,
    };
  }

  const verbalLower = candidate.toLocaleLowerCase('tr-TR');
  if (TURKISH_VERBAL_WORDS.has(verbalLower)) {
    return {
      kind: 'verbal_tr',
      normalized: verbalLower,
    };
  }

  // Preserve exact case for single atomic math symbols (`x` != `X`)
  if (ATOMIC_MATH_SYMBOL_RE.test(candidate)) {
    return {
      kind: 'math_symbol',
      normalized: candidate,
    };
  }

  return {};
}

function findMatchingSection(
  queryText: string,
  guide: LectureGuideDocument,
): { id: string; title: string; sources: SourceTag[]; status?: MathItemVerification } | null {
  const tokens = tokenizeSignificant(queryText);
  let bestScore = 0;
  let bestSection: LectureGuideDocument['sections'][number] | null = null;

  for (const sec of guide.sections) {
    const secHay = normalizeText(
      `${sec.title} ${sec.narrativeMarkdown} ${sec.stepByStepDerivations.map((d) => d.title).join(' ')}`,
    );
    const score = tokens.reduce((acc, t) => (secHay.includes(t) ? acc + 1 : acc), 0);
    if (score > bestScore) {
      bestScore = score;
      bestSection = sec;
    }
  }

  const fallback = bestSection ?? guide.sections[0] ?? null;
  if (!fallback) return null;

  const extraConceptSources: SourceTag[] = [];
  for (const c of guide.concepts) {
    const cHay = normalizeText(`${c.term} ${c.plainExplanation}`);
    if (tokens.some((t) => cHay.includes(t))) {
      extraConceptSources.push(...c.sources);
    }
  }

  const combined = [...fallback.sources, ...extraConceptSources];
  const deduped: SourceTag[] = [];
  const seen = new Set<string>();
  for (const s of combined) {
    const k = `${s.type}:${s.ref}`;
    if (!seen.has(k)) {
      seen.add(k);
      deduped.push(s);
    }
  }

  return {
    id: fallback.id,
    title: `${fallback.order}. ${fallback.title}`,
    sources: deduped,
    status: guide.mathVerification?.itemStatuses[`section:${fallback.id}`],
  };
}

function determineScoringMode(
  sources: readonly SourceTag[],
  referenceAnswer: string,
  questionText: string,
  discrepancies: readonly DiscrepancyItem[],
  itemStatus?: MathItemVerification,
): {
  scoringMode: ExamScoringMode;
  cautionReason?: string;
  autoExpectedKind?: AutoExpectedKind;
  autoExpectedRational?: ExactRationalSpec;
  autoExpectedNumeric?: number;
  autoExpectedNormalized?: string;
} {
  const hitDiscrepancy = overlapsDiscrepancy(`${questionText} ${referenceAnswer}`, discrepancies);
  if (hitDiscrepancy) {
    return {
      scoringMode: 'unverifiable',
      cautionReason: `Bu madde kaynak çelişkisi kaydıyla (${hitDiscrepancy.topic}) kesişiyor; kesin puan üretilmez.`,
    };
  }

  if (itemStatus?.status === 'warning') {
    return {
      scoringMode: 'unverifiable',
      cautionReason:
        itemStatus.issues[0]?.message ??
        'Bağlı formülde matematik doğrulama uyarısı bulunduğu için otomatik puan üretilmez.',
    };
  }

  if (!hasPrimarySource(sources)) {
    return {
      scoringMode: 'unverifiable',
      cautionReason:
        'Bu maddeye bağlı ses, tahta veya slayt birincil kaynağı doğrulanamadığı için kesin puan verilmez.',
    };
  }

  const det = parseDeterministicAnswerTarget(referenceAnswer);
  if (det.kind && (det.rational || det.numeric !== undefined || det.normalized !== undefined)) {
    return {
      scoringMode: 'auto',
      autoExpectedKind: det.kind,
      ...(det.rational ? { autoExpectedRational: det.rational } : {}),
      ...(det.numeric !== undefined ? { autoExpectedNumeric: det.numeric } : {}),
      ...(det.normalized !== undefined ? { autoExpectedNormalized: det.normalized } : {}),
    };
  }

  return { scoringMode: 'self_eval' };
}

function assignDeterministicFields(evalMeta: ReturnType<typeof determineScoringMode>) {
  return {
    ...(evalMeta.autoExpectedKind ? { autoExpectedKind: evalMeta.autoExpectedKind } : {}),
    ...(evalMeta.autoExpectedRational
      ? { autoExpectedRational: evalMeta.autoExpectedRational }
      : {}),
    ...(evalMeta.autoExpectedNumeric !== undefined
      ? { autoExpectedNumeric: evalMeta.autoExpectedNumeric }
      : {}),
    ...(evalMeta.autoExpectedNormalized !== undefined
      ? { autoExpectedNormalized: evalMeta.autoExpectedNormalized }
      : {}),
  };
}

/**
 * Extracts verifiable exam questions strictly from an existing LectureGuideDocument.
 * Items with discrepancies, math warnings, or missing primary sources are marked `unverifiable`.
 */
export function extractExamQuestions(
  session: SessionRecord,
  guide: LectureGuideDocument | null,
): ExamQuestionItem[] {
  if (!guide) return [];

  const questions: ExamQuestionItem[] = [];
  const itemStatuses = guide.mathVerification?.itemStatuses ?? {};

  // 1. Self-test questions
  guide.selfTestQuestions.forEach((sq, idx) => {
    const match = findMatchingSection(`${sq.question} ${sq.answer}`, guide);
    const sources = match?.sources ?? [];
    const evalMeta = determineScoringMode(
      sources,
      sq.answer,
      sq.question,
      guide.discrepancies,
      match?.status,
    );

    questions.push({
      id: `${session.id}:selftest:${idx}`,
      sessionId: session.id,
      courseName: session.courseName,
      topicId: match?.id ?? 'anchor-selftest',
      topicTitle: match?.title ?? 'Genel Pekiştirme',
      question: sq.question,
      ...(sq.hint ? { hint: sq.hint } : {}),
      referenceAnswer: sq.answer,
      difficulty: sq.difficulty,
      scoringMode: evalMeta.scoringMode,
      ...assignDeterministicFields(evalMeta),
      sources,
      sectionAnchorId: match ? `section-${match.id}` : 'anchor-selftest',
      ...(evalMeta.cautionReason ? { cautionReason: evalMeta.cautionReason } : {}),
    });
  });

  // 2. Section checkpoints
  guide.sections.forEach((sec) => {
    if (!sec.checkpointQuestion) return;
    const secStatus = itemStatuses[`section:${sec.id}`];
    const evalMeta = determineScoringMode(
      sec.sources,
      sec.checkpointQuestion.answer,
      `${sec.title} ${sec.checkpointQuestion.question}`,
      guide.discrepancies,
      secStatus,
    );

    questions.push({
      id: `${session.id}:checkpoint:${sec.id}`,
      sessionId: session.id,
      courseName: session.courseName,
      topicId: sec.id,
      topicTitle: `${sec.order}. ${sec.title}`,
      question: sec.checkpointQuestion.question,
      referenceAnswer: sec.checkpointQuestion.answer,
      difficulty: 'temel',
      scoringMode: evalMeta.scoringMode,
      ...assignDeterministicFields(evalMeta),
      sources: sec.sources,
      sectionAnchorId: `section-${sec.id}`,
      ...(evalMeta.cautionReason ? { cautionReason: evalMeta.cautionReason } : {}),
    });
  });

  // 3. Worked examples turned into practice problems (hide steps until submitted)
  guide.workedExamples.forEach((ex, idx) => {
    const exStatus = itemStatuses[`example:${idx}`];
    const match = findMatchingSection(`${ex.title} ${ex.problemMarkdown}`, guide);
    const evalMeta = determineScoringMode(
      ex.sources,
      ex.finalAnswer,
      `${ex.title} ${ex.problemMarkdown}`,
      guide.discrepancies,
      exStatus,
    );

    questions.push({
      id: `${session.id}:example:${idx}`,
      sessionId: session.id,
      courseName: session.courseName,
      topicId: match?.id ?? `example-${idx}`,
      topicTitle: match?.title ?? ex.title,
      question: ex.problemMarkdown,
      referenceAnswer: `${ex.finalAnswer} — ${ex.takeaway}`,
      solutionSteps: ex.steps,
      difficulty: 'orta',
      scoringMode: evalMeta.scoringMode,
      ...assignDeterministicFields(evalMeta),
      sources: ex.sources,
      sectionAnchorId: `example-${idx}`,
      ...(evalMeta.cautionReason ? { cautionReason: evalMeta.cautionReason } : {}),
    });
  });

  return questions;
}

export interface EvaluateAutoOptions {
  tolerance?: number;
}

/**
 * Evaluates a user answer ONLY when `item.scoringMode === 'auto'` and the student input
 * resolves unambiguously. Unresolvable inputs return `null` so callers route to `self_eval`.
 */
export function evaluateAutoAnswer(
  item: ExamQuestionItem,
  userAnswer: string,
  options?: EvaluateAutoOptions,
): 'auto_correct' | 'auto_wrong' | null {
  if (item.scoringMode !== 'auto') return null;

  const cleaned = userAnswer.replace(/\$/g, '').replace(/\.$/, '').trim();
  if (!cleaned) return 'auto_wrong';

  const expectedKind: AutoExpectedKind | undefined =
    item.autoExpectedKind ??
    (item.autoExpectedRational || item.autoExpectedNumeric !== undefined
      ? 'rational'
      : item.autoExpectedNormalized !== undefined
        ? TURKISH_VERBAL_WORDS.has(item.autoExpectedNormalized.toLocaleLowerCase('tr-TR'))
          ? 'verbal_tr'
          : 'math_symbol'
        : undefined);

  if (expectedKind === 'rational') {
    let expectedRat: { num: bigint; den: bigint } | null = null;
    if (item.autoExpectedRational) {
      expectedRat = {
        num: BigInt(item.autoExpectedRational.num),
        den: BigInt(item.autoExpectedRational.den),
      };
    } else if (item.autoExpectedNumeric !== undefined) {
      const parsedExp = parseExactRational(String(item.autoExpectedNumeric));
      if (parsedExp.kind === 'rational') {
        expectedRat = { num: parsedExp.num, den: parsedExp.den };
      }
    }
    if (!expectedRat) return null;

    if (hasClauseSeparator(cleaned)) return null;
    const userRat = parseExactRational(cleaned);
    if (userRat.kind === 'zero_denominator') return 'auto_wrong';
    if (userRat.kind === 'unparsed') return null;

    if (userRat.num === expectedRat.num && userRat.den === expectedRat.den) {
      return 'auto_correct';
    }

    const tol = options?.tolerance ?? item.autoTolerance;
    if (typeof tol === 'number' && Number.isFinite(tol) && tol > 0) {
      const diff = Math.abs(
        Number(userRat.num) / Number(userRat.den) -
          Number(expectedRat.num) / Number(expectedRat.den),
      );
      if (Number.isFinite(diff) && diff <= tol) {
        return 'auto_correct';
      }
    }
    return 'auto_wrong';
  }

  if (expectedKind === 'math_symbol' && item.autoExpectedNormalized !== undefined) {
    if (!ATOMIC_MATH_SYMBOL_RE.test(cleaned)) {
      return null;
    }
    return cleaned === item.autoExpectedNormalized ? 'auto_correct' : 'auto_wrong';
  }

  if (expectedKind === 'verbal_tr' && item.autoExpectedNormalized !== undefined) {
    if (/[=/+\-*^,;0-9]/.test(cleaned)) return null;
    const lower = cleaned.toLocaleLowerCase('tr-TR');
    if (lower === item.autoExpectedNormalized) return 'auto_correct';
    if (TURKISH_VERBAL_WORDS.has(lower) || /^[a-zçğıöşü]+$/i.test(cleaned)) {
      return 'auto_wrong';
    }
    return null;
  }

  return null;
}

export type SubmissionResolution =
  | { mode: 'unverifiable' }
  | { mode: 'auto'; outcome: 'auto_correct' | 'auto_wrong' }
  | { mode: 'self_eval'; fallbackFromAuto: boolean };

/**
 * Resolves a student answer safely for UI callers: if deterministic evaluation returns `null`,
 * always routes cleanly to self-evaluation instead of guessing wrong/right.
 */
export function resolveAutoOrSelfEvalSubmission(
  item: ExamQuestionItem,
  userAnswer: string,
  options?: EvaluateAutoOptions,
): SubmissionResolution {
  if (item.scoringMode === 'unverifiable') {
    return { mode: 'unverifiable' };
  }
  if (item.scoringMode === 'auto') {
    const outcome = evaluateAutoAnswer(item, userAnswer, options);
    if (outcome !== null) {
      return { mode: 'auto', outcome };
    }
    return { mode: 'self_eval', fallbackFromAuto: true };
  }
  return { mode: 'self_eval', fallbackFromAuto: false };
}

export function getEffectiveIntervals(
  store: Pick<ExamStoreState, 'intervalsDays'>,
): [number, number, number] {
  const raw = store.intervalsDays;
  if (
    Array.isArray(raw) &&
    raw.length === 3 &&
    raw.every((n) => Number.isFinite(n) && n >= 1 && n <= 180)
  ) {
    return [Math.round(raw[0]!), Math.round(raw[1]!), Math.round(raw[2]!)];
  }
  return [...SPACED_INTERVALS_DAYS];
}

export function updateExamIntervals(
  store: ExamStoreState,
  intervals: [number, number, number],
): ExamStoreState {
  const sanitized: [number, number, number] = [
    Math.max(1, Math.min(180, Math.round(intervals[0] || 1))),
    Math.max(1, Math.min(180, Math.round(intervals[1] || 3))),
    Math.max(1, Math.min(180, Math.round(intervals[2] || 7))),
  ];
  return {
    ...store,
    intervalsDays: sanitized,
  };
}

export function createEmptyExamStore(): ExamStoreState {
  return {
    version: 1,
    mistakes: [],
    reviewQueue: [],
    intervalsDays: [...SPACED_INTERVALS_DAYS],
    seenQuestionIds: [],
  };
}

function addDaysIso(baseDate: Date, days: number): string {
  const next = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000);
  return next.toISOString();
}

export function recordExamOutcome(
  store: ExamStoreState,
  item: ExamQuestionItem,
  record: ExamAnswerRecord,
  now: Date = new Date(),
): ExamStoreState {
  if (item.scoringMode === 'unverifiable' || record.outcome === 'unverifiable_reviewed') {
    return store;
  }

  const nowIso = now.toISOString();
  const intervals = getEffectiveIntervals(store);
  const prevSeen = store.seenQuestionIds ?? [];
  const nextSeen = prevSeen.includes(item.id) ? prevSeen : [...prevSeen, item.id];

  const isWrongOrPartial =
    record.outcome === 'auto_wrong' ||
    record.outcome === 'self_wrong' ||
    record.outcome === 'self_partial';

  let nextMistakes = [...store.mistakes];
  let nextQueue = [...store.reviewQueue];

  if (isWrongOrPartial) {
    const reason: MistakeReasonId = record.mistakeReason ?? 'kavram_eksigi';
    const mistakeEntry: MistakeNotebookEntry = {
      id: `m-${item.id}`,
      questionId: item.id,
      sessionId: item.sessionId,
      courseName: item.courseName,
      topicId: item.topicId,
      topicTitle: item.topicTitle,
      question: item.question,
      userAnswer: record.userAnswer,
      referenceAnswer: item.referenceAnswer,
      mistakeReason: reason,
      sources: item.sources,
      ...(item.sectionAnchorId ? { sectionAnchorId: item.sectionAnchorId } : {}),
      createdAtIso: nowIso,
    };

    const mIdx = nextMistakes.findIndex((m) => m.questionId === item.id);
    if (mIdx >= 0) {
      nextMistakes[mIdx] = mistakeEntry;
    } else {
      nextMistakes = [mistakeEntry, ...nextMistakes];
    }

    const existingQueue = nextQueue.find((q) => q.questionId === item.id);
    const isDuplicateAtSameInstant =
      existingQueue !== undefined &&
      existingQueue.stage === 0 &&
      existingQueue.lastReviewedAtIso === nowIso;

    const reviewItem: SpacedRepetitionItem = {
      id: `sr-${item.id}`,
      questionId: item.id,
      sessionId: item.sessionId,
      courseName: item.courseName,
      topicId: item.topicId,
      topicTitle: item.topicTitle,
      question: item.question,
      referenceAnswer: item.referenceAnswer,
      sources: item.sources,
      ...(item.sectionAnchorId ? { sectionAnchorId: item.sectionAnchorId } : {}),
      mistakeReason: reason,
      stage: 0,
      intervalDays: intervals[0],
      // Due immediately for today's review queue & topic reinforcement
      dueAtIso: nowIso,
      lastReviewedAtIso: nowIso,
      reviewCount: isDuplicateAtSameInstant
        ? existingQueue.reviewCount
        : (existingQueue?.reviewCount ?? 0) + 1,
    };

    const qIdx = nextQueue.findIndex((q) => q.questionId === item.id);
    if (qIdx >= 0) {
      nextQueue[qIdx] = reviewItem;
    } else {
      nextQueue = [reviewItem, ...nextQueue];
    }
  } else if (
    !record.assisted &&
    (record.outcome === 'auto_correct' || record.outcome === 'self_correct')
  ) {
    // Only unassisted success ON OR AFTER dueAtIso advances the spaced-repetition ladder
    const qIdx = nextQueue.findIndex((q) => q.questionId === item.id);
    if (qIdx >= 0) {
      const current = nextQueue[qIdx]!;
      const dueMs = new Date(current.dueAtIso).getTime();
      const nowMs = now.getTime();
      if (Number.isFinite(dueMs) && nowMs < dueMs) {
        // Not due yet: keep stage, dueAtIso, and queue entry unchanged
        return {
          version: 1,
          mistakes: nextMistakes,
          reviewQueue: nextQueue,
          intervalsDays: intervals,
          seenQuestionIds: nextSeen,
        };
      }
      if (current.stage >= 3) {
        nextQueue.splice(qIdx, 1);
      } else {
        const nextStage = (current.stage + 1) as 1 | 2 | 3;
        const intervalDays = intervals[nextStage - 1]!;
        nextQueue[qIdx] = {
          ...current,
          stage: nextStage,
          intervalDays,
          dueAtIso: addDaysIso(now, intervalDays),
          lastReviewedAtIso: nowIso,
          reviewCount: current.reviewCount + 1,
        };
      }
    }
  }

  return {
    version: 1,
    mistakes: nextMistakes,
    reviewQueue: nextQueue,
    intervalsDays: intervals,
    seenQuestionIds: nextSeen,
  };
}

export function getDueReviewItems(
  store: ExamStoreState,
  now: Date = new Date(),
  sessionId?: string,
): SpacedRepetitionItem[] {
  const cutoff = now.getTime();
  return store.reviewQueue.filter((item) => {
    if (sessionId && item.sessionId !== sessionId) return false;
    const dueMs = new Date(item.dueAtIso).getTime();
    return Number.isFinite(dueMs) && dueMs <= cutoff;
  });
}

export function removeMistakeEntry(
  store: ExamStoreState,
  mistakeId: string,
): ExamStoreState {
  return {
    ...store,
    mistakes: store.mistakes.filter((m) => m.id !== mistakeId),
  };
}

export function formatMetricRatio(numerator: number, denominator: number): string {
  if (denominator <= 0) return 'Veri yok';
  return `${numerator} / ${denominator}`;
}

export function summarizeExamRun(
  questions: readonly ExamQuestionItem[],
  answers: readonly ExamAnswerRecord[],
  store: ExamStoreState,
  now: Date = new Date(),
  sessionId?: string,
): ExamRunSummary {
  let autoTotal = 0;
  let autoCorrect = 0;
  let autoWrong = 0;
  let firstUnassistedTotal = 0;
  let firstUnassistedCorrect = 0;
  let delayedUnassistedTotal = 0;
  let delayedUnassistedCorrect = 0;
  let assistedCount = 0;
  let assistedCorrect = 0;
  let selfEvalTotal = 0;
  let selfCorrect = 0;
  let selfPartial = 0;
  let selfWrong = 0;
  let unverifiableCount = 0;
  let skippedCount = 0;

  const errorGroups = new Map<string, TopicErrorGroup>();

  for (const ans of answers) {
    if (ans.assisted) {
      assistedCount += 1;
      if (ans.outcome === 'auto_correct' || ans.outcome === 'self_correct') {
        assistedCorrect += 1;
      }
      if (ans.outcome === 'auto_wrong') {
        autoWrong += 1;
      }
    } else if (ans.outcome === 'auto_correct') {
      autoTotal += 1;
      autoCorrect += 1;
      if (ans.isRepeatAttempt) {
        delayedUnassistedTotal += 1;
        delayedUnassistedCorrect += 1;
      } else {
        firstUnassistedTotal += 1;
        firstUnassistedCorrect += 1;
      }
    } else if (ans.outcome === 'auto_wrong') {
      autoTotal += 1;
      autoWrong += 1;
      if (ans.isRepeatAttempt) {
        delayedUnassistedTotal += 1;
      } else {
        firstUnassistedTotal += 1;
      }
    } else if (ans.outcome === 'self_correct') {
      selfEvalTotal += 1;
      selfCorrect += 1;
    } else if (ans.outcome === 'self_partial') {
      selfEvalTotal += 1;
      selfPartial += 1;
    } else if (ans.outcome === 'self_wrong') {
      selfEvalTotal += 1;
      selfWrong += 1;
    } else if (ans.outcome === 'unverifiable_reviewed') {
      unverifiableCount += 1;
    } else if (ans.outcome === 'skipped') {
      skippedCount += 1;
    }

    if (
      ans.outcome === 'auto_wrong' ||
      ans.outcome === 'self_wrong' ||
      ans.outcome === 'self_partial'
    ) {
      const existing = errorGroups.get(ans.topicId);
      if (existing) {
        existing.count += 1;
        existing.items.push(ans);
      } else {
        errorGroups.set(ans.topicId, {
          topicId: ans.topicId,
          topicTitle: ans.topicTitle,
          count: 1,
          items: [ans],
        });
      }
    }
  }

  return {
    totalQuestions: questions.length,
    autoTotal,
    autoCorrect,
    autoWrong,
    firstUnassistedTotal,
    firstUnassistedCorrect,
    delayedUnassistedTotal,
    delayedUnassistedCorrect,
    assistedCount,
    assistedCorrect,
    selfEvalTotal,
    selfCorrect,
    selfPartial,
    selfWrong,
    unverifiableCount,
    skippedCount,
    errorsByTopic: Array.from(errorGroups.values()),
    dueToday: getDueReviewItems(store, now, sessionId),
  };
}

export interface LearnWorkedExamplePlan {
  exampleIndex: number;
  title: string;
  problemMarkdown: string;
  fullSteps: string[];
  visibleStepsWhenFaded: string[];
  hiddenFinalStep: string;
  finalAnswer: string;
  takeaway: string;
  sources: SourceTag[];
  sectionAnchorId: string;
  cautionReason?: string;
  independentQuestion: ExamQuestionItem | null;
}

/**
 * Builds the 3-stage worked-example flow (full solution -> faded final step -> distinct unassisted question)
 * strictly from verified guide data. Never fabricates a missing independent question.
 */
export function buildLearnWorkedExampleFlow(
  session: SessionRecord | null,
  guide: LectureGuideDocument | null,
): LearnWorkedExamplePlan[] {
  if (!session || !guide || guide.workedExamples.length === 0) return [];

  const allQuestions = extractExamQuestions(session, guide);
  const itemStatuses = guide.mathVerification?.itemStatuses ?? {};

  return guide.workedExamples.map((ex, idx) => {
    const steps = ex.steps.filter((s) => s.trim().length > 0);
    const visibleStepsWhenFaded = steps.length > 1 ? steps.slice(0, -1) : [];
    const hiddenFinalStep =
      steps.length > 0 ? steps[steps.length - 1]! : ex.finalAnswer;

    const exId = `${session.id}:example:${idx}`;
    const candidateDiff = allQuestions.find(
      (q) => q.id !== exId && q.scoringMode !== 'unverifiable',
    );
    const exStatus = itemStatuses[`example:${idx}`];
    const cautionReason =
      exStatus?.status === 'warning'
        ? exStatus.issues[0]?.message ??
          'Bu örnekte doğrulama uyarısı bulunduğu için otomatik puan üretilmez.'
        : undefined;

    return {
      exampleIndex: idx,
      title: ex.title,
      problemMarkdown: ex.problemMarkdown,
      fullSteps: steps,
      visibleStepsWhenFaded,
      hiddenFinalStep,
      finalAnswer: ex.finalAnswer,
      takeaway: ex.takeaway,
      sources: ex.sources,
      sectionAnchorId: `example-${idx}`,
      ...(cautionReason ? { cautionReason } : {}),
      independentQuestion: candidateDiff ?? null,
    };
  });
}

/**
 * Round-robins items across distinct `topicId`s without changing any item's id,
 * referenceAnswer, or source tags.
 */
export function interleaveQuestionsByTopic(
  questions: readonly ExamQuestionItem[],
): ExamQuestionItem[] {
  if (questions.length <= 1) return [...questions];

  const buckets = new Map<string, ExamQuestionItem[]>();
  const topicOrder: string[] = [];

  for (const q of questions) {
    const list = buckets.get(q.topicId);
    if (list) {
      list.push(q);
    } else {
      buckets.set(q.topicId, [q]);
      topicOrder.push(q.topicId);
    }
  }

  if (topicOrder.length < 2) {
    return [...questions];
  }

  const out: ExamQuestionItem[] = [];
  let remaining = questions.length;
  while (remaining > 0) {
    let progressed = false;
    for (const topicId of topicOrder) {
      const bucket = buckets.get(topicId);
      if (bucket && bucket.length > 0) {
        out.push(bucket.shift()!);
        remaining -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return out;
}

export interface DailyStudyDeckResult {
  items: ExamQuestionItem[];
  dueQuestionIds: string[];
  dueCount: number;
  distinctTopicCount: number;
  interleaved: boolean;
  hideTopicBeforeReveal: boolean;
  singleTopicNotice?: string;
}

/**
 * Builds today's daily study queue: due spaced-repetition items come strictly first,
 * remaining session items follow, and when >= 2 independent topics exist they are interleaved
 * with topic/method names hidden before the student submits an answer.
 */
export function buildDailyStudyDeck(
  session: SessionRecord | null,
  guide: LectureGuideDocument | null,
  store: ExamStoreState,
  now: Date = new Date(),
): DailyStudyDeckResult {
  if (!session) {
    return {
      items: [],
      dueQuestionIds: [],
      dueCount: 0,
      distinctTopicCount: 0,
      interleaved: false,
      hideTopicBeforeReveal: false,
    };
  }

  const sessionQuestions = extractExamQuestions(session, guide);
  const dueEntries = getDueReviewItems(store, now, session.id);

  const byId = new Map(sessionQuestions.map((q) => [q.id, q] as const));
  const dueItems: ExamQuestionItem[] = [];
  const dueIds = new Set<string>();

  for (const d of dueEntries) {
    if (dueIds.has(d.questionId)) continue;
    dueIds.add(d.questionId);
    const matched = byId.get(d.questionId);
    if (matched) {
      dueItems.push(matched);
    } else {
      dueItems.push({
        id: d.questionId,
        sessionId: d.sessionId,
        courseName: d.courseName,
        topicId: d.topicId,
        topicTitle: d.topicTitle,
        question: d.question,
        referenceAnswer: d.referenceAnswer,
        difficulty: 'orta',
        scoringMode: 'self_eval',
        sources: d.sources,
        ...(d.sectionAnchorId ? { sectionAnchorId: d.sectionAnchorId } : {}),
      });
    }
  }

  const freshItems = sessionQuestions.filter((q) => !dueIds.has(q.id));
  const combinedAll = [...dueItems, ...freshItems];
  const distinctTopics = new Set(combinedAll.map((q) => q.topicId));
  const distinctTopicCount = distinctTopics.size;
  const interleaved = distinctTopicCount >= 2;

  const orderedDue = interleaved ? interleaveQuestionsByTopic(dueItems) : dueItems;
  const orderedFresh = interleaved ? interleaveQuestionsByTopic(freshItems) : freshItems;
  const items = [...orderedDue, ...orderedFresh];

  return {
    items,
    dueQuestionIds: Array.from(dueIds),
    dueCount: orderedDue.length,
    distinctTopicCount,
    interleaved,
    hideTopicBeforeReveal: interleaved,
    ...(!interleaved && items.length > 0
      ? {
          singleTopicNotice:
            'En az iki bağımsız konu bulunmadığı için bu oturum tek konu düzeninde çalışılıyor.',
        }
      : {}),
  };
}

export const ACTIVE_RUN_STORAGE_KEY = 'notera:exam-active-run:v1';

export interface ActiveExamRunState {
  version: 1;
  sessionId: string;
  mode: 'daily' | 'rehearsal';
  deck: ExamQuestionItem[];
  hideTopicBeforeReveal: boolean;
  currentIdx: number;
  answers: ExamAnswerRecord[];
  draftAnswer: string;
  assistedByQuestionId: Record<string, boolean>;
  rehearsalDrafts: Record<string, string>;
  startedAtIso: string;
}

export function loadActiveExamRun(sessionId: string): ActiveExamRunState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveExamRunState>;
    if (parsed?.version !== 1 || parsed.sessionId !== sessionId) return null;
    if (!Array.isArray(parsed.deck) || parsed.deck.length === 0) return null;
    return {
      version: 1,
      sessionId: parsed.sessionId,
      mode: parsed.mode === 'rehearsal' ? 'rehearsal' : 'daily',
      deck: parsed.deck,
      hideTopicBeforeReveal: Boolean(parsed.hideTopicBeforeReveal),
      currentIdx:
        typeof parsed.currentIdx === 'number' && parsed.currentIdx >= 0
          ? Math.min(parsed.deck.length - 1, parsed.currentIdx)
          : 0,
      answers: Array.isArray(parsed.answers) ? parsed.answers : [],
      draftAnswer: typeof parsed.draftAnswer === 'string' ? parsed.draftAnswer : '',
      assistedByQuestionId:
        parsed.assistedByQuestionId && typeof parsed.assistedByQuestionId === 'object'
          ? parsed.assistedByQuestionId
          : {},
      rehearsalDrafts:
        parsed.rehearsalDrafts && typeof parsed.rehearsalDrafts === 'object'
          ? parsed.rehearsalDrafts
          : {},
      startedAtIso:
        typeof parsed.startedAtIso === 'string'
          ? parsed.startedAtIso
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveActiveExamRun(run: ActiveExamRunState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(run));
  } catch {
    // ignore storage quota errors
  }
}

export function clearActiveExamRun(sessionId?: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (sessionId) {
      const existing = loadActiveExamRun(sessionId);
      if (!existing) return;
    }
    window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadExamStore(): ExamStoreState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyExamStore();
    }
    const raw = window.localStorage.getItem(EXAM_STORAGE_KEY);
    if (!raw) return createEmptyExamStore();
    const parsed = JSON.parse(raw) as Partial<ExamStoreState>;
    if (parsed?.version !== 1) return createEmptyExamStore();
    return {
      version: 1,
      mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes : [],
      reviewQueue: Array.isArray(parsed.reviewQueue) ? parsed.reviewQueue : [],
      intervalsDays: getEffectiveIntervals({ intervalsDays: parsed.intervalsDays }),
      seenQuestionIds: Array.isArray(parsed.seenQuestionIds)
        ? parsed.seenQuestionIds.filter((s) => typeof s === 'string')
        : [],
    };
  } catch {
    return createEmptyExamStore();
  }
}

export function saveExamStore(store: ExamStoreState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(EXAM_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}
