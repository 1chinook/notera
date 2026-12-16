import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { NodeFfmpegRunner } from '../core/audio/ffmpeg.js';
import type { SupportedImageMimeType } from '../core/board-ocr/types.js';
import { exportLectureToObsidian } from '../core/export/obsidian.js';
import { lectureGuideToObsidianInput } from '../core/lecture/guide-schema.js';
import {
  buildObsidianAssetsForSession,
  runSessionPipeline,
  type PipelineDependencies,
  type PipelineStageName,
} from '../core/pipeline/orchestrator.js';
import { resolveInsideDir } from '../core/storage/fs-utils.js';
import type { SessionStore } from '../core/storage/session-store.js';
import { getLanUrls } from './network.js';

const CreateCourseBodySchema = z.object({
  name: z.string().trim().min(1),
  code: z.string().optional(),
  instructor: z.string().optional(),
});

const CreateSessionBodySchema = z.object({
  courseId: z.string().trim().min(1),
  title: z.string().trim().min(1),
  languageHint: z.enum(['tr', 'en', 'mixed']).optional(),
  synthesisMode: z.enum(['fast', 'deep']).optional(),
  audioDenoiseFilter: z.boolean().optional(),
});

const UpdateSettingsBodySchema = z.object({
  obsidianVaultDir: z.string().optional(),
  autoExportObsidian: z.boolean().optional(),
  defaultSynthesisMode: z.enum(['fast', 'deep']).optional(),
  audioChunkMinutes: z.number().int().min(5).max(28).optional(),
  audioOverlapSec: z.number().int().min(0).max(60).optional(),
  audioDenoiseFilter: z.boolean().optional(),
});

const SaveSlidePagesBodySchema = z.object({
  pageRange: z.string().default(''),
  pages: z
    .array(
      z.object({
        pageNumber: z.number().int().min(1),
        base64Data: z.string().min(1),
        mimeType: z.enum(['image/jpeg', 'image/png']),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      }),
    )
    .min(1),
});

const RunPipelineBodySchema = z.object({
  synthesisMode: z.enum(['fast', 'deep']).optional(),
  audioDenoiseFilter: z.boolean().optional(),
  forceStages: z
    .array(z.enum(['boards', 'slides', 'transcript', 'guide']))
    .optional(),
});

const ExportObsidianBodySchema = z.object({
  vaultDir: z.string().optional(),
});

function normalizeImageMime(
  rawMime: string | undefined,
  fileName: string,
): SupportedImageMimeType {
  if (rawMime === 'image/png' || fileName.toLowerCase().endsWith('.png')) {
    return 'image/png';
  }
  if (rawMime === 'image/webp' || fileName.toLowerCase().endsWith('.webp')) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

function guessMimeFromExt(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.webm') return 'audio/webm';
  if (ext === '.m4a' || ext === '.mp4') return 'audio/mp4';
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

export interface RegisterRoutesOptions {
  store: SessionStore;
  host: string;
  port: number;
  apiKey?: string;
  pipelineDeps?: PipelineDependencies;
}

export function registerApiRoutes(
  app: FastifyInstance,
  options: RegisterRoutesOptions,
): void {
  const { store } = options;
  const ffmpegChecker = options.pipelineDeps?.ffmpeg ?? new NodeFfmpegRunner();

  app.get('/api/health', async () => {
    const ffmpegAvailable = await ffmpegChecker.isAvailable();
    const effectiveKey =
      options.apiKey?.trim() ||
      options.pipelineDeps?.apiKey?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      '';
    return {
      ok: true,
      service: 'chalk-cast',
      host: options.host,
      port: options.port,
      ffmpegAvailable,
      hasApiKey: effectiveKey.length > 0,
      lanUrls: getLanUrls(options.port),
    };
  });

  // --- Settings ---
  app.get('/api/settings', async () => store.getSettings());

  app.patch('/api/settings', async (req, reply) => {
    const parsed = UpdateSettingsBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Geçersiz ayar verisi.' });
    }
    const patch = Object.fromEntries(
      Object.entries(parsed.data).filter(([, v]) => v !== undefined),
    );
    return store.updateSettings(patch);
  });

  // --- Courses ---
  app.get('/api/courses', async () => ({ courses: store.listCourses() }));

  app.post('/api/courses', async (req, reply) => {
    const parsed = CreateCourseBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Ders adı gereklidir.' });
    }
    const course = store.createCourse({
      name: parsed.data.name,
      ...(parsed.data.code !== undefined ? { code: parsed.data.code } : {}),
      ...(parsed.data.instructor !== undefined
        ? { instructor: parsed.data.instructor }
        : {}),
    });
    return reply.code(201).send(course);
  });

  // --- Sessions ---
  app.get('/api/sessions', async () => ({ sessions: store.listSessions() }));

  app.post('/api/sessions', async (req, reply) => {
    const parsed = CreateSessionBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Geçersiz oturum isteği.' });
    }
    try {
      const session = store.createSession({
        courseId: parsed.data.courseId,
        title: parsed.data.title,
        ...(parsed.data.languageHint !== undefined
          ? { languageHint: parsed.data.languageHint }
          : {}),
        ...(parsed.data.synthesisMode !== undefined
          ? { synthesisMode: parsed.data.synthesisMode }
          : {}),
        ...(parsed.data.audioDenoiseFilter !== undefined
          ? { audioDenoiseFilter: parsed.data.audioDenoiseFilter }
          : {}),
      });
      return reply.code(201).send(session);
    } catch (err) {
      return reply.code(404).send({
        error: err instanceof Error ? err.message : 'Oturum oluşturulamadı.',
      });
    }
  });

  app.get<{ Params: { id: string } }>('/api/sessions/:id', async (req, reply) => {
    try {
      const session = store.getSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });
      return session;
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : 'Geçersiz oturum kimliği.',
      });
    }
  });

  app.delete<{ Params: { id: string } }>(
    '/api/sessions/:id',
    async (req, reply) => {
      try {
        const deleted = store.deleteSession(req.params.id);
        if (!deleted) return reply.code(404).send({ error: 'Oturum bulunamadı.' });
        return { ok: true };
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Silme işlemi başarısız.',
        });
      }
    },
  );

  // --- Media Uploads ---
  app.post<{ Params: { id: string } }>(
    '/api/sessions/:id/audio',
    async (req, reply) => {
      const session = store.getSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });

      const file = await req.file();
      if (!file) {
        return reply.code(400).send({ error: 'Ses dosyası bulunamadı.' });
      }
      const buffer = await file.toBuffer();
      const updated = store.saveAudioUpload(
        session.id,
        file.filename || 'lecture-audio.m4a',
        file.mimetype || 'audio/mp4',
        buffer,
      );
      return updated;
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/sessions/:id/boards',
    async (req, reply) => {
      let session = store.getSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });

      const parts = req.parts();
      let uploadedCount = 0;
      for await (const part of parts) {
        if (part.type !== 'file') continue;
        const buffer = await part.toBuffer();
        const fileName = part.filename || `board-${uploadedCount + 1}.jpg`;
        const mimeType = normalizeImageMime(part.mimetype, fileName);
        session = store.saveBoardUpload(session.id, fileName, mimeType, buffer);
        uploadedCount += 1;
      }

      if (uploadedCount === 0) {
        return reply.code(400).send({ error: 'Tahta görseli bulunamadı.' });
      }
      return session;
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/sessions/:id/slides',
    async (req, reply) => {
      const session = store.getSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });

      let pdfBuffer: Buffer | null = null;
      let pdfName = 'slides.pdf';
      let pageRange = '';

      for await (const part of req.parts()) {
        if (part.type === 'file') {
          pdfName = part.filename || 'slides.pdf';
          pdfBuffer = await part.toBuffer();
        } else if (part.type === 'field' && part.fieldname === 'pageRange') {
          pageRange = String(part.value ?? '');
        }
      }

      if (!pdfBuffer) {
        return reply.code(400).send({ error: 'PDF dosyası bulunamadı.' });
      }

      return store.saveSlideUpload(session.id, pdfName, pdfBuffer, pageRange);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/sessions/:id/slides/pages',
    async (req, reply) => {
      const session = store.getSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });

      const parsed = SaveSlidePagesBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz slayt sayfa verisi.' });
      }

      return store.saveRenderedSlidePages(
        session.id,
        parsed.data.pageRange,
        parsed.data.pages,
      );
    },
  );

  // --- Static/Range file serving for audio seeking & board/slide previews ---
  app.get<{ Params: { id: string; kind: string; name: string } }>(
    '/api/sessions/:id/files/:kind/:name',
    async (req, reply) => {
      try {
        const session = store.getSession(req.params.id);
        if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });

        const paths = store.getSessionPaths(session.id);
        let baseDir: string;
        if (req.params.kind === 'audio') baseDir = paths.audioDir;
        else if (req.params.kind === 'boards') baseDir = paths.boardsDir;
        else if (req.params.kind === 'slides') baseDir = paths.slidesDir;
        else if (req.params.kind === 'slide-pages') baseDir = paths.slidePagesDir;
        else return reply.code(400).send({ error: 'Geçersiz dosya türü.' });

        const safeName = path.basename(req.params.name);
        const targetPath = resolveInsideDir(baseDir, safeName);
        if (!fs.existsSync(targetPath)) {
          return reply.code(404).send({ error: 'Dosya bulunamadı.' });
        }

        const stat = fs.statSync(targetPath);
        const contentType = guessMimeFromExt(safeName);
        const rangeHeader = req.headers.range;

        if (rangeHeader) {
          const match = /bytes=(\d+)-(\d*)/i.exec(rangeHeader);
          if (match?.[1]) {
            const start = Number.parseInt(match[1], 10);
            const end = match[2]
              ? Math.min(stat.size - 1, Number.parseInt(match[2], 10))
              : stat.size - 1;
            if (start >= stat.size || end < start) {
              return reply
                .code(416)
                .header('Content-Range', `bytes */${stat.size}`)
                .send();
            }
            reply.code(206);
            reply.header('Content-Range', `bytes ${start}-${end}/${stat.size}`);
            reply.header('Accept-Ranges', 'bytes');
            reply.header('Content-Length', String(end - start + 1));
            reply.type(contentType);
            return reply.send(fs.createReadStream(targetPath, { start, end }));
          }
        }

        reply.header('Accept-Ranges', 'bytes');
        reply.header('Content-Length', String(stat.size));
        reply.type(contentType);
        return reply.send(fs.createReadStream(targetPath));
      } catch (err) {
        return reply.code(400).send({
          error: err instanceof Error ? err.message : 'Dosya okunamadı.',
        });
      }
    },
  );

  // --- Pipeline Execution & Cached Artifacts ---
  app.post<{ Params: { id: string } }>(
    '/api/sessions/:id/run',
    async (req, reply) => {
      const parsed = RunPipelineBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Geçersiz çalıştırma parametreleri.' });
      }

      try {
        const deps: PipelineDependencies = {
          ...(options.apiKey ? { apiKey: options.apiKey } : {}),
          ...options.pipelineDeps,
        };
        const result = await runSessionPipeline(store, req.params.id, deps, {
          ...(parsed.data.synthesisMode
            ? { synthesisMode: parsed.data.synthesisMode }
            : {}),
          ...(parsed.data.audioDenoiseFilter !== undefined
            ? { audioDenoiseFilter: parsed.data.audioDenoiseFilter }
            : {}),
          ...(parsed.data.forceStages
            ? { forceStages: parsed.data.forceStages as PipelineStageName[] }
            : {}),
        });
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Pipeline hatası.';
        const statusCode = msg.includes('bulunamadı') ? 404 : 500;
        return reply.code(statusCode).send({ error: msg });
      }
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/sessions/:id/artifacts',
    async (req, reply) => {
      const session = store.getSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });

      return {
        session,
        guide: store.readGuideCache(session.id)?.data ?? null,
        transcript: store.readTranscriptCache(session.id)?.data ?? null,
        boards: store.readBoardsCache(session.id)?.data ?? null,
        slides: store.readSlidesCache(session.id)?.data ?? null,
      };
    },
  );

  // --- Manual One-Click Obsidian Export ---
  app.post<{ Params: { id: string } }>(
    '/api/sessions/:id/export/obsidian',
    async (req, reply) => {
      const session = store.getSession(req.params.id);
      if (!session) return reply.code(404).send({ error: 'Oturum bulunamadı.' });

      const guideEnvelope = store.readGuideCache(session.id);
      if (!guideEnvelope) {
        return reply.code(400).send({
          error: 'İhraç için önce ders anlatımı sentezlenmelidir.',
        });
      }

      const parsed = ExportObsidianBodySchema.safeParse(req.body ?? {});
      const settings = store.getSettings();
      const targetVaultDir =
        (parsed.success ? parsed.data.vaultDir?.trim() : undefined) ||
        settings.obsidianVaultDir.trim();

      if (!targetVaultDir) {
        return reply.code(400).send({
          error:
            'Obsidian kasa klasörü (OBSIDIAN_VAULT_DIR) ayarlanmamış. Ayarlardan klasör seçin.',
        });
      }

      const sourceNames = [
        ...(session.audio ? [session.audio.fileName] : []),
        ...session.boards.map((b) => b.fileName),
        ...(session.slides ? [session.slides.fileName] : []),
      ];
      const assets = buildObsidianAssetsForSession(store, session);
      const exportInput = lectureGuideToObsidianInput(guideEnvelope.data, {
        sessionId: session.id,
        createdAtIso: session.createdAt,
        sourceNames,
        assets,
        ...(session.lastExport?.markdownPath
          ? { existingMarkdownPath: session.lastExport.markdownPath }
          : {}),
      });

      const exportRes = exportLectureToObsidian(targetVaultDir, exportInput);
      const updatedSession = store.saveSession({
        ...session,
        lastExport: {
          exportedAt: new Date().toISOString(),
          markdownPath: exportRes.markdownPath,
          assetCount: exportRes.writtenAssets.length,
        },
      });

      return {
        ok: true,
        markdownPath: exportRes.markdownPath,
        assetCount: exportRes.writtenAssets.length,
        session: updatedSession,
      };
    },
  );
}
