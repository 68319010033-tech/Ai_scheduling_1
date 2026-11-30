import express from 'express';
import bcrypt from 'bcryptjs';
import { AppError } from '../errors.js';
import { setAuthCookies, clearAuthCookies, REFRESH_COOKIE } from '../lib/cookies.js';
import { signAccessToken } from '../lib/tokens.js';
import { startSession, rotateRefresh, revokeSession } from '../lib/sessions.js';
import { createUser, findUserByEmail, normalizeEmail, publicUser, DUMMY_HASH } from '../lib/users.js';
import { notImplemented as ni } from './stub.js';

// นับเฉพาะครั้งที่ล้มเหลว · เก็บในหน่วยความจำ (รีสตาร์ตแล้วรีเซ็ต)
function createFailLimiter({ max, windowMs }) {
  const fails = new Map();
  const recent = (key) => {
    const now = Date.now();
    const list = (fails.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length) fails.set(key, list);
    else fails.delete(key);
    return list;
  };
  return {
    check(key) {
      const list = recent(key);
      if (list.length >= max) {
        const retry = Math.ceil((list[0] + windowMs - Date.now()) / 1000);
        throw new AppError(
          'FORBIDDEN',
          `ลองเข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอ ${Math.ceil(retry / 60)} นาทีแล้วลองใหม่`,
          [{ retryAfterSec: retry }],
          429,
        );
      }
    },
    fail(key) {
      const list = recent(key);
      list.push(Date.now());
      fails.set(key, list);
    },
    reset(key) {
      fails.delete(key);
    },
  };
}

export function authRoutes({ auth, config, adapter }) {
  const r = express.Router();
  r.use(express.json({ limit: config.authJsonLimit }));

  const byEmail = createFailLimiter({ max: 5, windowMs: 15 * 60 * 1000 });
  const byIp = createFailLimiter({ max: 20, windowMs: 15 * 60 * 1000 });

  async function issueSession(res, userId) {
    const { sid, refreshToken } = await startSession(adapter, config, userId);
    setAuthCookies(res, config, {
      access: signAccessToken(config, { userId, sessionId: sid }),
      refresh: refreshToken,
    });
  }

  // บอกหน้าเว็บว่าเปิดฟีเจอร์ไหนบ้าง (รูปแบบนี้เป็นข้อเสนอ)
  r.get('/config', (req, res) =>
    res.json({ passwordLogin: true, selfRegister: true, otp: false, google: false }),
  );

  r.post('/login', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!email || typeof password !== 'string' || !password) {
      throw new AppError('SCHEMA_INVALID', 'กรุณากรอกอีเมลและรหัสผ่าน');
    }
    const ipKey = req.ip;
    byIp.check(ipKey);
    byEmail.check(email);

    const user = await findUserByEmail(adapter, email);
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    // ข้อความเดียวกันทุกกรณี ไม่บอกว่ามีบัญชีหรือไม่
    if (!user || !ok || (!user.verified && !user.selfRegistered)) {
      byIp.fail(ipKey);
      byEmail.fail(email);
      throw new AppError('UNAUTHENTICATED', 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    }
    byEmail.reset(email);
    await issueSession(res, user.id);
    res.json({ user: publicUser(user.id, user) });
  });

  r.get('/me', auth, async (req, res) => {
    const u = await adapter.get(`users/${req.user.id}`);
    res.json({ user: publicUser(req.user.id, u) });
  });

  r.post('/logout', auth, async (req, res) => {
    await revokeSession(adapter, req.user.sessionId);
    clearAuthCookies(res, config);
    res.json({ ok: true });
  });

  r.post('/refresh', async (req, res) => {
    const rotated = await rotateRefresh(adapter, config, req.cookies?.[REFRESH_COOKIE]);
    const user = rotated && (await adapter.get(`users/${rotated.userId}`));
    if (!rotated || !user) {
      if (rotated) await revokeSession(adapter, rotated.sid);
      clearAuthCookies(res, config);
      throw new AppError('UNAUTHENTICATED', 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง');
    }
    setAuthCookies(res, config, {
      access: signAccessToken(config, { userId: rotated.userId, sessionId: rotated.sid }),
      refresh: rotated.refreshToken,
    });
    res.json({ ok: true });
  });

  r.post('/register', async (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string') {
      throw new AppError('SCHEMA_INVALID', 'กรุณากรอกชื่อและอีเมล');
    }
    await createUser(adapter, { name, email, password, selfRegistered: true });
    res.status(201).json({ ok: true });
  });
  r.post('/otp/request', ni('auth/otp/request'));
  r.post('/otp/verify', ni('auth/otp/verify'));
  r.post('/password/reset', ni('auth/password/reset'));
  r.post('/google', ni('auth/google'));
  return r;
}
