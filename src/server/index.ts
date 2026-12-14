import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';

export interface ServerOptions {
  host?: string;
  port?: number;
}

export async function createServer(options: ServerOptions = {}): Promise<{
  app: FastifyInstance;
  host: string;
  port: number;
}> {
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';
  const port = options.port ?? Number(process.env.PORT ?? 3001);

  const app = Fastify({ logger: true });

  await app.register(cors, { origin: true });
  await app.register(multipart, {
    limits: {
      fileSize: 512 * 1024 * 1024, // 512 MB max upload for long lecture audio / PDFs
    },
  });

  app.get('/api/health', async () => ({
    ok: true,
    service: 'chalk-cast',
    host,
    port,
  }));

  return { app, host, port };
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
