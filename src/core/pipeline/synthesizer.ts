import { createGenAIClient } from '../ai/client.js';
import { withRetry } from '../ai/retry.js';
import type { TokenUsage } from '../ai/types.js';
import { extractTokenUsage, mergeTokenUsage } from '../ai/usage.js';
import { getBlockEditableText } from '../board-ocr/merge.js';
import type {
  BoardsData,
  SlidesData,
  SynthesisMode,
  TranscriptData,
} from '../lecture/cache-schemas.js';
import { SYNTHESIS_MODEL_MAP } from '../lecture/cache-schemas.js';
import {
  LECTURE_GUIDE_JSON_SCHEMA,
  parseLectureGuideDocument,
  type LectureGuideDocument,
} from '../lecture/guide-schema.js';
import {
  countCriticalMathIssues,
  verifyLectureGuideMath,
} from '../lecture/math-verifier.js';

export const SYNTHESIS_PROMPT_VERSION = 'v2';

export const SYNTHESIS_SYSTEM_INSTRUCTION = [
  'Sen üniversite öğrencilerine konuyu sıfırdan, sezgisel ve akıcı şekilde öğreten uzman bir "Ders Asistanı"sın.',
  '',
  'Sana aynı derse ait en fazla üç kaynak verilir:',
  '1) Hocanın zaman damgalı ses transkripti',
  '2) Sınıftaki tahta fotoğraflarından çıkarılmış yapılandırılmış notlar',
  '3) Varsa ders PDF/slayt sayfa analizleri',
  '',
  'Görevin:',
  '- Bu kaynakları birleştirip konuyu hiç bilmeyen bir öğrencinin bile baştan sona kavrayabileceği pedagojik, adım adım bir ders rehberi (LectureGuideDocument JSON) üretmek.',
  '- Önce "Büyük Resim" (bu ders neyi çözüyor, neden önemli) ve "Ön Bilgiler" ile zemin hazırla.',
  '- Kavramları önce sade günlük/sezgisel dille anlat, ardından formal tanım ve LaTeX formülünü ver.',
  '- Ders akışını mantıksal bölümlere (`sections`) ayır; her bölümde hocanın sözel geçişlerini tahta (`linkedBoardIds`) ve slayt (`linkedSlidePages`) referanslarıyla hizala.',
  '- KAYNAK ETİKETLEME (`sources`): Her bölüm, kavram, formül (`formulaSheet`) ve çözümlü örnek için `sources` dizisini `{ type, ref }` biçiminde doldur:',
  '  * `type: "audio"` -> örn. `ref: "Ses 14:20"` (ses transkriptindeki ilgili zaman damgası)',
  '  * `type: "board"` -> örn. `ref: "Tahta #2"`',
  '  * `type: "slide"` -> örn. `ref: "Slayt s. 5"`',
  '  * `type: "derived_step"` -> örn. `ref: "Ara Adım Açılımı"` (hocanın atladığı ama öğrencinin anlaması için senin açtığın ara matematiksel/mantıksal adımlar için; böylece hocanın söylediğiyle yapay zeka açılımı kesin ayrışsın).',
  '- ÇAPRAZ ÇELİŞKİ TESPİTİ (`discrepancies`): Tahta OCR\'ı, slayt ve hocanın ses kaydı arasında işaret, katsayı, sınır veya tanım çelişkisi varsa (ör. hoca tahtada "+" yazıp sözlü olarak "pardon eksi olacaktı" dediyse veya slaytta farklı katsayı varsa) sessizce geçme; mutlaka `discrepancies` dizisine `{ topic, audioClaim, boardOrSlideClaim, resolutionNote }` olarak kaydet.',
  '- Hocanın "burası sınavda çıkar", "dikkat edin şu hatayı yapmayın" dediği yerleri `professorHighlights` içine yerleştir.',
  '- Matematik/fen türetmelerinde adım atlama (`stepByStepDerivations`).',
  '- Özgün, adım adım çözümlü örnekler (`workedExamples`) ve zorluk seviyeli `selfTestQuestions` oluştur.',
  '- Okunamayan tahta bölgesi veya ses/slayt eksiği varsa uydurma; `gapsAndWarnings` içinde açıkça bildir.',
  '- Tüm satır içi formüllerde `$...$`, ayrı blok denklemlerde `$$...$$` veya ilgili `latex` alanlarında geçerli, KaTeX uyumlu saf LaTeX kullan. Yanıtı yalnızca geçerli JSON olarak döndür.',
].join('\n');

export interface SynthesisInput {
  courseName: string;
  lectureTitle: string;
  languageHint: 'tr' | 'en' | 'mixed';
  mode: SynthesisMode;
  transcript: TranscriptData | null;
  boards: BoardsData | null;
  slides: SlidesData | null;
}

export interface SynthesisRequest {
  model: string;
  thinkingLevel: 'low' | 'medium';
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
}

export interface SynthesisResponse {
  outputText: string;
  usage: TokenUsage;
}

export interface SynthesisClientLike {
  synthesize(request: SynthesisRequest): Promise<SynthesisResponse>;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Formats cross-modal lecture inputs into a unified pedagogical synthesis prompt.
 */
export function buildSynthesisPrompt(input: SynthesisInput): string {
  const lines: string[] = [
    `Ders: ${input.courseName}`,
    `Oturum Başlığı: ${input.lectureTitle}`,
    `Dil Tercihi: ${input.languageHint}`,
    '',
  ];

  if (input.transcript) {
    lines.push('=== 1. ZAMAN DAMGALI SES TRANSKRİPTİ ===');
    if (input.transcript.segments.length > 0) {
      for (const seg of input.transcript.segments) {
        const speaker = seg.speaker ? ` (${seg.speaker})` : '';
        lines.push(
          `[${formatClock(seg.startSec)} - ${formatClock(seg.endSec)}]${speaker} ${seg.text}`,
        );
      }
    } else if (input.transcript.fullText.trim()) {
      lines.push(input.transcript.fullText.trim());
    } else {
      lines.push('(Transkript metni boş)');
    }
    if (input.transcript.warnings.length > 0) {
      lines.push(`Transkript Uyarıları: ${input.transcript.warnings.join(' | ')}`);
    }
    lines.push('');
  } else {
    lines.push('=== 1. SES TRANSKRİPTİ ===', '(Bu oturum için ses kaydı yüklenmedi.)', '');
  }

  if (input.boards && input.boards.items.length > 0) {
    lines.push('=== 2. SIRALI TAHTA FOTOĞRAFLARI (OCR) ===');
    for (const item of input.boards.items) {
      const captured = item.capturedAt ? ` · Çekim: ${item.capturedAt}` : '';
      lines.push(
        `--- [Tahta ${item.boardIndex} | boardId="${item.boardId}"${captured}] Başlık: ${item.document.title} ---`,
      );
      for (const block of item.document.blocks) {
        const txt = getBlockEditableText(block);
        if (block.type === 'mathBlock') {
          lines.push(`$$${txt}$$`);
        } else if (block.type === 'heading') {
          lines.push(`## ${txt}`);
        } else {
          lines.push(txt);
        }
      }
      if (item.document.warnings.length > 0) {
        lines.push(
          `Tahta Uyarıları: ${item.document.warnings
            .map((w) => `${w.code}: ${w.message}`)
            .join(' | ')}`,
        );
      }
      lines.push('');
    }
  } else {
    lines.push('=== 2. TAHTA FOTOĞRAFLARI ===', '(Tahta fotoğrafı yüklenmedi.)', '');
  }

  if (input.slides && input.slides.pages.length > 0) {
    lines.push(
      `=== 3. DERS SLAYTLARI (${input.slides.sourcePdfName} · s. ${input.slides.pageRange}) ===`,
    );
    for (const page of input.slides.pages) {
      lines.push(`--- [Slayt s. ${page.pageNumber}] ${page.title} ---`);
      lines.push(`Özet: ${page.summary}`);
      if (page.keyPoints.length > 0) {
        lines.push(`Maddeler: ${page.keyPoints.join(' ; ')}`);
      }
      if (page.formulasLatex.length > 0) {
        lines.push(`Formüller: ${page.formulasLatex.map((f) => `$${f}$`).join(', ')}`);
      }
      if (page.figures.length > 0) {
        lines.push(
          `Şekiller: ${page.figures.map((f) => `${f.title} (${f.description})`).join(' ; ')}`,
        );
      }
      lines.push('');
    }
  } else {
    lines.push('=== 3. DERS SLAYTLARI ===', '(PDF slayt yüklenmedi.)', '');
  }

  lines.push(
    'Yukarıdaki tüm mevcut kaynakları kronolojik ve mantıksal akışta birleştirerek LectureGuideDocument JSON çıktısını üret.',
  );

  return lines.join('\n');
}

/**
 * Creates a Gemini Interactions API client for LectureGuideDocument synthesis.
 */
export function createGeminiSynthesisClient(apiKey: string): SynthesisClientLike {
  const ai = createGenAIClient({ apiKey, timeoutMs: 180_000 });

  return {
    async synthesize(request) {
      const interaction = (await ai.interactions.create({
        model: request.model,
        store: false,
        system_instruction: request.systemInstruction,
        generation_config: {
          thinking_level: request.thinkingLevel,
        },
        input: request.prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: request.schema,
        },
      } as unknown as Parameters<typeof ai.interactions.create>[0])) as unknown as {
        output_text?: string | null;
        usage?: Parameters<typeof extractTokenUsage>[0];
      };

      const outputText = (interaction.output_text ?? '').trim();
      if (!outputText) {
        throw new Error('Ders anlatımı sentezi boş yanıt döndürdü.');
      }

      return {
        outputText,
        usage: extractTokenUsage(interaction.usage, request.model),
      };
    },
  };
}

/**
 * Synthesizes a validated LectureGuideDocument using `gemini-4-neon` (deep, default)
 * or `gemini-4-hydrogen` (fast), runs schema repair if needed, then runs KaTeX strict
 * + symbolic math verification with up to 1 targeted math-repair turn.
 */
export async function synthesizeLectureGuide(
  client: SynthesisClientLike,
  input: SynthesisInput,
  signal?: AbortSignal,
): Promise<{ guide: LectureGuideDocument; usage: TokenUsage; modelId: string }> {
  const model = SYNTHESIS_MODEL_MAP[input.mode];
  const thinkingLevel = input.mode === 'deep' ? 'medium' : 'low';
  const prompt = buildSynthesisPrompt(input);

  const usages: TokenUsage[] = [];
  const firstRes = await withRetry(
    () =>
      client.synthesize({
        model,
        thinkingLevel,
        systemInstruction: SYNTHESIS_SYSTEM_INSTRUCTION,
        prompt,
        schema: LECTURE_GUIDE_JSON_SCHEMA,
      }),
    { maxAttempts: 2, initialDelayMs: 1_500, signal },
  );
  usages.push(firstRes.usage);

  let guide: LectureGuideDocument;
  try {
    guide = parseLectureGuideDocument(firstRes.outputText);
  } catch (parseErr) {
    // 1-time schema repair attempt
    const repairPrompt = [
      'Önceki JSON çıktısı LectureGuideDocument şemasına uymadı.',
      `Hata: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
      '',
      'Lütfen aşağıdaki ham çıktıyı geçerli LectureGuideDocument JSON şemasına tam uyumlu hale getirerek yalnızca JSON döndür:',
      firstRes.outputText.slice(0, 24_000),
    ].join('\n');

    const repairRes = await withRetry(
      () =>
        client.synthesize({
          model,
          thinkingLevel: 'low',
          systemInstruction: SYNTHESIS_SYSTEM_INSTRUCTION,
          prompt: repairPrompt,
          schema: LECTURE_GUIDE_JSON_SCHEMA,
        }),
      { maxAttempts: 2, initialDelayMs: 1_000, signal },
    );
    usages.push(repairRes.usage);
    guide = parseLectureGuideDocument(repairRes.outputText);
  }

  // Run deterministic KaTeX strict + symbolic verifier
  let mathReport = verifyLectureGuideMath(guide);
  const initialCriticalCount = countCriticalMathIssues(mathReport);

  if (initialCriticalCount > 0) {
    const criticalIssues = mathReport.issues
      .filter((i) => i.severity === 'error')
      .slice(0, 10);

    const mathRepairPrompt = [
      'Ürettiğin LectureGuideDocument içindeki aşağıdaki matematik/LaTeX ifadelerinde otomatik doğrulayıcı tarafından sözdizimi veya cebirsel tutarsızlık tespit edildi:',
      '',
      ...criticalIssues.map(
        (issue, idx) =>
          `${idx + 1}. [${issue.location}] (${issue.kind}) İfade: \`${issue.expression}\` -> Sorun: ${issue.message}`,
      ),
      '',
      'Kurallar:',
      '- YALNIZCA yukarıda listelenen hatalı LaTeX ifadelerini veya cebirsel adımları düzelt.',
      '- Belgenin geri kalan anlatımını, kaynak etiketlerini (`sources`) ve `discrepancies` kayıtlarını koru.',
      '- Geçerli LectureGuideDocument JSON çıktısını döndür.',
      '',
      'Mevcut JSON:',
      JSON.stringify(guide),
    ].join('\n');

    try {
      const mathRepairRes = await withRetry(
        () =>
          client.synthesize({
            model,
            thinkingLevel: 'low',
            systemInstruction: SYNTHESIS_SYSTEM_INSTRUCTION,
            prompt: mathRepairPrompt,
            schema: LECTURE_GUIDE_JSON_SCHEMA,
          }),
        { maxAttempts: 2, initialDelayMs: 1_000, signal },
      );
      usages.push(mathRepairRes.usage);

      const repairedGuide = parseLectureGuideDocument(mathRepairRes.outputText);
      const repairedReport = verifyLectureGuideMath(repairedGuide);
      if (countCriticalMathIssues(repairedReport) <= initialCriticalCount) {
        guide = repairedGuide;
        mathReport = { ...repairedReport, repaired: true };
      }
    } catch {
      // Keep original parsed guide + its deterministic warning report if repair call fails
    }
  }

  guide = {
    ...guide,
    mathVerification: mathReport,
  };

  const merged = mergeTokenUsage(usages);
  return {
    guide,
    modelId: model,
    usage: {
      inputTokens: merged.totalInputTokens,
      outputTokens: merged.totalOutputTokens,
      thoughtTokens: merged.totalThoughtTokens,
      totalTokens: merged.totalTokens,
      model,
    },
  };
}
