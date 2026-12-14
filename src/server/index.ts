import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import type { PipelineDependencies } from '../core/pipeline/orchestrator.js';
import { SessionStore } from '../core/storage/session-store.js';
import { registerApiRoutes } from './routes.js';

export interface ServerOptions {
  host?: string;
  port?: number;
  dataDir?: string;
  obsidianVaultDir?: string;
  apiKey?: string;
  logger?: boolean;
  pipelineDeps?: PipelineDependencies;
}

export async function createServer(options: ServerOptions = {}): Promise<{
  app: FastifyInstance;
  store: SessionStore;
  host: string;
  port: number;
}> {
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';
  const port = options.port ?? Number(process.env.PORT ?? 3001);
  const dataDir = options.dataDir ?? process.env.DATA_DIR ?? './data';
  const defaultObsidianVaultDir =
    options.obsidianVaultDir ?? process.env.OBSIDIAN_VAULT_DIR ?? '';

  const store = new SessionStore(dataDir, { defaultObsidianVaultDir });
  const app = Fastify({ logger: options.logger ?? true });

  await app.register(cors, { origin: true });
  await app.register(multipart, {
    limits: {
      fileSize: 512 * 1024 * 1024, // 512 MB max upload for long lecture audio / PDFs
      files: 40,
    },
  });

  registerApiRoutes(app, {
    store,
    host,
    port,
    ...(options.apiKey !== undefined ? { apiKey: options.apiKey } : {}),
    ...(options.pipelineDeps !== undefined
      ? { pipelineDeps: options.pipelineDeps }
      : {}),
  });

  return { app, store, host, port };
}

async function main(): Promise<void> {
  const { app, host, port } = await createServer();
  await app.listen({ host, port });
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Sunucu başlatılamadı:', err);
    process.exit(1);
  });
}
