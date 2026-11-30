import { randomUUID, randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const UUID_RE = /^[0-9a-f-]{36}$/;

// session เก็บที่ sessions/{sid} (เพิ่มจากรายการ path ในหมวด 6 — ดู HANDOFF.md)
export async function createSession(adapter, { userId, ttlSec }) {
  const sid = randomUUID();
  const now = Date.now();
  await adapter.set(`sessions/${sid}`, { userId, createdAt: now, expiresAt: now + ttlSec * 1000, revoked: false });
  return sid;
}

export async function getActiveSession(adapter, sid) {
  if (typeof sid !== 'string' || !UUID_RE.test(sid)) return null;
  const s = await adapter.get(`sessions/${sid}`);
  if (!s || s.revoked || s.expiresAt <= Date.now()) return null;
  return s;
}

export async function revokeSession(adapter, sid) {
  await adapter.update(`sessions/${sid}`, { revoked: true });
}

export async function startSession(adapter, config, userId) {
  const sid = await createSession(adapter, { userId, ttlSec: config.refreshTtlSec });
  const secret = randomBytes(32).toString('base64url');
  await adapter.update(`sessions/${sid}`, { refreshHash: sha256(secret) });
  return { sid, refreshToken: `${sid}.${secret}` };
}

export async function rotateRefresh(adapter, config, refreshToken) {
  if (typeof refreshToken !== 'string') return null;
  const dot = refreshToken.indexOf('.');
  if (dot < 1) return null;
  const sid = refreshToken.slice(0, dot);
  const secret = refreshToken.slice(dot + 1);
  const s = await getActiveSession(adapter, sid);
  if (!s?.refreshHash) return null;

  const a = Buffer.from(s.refreshHash);
  const b = Buffer.from(sha256(secret));
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await revokeSession(adapter, sid); // ใช้ refresh token เก่าซ้ำ = สงสัยถูกขโมย → ปิดทั้ง session
    return null;
  }
  const next = randomBytes(32).toString('base64url');
  await adapter.update(`sessions/${sid}`, {
    refreshHash: sha256(next),
    expiresAt: Date.now() + config.refreshTtlSec * 1000,
  });
  return { sid, userId: s.userId, refreshToken: `${sid}.${next}` };
}