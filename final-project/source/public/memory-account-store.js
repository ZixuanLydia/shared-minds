import { createMemoryStore, normalizeMemory, MEMORY_STORAGE_KEY } from './memory-data.js?v=bcbd878f2df5';

// This adapter knows no auth SDK, credentials or network endpoints. A cloud
// implementation must bind all reads/writes to its verified current user.
const SYNC_KEY = 'memory-garden:account-sync:v1';
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const canonical = value => JSON.stringify(value, (_, item) => plain(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const same = (a, b) => canonical(a) === canonical(b);
const newOp = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
const defaultStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const accountError = (code, message) => Object.assign(new Error(message), { code });

async function acquireAccountLock(uid, locks, signal) {
  if (!locks?.request) {
    if (typeof globalThis.window !== 'undefined') throw accountError('account/unsupported-browser', 'Use a recent browser to open your account garden safely.');
    return () => Promise.resolve(); // Non-browser fixtures have independent storage.
  }
  let announce, unlock, cancelled = signal.aborted;
  const acquired = new Promise(resolve => { announce = resolve; });
  const lifetime = new Promise(resolve => { unlock = resolve; });
  const cancel = () => { cancelled = true; unlock(); announce('cancelled'); };
  signal.addEventListener('abort', cancel, { once: true });
  let request;
  try {
    request = Promise.resolve(locks.request('memory-garden:editing:' + uid, { ifAvailable: true }, lock => {
      if (cancelled) { announce('cancelled'); return; }
      if (!lock) { announce('busy'); return; }
      announce('acquired');
      return lifetime;
    }));
    request.catch(() => announce('error'));
  } catch { announce('error'); request = Promise.resolve(); }
  if (cancelled) cancel();
  const result = await acquired;
  signal.removeEventListener('abort', cancel);
  if (result !== 'acquired') {
    // An initialization cancellation need not wait for the browser's callback.
    // A later callback observes cancelled and never retains the lock.
    unlock();
    if (result !== 'cancelled') await request.catch(() => {});
    if (result === 'busy') throw accountError('account/garden-open-elsewhere', 'Your garden is already open in another tab. Close it there and reload this page.');
    if (result === 'cancelled') throw accountError('account/initialization-cancelled', 'Opening this garden was cancelled.');
    throw accountError('account/unsupported-browser', 'This browser could not safely open your account garden.');
  }
  return () => { unlock(); return request.catch(() => {}); };
}

/** Prefix every key, including the existing plant-draft key. Never fall back
 * to guest storage when an account key is absent. */
export function scopedStorageForUid(storage, uid) {
  if (typeof uid !== 'string' || !uid.trim() || uid.length > 256) throw new TypeError('A valid account UID is required.');
  const prefix = 'memory-garden:user:' + encodeURIComponent(uid) + ':';
  return {
    getItem(key) { return storage?.getItem(prefix + key) ?? null; },
    setItem(key, value) { if (!storage?.setItem) throw new Error('Storage unavailable'); storage.setItem(prefix + key, value); },
    removeItem(key) { if (!storage?.removeItem) throw new Error('Storage unavailable'); storage.removeItem(prefix + key); },
  };
}

// Arrays (positions and immutable ancestry) are atomic; ordinary objects such
// as parameters merge by leaf. Client timestamps never decide a cloud winner.
function mergeDisjoint(base, local, remote, clock) {
  let conflict = false;
  function merge(a, b, c, root = false) {
    if (same(b, c)) return clone(b);
    if (same(a, b)) return clone(c);
    if (same(a, c)) return clone(b);
    if (plain(a) && plain(b) && plain(c)) {
      const result = {};
      for (const key of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(c)])) {
        if (root && key === 'updatedAt') continue;
        const value = merge(a[key], b[key], c[key]);
        if (value !== undefined) result[key] = value;
      }
      return result;
    }
    conflict = true;
    return clone(b);
  }
  const result = merge(base, local, remote, true);
  if (conflict) return null;
  const stamp = Math.max(Date.parse(clock()) || 0, Date.parse(local.updatedAt) || 0, Date.parse(remote.updatedAt) || 0);
  result.updatedAt = new Date(stamp + 1).toISOString();
  return normalizeMemory(result);
}

/** Returns promptly; await store.ready for the first cloud snapshot, failure,
 * or bounded cached/offline fallback. Existing mutation methods stay sync. */
export async function createAccountMemoryStore({ storage = defaultStorage(), user = null, cloud = null, now,
  initialTimeoutMs = 7000, flushDelayMs = 400,
  locks = typeof globalThis.window === 'undefined' ? null : globalThis.navigator?.locks, signal } = {}) {
  if (!user) {
    const guest = createMemoryStore(storage, { ...(now ? { now } : {}) });
    guest.ready = Promise.resolve();
    guest.draftStorage = storage;
    guest.dispose = () => {};
    return guest;
  }
  const uid = user.uid;
  if (typeof uid !== 'string' || !uid.trim() || uid.length > 256) throw new TypeError('A valid account UID is required.');
  const lifetime = new AbortController();
  let releaseAccountLock = null, disposeForScope = null;
  const cancelScope = () => { lifetime.abort(); disposeForScope?.(); };
  const cleanScope = () => { globalThis.removeEventListener?.('pagehide', cancelScope); signal?.removeEventListener('abort', cancelScope); };
  globalThis.addEventListener?.('pagehide', cancelScope, { once: true });
  signal?.addEventListener('abort', cancelScope, { once: true });
  if (signal?.aborted) lifetime.abort();
  try {
  releaseAccountLock = await acquireAccountLock(uid, locks, lifetime.signal);
  if (lifetime.signal.aborted) throw accountError('account/initialization-cancelled', 'Opening this garden was cancelled.');
  const scoped = scopedStorageForUid(storage, uid);
  const clock = now ?? (() => new Date().toISOString());
  const local = createMemoryStore(scoped, { now: clock, seedDemo: false, migrateLegacy: false,
    author: { id: uid, name: user.displayName?.trim() || 'Local gardener' } });
  const bases = new Map(), outbox = new Map(), guestImports = new Map(), inFlight = new Map();
  const listeners = new Set();
  let disposed = false, epoch = 0, watchEpoch = 0, watchActive = false, unsubscribe = null, connected = false;
  let cloudState = user.emailVerified === false ? 'unverified' : 'pending';
  let queuePersisted = true, corruptSync = null, flushing = null, flushTimer = null, nextFlushAt = 0, forceFlush = false;
  let readyDone = false, readyTimer = null, settleReady;
  const ready = new Promise(resolve => { settleReady = () => { if (!readyDone) { readyDone = true; clearTimeout(readyTimer); resolve(); } }; });

  function normalizeRecord(value, id) {
    const record = normalizeMemory(value, { now: clock() });
    if (!record || record.id !== id) throw new TypeError('The cloud memory was invalid.');
    return record;
  }
  function entry(value) {
    if (!value || typeof value.id !== 'string' || !Number.isSafeInteger(value.revision) || value.revision < 1)
      throw new TypeError('The cloud revision was invalid.');
    return { id: value.id, record: normalizeRecord(value.record, value.id), revision: value.revision };
  }
  try {
    const raw = scoped.getItem(SYNC_KEY);
    if (raw) {
      let saved;
      try { saved = JSON.parse(raw); } catch { corruptSync = raw; }
      if (saved?.version === 1 && saved.uid === uid && Array.isArray(saved.bases) && Array.isArray(saved.outbox)) {
        for (const value of saved.bases) { const item = entry(value); bases.set(item.id, item); }
        for (const value of saved.outbox) {
          if (!Number.isSafeInteger(value.baseRevision) || value.baseRevision < 0 || typeof value.opId !== 'string') throw new TypeError('Invalid outbox');
          const item = { id: value.id, record: normalizeRecord(value.record, value.id), baseRevision: value.baseRevision,
            baseRecord: value.baseRecord ? normalizeRecord(value.baseRecord, value.id) : null, opId: value.opId };
          if (value.conflict) item.conflict = entry(value.conflict);
          outbox.set(item.id, item);
        }
        for (const item of saved.guestImports ?? []) if (typeof item.id === 'string' && typeof item.signature === 'string') guestImports.set(item.id, item.signature);
      } else corruptSync = raw;
    }
  } catch {
    // A partial/corrupt metadata load cannot authorize overwriting cloud data.
    bases.clear(); outbox.clear(); guestImports.clear(); queuePersisted = false;
    try { corruptSync = scoped.getItem(SYNC_KEY); } catch { /* unavailable */ }
  }
  function persistQueue() {
    try {
      if (corruptSync !== null) { scoped.setItem(SYNC_KEY + ':recovery:' + clock(), corruptSync); corruptSync = null; }
      scoped.setItem(SYNC_KEY, JSON.stringify({ version: 1, uid, bases: [...bases.values()], outbox: [...outbox.values()],
        guestImports: [...guestImports].map(([id, signature]) => ({ id, signature })) }));
      queuePersisted = true;
    } catch { queuePersisted = false; }
    return queuePersisted;
  }
  function status() {
    const conflictCount = [...outbox.values()].filter(value => value.conflict).length;
    const pendingCount = outbox.size;
    const cloudStatus = cloudState === 'unverified' ? 'unverified' : !queuePersisted ? 'offline'
      : !connected ? cloudState : conflictCount ? 'conflict' : pendingCount ? 'pending' : 'synced';
    return { ...local.status, mode: 'account', uid, cloud: cloudStatus, pendingCount, conflictCount,
      persisted: local.status.persisted && queuePersisted,
      message: !queuePersisted ? 'Your changes are open, but this browser could not save the sync queue. Export a copy before closing.' : local.status.message,
      cloudMessage: cloudStatus === 'offline' ? 'Your account could not sync. Changes saved on this device will retry when connected.'
        : cloudStatus === 'unverified' ? 'Verify your email to sync your memories.'
        : cloudStatus === 'conflict' ? 'Another version was saved. Your local changes have been kept for review.' : '' };
  }
  function notify(reason) {
    if (disposed) return;
    const value = { memories: local.list(), status: status(), reason };
    for (const listener of listeners) { try { listener(clone(value)); } catch { /* UI cannot interrupt persistence. */ } }
  }
  function replaceRecord(record) {
    const records = local.list(), index = records.findIndex(value => value.id === record.id);
    if (index < 0) records.push(record); else records[index] = record;
    local.replaceRecords(records, { reason: 'remote' });
  }
  function queueRecord(record) {
    if (record.isDemo) return;
    const previous = outbox.get(record.id), base = bases.get(record.id);
    const operation = { id: record.id, record: clone(record), baseRevision: previous?.baseRevision ?? base?.revision ?? 0,
      baseRecord: clone(previous ? previous.baseRecord : base?.record ?? null), opId: newOp() };
    if (previous?.conflict) operation.conflict = clone(previous.conflict);
    outbox.set(record.id, operation);
    nextFlushAt = Date.now() + Math.max(0, flushDelayMs);
  }
  // Recover a cache write that happened just before an interrupted outbox write,
  // or the reverse. No cached account record becomes a guest record.
  const recovered = new Map(local.list().map(record => [record.id, record]));
  for (const record of recovered.values()) {
    const pending = outbox.get(record.id), base = bases.get(record.id);
    if (pending && !same(record, pending.record) && Date.parse(record.updatedAt) > Date.parse(pending.record.updatedAt)) queueRecord(record);
    else if (!pending && (!base || !same(record, base.record))) queueRecord(record);
  }
  for (const pending of outbox.values()) recovered.set(pending.id, pending.record);
  if (!same(local.list(), [...recovered.values()])) local.replaceRecords([...recovered.values()], { reason: 'remote' });
  persistQueue();

  function reconcile(remote) {
    const known = bases.get(remote.id);
    if (known && remote.revision < known.revision) return;
    const pending = outbox.get(remote.id), sent = inFlight.get(remote.id);
    bases.set(remote.id, clone(remote));
    if (!pending) { replaceRecord(remote.record); return; }
    if (same(pending.record, remote.record)) {
      outbox.delete(remote.id); replaceRecord(remote.record); return;
    }
    // Once a real conflict is exposed, subsequent edits or repeated snapshots
    // must not silently choose either version on the person's behalf.
    if (pending.conflict) { pending.conflict = clone(remote); return; }
    // The watch can arrive before save() resolves. Rebase the NEWER local edit
    // onto our acknowledged older operation without losing the newer edit.
    if (sent && same(sent.record, remote.record)) {
      pending.baseRevision = remote.revision; pending.baseRecord = clone(remote.record);
      return;
    }
    if (remote.revision <= pending.baseRevision && same(remote.record, pending.baseRecord)) return;
    if (pending.baseRecord) {
      const merged = mergeDisjoint(pending.baseRecord, pending.record, remote.record, clock);
      if (merged) {
        outbox.set(remote.id, { id: remote.id, record: merged, baseRevision: remote.revision,
          baseRecord: clone(remote.record), opId: newOp() });
        replaceRecord(merged); return;
      }
    }
    pending.conflict = clone(remote);
  }
  function schedule() {
    if (disposed || !connected || ![...outbox.values()].some(value => !value.conflict)) return;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => { flushTimer = null; if (!disposed) void flush(false); }, Math.max(0, nextFlushAt - Date.now()));
  }
  async function flush(force = true) {
    if (disposed || !connected || cloudState === 'unverified' || !cloud?.save) return;
    if (force) { forceFlush = true; clearTimeout(flushTimer); flushTimer = null; }
    if (flushing) return flushing;
    const activeEpoch = epoch;
    flushing = (async () => {
      while (!disposed && activeEpoch === epoch && connected) {
        const pending = [...outbox.values()].find(value => !value.conflict);
        if (!pending || !persistQueue()) break;
        if (!forceFlush && Date.now() < nextFlushAt) { schedule(); break; }
        const operation = clone(pending);
        inFlight.set(operation.id, operation);
        try {
          const result = await cloud.save({ id: operation.id, record: clone(operation.record), baseRevision: operation.baseRevision });
          if (disposed || activeEpoch !== epoch) return;
          if (!result || result.saved !== true && result.conflict !== true) throw new TypeError('Invalid sync response');
          const remote = entry(result);
          if (remote.id !== operation.id) throw new TypeError('Invalid sync response');
          // reconcile() compares the actual current operation, not the version
          // that was sent, so a stale acknowledgement cannot clear newer edits.
          reconcile(remote); persistQueue(); notify('remote');
        } catch {
          if (disposed || activeEpoch !== epoch) return;
          connected = false; cloudState = 'offline'; notify('status'); break;
        } finally {
          if (inFlight.get(operation.id)?.opId === operation.opId) inFlight.delete(operation.id);
        }
      }
    })();
    try { await flushing; } finally { flushing = null; forceFlush = false; }
  }
  function mutate(method, args) {
    if (disposed) throw new Error('This account store is closed.');
    const before = new Map(local.list().map(record => [record.id, record]));
    const result = local[method](...args);
    for (const record of local.list()) if (!same(record, before.get(record.id))) queueRecord(record);
    persistQueue(); notify('local'); schedule();
    return result;
  }
  function guestRecords() {
    try {
      const value = JSON.parse(storage?.getItem(MEMORY_STORAGE_KEY) ?? 'null');
      if (value?.version !== 1 || !Array.isArray(value.memories)) return [];
      return value.memories.map(record => normalizeMemory(record)).filter(record => record && !record.isDemo);
    } catch { return []; }
  }
  const api = {
    ready, draftStorage: scoped,
    list: () => local.list(), get: id => local.get(id),
    getAuthor: () => local.getAuthor(), getNickname: () => local.getNickname(),
    exportJSON: () => local.exportJSON(),
    planFusion(...args) { if (disposed) throw new Error('This account store is closed.'); return local.planFusion(...args); },
    create: (...args) => mutate('create', args), update: (...args) => mutate('update', args),
    createFusion: (...args) => mutate('createFusion', args), importJSON: (...args) => mutate('importJSON', args),
    setNickname: (...args) => mutate('setNickname', args),
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('A listener is required.');
      if (disposed) return () => {};
      listeners.add(listener); listener({ memories: local.list(), status: status(), reason: 'initial' });
      return () => listeners.delete(listener);
    },
    get status() { return status(); },
    listConflicts() { return [...outbox.values()].filter(value => value.conflict).map(value => ({ id: value.id,
      local: clone(value.record), remote: clone(value.conflict.record), revision: value.conflict.revision })); },
    resolveConflict(id, choice) {
      if (disposed) throw new Error('This account store is closed.');
      if (!['local', 'remote'].includes(choice)) throw new TypeError('Choose the local or cloud version.');
      const pending = outbox.get(id);
      if (!pending?.conflict) return false;
      const remote = pending.conflict;
      bases.set(id, clone(remote));
      if (choice === 'remote') { outbox.delete(id); replaceRecord(remote.record); }
      else {
        outbox.set(id, { id, record: clone(pending.record), baseRevision: remote.revision,
          baseRecord: clone(remote.record), opId: newOp() });
      }
      persistQueue(); notify('remote'); schedule(); return true;
    },
    getGuestImportCount() {
      return guestRecords().filter(record => guestImports.get(record.id) !== canonical(record) && !same(local.get(record.id), record)).length;
    },
    importGuestMemories() {
      if (disposed) throw new Error('This account store is closed.');
      const additions = [], collisions = []; let skipped = 0;
      for (const record of guestRecords()) {
        const signature = canonical(record), current = local.get(record.id);
        if (guestImports.get(record.id) === signature || same(current, record)) { guestImports.set(record.id, signature); skipped++; }
        else if (current) collisions.push(record.id);
        else { additions.push(record); guestImports.set(record.id, signature); }
      }
      const result = additions.length ? mutate('importJSON', [additions]) : { imported: 0, total: local.list().length, persisted: status().persisted };
      persistQueue(); notify('status');
      return { ...result, skipped, collisions };
    },
    async retrySync() {
      if (disposed || cloudState === 'unverified' || !cloud?.save) return;
      if (!watchActive || !connected) startWatch();
      else cloudState = 'pending';
      persistQueue(); notify('status');
      if (connected) await flush();
    },
    flush,
    dispose() {
      if (disposed) return releaseAccountLock?.();
      disposed = true; epoch++; watchEpoch++; clearTimeout(flushTimer); clearTimeout(readyTimer); settleReady();
      try { unsubscribe?.(); } catch { /* cleanup must always finish */ }
      listeners.clear();
      globalThis.removeEventListener?.('online', online);
      cleanScope();
      return releaseAccountLock?.();
    },
  };
  disposeForScope = () => api.dispose();
  function online() { if (!disposed) void api.retrySync(); }
  function startWatch() {
    if (disposed || cloudState === 'unverified' || !cloud?.subscribe || !cloud?.save) return;
    const activeEpoch = epoch, subscriptionEpoch = ++watchEpoch;
    try { unsubscribe?.(); } catch { /* Replace even a failed listener. */ }
    unsubscribe = null; watchActive = true; connected = false; cloudState = 'pending';
    clearTimeout(readyTimer);
    readyTimer = setTimeout(() => {
      if (disposed || activeEpoch !== epoch || subscriptionEpoch !== watchEpoch || connected) return;
      cloudState = 'offline'; connected = false; settleReady(); notify('status');
    }, Math.max(1, initialTimeoutMs));
    try {
      unsubscribe = cloud.subscribe(values => {
        if (disposed || activeEpoch !== epoch || subscriptionEpoch !== watchEpoch || !watchActive) return;
        try {
          if (!Array.isArray(values)) throw new TypeError('Invalid cloud snapshot');
          const entries = values.map(entry);
          if (new Set(entries.map(value => value.id)).size !== entries.length) throw new TypeError('Duplicate cloud memory');
          connected = true; cloudState = 'pending';
          for (const remote of entries) reconcile(remote);
          persistQueue(); clearTimeout(readyTimer); settleReady(); notify('remote'); schedule();
        } catch { connected = false; cloudState = 'offline'; settleReady(); notify('status'); }
      }, () => {
        if (disposed || activeEpoch !== epoch || subscriptionEpoch !== watchEpoch) return;
        watchActive = false; connected = false; cloudState = 'offline'; clearTimeout(readyTimer); settleReady(); notify('status');
      });
    } catch { watchActive = false; connected = false; cloudState = 'offline'; clearTimeout(readyTimer); settleReady(); notify('status'); }
  }
  if (cloudState === 'unverified') settleReady();
  else if (!cloud?.subscribe || !cloud?.save) { cloudState = 'offline'; settleReady(); }
  else {
    startWatch();
    globalThis.addEventListener?.('online', online);
  }
  return api;
  } catch (error) {
    // If initialization failed after a watch was attached, stop every writer
    // before another tab can acquire ownership of the same persistent queue.
    try { await disposeForScope?.(); }
    finally { cleanScope(); await releaseAccountLock?.(); }
    throw error;
  }
}
