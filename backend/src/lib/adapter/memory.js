// in-memory adapter (dev/เทสต์) — interface เดียวกับ Firebase RTDB แบบ path: get/set/update/remove
const split = (p) => p.split('/').filter(Boolean);

export function createMemoryAdapter() {
  let root = {};

  const walk = (parts, create = false) => {
    let node = root;
    for (const k of parts) {
      if (node === null || typeof node !== 'object') return undefined;
      if (!(k in node)) {
        if (!create) return undefined;
        node[k] = {};
      }
      node = node[k];
    }
    return node;
  };

  return {
    kind: 'memory',
    async get(path) {
      const v = walk(split(path));
      return v === undefined ? null : structuredClone(v);
    },
    async set(path, value) {
      const parts = split(path);
      if (!parts.length) throw new Error('path ว่าง');
      const parent = walk(parts.slice(0, -1), true);
      parent[parts.at(-1)] = structuredClone(value);
    },
    async setIfAbsent(path, value) {
      const parts = split(path);
      const parent = walk(parts.slice(0, -1), true);
      const key = parts.at(-1);
      if (Object.hasOwn(parent, key)) return false;
      parent[key] = structuredClone(value);
      return true;
    },
    async update(path, partial) {
      const parts = split(path);
      const cur = walk(parts);
      if (cur === undefined || cur === null || typeof cur !== 'object') throw new Error(`ไม่พบ ${path} ให้ update`);
      Object.assign(cur, structuredClone(partial));
    },
    async remove(path) {
      const parts = split(path);
      const parent = walk(parts.slice(0, -1));
      if (parent && typeof parent === 'object') delete parent[parts.at(-1)];
    },
    async _reset() {
      root = {};
    },
  };
}
