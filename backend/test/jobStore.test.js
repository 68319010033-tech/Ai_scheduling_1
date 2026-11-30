import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createMemoryAdapter } from '../src/lib/adapter/memory.js';
import { importDataset } from '../src/lib/datasets.js';
import { createJobStore } from '../src/lib/jobStore.js';
import { loadSample } from './sampleData.js';

// worker ปลอม: ไม่จบเอง จนกว่าจะถูก kill → ทดสอบเพดานงานพร้อมกันโดยไม่ต้องมี python/ortools
function fakeSpawn(spawned) {
  return () => {
    const child = new EventEmitter();
    child.stdout = Object.assign(new EventEmitter(), { setEncoding() {} });
    child.stderr = Object.assign(new EventEmitter(), { setEncoding() {} });
    child.stdin = Object.assign(new EventEmitter(), { end() {} });
    child.kill = () => setImmediate(() => child.emit('close', null));
    spawned.push(child);
    return child;
  };
}
const cfg = (o = {}) => ({ pythonBin: 'x', solveTimeLimitSec: 5, solveWorkers: 1, maxRunningJobs: 1, maxQueuedJobs: 5, ...o });
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function setup(over) {
  const mem = createMemoryAdapter();
  // หน่วงทุกการอ่าน/เขียน 15 ms เลียนแบบ Firebase (memory adapter เร็วเกินจนบั๊กจังหวะไม่โผล่)
  const slow = (f) => async (...a) => { await new Promise((r) => setTimeout(r, 15)); return f(...a); };
  const adapter = { ...mem, get: slow(mem.get), set: slow(mem.set), update: slow(mem.update), remove: slow(mem.remove) };
  const { datasetId, version } = await importDataset({ adapter, userId: 'u1', body: { files: loadSample() } });
  const spawned = [];
  const store = createJobStore({ adapter, config: cfg(over), logger: { error() {} }, spawnFn: fakeSpawn(spawned) });
  const req = { user: { id: 'u1' } };
  const sub = (key) => store.submit({ userId: 'u1', key, datasetId, datasetVersion: version, rules: {}, seed: 1 });
  return { adapter, store, spawned, req, sub };
}

test('เพดานงานพร้อมกัน: ส่ง 3 งานรวดเดียว (MAX_RUNNING=1) → รันจริงต้องไม่เกิน 1', async () => {
  const { store, spawned, sub } = await setup();
  await Promise.all([sub('key-0000-0001'), sub('key-0000-0002'), sub('key-0000-0003')]);
  await tick(200);
  assert.equal(spawned.length, 1, `spawn ${spawned.length} ตัว`);
  assert.deepEqual(store._state(), { running: 1, queued: 2 });
});

test('poll ระหว่างเริ่มงาน ต้องไม่ถูกมองว่า "เซิร์ฟเวอร์รีสตาร์ต" (failed)', async () => {
  const { store, req, sub } = await setup();
  const { id } = await sub('key-1111-0001');
  await new Promise((r) => setImmediate(r));
  const job = await store.getOwned(req, id);
  assert.notEqual(job.status, 'failed', JSON.stringify(job.error));
});

test('ยกเลิกงานที่กำลังเริ่ม → cancelled และไม่ค้างใน running', async () => {
  const { store, req, sub } = await setup();
  const { id } = await sub('key-2222-0001');
  await new Promise((r) => setImmediate(r));
  await store.cancel(req, id);
  await tick(300);
  assert.equal((await store.getOwned(req, id)).status, 'cancelled');
  assert.equal(store._state().running, 0);
});

test('ยกเลิกงานที่กำลังรันอยู่ → ต้อง kill process จริง แล้วสถานะ cancelled', async () => {
  const { store, spawned, req, sub } = await setup();
  const { id } = await sub('key-3333-0001');
  await tick(200);
  assert.equal(spawned.length, 1);
  let killed = false;
  const k = spawned[0].kill;
  spawned[0].kill = (...a) => { killed = true; return k(...a); };
  await store.cancel(req, id);
  await tick(300);
  assert.equal(killed, true, 'ไม่ได้ kill process');
  assert.equal((await store.getOwned(req, id)).status, 'cancelled');
  assert.equal(store._state().running, 0);
});