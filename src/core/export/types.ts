export interface ExportAssetInput {
  id: string;
  fileNameHint: string;
  dataUrl?: string;
  base64Data?: string;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
}

export interface ExportFormulaInput {
  name: string;
  latex: string;
  description?: string;
}

export interface ExportWorkedExampleInput {
  title: string;
  problemMarkdown: string;
  solutionSteps: string[];
  finalAnswer?: string;
  assetIds?: string[];
}

export interface ExportSelfCheckInput {
  question: string;
  answer: string;
  hint?: string;
}

export interface ExportSectionInput {
  title: string;
  timeRange?: string;
  narrativeMarkdown: string;
  professorHighlights?: string[];
  assetIds?: string[];
}

export interface LectureObsidianExportInput {
  sessionId: string;
  courseName: string;
  lectureTitle: string;
  createdAtIso: string;
  sourceNames: string[];
  bigPicture: string;
  sections: ExportSectionInput[];
  formulas?: ExportFormulaInput[];
  workedExamples?: ExportWorkedExampleInput[];
  selfChecks?: ExportSelfCheckInput[];
  assets?: ExportAssetInput[];
  existingMarkdownPath?: string;
  tags?: string[];
}

export interface WrittenAssetInfo {
  id: string;
  fileName: string;
  fullPath: string;
}

export interface ObsidianExportResult {
  markdownPath: string;
  assetsDir: string;
  writtenAssets: WrittenAssetInfo[];
  markdownContent: string;
}
