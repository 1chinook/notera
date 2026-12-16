import type {
  LectureGuideDocument,
  SourceTag,
} from '../../core/lecture/guide-schema.js';
import type { SessionRecord } from '../../core/storage/types.js';

export interface ConceptStudyNote {
  conceptKey: string;
  sessionId: string;
  term: string;
  definitionDraft: string;
  exampleDraft: string;
  counterexampleDraft: string;
  comparedWithSource: boolean;
  selfEval?: 'understood' | 'needs_review';
  updatedAtIso: string;
}

export interface ProofCriticalStep {
  stepIndex: number;
  explanation: string;
  mathLatex?: string;
  promptQuestion: string;
  isCritical: boolean;
}

export interface ProofChallenge {
  id: string;
  sectionId: string;
  sectionTitle: string;
  derivationTitle: string;
  assumption: string;
  goal: string;
  allSteps: Array<{
    stepIndex: number;
    explanation: string;
    mathLatex?: string;
    isCritical: boolean;
  }>;
  criticalSteps: ProofCriticalStep[];
  sources: SourceTag[];
  sectionAnchorId: string;
}

export interface ProofStepAttempt {
  challengeId: string;
  stepIndex: number;
  justificationDraft: string;
  comparedWithSource: boolean;
  selfEval?: 'understood' | 'needs_review';
  updatedAtIso: string;
}

export interface ConceptProofStoreState {
  version: 1;
  conceptNotes: Record<string, ConceptStudyNote>;
  proofAttempts: Record<string, ProofStepAttempt>;
}

export const CONCEPT_PROOF_STORAGE_KEY = 'notera:concept-proof:v1';

const CRITICAL_CUE_RE =
  /(=>|\\implies|\\iff|çünkü|dolayısıyla|gereği|tanım|teorem|koşul|determinant|sıfır|olmalıdır|ise|elde ederiz|buradan|kanıt|sonuç)/i;

/**
 * Extracts derivations/proofs from a verified LectureGuideDocument, identifying
 * explicit assumptions, goals, and key transition steps without forcing explanations
 * for every routine algebraic step.
 */
export function extractProofChallenges(
  session: SessionRecord | null,
  guide: LectureGuideDocument | null,
): ProofChallenge[] {
  if (!session || !guide) return [];

  const challenges: ProofChallenge[] = [];

  for (const sec of guide.sections) {
    sec.stepByStepDerivations.forEach((deriv, dIdx) => {
      if (deriv.steps.length === 0) return;

      const allSteps = deriv.steps.map((s, sIdx) => {
        const hasCue =
          CRITICAL_CUE_RE.test(s.explanation) ||
          (s.mathLatex ? /=/.test(s.mathLatex) : false);
        const isLast = sIdx === deriv.steps.length - 1;
        // Pick genuinely critical transition steps (or final deduction), never forcing every routine line
        const isCritical =
          deriv.steps.length === 1
            ? true
            : sIdx > 0 && (hasCue || isLast);
        return {
          stepIndex: sIdx,
          explanation: s.explanation,
          ...(s.mathLatex ? { mathLatex: s.mathLatex } : {}),
          isCritical,
        };
      });

      let critical = allSteps.filter((s) => s.isCritical);
      if (critical.length === 0 && allSteps.length > 0) {
        const last = allSteps[allSteps.length - 1]!;
        last.isCritical = true;
        critical = [last];
      }

      const assumption =
        allSteps[0]?.explanation ?? `${sec.order}. ${sec.title} kapsamındaki ön koşullar`;
      const lastStep = allSteps[allSteps.length - 1]!;
      const goal = lastStep.mathLatex
        ? `${deriv.title} ($${lastStep.mathLatex.replace(/^\$+|\$+$/g, '')}$)`
        : `${deriv.title}: ${lastStep.explanation}`;

      challenges.push({
        id: `${session.id}:proof:${sec.id}:${dIdx}`,
        sectionId: sec.id,
        sectionTitle: `${sec.order}. ${sec.title}`,
        derivationTitle: deriv.title,
        assumption,
        goal,
        allSteps,
        criticalSteps: critical.map((step) => ({
          stepIndex: step.stepIndex,
          explanation: step.explanation,
          ...(step.mathLatex ? { mathLatex: step.mathLatex } : {}),
          promptQuestion: 'Bu geçiş hangi tanım veya teoreme dayanıyor?',
          isCritical: true,
        })),
        sources: sec.sources,
        sectionAnchorId: `section-${sec.id}`,
      });
    });
  }

  return challenges;
}

/**
 * Guarantees open-ended proof/concept explanations are NEVER auto-graded as correct.
 */
export function evaluateOpenProofSubmission(draft: string): {
  autoGraded: false;
  scoringMode: 'self_eval';
  hasContent: boolean;
} {
  return {
    autoGraded: false,
    scoringMode: 'self_eval',
    hasContent: draft.trim().length > 0,
  };
}

export function createEmptyConceptProofStore(): ConceptProofStoreState {
  return {
    version: 1,
    conceptNotes: {},
    proofAttempts: {},
  };
}

export function upsertConceptNote(
  store: ConceptProofStoreState,
  note: ConceptStudyNote,
): ConceptProofStoreState {
  return {
    version: 1,
    conceptNotes: {
      ...store.conceptNotes,
      [note.conceptKey]: note,
    },
    proofAttempts: store.proofAttempts,
  };
}

export function upsertProofStepAttempt(
  store: ConceptProofStoreState,
  attempt: ProofStepAttempt,
): ConceptProofStoreState {
  const key = `${attempt.challengeId}:${attempt.stepIndex}`;
  return {
    version: 1,
    conceptNotes: store.conceptNotes,
    proofAttempts: {
      ...store.proofAttempts,
      [key]: attempt,
    },
  };
}

export function loadConceptProofStore(): ConceptProofStoreState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyConceptProofStore();
    }
    const raw = window.localStorage.getItem(CONCEPT_PROOF_STORAGE_KEY);
    if (!raw) return createEmptyConceptProofStore();
    const parsed = JSON.parse(raw) as Partial<ConceptProofStoreState>;
    if (parsed?.version !== 1) return createEmptyConceptProofStore();
    return {
      version: 1,
      conceptNotes:
        parsed.conceptNotes && typeof parsed.conceptNotes === 'object'
          ? parsed.conceptNotes
          : {},
      proofAttempts:
        parsed.proofAttempts && typeof parsed.proofAttempts === 'object'
          ? parsed.proofAttempts
          : {},
    };
  } catch {
    return createEmptyConceptProofStore();
  }
}

export function saveConceptProofStore(store: ConceptProofStoreState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CONCEPT_PROOF_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}
