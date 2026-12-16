import type {
  BoardsData,
  SlidesData,
  SynthesisMode,
  TranscriptData,
} from '../core/lecture/cache-schemas.js';
import type { LectureGuideDocument } from '../core/lecture/guide-schema.js';
import type { PageImagePayload } from '../core/pdf/types.js';
import type { PipelineStageName, RunPipelineResult } from '../core/pipeline/orchestrator.js';
import type {
  AppSettings,
  CourseRecord,
  SessionRecord,
} from '../core/storage/types.js';

export interface HealthResponse {
  ok: boolean;
  service: string;
  host: string;
  port: number;
  ffmpegAvailable: boolean;
  hasApiKey: boolean;
  lanUrls: string[];
}

export interface SessionArtifactsResponse {
  session: SessionRecord;
  guide: LectureGuideDocument | null;
  transcript: TranscriptData | null;
  boards: BoardsData | null;
  slides: SlidesData | null;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `İstek başarısız (HTTP ${res.status})`);
  }
  return data;
}

export const api = {
  getHealth(): Promise<HealthResponse> {
    return requestJson('/api/health');
  },

  getSettings(): Promise<AppSettings> {
    return requestJson('/api/settings');
  },

  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    return requestJson('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  },

  async listCourses(): Promise<CourseRecord[]> {
    const res = await requestJson<{ courses: CourseRecord[] }>('/api/courses');
    return res.courses;
  },

  createCourse(input: {
    name: string;
    code?: string;
    instructor?: string;
  }): Promise<CourseRecord> {
    return requestJson('/api/courses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  async listSessions(): Promise<SessionRecord[]> {
    const res = await requestJson<{ sessions: SessionRecord[] }>('/api/sessions');
    return res.sessions;
  },

  createSession(input: {
    courseId: string;
    title: string;
    languageHint?: 'tr' | 'en' | 'mixed';
    synthesisMode?: SynthesisMode;
    audioDenoiseFilter?: boolean;
  }): Promise<SessionRecord> {
    return requestJson('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  },

  deleteSession(sessionId: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/sessions/${sessionId}`, { method: 'DELETE' });
  },

  uploadAudio(sessionId: string, file: File): Promise<SessionRecord> {
    const form = new FormData();
    form.append('file', file);
    return requestJson(`/api/sessions/${sessionId}/audio`, {
      method: 'POST',
      body: form,
    });
  },

  uploadBoards(sessionId: string, files: File[]): Promise<SessionRecord> {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file);
    }
    return requestJson(`/api/sessions/${sessionId}/boards`, {
      method: 'POST',
      body: form,
    });
  },

  uploadSlidesPdf(
    sessionId: string,
    file: File,
    pageRange: string,
  ): Promise<SessionRecord> {
    const form = new FormData();
    form.append('pageRange', pageRange);
    form.append('file', file);
    return requestJson(`/api/sessions/${sessionId}/slides`, {
      method: 'POST',
      body: form,
    });
  },

  saveRenderedSlidePages(
    sessionId: string,
    pageRange: string,
    pages: PageImagePayload[],
  ): Promise<SessionRecord> {
    return requestJson(`/api/sessions/${sessionId}/slides/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageRange, pages }),
    });
  },

  runPipeline(
    sessionId: string,
    body: {
      synthesisMode: SynthesisMode;
      audioDenoiseFilter?: boolean;
      forceStages?: PipelineStageName[];
    },
  ): Promise<RunPipelineResult> {
    return requestJson(`/api/sessions/${sessionId}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },

  getArtifacts(sessionId: string): Promise<SessionArtifactsResponse> {
    return requestJson(`/api/sessions/${sessionId}/artifacts`);
  },

  exportObsidian(
    sessionId: string,
    vaultDir?: string,
  ): Promise<{
    ok: boolean;
    markdownPath: string;
    assetCount: number;
    session: SessionRecord;
  }> {
    return requestJson(`/api/sessions/${sessionId}/export/obsidian`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vaultDir ? { vaultDir } : {}),
    });
  },
};
