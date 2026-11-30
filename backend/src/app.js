import express from 'express';
import cookieParser from 'cookie-parser';
import { requestId } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/index.js';
import { createJobStore } from './lib/jobStore.js'; 
export function createApp({ config, adapter, logger = console }) {
  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) app.set('trust proxy', 1); // Render อยู่หลัง proxy (ใช้กับ Secure cookie / IP)

  app.use(requestId());
  app.use(cookieParser());
  app.use('/api', createApiRouter({ config, adapter }));
  app.use(errorHandler({ logger }));
  app.use('/api', createApiRouter({ config, adapter, jobStore }));
  return app;
}
