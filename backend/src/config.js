// โหลด/ตรวจ env ครั้งเดียวตอนเริ่ม · production ขาดค่าสำคัญ = ล้มทันที ไม่ fallback เงียบๆ
const DEV_ORIGIN = 'http://localhost:5173'; // Vite dev server

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const prod = nodeEnv === 'production';

  const missing = [];
  const need = (k) => {
    if (!env[k]) missing.push(k);
    return env[k];
  };

  const appOrigin = prod ? need('APP_ORIGIN') : env.APP_ORIGIN || DEV_ORIGIN;
  const jwtSecret = prod ? need('JWT_SECRET') : env.JWT_SECRET || 'dev-only-secret-not-for-production';
  const dbAdapter = env.DB_ADAPTER || (prod ? 'firebase' : 'memory');
  // ใช้ firebase = ต้องมี credential ครบ ไม่งั้นล้มตอนเริ่ม ไม่ fallback เงียบๆ
  const firebase =
    dbAdapter === 'firebase'
      ? { databaseURL: need('FIREBASE_DATABASE_URL'), serviceAccount: need('FIREBASE_SERVICE_ACCOUNT') }
      : null;
  if (missing.length) throw new Error(`ขาดตัวแปรสภาพแวดล้อม: ${missing.join(', ')}`);
  if (prod && jwtSecret.length < 32) throw new Error('JWT_SECRET ต้องยาวอย่างน้อย 32 ตัวอักษร');

  return {
    nodeEnv,
    isProduction: prod,
    port: Number(env.PORT) || 3000, // Render ตั้ง PORT ให้
    appOrigin,
    jwtSecret,
    accessTtlSec: 15 * 60, // [ข้อเสนอ หมวด 6 Auth]
    refreshTtlSec: 7 * 24 * 60 * 60,
    // production ต้องเลือกชัด (ค่าเริ่มต้น firebase) · memory ใน production ต้องตั้ง DB_ADAPTER=memory เอง
    dbAdapter,
    firebase,
    jsonLimit: env.JSON_LIMIT || '25mb', // [ยังไม่ตกลง] เพดานไฟล์ import/กู้คืน (หน้าแดชบอร์ดกู้คืน ≤20 MB)
    authJsonLimit: '100kb',
    pythonBin: env.PYTHON_BIN || 'python3',
    solveTimeLimitSec: Number(env.SOLVE_TIME_LIMIT_SEC) || (prod ? 180 : 60),
    solveWorkers: Number(env.SOLVE_WORKERS) || (prod ? 1 : 4),
    maxRunningJobs: env.MAX_RUNNING_JOBS === undefined ? 1 : Number(env.MAX_RUNNING_JOBS),
    maxQueuedJobs: env.MAX_QUEUED_JOBS === undefined ? 3 : Number(env.MAX_QUEUED_JOBS),
  };
}
