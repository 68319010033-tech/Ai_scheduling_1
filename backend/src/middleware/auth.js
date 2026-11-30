import { AppError } from '../errors.js';
import { ACCESS_COOKIE } from '../lib/cookies.js';
import { verifyAccessToken } from '../lib/tokens.js';
import { getActiveSession } from '../lib/sessions.js';

const unauth = (msg = 'กรุณาเข้าสู่ระบบ') => new AppError('UNAUTHENTICATED', msg);

// ตรวจ JWT จาก cookie + session ที่เก็บไว้ทุก request (logout/reset รหัสเพิกถอนทันที)
// role อ่านจาก DB ไม่เชื่อค่าใน token
export function requireAuth({ config, adapter }) {
  return async (req, res, next) => {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw unauth();

    let payload;
    try {
      payload = verifyAccessToken(config, token);
    } catch {
      throw unauth('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง');
    }

    const session = await getActiveSession(adapter, payload.sid);
    if (!session || session.userId !== payload.sub) throw unauth('เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง');

    const user = await adapter.get(`users/${payload.sub}`);
    if (!user) throw unauth();

    req.user = { id: payload.sub, role: user.role || 'user', sessionId: payload.sid };
    next();
  };
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) throw new AppError('FORBIDDEN', 'คุณไม่มีสิทธิ์ใช้งานส่วนนี้');
    next();
  };
}
