// cookie ตามหมวด 6 Auth: HttpOnly, SameSite=Lax, Secure (production) · ห้ามเก็บ token ใน localStorage/URL
export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

export function cookieOptions(config, { maxAgeSec, path = '/' }) {
  return { httpOnly: true, sameSite: 'lax', secure: config.isProduction, path, maxAge: maxAgeSec * 1000 };
}

export function setAuthCookies(res, config, { access, refresh }) {
  res.cookie(ACCESS_COOKIE, access, cookieOptions(config, { maxAgeSec: config.accessTtlSec }));
  // refresh ใช้เฉพาะ /api/auth/refresh เท่านั้น
  res.cookie(REFRESH_COOKIE, refresh, cookieOptions(config, { maxAgeSec: config.refreshTtlSec, path: '/api/auth' }));
}

export function clearAuthCookies(res, config) {
  res.clearCookie(ACCESS_COOKIE, { ...cookieOptions(config, { maxAgeSec: 0 }), maxAge: undefined });
  res.clearCookie(REFRESH_COOKIE, { ...cookieOptions(config, { maxAgeSec: 0, path: '/api/auth' }), maxAge: undefined });
}
