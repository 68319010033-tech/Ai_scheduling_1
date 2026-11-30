import { randomUUID } from 'node:crypto';

// session เก็บที่ sessions/{sid} (เพิ่มจากรายการ path ในหมวด 6 — ดู HANDOFF.md)
export async function createSession(adapter, { userId, ttlSec }) {
  const sid = randomUUID();
  const now = Date.now();
  await adapter.set(`sessions/${sid}`, { userId, createdAt: now, expiresAt: now + ttlSec * 1000, revoked: false });
  return sid;
}

export async function getActiveSession(adapter, sid) {
  if (typeof sid !== 'string' || !sid) return null;
  const s = await adapter.get(`sessions/${sid}`);
  if (!s || s.revoked || s.expiresAt <= Date.now()) return null;
  return s;
}

export async function revokeSession(adapter, sid) {
  await adapter.update(`sessions/${sid}`, { revoked: true });
}
