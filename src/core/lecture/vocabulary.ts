import { serializeRuns } from '../board-ocr/merge.js';
import type { NoteDocument } from '../board-ocr/types.js';
import type { BoardsData, SlidesData } from './cache-schemas.js';

const STOP_WORDS = new Set([
  've',
  'veya',
  'ile',
  'için',
  'bir',
  'bu',
  'şu',
  'o',
  'da',
  'de',
  'ki',
  'mi',
  'mı',
  'mu',
  'mü',
  'olarak',
  'olan',
  'üzerine',
  'gibi',
  'daha',
  'çok',
  'en',
  'ise',
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
]);

const LATEX_COMMAND_TERMS: Record<string, string> = {
  lambda: 'lambda',
  alpha: 'alfa',
  beta: 'beta',
  gamma: 'gama',
  theta: 'teta',
  sigma: 'sigma',
  omega: 'omega',
  varphi: 'fi',
  phi: 'fi',
  psi: 'psi',
  nabla: 'nabla',
  partial: 'kısmi türev',
  int: 'integral',
  oint: 'kapalı integral',
  sum: 'toplam',
  prod: 'çarpım',
  det: 'determinant',
  ker: 'çekirdek',
  dim: 'boyut',
  lim: 'limit',
  infty: 'sonsuz',
  oplus: 'direkt toplam',
  otimes: 'tensör çarpımı',
  cong: 'izomorf',
  subseteq: 'alt küme',
};

function pushCandidate(target: Set<string>, raw: string, maxTerms: number): void {
  if (target.size >= maxTerms) return;
  const normalized = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (normalized.length < 3 || normalized.length > 64) return;
  if (/^\d+([.,]\d+)?$/.test(normalized)) return;
  if (STOP_WORDS.has(normalized.toLocaleLowerCase('tr-TR'))) return;
  target.add(normalized);
}

function extractLatexVocabulary(latex: string, target: Set<string>, maxTerms: number): void {
  const cmdMatches = latex.matchAll(/\\([A-Za-z]+)/g);
  for (const match of cmdMatches) {
    const cmd = match[1];
    if (!cmd) continue;
    const mapped = LATEX_COMMAND_TERMS[cmd];
    if (mapped) {
      pushCandidate(target, mapped, maxTerms);
    }
  }
}

function collectFromNoteDocument(
  doc: NoteDocument,
  target: Set<string>,
  maxTerms: number,
): void {
  pushCandidate(target, doc.title, maxTerms);

  for (const block of doc.blocks) {
    if (target.size >= maxTerms) break;
    if (block.type === 'heading') {
      const text = serializeRuns(block.runs);
      pushCandidate(target, text, maxTerms);
    } else if (block.type === 'mathBlock') {
      extractLatexVocabulary(block.latex, target, maxTerms);
      if (block.label) pushCandidate(target, block.label, maxTerms);
    } else if (block.type === 'paragraph') {
      for (const run of block.runs) {
        if (run.type === 'inlineMath') {
          extractLatexVocabulary(run.latex, target, maxTerms);
        } else if (run.bold || run.underline) {
          pushCandidate(target, run.text, maxTerms);
        }
      }
    } else if (block.type === 'list') {
      for (const item of block.items) {
        for (const run of item.runs) {
          if (run.type === 'inlineMath') {
            extractLatexVocabulary(run.latex, target, maxTerms);
          } else if (run.bold) {
            pushCandidate(target, run.text, maxTerms);
          }
        }
      }
    }
  }
}

/**
 * Extracts up to `maxTerms` (Gemini 3.5 Transcribe limit: 1,000) domain-specific
 * phrases from board OCR and slide analysis results to bias speech recognition.
 */
export function extractDomainVocabulary(
  boards: BoardsData | null | undefined,
  slides: SlidesData | null | undefined,
  maxTerms = 1_000,
): string[] {
  const limit = Math.max(1, Math.min(1_000, maxTerms));
  const terms = new Set<string>();

  if (slides) {
    for (const term of slides.extractedVocabulary) {
      pushCandidate(terms, term, limit);
    }
    for (const page of slides.pages) {
      pushCandidate(terms, page.title, limit);
      for (const latex of page.formulasLatex) {
        extractLatexVocabulary(latex, terms, limit);
      }
      for (const point of page.keyPoints) {
        // Pick concise colon-prefixed terms such as "Özdeğer: ..."
        const colonIdx = point.indexOf(':');
        if (colonIdx > 2 && colonIdx < 48) {
          pushCandidate(terms, point.slice(0, colonIdx), limit);
        }
      }
    }
  }

  if (boards) {
    for (const item of boards.items) {
      collectFromNoteDocument(item.document, terms, limit);
    }
  }

  return Array.from(terms);
}
