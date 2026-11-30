/**
 * เมทริกซ์ทดสอบ 12 กรณี (ไม่เปิดเลย + 5 เลือก 2 = 10 คู่ + เปิดทั้งหมด)
 * วัดสถานะ CP-SAT, buildSeconds, searchSeconds, Peak RAM (MB) จริง และผลตรวจจาก validator
 * รัน: PYTHON_BIN=python node scripts/benchmark-matrix.js
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadSample } from '../test/sampleData.js';
import { cleanseDataset } from '../src/lib/cleanse/index.js';
import { buildEvents } from '../src/lib/link/index.js';
import { validateRows } from '../src/lib/validator/index.js';
import { eventsToRows } from '../src/routes/schedules.js';
import { RULES_CONFIG } from '../src/rules.config.js';
import { RULE_CATALOG } from '../src/routes/rules.js';

const PY = process.env.PYTHON_BIN || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python');
const WORKER_DIR = path.dirname(fileURLToPath(new URL('../worker/solve.py', import.meta.url)));

const ALL_IDS = RULE_CATALOG.map((r) => r.id);

const SAMPLE_ADVISOR_MAP = {
  G1: ['T07', 'T01'],
  G2: 'T08',
  G3: 'T13',
  G4: 'T04',
  G5: 'T01',
  G6: ['T04', 'T01'],
  G7: 'T18',
  G8: 'T04',
};
const SAMPLE_SHARED = {
  '31901-2014': [['G1', 'G3']],
  '31901-2015': [['G2', 'G4']],
};

const toObj = (t) => t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));

function buildPayloadFor(tables, enabledIds, seed = 1, workers = 4) {
  const rules = Object.fromEntries(enabledIds.map((id) => [id, true]));
  const useShared = rules['class.shared_groups'] === true;
  const { events } = buildEvents(tables, { shared: useShared ? SAMPLE_SHARED : {} });
  if (rules['class.homeroom']) {
    for (const g of toObj(tables.student_group)) {
      const m = SAMPLE_ADVISOR_MAP[g.group_id];
      const candIds = Array.isArray(m) ? m : [m];
      events.push({
        eventId: `${RULES_CONFIG.homeroom.subjectId}:${g.group_id}`,
        subject_id: RULES_CONFIG.homeroom.subjectId,
        group_ids: [g.group_id],
        theory: 0,
        practice: 0,
        periods: RULES_CONFIG.homeroom.periods,
        teacher_ids: candIds,
        isActivity: false,
        isHomeroom: true,
        shared: false,
      });
    }
  }
  return {
    events,
    timeslots: toObj(tables.timeslot),
    rooms: toObj(tables.room),
    teachers: toObj(tables.teacher),
    config: RULES_CONFIG.base,
    rules,
    ruleConfig: {
      roomType: RULES_CONFIG.roomType,
      leaderMeeting: RULES_CONFIG.leaderMeeting,
      homeroom: RULES_CONFIG.homeroom,
      activity: RULES_CONFIG.activity,
    },
    params: { timeLimit: 60, seed, workers },
  };
}

// รัน solve() ใน Python process แยกเพื่อวัด Peak RSS จริงของแต่ละกรณี
const PY_HARNESS = `
import sys, json, os
sys.path.insert(0, sys.argv[1])
from solve import solve

def peak_mb():
    if os.name == 'nt':
        import ctypes
        from ctypes import wintypes
        class PMC(ctypes.Structure):
            _fields_ = [
                ('cb', wintypes.DWORD), ('PageFaultCount', wintypes.DWORD),
                ('PeakWorkingSetSize', ctypes.c_size_t), ('WorkingSetSize', ctypes.c_size_t),
                ('QuotaPeakPagedPoolUsage', ctypes.c_size_t), ('QuotaPagedPoolUsage', ctypes.c_size_t),
                ('QuotaPeakNonPagedPoolUsage', ctypes.c_size_t), ('QuotaNonPagedPoolUsage', ctypes.c_size_t),
                ('PagefileUsage', ctypes.c_size_t), ('PeakPagefileUsage', ctypes.c_size_t),
            ]
        pmc = PMC()
        pmc.cb = ctypes.sizeof(PMC)
        k32 = ctypes.windll.kernel32
        k32.GetCurrentProcess.restype = wintypes.HANDLE
        fn = getattr(k32, 'K32GetProcessMemoryInfo', None) or ctypes.windll.psapi.GetProcessMemoryInfo
        fn.argtypes = [wintypes.HANDLE, ctypes.POINTER(PMC), wintypes.DWORD]
        fn.restype = wintypes.BOOL
        ok = fn(k32.GetCurrentProcess(), ctypes.byref(pmc), pmc.cb)
        return round(pmc.PeakWorkingSetSize / (1024 * 1024), 1) if ok else 0.0
    else:
        import resource
        return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)

sys.stdin.reconfigure(encoding='utf-8')
sys.stdout.reconfigure(encoding='utf-8')
payload = json.load(sys.stdin)
p = payload.get('params', {})
res = solve(payload, p.get('timeLimit', 30), p.get('seed', 1), p.get('workers', 4))
res['peakRamMb'] = peak_mb()
json.dump(res, sys.stdout, ensure_ascii=False)
`;

function runCase(tables, name, enabledIds, seed = 1, workers = 4) {
  const payload = buildPayloadFor(tables, enabledIds, seed, workers);
  const t0 = performance.now();
  const r = spawnSync(PY, ['-c', PY_HARNESS, WORKER_DIR], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  const wallSec = Math.round(((performance.now() - t0) / 1000) * 1000) / 1000;
  if (r.status !== 0) {
    throw new Error(`Case ${name} failed: ${r.stderr}`);
  }
  const out = JSON.parse(r.stdout);
  const rulesObj = Object.fromEntries(enabledIds.map((id) => [id, true]));
  const val = out.events
    ? validateRows(eventsToRows(out.events), tables, RULES_CONFIG, rulesObj, { shared: SAMPLE_SHARED, advisorMap: SAMPLE_ADVISOR_MAP }, 'first-period')
    : { valid: false, rules: [] };
  const passCount = val.rules.filter((x) => x.pass).length;
  return {
    name,
    enabledIds,
    status: out.status,
    buildSeconds: out.buildSeconds,
    searchSeconds: out.searchSeconds,
    wallSeconds: wallSec,
    peakRamMb: out.peakRamMb,
    valid: val.valid,
    ruleScore: `${passCount}/${val.rules.length}`,
    events: out.events ?? [],
  };
}

export function runMatrix() {
  const { tables } = cleanseDataset(loadSample());
  const cases = [{ name: 'none (ฐานอย่างเดียว)', ids: [] }];
  for (let i = 0; i < ALL_IDS.length; i++) {
    for (let j = i + 1; j < ALL_IDS.length; j++) {
      cases.push({ name: `${ALL_IDS[i]} + ${ALL_IDS[j]}`, ids: [ALL_IDS[i], ALL_IDS[j]] });
    }
  }
  cases.push({ name: 'all (เปิดครบ 5 ข้อ)', ids: [...ALL_IDS] });

  const results = cases.map((c) => runCase(tables, c.name, c.ids, 1, 4));
  const repro1 = runCase(tables, 'none (repro 1 seed=1)', [], 1, 1);
  const repro2 = runCase(tables, 'none (repro 2 seed=1)', [], 1, 1);
  const reproducible = repro1.events.length > 0 && JSON.stringify(repro1.events) === JSON.stringify(repro2.events);

  return { results, reproducible };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { results, reproducible } = runMatrix();
  console.log('| กรณี | สถานะ | Build (s) | Search (s) | รวม process (s) | Peak RAM (MB) | ผลตรวจ |');
  console.log('|---|---|---:|---:|---:|---:|---|');
  for (const r of results) {
    console.log(`| ${r.name} | ${r.status} | ${r.buildSeconds} | ${r.searchSeconds} | ${r.wallSeconds} | ${r.peakRamMb} | ${r.valid ? '✅' : '❌'} ${r.ruleScore} |`);
  }
  console.log(`\nReproducibility (seed=1): ${reproducible ? '✅ ตรงกัน 100%' : '❌ ไม่ตรง'}`);
  if (!results.every((r) => r.valid) || !reproducible) process.exit(1);
}
