import { normalizeMemory } from './memory-data.js?v=bcbd878f2df5';

export const MAX_CLOUD_RECORD_BYTES = 512000;
export const MAX_CLOUD_REVISION = 2147483647;
const ENVELOPE_KEYS = ['ownerUid', 'recordJSON', 'revision', 'updatedAt', 'version'];
const encoder = new TextEncoder();
const error = (code, message) => Object.assign(new Error(message), { code });
const clone = value => JSON.parse(JSON.stringify(value));
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const validRevision = value => Number.isSafeInteger(value) && value > 0 && value <= MAX_CLOUD_REVISION;

function validId(id) {
  if (typeof id !== 'string' || !id || id !== id.trim() || id.length > 128) return false;
  // TextEncoder replaces lone surrogates, which would otherwise let distinct
  // invalid strings collide at the same document ID.
  for (const character of id) {
    const point = character.codePointAt(0);
    if (point >= 0xd800 && point <= 0xdfff) return false;
  }
  return true;
}

/** A deterministic single Firestore ID segment, including for '.', '..',
 * slashes, Unicode and older guest IDs. No Buffer or SDK globals required. */
export function memoryDocumentId(id) {
  if (!validId(id)) throw error('memory/invalid-record', 'This memory has an invalid ID.');
  const bytes = encoder.encode(id), alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let encoded = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index], b = bytes[index + 1] ?? 0, c = bytes[index + 2] ?? 0;
    encoded += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)];
    if (index + 1 < bytes.length) encoded += alphabet[((b & 15) << 2) | (c >> 6)];
    if (index + 2 < bytes.length) encoded += alphabet[c & 63];
  }
  return 'm_' + encoded;
}

function checkedJSON(value) {
  if (typeof value !== 'string' || !value || value.length > MAX_CLOUD_RECORD_BYTES || encoder.encode(value).length > MAX_CLOUD_RECORD_BYTES)
    throw error('memory/record-too-large', 'This memory is too large to sync. Keep a JSON backup before making changes.');
  return value;
}

function normalized(value, id) {
  try {
    if (!validId(id) || value?.id !== id || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))
      || typeof value.updatedAt !== 'string' || !Number.isFinite(Date.parse(value.updatedAt))) throw new Error();
    const record = normalizeMemory(value);
    if (!record || record.id !== id) throw new Error();
    return record;
  } catch { throw error('memory/invalid-record', 'This memory could not be safely read or synced. Your device copy has been kept.'); }
}

/** Real-time Core listeners are required here for cross-device updates. SDK
 * initialization, its in-memory cache and authentication belong to the caller. */
export function createMemoryCloud({ auth, db, sdk }) {
  const initial = auth?.currentUser;
  if (!initial || typeof initial.uid !== 'string' || !initial.uid || initial.uid.length > 128 || initial.uid.includes('/') || ['.', '..'].includes(initial.uid))
    throw error('account/not-signed-in', 'Sign in to open your private memories.');
  const uid = initial.uid;
  function assertOwner() {
    if (auth.currentUser?.uid !== uid) throw error('account/auth-changed', 'Your account changed. Open the garden again to continue.');
    if (auth.currentUser.emailVerified !== true) throw error('account/email-unverified', 'Verify your email before syncing your memories.');
  }
  assertOwner();
  if (!db || !sdk || !['collection', 'doc', 'onSnapshot', 'runTransaction', 'serverTimestamp'].every(name => typeof sdk[name] === 'function'))
    throw error('memory/cloud-unavailable', 'Account sync could not start. Your device copy has been kept.');

  function readDocument(snapshot) {
    try {
      const value = snapshot.data();
      if (!value || !Object.keys(value).sort().every((key, index) => key === ENVELOPE_KEYS[index]) || Object.keys(value).length !== ENVELOPE_KEYS.length
        || value.version !== 1 || value.ownerUid !== uid || !validRevision(value.revision)
        || typeof value.updatedAt?.toMillis !== 'function' || !Number.isFinite(value.updatedAt.toMillis())) throw new Error();
      checkedJSON(value.recordJSON);
      const parsed = JSON.parse(value.recordJSON), record = normalized(parsed, parsed?.id);
      if (snapshot.id !== memoryDocumentId(record.id)) throw new Error();
      checkedJSON(canonical(record));
      return { id: record.id, record, revision: value.revision };
    } catch { throw error('memory/invalid-cloud-record', 'A cloud memory could not be safely read. Your device copy has been kept.'); }
  }

  return {
    subscribe(onSnapshot, onError = () => {}) {
      assertOwner();
      if (typeof onSnapshot !== 'function' || typeof onError !== 'function') throw new TypeError('Snapshot callbacks are required.');
      const reference = sdk.collection(db, 'users', uid, 'memories');
      let active = true, detach = null, pendingDetach = false;
      function stop() {
        if (!active && !pendingDetach) return;
        active = false;
        if (detach) { try { detach(); } catch { /* Stop is idempotent. */ } pendingDetach = false; }
        else pendingDetach = true;
      }
      function fail(cause) {
        if (!active) return;
        stop();
        onError(cause);
      }
      try {
        detach = sdk.onSnapshot(reference, { includeMetadataChanges: true }, snapshot => {
          if (!active) return;
          let entries;
          try {
            assertOwner();
            // Never let a cached empty list or optimistic serverTimestamp write
            // mark the account synchronized before the backend confirms it.
            if (snapshot.metadata?.fromCache !== false || snapshot.metadata?.hasPendingWrites !== false) return;
            if (!Array.isArray(snapshot.docs)) throw new Error();
            if (snapshot.docs.some(document => document.metadata?.hasPendingWrites === true)) return;
            entries = snapshot.docs.map(readDocument);
            if (new Set(entries.map(value => value.id)).size !== entries.length) throw new Error();
          } catch (cause) {
            fail(cause?.code ? cause : error('memory/invalid-cloud-record', 'Cloud memories could not be safely read. Your device copy has been kept.'));
            return;
          }
          if (active) onSnapshot(entries);
        }, cause => {
          if (!active) return;
          try { assertOwner(); } catch (ownershipError) { fail(ownershipError); return; }
          fail(cause);
        });
        if (pendingDetach) stop();
      } catch (cause) { fail(cause); }
      return stop;
    },

    async save({ id, record: input, baseRevision } = {}) {
      assertOwner();
      if (!Number.isSafeInteger(baseRevision) || baseRevision < 0 || baseRevision > MAX_CLOUD_REVISION)
        throw error('memory/invalid-revision', 'This memory has an invalid sync revision. Your device copy has been kept.');
      const record = normalized(input, id), recordJSON = checkedJSON(canonical(record));
      const reference = sdk.doc(db, 'users', uid, 'memories', memoryDocumentId(id));
      const result = await sdk.runTransaction(db, async transaction => {
        assertOwner();
        const snapshot = await transaction.get(reference);
        assertOwner();
        let revision = 1;
        if (snapshot.exists()) {
          const remote = readDocument(snapshot);
          // A commit may succeed even if its acknowledgement was lost. The
          // exact normalized record is an idempotent success at that revision.
          if (canonical(remote.record) === recordJSON) return { saved: true, ...remote };
          if (remote.revision !== baseRevision) return { conflict: true, ...remote };
          if (remote.revision === MAX_CLOUD_REVISION) throw error('memory/revision-limit', 'This memory has reached its sync revision limit. Export a backup before continuing.');
          revision = remote.revision + 1;
        } else if (baseRevision !== 0) {
          throw error('memory/cloud-record-missing', 'The cloud version could not be found. Your device copy has been kept.');
        }
        assertOwner();
        transaction.set(reference, { version: 1, ownerUid: uid, recordJSON, revision, updatedAt: sdk.serverTimestamp() });
        return { saved: true, id, record: clone(record), revision };
      });
      assertOwner();
      return result;
    },
  };
}
