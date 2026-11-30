import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { requestId } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/index.js';

const DEFAULT_DIST = fileURLToPath(new URL('../../frontend/dist', import.meta.url));

export function createApp({ config, adapter, logger = console, frontendDist = DEFAULT_DIST }) {
  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) app.set('trust proxy', 1); // Render อยู่หลัง proxy (ใช้กับ Secure cookie / IP)

  app.use(requestId());
  app.use(cookieParser());
  app.use('/api', createApiRouter({ config, adapter, logger }));

  // Same-origin: เสิร์ฟ frontend/dist (ถ้ามี) + SPA fallback ไป index.html
  const indexHtml = path.join(frontendDist, 'index.html');
  if (existsSync(indexHtml)) {
    app.use(express.static(frontendDist));
    app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => res.sendFile(indexHtml));
  }

  app.use(errorHandler({ logger }));
  return app;
}
