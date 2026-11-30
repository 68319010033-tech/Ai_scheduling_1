import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { runMatrix } from '../scripts/benchmark-matrix.js';

const PY = process.env.PYTHON_BIN || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python');
const hasSolver = spawnSync(PY, ['-c', 'import ortools']).status === 0;

test('เมทริกซ์ 12 กรณี (none + 10 คู่ + all) ผ่านทุกกรณีและ seed=1 ซ้ำได้ 100%', { skip: !hasSolver && 'ไม่พบ python + ortools' }, () => {
  const { results, reproducible } = runMatrix();
  assert.equal(results.length, 12);
  for (const r of results) {
    assert.ok(['OPTIMAL', 'FEASIBLE'].includes(r.status), `${r.name}: ${r.status}`);
    assert.equal(r.valid, true, `${r.name}: ${r.ruleScore}`);
  }
  assert.equal(reproducible, true, 'ผลจาก seed=1 ต้องซ้ำได้ 100%');
});
