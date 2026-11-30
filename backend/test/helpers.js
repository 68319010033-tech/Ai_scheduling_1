import { loadConfig } from '../src/config.js';
import { createAdapter } from '../src/lib/adapter/index.js';
import { createApp } from '../src/app.js';
import { createSession } from '../src/lib/sessions.js';
import { signAccessToken } from '../src/lib/tokens.js';

export const ORIGIN = 'http://app.test';

export async function startApp(envOverrides = {}) {
  const config = loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'x'.repeat(40), APP_ORIGIN: ORIGIN, ...(process.env.PYTHON_BIN ? { PYTHON_BIN: process.env.PYTHON_BIN } : {}), ...envOverrides });
  const adapter = createAdapter(config);
  const app = createApp({ config, adapter, logger: process.env.TEST_LOG ? console : { error() {} } });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  // สร้างผู้ใช้ + session แล้วคืน header Cookie
  async function login(userId = 'u1', role = 'user') {
    await adapter.set(`users/${userId}`, { email: `${userId}@test`, role });
    const sid = await createSession(adapter, { userId, ttlSec: 600 });
    const token = signAccessToken(config, { userId, sessionId: sid });
    return { cookie: `access_token=${token}`, sid, token };
  }

  return { base, config, adapter, login, close: () => new Promise((r) => server.close(r)) };
}

export const json = (body) => JSON.stringify(body);
