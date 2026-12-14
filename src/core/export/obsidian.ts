import fs from 'node:fs';
import path from 'node:path';
import {
  resolveUniqueFilePath,
  sanitizeFolderName,
  slugifyTr,
  toCleanTitleTr,
} from './slug.js';
import type {
  ExportAssetInput,
  LectureObsidianExportInput,
  ObsidianExportResult,
  WrittenAssetInfo,
} from './types.js';

function formatDateIso(iso: string): string {
  return iso.slice(0, 10);
}

function inferExtension(asset: ExportAssetInput): string {
  if (asset.mimeType === 'image/jpeg') return '.jpg';
  if (asset.mimeType === 'image/webp') return '.webp';
  if (asset.dataUrl) {
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,/i.exec(asset.dataUrl);
    if (match?.[1]) {
      const sub = match[1].toLowerCase();
      return sub === 'jpeg' ? '.jpg' : `.${sub}`;
    }
  }
  return '.png';
}

function decodeAssetBase64(asset: ExportAssetInput): Buffer | null {
  if (asset.dataUrl && asset.dataUrl.startsWith('data:image/')) {
    const base64 = asset.dataUrl.replace(/^data:image\/\w+;base64,/, '');
    return Buffer.from(base64, 'base64');
  }
  if (asset.base64Data && asset.base64Data.trim().length > 0) {
    return Buffer.from(asset.base64Data.replace(/\s+/g, ''), 'base64');
  }
  return null;
}

/**
 * Generates an Obsidian-compatible Markdown note with YAML frontmatter,
 * callouts, KaTeX blocks, and wikilinked assets.
 */
export function buildObsidianLectureMarkdown(
  input: LectureObsidianExportInput,
  assetFileNamesById: ReadonlyMap<string, string> = new Map(),
): string {
  const courseTag = slugifyTr(input.courseName, 'ders');
  const tags = Array.from(
    new Set(['chalk-cast', courseTag, ...(input.tags ?? []).map((t) => slugifyTr(t))]),
  );

  const lines: string[] = [
    '---',
    `id: "${input.sessionId}"`,
    `ders: "${input.courseName.replace(/"/g, '\\"')}"`,
    `baslik: "${input.lectureTitle.replace(/"/g, '\\"')}"`,
    `tarih: ${formatDateIso(input.createdAtIso)}`,
    'kaynaklar:',
    ...(input.sourceNames.length > 0
      ? input.sourceNames.map((src) => `  - "${src.replace(/"/g, '\\"')}"`)
      : ['  - "Belirtilmedi"']),
    'tags:',
    ...tags.map((tag) => `  - ${tag}`),
    '---',
    '',
    `# ${input.lectureTitle}`,
    '',
    `> **Ders:** ${input.courseName} · **Tarih:** ${formatDateIso(input.createdAtIso)}`,
    '',
    '## Büyük Resim',
    '',
    input.bigPicture.trim(),
    '',
  ];

  for (const section of input.sections) {
    const timeSuffix = section.timeRange ? ` *(${section.timeRange})*` : '';
    lines.push(`## ${section.title}${timeSuffix}`, '');

    if (section.assetIds && section.assetIds.length > 0) {
      for (const assetId of section.assetIds) {
        const fileName = assetFileNamesById.get(assetId);
        if (fileName) {
          lines.push(`![[${fileName}]]`, '');
        }
      }
    }

    lines.push(section.narrativeMarkdown.trim(), '');

    if (section.professorHighlights && section.professorHighlights.length > 0) {
      lines.push('> [!important] Hoca Vurgusu');
      for (const highlight of section.professorHighlights) {
        lines.push(`> - ${highlight}`);
      }
      lines.push('');
    }
  }

  if (input.formulas && input.formulas.length > 0) {
    lines.push('## Formül ve Tanım Özeti', '');
    for (const formula of input.formulas) {
      lines.push(`### ${formula.name}`, '');
      if (formula.latex.trim()) {
        lines.push('$$', formula.latex.trim(), '$$', '');
      }
      if (formula.description?.trim()) {
        lines.push(formula.description.trim(), '');
      }
    }
  }

  if (input.workedExamples && input.workedExamples.length > 0) {
    lines.push('## Çözümlü Örnekler', '');
    input.workedExamples.forEach((example, idx) => {
      lines.push(`### Örnek ${idx + 1}: ${example.title}`, '');
      if (example.assetIds && example.assetIds.length > 0) {
        for (const assetId of example.assetIds) {
          const fileName = assetFileNamesById.get(assetId);
          if (fileName) {
            lines.push(`![[${fileName}]]`, '');
          }
        }
      }
      lines.push(example.problemMarkdown.trim(), '');
      if (example.solutionSteps.length > 0) {
        lines.push('> [!tip]- Çözümü Göster');
        example.solutionSteps.forEach((step, stepIdx) => {
          lines.push(`> ${stepIdx + 1}. ${step}`);
        });
        if (example.finalAnswer?.trim()) {
          lines.push('>');
          lines.push(`> **Sonuç:** ${example.finalAnswer.trim()}`);
        }
        lines.push('');
      }
    });
  }

  if (input.selfChecks && input.selfChecks.length > 0) {
    lines.push('## Kendini Sına', '');
    input.selfChecks.forEach((check, idx) => {
      lines.push(`> [!question]- ${idx + 1}. ${check.question}`);
      if (check.hint?.trim()) {
        lines.push(`> *İpucu:* ${check.hint.trim()}`);
        lines.push('>');
      }
      lines.push(`> ${check.answer}`, '');
    });
  }

  return lines.join('\n');
}

/**
 * Exports a lecture guide and its image assets into an Obsidian vault directory.
 */
export function exportLectureToObsidian(
  vaultDir: string,
  input: LectureObsidianExportInput,
): ObsidianExportResult {
  const assetsDir = path.join(vaultDir, '_assets');
  const courseDir = path.join(vaultDir, sanitizeFolderName(input.courseName));

  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(courseDir, { recursive: true });

  const cleanBaseName = toCleanTitleTr(input.lectureTitle, 'Ders Notu').slice(0, 80);
  const writtenAssets: WrittenAssetInfo[] = [];
  const assetFileNamesById = new Map<string, string>();

  for (const asset of input.assets ?? []) {
    const buffer = decodeAssetBase64(asset);
    if (!buffer) continue;

    const ext = inferExtension(asset);
    const assetBase = `${cleanBaseName} - ${sanitizeFolderName(asset.fileNameHint, asset.id)}`.slice(
      0,
      96,
    );
    const fullPath = resolveUniqueFilePath(assetsDir, assetBase, ext);
    const fileName = path.basename(fullPath);

    fs.writeFileSync(fullPath, buffer);
    assetFileNamesById.set(asset.id, fileName);
    writtenAssets.push({
      id: asset.id,
      fileName,
      fullPath,
    });
  }

  const markdownPath = resolveUniqueFilePath(
    courseDir,
    cleanBaseName,
    '.md',
    input.existingMarkdownPath,
  );
  const markdownContent = buildObsidianLectureMarkdown(input, assetFileNamesById);
  fs.writeFileSync(markdownPath, markdownContent, 'utf-8');

  return {
    markdownPath,
    assetsDir,
    writtenAssets,
    markdownContent,
  };
}
