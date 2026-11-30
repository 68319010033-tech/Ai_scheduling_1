import jwt from 'jsonwebtoken';

// access token 15 นาที · ล็อก algorithm เป็น HS256 เสมอ
export function signAccessToken(config, { userId, sessionId }) {
  return jwt.sign({ sid: sessionId }, config.jwtSecret, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: config.accessTtlSec,
  });
}

export function verifyAccessToken(config, token) {
  return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
}
