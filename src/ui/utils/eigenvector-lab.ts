import type { LectureGuideDocument, SourceTag } from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';

export type EigenvectorPreset = 'oblique' | 'axis';
export type EigenvectorDirectionState = 'opposite' | 'undefined_zero' | 'same';

export interface Vec2 {
  x: number;
  y: number;
}

export interface EigenvectorEvaluation {
  preset: EigenvectorPreset;
  lambda: number;
  eigenvector: Vec2;
  matrix: [[number, number], [number, number]];
  resultant: Vec2;
  lambdaV: Vec2;
  directionState: EigenvectorDirectionState;
  directionLabel: string;
  scaleFactor: number;
  resultText: string;
  matrixReadout: string;
}

export const DEFAULT_LAMBDA = -2;
export const MIN_LAMBDA = -3;
export const MAX_LAMBDA = 3;
export const LAMBDA_STEP = 0.1;

/**
 * Clamps lambda to [-3, 3], rounds to 1 decimal, and snaps near-zero values to exact 0
 * so the degenerate zero-vector case is reliably reachable.
 */
export function normalizeLambda(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_LAMBDA;
  const clamped = Math.max(MIN_LAMBDA, Math.min(MAX_LAMBDA, raw));
  if (Math.abs(clamped) < 0.05) return 0;
  const rounded = Math.round(clamped * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatNum(value: number): string {
  const clean = Math.abs(value) < 1e-9 ? 0 : Math.round(value * 100) / 100;
  return Number.isInteger(clean) ? String(clean) : clean.toFixed(1).replace('.', ',');
}

/**
 * Evaluates A(λ)v = λv with a fixed non-zero eigenvector v.
 * - oblique: v = (2, 1), A(λ) = P diag(λ, 1) P^{-1} where P = [[2, -1], [1, 2]]
 * - axis:    v = (1, 0), A(λ) = diag(λ, 1)
 */
export function evaluateEigenvectorState(
  rawLambda: number,
  preset: EigenvectorPreset = 'oblique',
): EigenvectorEvaluation {
  const lambda = normalizeLambda(rawLambda);
  const eigenvector: Vec2 = preset === 'axis' ? { x: 1, y: 0 } : { x: 2, y: 1 };

  const matrix: [[number, number], [number, number]] =
    preset === 'axis'
      ? [
          [lambda, 0],
          [0, 1],
        ]
      : [
          [(4 * lambda + 1) / 5, (2 * lambda - 2) / 5],
          [(2 * lambda - 2) / 5, (lambda + 4) / 5],
        ];

  const resultant: Vec2 = {
    x: matrix[0][0] * eigenvector.x + matrix[0][1] * eigenvector.y,
    y: matrix[1][0] * eigenvector.x + matrix[1][1] * eigenvector.y,
  };
  const lambdaV: Vec2 = {
    x: lambda * eigenvector.x,
    y: lambda * eigenvector.y,
  };

  let directionState: EigenvectorDirectionState;
  let directionLabel: string;
  if (lambda === 0) {
    directionState = 'undefined_zero';
    directionLabel = 'Yön tanımsız (sıfır vektörü)';
  } else if (lambda < 0) {
    directionState = 'opposite';
    directionLabel = 'Ters yön';
  } else {
    directionState = 'same';
    directionLabel = 'Aynı yön';
  }

  const scaleFactor = Math.abs(lambda);
  const vecLabel = `(${formatNum(resultant.x)}; ${formatNum(resultant.y)})`;
  const resultText =
    lambda === 0
      ? `Av = (0; 0) — yön tanımsız`
      : `Av = ${vecLabel} — ${directionLabel.toLocaleLowerCase('tr-TR')}, ${formatNum(scaleFactor)}× ölçek`;

  const matrixReadout =
    `A(${formatNum(lambda)}) = [[${formatNum(matrix[0][0])}; ${formatNum(matrix[0][1])}], ` +
    `[${formatNum(matrix[1][0])}; ${formatNum(matrix[1][1])}]]`;

  return {
    preset,
    lambda,
    eigenvector,
    matrix,
    resultant,
    lambdaV,
    directionState,
    directionLabel,
    scaleFactor,
    resultText,
    matrixReadout,
  };
}

/**
 * Projects a 2D world coordinate (wx, wy) onto the eigenspace span{v} to compute λ.
 */
export function projectPointToLambda(wx: number, wy: number, eigenvector: Vec2): number {
  const normSq = eigenvector.x * eigenvector.x + eigenvector.y * eigenvector.y;
  if (normSq === 0) return DEFAULT_LAMBDA;
  const proj = (wx * eigenvector.x + wy * eigenvector.y) / normSq;
  return normalizeLambda(proj);
}

const EIGEN_KEYWORDS = [
  'özvektör',
  'özdeğer',
  'ozvektor',
  'ozdeger',
  'eigenvector',
  'eigenvalue',
  'köşegenleştirme',
  'kosegenlestirme',
];

/**
 * True only when the session or synthesized guide explicitly covers eigenvectors/eigenvalues,
 * so unrelated courses (e.g. Calculus II, History) are never forced into the eigenvector demo.
 */
export function isEigenvectorSession(
  session: SessionRecord | null,
  guide: LectureGuideDocument | null,
): boolean {
  if (!session && !guide) return false;
  const parts: string[] = [];
  if (session) {
    parts.push(session.title, session.courseName);
  }
  if (guide) {
    parts.push(
      guide.meta.lectureTitle,
      guide.bigPicture.coreIdea,
      ...guide.concepts.map((c) => `${c.term} ${c.plainExplanation}`),
      ...guide.sections.map((s) => s.title),
    );
  }
  const haystack = parts.join(' ').toLocaleLowerCase('tr-TR');
  return EIGEN_KEYWORDS.some((kw) => haystack.includes(kw));
}

export interface ExperimentPredictionOption {
  id: 'A' | 'B' | 'C';
  label: string;
  errorReason?: string;
}

export interface ExperimentPredictionChallenge {
  id: string;
  order: 1 | 2;
  prompt: string;
  startLambda: number;
  revealLambda: number;
  preset: EigenvectorPreset;
  options: readonly ExperimentPredictionOption[];
  correctOptionId: 'A' | 'B' | 'C';
  sourceSolution: string;
  sourceRef: SourceTag;
}

export interface ExperimentPredictionEvaluation {
  isCorrect: boolean;
  errorReason?: string;
  sourceSolution: string;
  sourceRef: SourceTag;
  hasFollowUp: boolean;
}

export const EIGENVECTOR_PREDICTION_CHALLENGES: readonly ExperimentPredictionChallenge[] = [
  {
    id: 'eigen-predict-zero',
    order: 1,
    prompt:
      'Ölçek katsayısı λ = -2,0 konumundan λ = 0 değerine getirildiğinde Av vektörünün yönü ve boyu nasıl olur?',
    startLambda: -2,
    revealLambda: 0,
    preset: 'oblique',
    correctOptionId: 'B',
    options: [
      {
        id: 'A',
        label: 'v ile aynı yönde, boyu yarıya iner',
        errorReason:
          'λ = 0 olduğunda tüm bileşenler sıfırla çarpılır (0 · v = (0; 0)); pozitif ölçekleme gibi aynı yönde boyu küçülüp kalmaz.',
      },
      {
        id: 'B',
        label: 'Sıfır vektörü (0; 0) oluşur ve yön tanımsız kalır',
      },
      {
        id: 'C',
        label: 'Ters yönde birim vektör uzunluğunda kalır',
        errorReason:
          'Ters yön yalnızca λ < 0 iken oluşur ve uzunluk |λ|·||v|| kadardır; λ = 0 olduğunda uzunluk 0 olur, birim vektör kalmaz.',
      },
    ],
    sourceSolution:
      'λ = 0 için A(0)v = 0·v = (0; 0) sıfır vektörü elde edilir; sıfır vektörünün uzunluğu sıfır olduğundan yönü tanımsızdır ve v özvektör seçimi tanım gereği v ≠ 0 koşulunu korur.',
    sourceRef: { type: 'board', ref: 'Tahta #1' },
  },
  {
    id: 'eigen-predict-positive',
    order: 2,
    prompt:
      'Benzer soru: λ = -2,0 değerinden λ = +1,5 değerine geçildiğinde Av vektörü nasıl konumlanır?',
    startLambda: -2,
    revealLambda: 1.5,
    preset: 'oblique',
    correctOptionId: 'A',
    options: [
      {
        id: 'A',
        label: 'v ile aynı yönde ve v uzunluğunun 1,5 katı olur',
      },
      {
        id: 'B',
        label: 'Ters yönde 1,5 kat uzar',
        errorReason:
          'Negatif işaret kalkıp λ = +1,5 pozitif değerine geçtiği için zıt yön değil, v ile aynı doğrultu ve aynı yön oluşur.',
      },
      {
        id: 'C',
        label: 'Doğrultudan çıkarak y eksenine dik döner',
        errorReason:
          'v bir özvektör olduğu için tüm λ ∈ ℝ değerlerinde Av = λv sonucu span{v} doğrultusu içinde kalır, eksen dışına dönmez.',
      },
    ],
    sourceSolution:
      'λ = +1,5 > 0 olduğundan Av = 1,5·(2; 1) = (3; 1,5) vektörü v ile aynı yönde ve 1,5× ölçeklenmiş olarak ortaya çıkar.',
    sourceRef: { type: 'audio', ref: 'Ses 00:01' },
  },
];

/**
 * Evaluates a student prediction before/after SVG reveal, returning distractor-specific
 * error reasoning and source grounding rather than a bare correct option letter.
 */
export function evaluateExperimentPrediction(
  challenge: ExperimentPredictionChallenge,
  selectedOptionId: 'A' | 'B' | 'C',
): ExperimentPredictionEvaluation {
  const isCorrect = selectedOptionId === challenge.correctOptionId;
  const picked = challenge.options.find((o) => o.id === selectedOptionId);
  return {
    isCorrect,
    ...(!isCorrect && picked?.errorReason ? { errorReason: picked.errorReason } : {}),
    sourceSolution: challenge.sourceSolution,
    sourceRef: challenge.sourceRef,
    hasFollowUp: challenge.order === 1,
  };
}
