import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { SupportedImageMimeType } from '../board-ocr/types.js';
import {
  BoardsCacheEnvelopeSchema,
  GuideCacheEnvelopeSchema,
  SlidesCacheEnvelopeSchema,
  TranscriptCacheEnvelopeSchema,
  TranscriptChunkCacheSchema,
  type BoardsCacheEnvelope,
  type GuideCacheEnvelope,
  type SlidesCacheEnvelope,
  type TranscriptCacheEnvelope,
  type TranscriptChunkCache,
} from '../lecture/cache-schemas.js';
import type { PageImagePayload } from '../pdf/types.js';
import {
  assertSafeId,
  extractJpegExifTimestamp,
  readJsonSafe,
  resolveInsideDir,
  sha256Buffer,
  writeJsonAtomic,
} from './fs-utils.js';
import {
  AppSettingsSchema,
  CourseRecordSchema,
  SessionRecordSchema,
  type AppSettings,
  type CourseRecord,
  type CreateSessionInput,
  type RenderedSlidePageMeta,
  type SessionRecord,
  type UploadedAudioMeta,
  type UploadedBoardMeta,
  type UploadedSlideMeta,
} from './types.js';

const CoursesListSchema = z.array(CourseRecordSchema);

function sanitizeFilename(name: string, fallback: string): string {
  const base = path.basename(name).replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim();
  return base || fallback;
}

function extFromImageMime(mimeType: SupportedImageMimeType): string {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/webp') return '.webp';
  return '.jpg';
}

export interface SessionPaths {
  root: string;
  sessionJson: string;
  audioDir: string;
  audioChunksDir: string;
  boardsDir: string;
  slidesDir: string;
  slidePagesDir: string;
  cacheDir: string;
  preprocessedBoardsDir: string;
  transcriptChunksCacheDir: string;
  assetsDir: string;
  transcriptCache: string;
  boardsCache: string;
  slidesCache: string;
  guideCache: string;
}

/**
 * Manages courses, sessions, uploaded media, and stage-level JSON disk caches.
 */
export class SessionStore {
  readonly dataDir: string;
  private readonly defaultObsidianVaultDir: string;

  constructor(dataDir: string, options?: { defaultObsidianVaultDir?: string }) {
    this.dataDir = path.resolve(dataDir);
    this.defaultObsidianVaultDir = options?.defaultObsidianVaultDir ?? '';
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(path.join(this.dataDir, 'sessions'), { recursive: true });
  }

  getSettings(): AppSettings {
    const filePath = path.join(this.dataDir, 'settings.json');
    const saved = readJsonSafe(filePath, AppSettingsSchema);
    if (saved) {
      return saved;
    }
    return AppSettingsSchema.parse({
      obsidianVaultDir: this.defaultObsidianVaultDir,
      autoExportObsidian: false,
      defaultSynthesisMode: 'deep',
      audioChunkMinutes: 20,
      audioOverlapSec: 18,
      audioDenoiseFilter: true,
    });
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const next = AppSettingsSchema.parse({ ...current, ...patch });
    writeJsonAtomic(path.join(this.dataDir, 'settings.json'), next);
    return next;
  }

  listCourses(): CourseRecord[] {
    const filePath = path.join(this.dataDir, 'courses.json');
    return readJsonSafe(filePath, CoursesListSchema) ?? [];
  }

  createCourse(input: { name: string; code?: string; instructor?: string }): CourseRecord {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error('Ders adı boş olamaz.');
    }
    const courses = this.listCourses();
    const record: CourseRecord = {
      id: `crs-${crypto.randomUUID().slice(0, 8)}`,
      name: trimmedName,
      code: (input.code ?? '').trim(),
      instructor: (input.instructor ?? '').trim(),
      createdAt: new Date().toISOString(),
    };
    courses.push(record);
    writeJsonAtomic(path.join(this.dataDir, 'courses.json'), courses);
    return record;
  }

  getCourse(courseId: string): CourseRecord | null {
    return this.listCourses().find((c) => c.id === courseId) ?? null;
  }

  getSessionPaths(sessionId: string): SessionPaths {
    assertSafeId(sessionId, 'oturum kimliği');
    const root = resolveInsideDir(this.dataDir, 'sessions', sessionId);
    const audioDir = path.join(root, 'uploads', 'audio');
    const slidesDir = path.join(root, 'uploads', 'slides');
    const cacheDir = path.join(root, 'cache');
    return {
      root,
      sessionJson: path.join(root, 'session.json'),
      audioDir,
      audioChunksDir: path.join(audioDir, 'chunks'),
      boardsDir: path.join(root, 'uploads', 'boards'),
      slidesDir,
      slidePagesDir: path.join(slidesDir, 'pages'),
      cacheDir,
      preprocessedBoardsDir: path.join(cacheDir, 'preprocessed-boards'),
      transcriptChunksCacheDir: path.join(cacheDir, 'transcript-chunks'),
      assetsDir: path.join(root, 'assets'),
      transcriptCache: path.join(cacheDir, 'transcript.json'),
      boardsCache: path.join(cacheDir, 'boards.json'),
      slidesCache: path.join(cacheDir, 'slides.json'),
      guideCache: path.join(cacheDir, 'guide.json'),
    };
  }

  private ensureSessionDirs(paths: SessionPaths): void {
    fs.mkdirSync(paths.audioDir, { recursive: true });
    fs.mkdirSync(paths.audioChunksDir, { recursive: true });
    fs.mkdirSync(paths.boardsDir, { recursive: true });
    fs.mkdirSync(paths.slidesDir, { recursive: true });
    fs.mkdirSync(paths.slidePagesDir, { recursive: true });
    fs.mkdirSync(paths.cacheDir, { recursive: true });
    fs.mkdirSync(paths.preprocessedBoardsDir, { recursive: true });
    fs.mkdirSync(paths.transcriptChunksCacheDir, { recursive: true });
    fs.mkdirSync(paths.assetsDir, { recursive: true });
  }

  createSession(input: CreateSessionInput): SessionRecord {
    const course = this.getCourse(input.courseId);
    if (!course) {
      throw new Error(`Ders bulunamadı: ${input.courseId}`);
    }
    const title = input.title.trim();
    if (!title) {
      throw new Error('Oturum başlığı boş olamaz.');
    }

    const settings = this.getSettings();
    const id = `ses-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`;
    const now = new Date().toISOString();
    const paths = this.getSessionPaths(id);
    this.ensureSessionDirs(paths);

    const record: SessionRecord = {
      schemaVersion: 1,
      id,
      courseId: course.id,
      courseName: course.name,
      title,
      languageHint: input.languageHint ?? 'tr',
      synthesisMode: input.synthesisMode ?? settings.defaultSynthesisMode,
      audioDenoiseFilter: input.audioDenoiseFilter ?? settings.audioDenoiseFilter,
      createdAt: now,
      updatedAt: now,
      audio: null,
      boards: [],
      slides: null,
      stages: {
        boards: { status: 'idle' },
        slides: { status: 'idle' },
        transcript: { status: 'idle' },
        guide: { status: 'idle' },
      },
      lastExport: null,
    };

    writeJsonAtomic(paths.sessionJson, record);
    return record;
  }

  getSession(sessionId: string): SessionRecord | null {
    const paths = this.getSessionPaths(sessionId);
    return readJsonSafe(paths.sessionJson, SessionRecordSchema);
  }

  listSessions(): SessionRecord[] {
    const sessionsRoot = path.join(this.dataDir, 'sessions');
    if (!fs.existsSync(sessionsRoot)) return [];

    const entries = fs.readdirSync(sessionsRoot, { withFileTypes: true });
    const records: SessionRecord[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const session = readJsonSafe(
        path.join(sessionsRoot, entry.name, 'session.json'),
        SessionRecordSchema,
      );
      if (session) records.push(session);
    }

    return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  saveSession(record: SessionRecord): SessionRecord {
    const next: SessionRecord = {
      ...record,
      updatedAt: new Date().toISOString(),
    };
    const paths = this.getSessionPaths(record.id);
    this.ensureSessionDirs(paths);
    writeJsonAtomic(paths.sessionJson, next);
    return next;
  }

  deleteSession(sessionId: string): boolean {
    const paths = this.getSessionPaths(sessionId);
    if (!fs.existsSync(paths.root)) return false;
    fs.rmSync(paths.root, { recursive: true, force: true });
    return true;
  }

  saveAudioUpload(
    sessionId: string,
    fileName: string,
    mimeType: string,
    buffer: Buffer,
  ): SessionRecord {
    const session = this.getSession(sessionId);
    if (!session) throw new Error(`Oturum bulunamadı: ${sessionId}`);

    const paths = this.getSessionPaths(sessionId);
    this.ensureSessionDirs(paths);

    // Clear previous audio files if replacing
    for (const existing of fs.readdirSync(paths.audioDir)) {
      const target = path.join(paths.audioDir, existing);
      if (fs.statSync(target).isFile()) {
        fs.rmSync(target, { force: true });
      }
    }

    const safeOriginal = sanitizeFilename(fileName, 'lecture-audio.m4a');
    const ext = path.extname(safeOriginal) || '.m4a';
    const id = `aud-${crypto.randomUUID().slice(0, 8)}`;
    const storedName = `${id}${ext}`;
    const dest = resolveInsideDir(paths.audioDir, storedName);
    fs.writeFileSync(dest, buffer);

    const meta: UploadedAudioMeta = {
      id,
      fileName: safeOriginal,
      storedName,
      mimeType: mimeType || 'audio/mp4',
      sizeBytes: buffer.byteLength,
      sha256: sha256Buffer(buffer),
      uploadedAt: new Date().toISOString(),
    };

    return this.saveSession({
      ...session,
      audio: meta,
      stages: {
        ...session.stages,
        transcript: { status: 'idle' },
        guide: { status: 'idle' },
      },
    });
  }

  saveBoardUpload(
    sessionId: string,
    fileName: string,
    mimeType: SupportedImageMimeType,
    buffer: Buffer,
  ): SessionRecord {
    const session = this.getSession(sessionId);
    if (!session) throw new Error(`Oturum bulunamadı: ${sessionId}`);

    const paths = this.getSessionPaths(sessionId);
    this.ensureSessionDirs(paths);

    const safeOriginal = sanitizeFilename(fileName, 'board.jpg');
    const id = `brd-${crypto.randomUUID().slice(0, 8)}`;
    const storedName = `${id}${extFromImageMime(mimeType)}`;
    const dest = resolveInsideDir(paths.boardsDir, storedName);
    fs.writeFileSync(dest, buffer);

    const capturedAt =
      mimeType === 'image/jpeg' ? extractJpegExifTimestamp(buffer) : undefined;

    const newBoard: UploadedBoardMeta = {
      id,
      fileName: safeOriginal,
      storedName,
      mimeType,
      sizeBytes: buffer.byteLength,
      sha256: sha256Buffer(buffer),
      ...(capturedAt ? { capturedAt } : {}),
      uploadedAt: new Date().toISOString(),
      orderIndex: session.boards.length + 1,
    };

    const sortedBoards = [...session.boards, newBoard]
      .sort((a, b) => {
        if (a.capturedAt && b.capturedAt && a.capturedAt !== b.capturedAt) {
          return a.capturedAt.localeCompare(b.capturedAt);
        }
        return a.uploadedAt.localeCompare(b.uploadedAt);
      })
      .map((board, idx) => ({ ...board, orderIndex: idx + 1 }));

    return this.saveSession({
      ...session,
      boards: sortedBoards,
      stages: {
        ...session.stages,
        boards: { status: 'idle' },
        guide: { status: 'idle' },
      },
    });
  }

  saveSlideUpload(
    sessionId: string,
    fileName: string,
    buffer: Buffer,
    pageRange = '',
  ): SessionRecord {
    const session = this.getSession(sessionId);
    if (!session) throw new Error(`Oturum bulunamadı: ${sessionId}`);

    const paths = this.getSessionPaths(sessionId);
    this.ensureSessionDirs(paths);

    for (const existing of fs.readdirSync(paths.slidesDir)) {
      const target = path.join(paths.slidesDir, existing);
      if (fs.statSync(target).isFile()) {
        fs.rmSync(target, { force: true });
      }
    }

    const safeOriginal = sanitizeFilename(fileName, 'slides.pdf');
    const id = `sld-${crypto.randomUUID().slice(0, 8)}`;
    const storedName = `${id}.pdf`;
    fs.writeFileSync(resolveInsideDir(paths.slidesDir, storedName), buffer);

    const meta: UploadedSlideMeta = {
      id,
      fileName: safeOriginal,
      storedName,
      sizeBytes: buffer.byteLength,
      sha256: sha256Buffer(buffer),
      pageRange: pageRange.trim(),
      renderedPages: [],
      uploadedAt: new Date().toISOString(),
    };

    return this.saveSession({
      ...session,
      slides: meta,
      stages: {
        ...session.stages,
        slides: { status: 'idle' },
        guide: { status: 'idle' },
      },
    });
  }

  saveRenderedSlidePages(
    sessionId: string,
    pageRange: string,
    pages: readonly PageImagePayload[],
  ): SessionRecord {
    const session = this.getSession(sessionId);
    if (!session) throw new Error(`Oturum bulunamadı: ${sessionId}`);

    const paths = this.getSessionPaths(sessionId);
    this.ensureSessionDirs(paths);

    for (const existing of fs.readdirSync(paths.slidePagesDir)) {
      fs.rmSync(path.join(paths.slidePagesDir, existing), { force: true });
    }

    const renderedPages: RenderedSlidePageMeta[] = [];
    for (const page of pages) {
      const cleanBase64 = page.base64Data.replace(/^data:image\/\w+;base64,/, '');
      const buf = Buffer.from(cleanBase64, 'base64');
      const ext = page.mimeType === 'image/png' ? '.png' : '.jpg';
      const storedName = `page-${String(page.pageNumber).padStart(4, '0')}${ext}`;
      fs.writeFileSync(resolveInsideDir(paths.slidePagesDir, storedName), buf);
      renderedPages.push({
        pageNumber: page.pageNumber,
        storedName,
        mimeType: page.mimeType,
        width: page.width,
        height: page.height,
        sha256: sha256Buffer(buf),
      });
    }

    const baseSlides: UploadedSlideMeta = session.slides ?? {
      id: `sld-${crypto.randomUUID().slice(0, 8)}`,
      fileName: 'slides.pdf',
      storedName: '',
      sizeBytes: 0,
      sha256: sha256Buffer(
        Buffer.from(renderedPages.map((p) => `${p.pageNumber}:${p.sha256}`).join('|')),
      ),
      pageRange,
      renderedPages: [],
      uploadedAt: new Date().toISOString(),
    };

    return this.saveSession({
      ...session,
      slides: {
        ...baseSlides,
        pageRange: pageRange.trim(),
        renderedPages,
      },
      stages: {
        ...session.stages,
        slides: { status: 'idle' },
        guide: { status: 'idle' },
      },
    });
  }

  readBoardsCache(sessionId: string): BoardsCacheEnvelope | null {
    return readJsonSafe(
      this.getSessionPaths(sessionId).boardsCache,
      BoardsCacheEnvelopeSchema,
    );
  }

  writeBoardsCache(sessionId: string, envelope: BoardsCacheEnvelope): void {
    writeJsonAtomic(this.getSessionPaths(sessionId).boardsCache, envelope);
  }

  readSlidesCache(sessionId: string): SlidesCacheEnvelope | null {
    return readJsonSafe(
      this.getSessionPaths(sessionId).slidesCache,
      SlidesCacheEnvelopeSchema,
    );
  }

  writeSlidesCache(sessionId: string, envelope: SlidesCacheEnvelope): void {
    writeJsonAtomic(this.getSessionPaths(sessionId).slidesCache, envelope);
  }

  readTranscriptCache(sessionId: string): TranscriptCacheEnvelope | null {
    return readJsonSafe(
      this.getSessionPaths(sessionId).transcriptCache,
      TranscriptCacheEnvelopeSchema,
    );
  }

  writeTranscriptCache(sessionId: string, envelope: TranscriptCacheEnvelope): void {
    writeJsonAtomic(this.getSessionPaths(sessionId).transcriptCache, envelope);
  }

  readTranscriptChunkCache(
    sessionId: string,
    chunkIndex: number,
  ): TranscriptChunkCache | null {
    const dir = this.getSessionPaths(sessionId).transcriptChunksCacheDir;
    const filePath = resolveInsideDir(
      dir,
      `chunk-${String(chunkIndex).padStart(3, '0')}.json`,
    );
    return readJsonSafe(filePath, TranscriptChunkCacheSchema);
  }

  writeTranscriptChunkCache(sessionId: string, chunk: TranscriptChunkCache): void {
    const dir = this.getSessionPaths(sessionId).transcriptChunksCacheDir;
    const filePath = resolveInsideDir(
      dir,
      `chunk-${String(chunk.chunkIndex).padStart(3, '0')}.json`,
    );
    writeJsonAtomic(filePath, chunk);
  }

  readGuideCache(sessionId: string): GuideCacheEnvelope | null {
    return readJsonSafe(
      this.getSessionPaths(sessionId).guideCache,
      GuideCacheEnvelopeSchema,
    );
  }

  writeGuideCache(sessionId: string, envelope: GuideCacheEnvelope): void {
    writeJsonAtomic(this.getSessionPaths(sessionId).guideCache, envelope);
  }
}
