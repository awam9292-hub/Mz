// طبقة قاعدة البيانات: IndexedDB + ذاكرة مؤقتة + حذف ناعم + سجل تدقيق + حذف متسلسل
import { uid } from './util.js';

const DB_NAME = 'mazra3ti-db', VER = 1;
export const CACHED = ['settings', 'coops', 'flocks', 'flockEvents', 'weights', 'standards', 'inventory', 'moves', 'suppliers', 'waterLogs', 'health', 'treatments', 'vaccSchedule', 'vaccinations', 'eggLogs', 'roosters', 'breedGroups', 'matings', 'incubators', 'cycles', 'candlings', 'incLogs', 'transactions', 'journal', 'reminders', 'alertStates', 'users'];
const ALL = [...CACHED, 'photos', 'audit'];

// علاقات التبعية: عند حذف السجل تُحذف (ناعماً) السجلات التابعة له
export const DEPENDENTS = {
  flocks: [['flockEvents', 'flockId'], ['weights', 'flockId'], ['moves', 'flockId'], ['waterLogs', 'flockId'], ['health', 'flockId'], ['vaccinations', 'flockId'], ['eggLogs', 'flockId'], ['journal', 'flockId'], ['transactions', 'flockId'], ['reminders', 'flockId']],
  health: [['treatments', 'healthId']],
  cycles: [['candlings', 'cycleId'], ['incLogs', 'cycleId']],
  inventory: [['moves', 'itemId']],
  breedGroups: [['matings', 'groupId']]
};
// سجلات مرتبطة تلقائياً بسجل آخر عبر refType/refId
export const LINKS = {
  flocks: [['transactions', 'flock']], flockEvents: [['transactions', 'event']], eggLogs: [['transactions', 'egg']],
  moves: [['transactions', 'move']], cycles: [['transactions', 'cycle']], treatments: [['moves', 'treatment']], vaccinations: [['moves', 'vacc']]
};

let idb; const cache = {}; const listeners = new Set(); let ver = 0; let timer = null;
export const version = () => ver;
export const onChange = f => { listeners.add(f); return () => listeners.delete(f); };
function emit() { ver++; clearTimeout(timer); timer = setTimeout(() => listeners.forEach(f => f()), 30); }
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const txDone = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });

export async function open() {
  idb = await new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, VER);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ALL) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  for (const s of CACHED) {
    cache[s] = new Map();
    for (const x of await reqP(idb.transaction(s).objectStore(s).getAll())) cache[s].set(x.id, x);
  }
  try { navigator.storage?.persist?.(); } catch { /* تجاهل */ }
}
async function write(store, rec) { const tx = idb.transaction(store, 'readwrite'); tx.objectStore(store).put(rec); await txDone(tx); }
async function audit(action, store, recId, before) {
  if (store === 'settings' || store === 'alertStates') return;
  await write('audit', { id: uid(), ts: new Date().toISOString(), store, recId, action, before: before ? JSON.parse(JSON.stringify(before)) : null });
}

export const all = (store, withDeleted = false) => { const a = [...cache[store].values()]; return withDeleted ? a : a.filter(x => !x.deletedAt); };
export const get = (store, id) => { const r = cache[store].get(id); return r && !r.deletedAt ? r : null; };
export const getAny = (store, id) => cache[store].get(id) || null;

export async function put(store, data, opts = {}) {
  const now = new Date().toISOString();
  const old = data.id ? cache[store].get(data.id) : null;
  const rec = { ...(old || {}), ...data };
  if (!rec.id) rec.id = uid();
  rec.createdAt = old?.createdAt || now; rec.updatedAt = now; rec.rev = (old?.rev || 0) + 1;
  cache[store].set(rec.id, rec);
  await write(store, rec);
  if (!opts.noAudit) await audit(old ? 'update' : 'create', store, rec.id, old);
  emit();
  return rec;
}

// الإعدادات
export const setting = k => cache.settings.get(k)?.value;
export const setSetting = (k, value) => put('settings', { id: k, key: k, value }, { noAudit: true });

// حذف ناعم متسلسل
export function collectTree(store, id, out = []) {
  if (out.some(o => o.store === store && o.id === id)) return out;
  const rec = cache[store].get(id); if (!rec || rec.deletedAt) return out;
  out.push({ store, id });
  for (const [s, f] of DEPENDENTS[store] || []) for (const r of all(s)) if (r[f] === id) collectTree(s, r.id, out);
  for (const [s, type] of LINKS[store] || []) for (const r of all(s)) if (r.refType === type && r.refId === id) collectTree(s, r.id, out);
  if (store === 'flockEvents' && rec.linkId) for (const r of all('flockEvents')) if (r.linkId === rec.linkId && r.id !== id) collectTree('flockEvents', r.id, out);
  return out;
}
export async function removeTree(store, id) {
  const list = collectTree(store, id); const now = new Date().toISOString();
  for (const { store: s, id: i } of list) {
    const old = cache[s].get(i);
    const rec = { ...old, deletedAt: now, updatedAt: now, rev: (old.rev || 0) + 1 };
    cache[s].set(i, rec); await write(s, rec); await audit('delete', s, i, old);
  }
  emit(); return list.length;
}
export async function restore(store, id) {
  const old = cache[store].get(id); if (!old) return;
  const rec = { ...old, deletedAt: null, updatedAt: new Date().toISOString(), rev: (old.rev || 0) + 1 };
  cache[store].set(id, rec); await write(store, rec); await audit('restore', store, id, old); emit();
}
export async function purge(store, id) {
  cache[store].delete(id); const tx = idb.transaction(store, 'readwrite'); tx.objectStore(store).delete(id); await txDone(tx); emit();
}

// ربط تلقائي: إنشاء/تحديث/حذف سجل مرتبط
export async function syncLinked(store, refType, refId, data) {
  const ex = all(store).find(r => r.refType === refType && r.refId === refId);
  if (!data) { if (ex) await removeTree(store, ex.id); return null; }
  return put(store, { ...(ex || {}), ...data, refType, refId });
}

// الصور
export async function putPhoto(blob, name = '') {
  const rec = { id: uid(), blob, mime: blob.type, name, createdAt: new Date().toISOString() };
  await write('photos', rec); return rec.id;
}
const urlCache = new Map();
export async function photoURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const rec = await reqP(idb.transaction('photos').objectStore('photos').get(id));
  if (!rec) return null; const u = URL.createObjectURL(rec.blob); urlCache.set(id, u); return u;
}
export async function auditList(limit = 150) {
  const a = await reqP(idb.transaction('audit').objectStore('audit').getAll());
  return a.sort((x, y) => (y.ts > x.ts ? 1 : -1)).slice(0, limit);
}
export async function auditCount() { return reqP(idb.transaction('audit').objectStore('audit').count()); }

// نسخ احتياطي واستعادة
const blobToData = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
export async function exportAll(withPhotos = true) {
  const out = { app: 'mazra3ti', version: 1, exportedAt: new Date().toISOString(), stores: {} };
  for (const s of CACHED) out.stores[s] = all(s, true);
  out.audit = await reqP(idb.transaction('audit').objectStore('audit').getAll());
  if (withPhotos) {
    out.photos = [];
    for (const p of await reqP(idb.transaction('photos').objectStore('photos').getAll())) out.photos.push({ id: p.id, mime: p.mime, name: p.name, data: await blobToData(p.blob) });
  }
  return out;
}
export async function importAll(obj, mode = 'merge') {
  if (!obj || obj.app !== 'mazra3ti' || !obj.stores) throw new Error('الملف ليس نسخة احتياطية صالحة من «مزرعتي».');
  let added = 0, updated = 0;
  for (const s of CACHED) {
    const incoming = obj.stores[s] || [];
    if (mode === 'replace') { const tx = idb.transaction(s, 'readwrite'); tx.objectStore(s).clear(); await txDone(tx); cache[s].clear(); }
    for (const r of incoming) {
      const local = cache[s].get(r.id);
      if (!local) { cache[s].set(r.id, r); await write(s, r); added++; }
      else if ((r.updatedAt || '') > (local.updatedAt || '')) { cache[s].set(r.id, r); await write(s, r); updated++; }
    }
  }
  for (const p of obj.photos || []) {
    const ex = await reqP(idb.transaction('photos').objectStore('photos').get(p.id));
    if (!ex) { const blob = await (await fetch(p.data)).blob(); await write('photos', { id: p.id, mime: p.mime, name: p.name, blob }); }
  }
  for (const a of obj.audit || []) { try { await write('audit', a); } catch { /* تجاهل */ } }
  emit(); return { added, updated };
}
export async function wipeAll() {
  for (const s of ALL) { const tx = idb.transaction(s, 'readwrite'); tx.objectStore(s).clear(); await txDone(tx); if (cache[s]) cache[s].clear(); }
  emit();
}
