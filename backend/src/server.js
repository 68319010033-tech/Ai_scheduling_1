import { loadConfig } from './config.js';
import { createAdapter } from './lib/adapter/index.js';
import { createApp } from './app.js';

const config = loadConfig();
const adapter = createAdapter(config);
const app = createApp({ config, adapter });

const server = app.listen(config.port, () => {
  console.log(`backend พร้อมที่พอร์ต ${config.port} (${config.nodeEnv}, db=${adapter.kind ?? config.dbAdapter})`);
});

// Render ส่ง SIGTERM ตอน redeploy
process.on('SIGTERM', () => server.close(() => process.exit(0)));
