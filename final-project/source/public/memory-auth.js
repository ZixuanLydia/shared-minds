import { accountConfig } from './memory-account-config.js?v=bcbd878f2df5';

const HOME_PATH = new URL('./', import.meta.url).pathname;
export function safeReturnPath(value, origin = globalThis.location?.origin) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value)) return HOME_PATH;
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || /\/login\/?$/.test(target.pathname)) return HOME_PATH;
    return target.pathname + target.search + target.hash;
  } catch { return HOME_PATH; }
}

const ERRORS = Object.freeze({
  'account/not-configured': 'Account sign-in is being set up. You can still explore the garden on this device.',
  'account/unavailable': 'Sign-in could not load. Check your connection and try again.',
  'account/no-user': 'Sign in again to continue.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/invalid-credential': 'The email or password is incorrect. Try again or reset your password.',
  'auth/user-not-found': 'The email or password is incorrect. Try again or reset your password.',
  'auth/wrong-password': 'The email or password is incorrect. Try again or reset your password.',
  'auth/email-already-in-use': 'This email already has an account. Sign in or reset your password.',
  'auth/weak-password': 'Use a password with at least 8 characters.',
  'auth/password-does-not-meet-requirements': 'Use a password with at least 8 characters.',
  'auth/too-many-requests': 'There have been too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'Check your internet connection and try again.',
  'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.',
  'auth/popup-closed-by-user': 'Google sign-in was closed. You can try again or use your email.',
  'auth/cancelled-popup-request': 'Another sign-in window is already open. Finish that one first.',
  'auth/account-exists-with-different-credential': 'Sign in using the method you originally used for this email.',
  'auth/unauthorized-domain': 'Google sign-in is not enabled for this website yet. Please try email sign-in.',
  'auth/operation-not-allowed': 'This sign-in method is not available yet. Please try another method.',
  'auth/expired-action-code': 'This link has expired. Request a new email and try again.',
  'auth/invalid-action-code': 'This link is invalid or has already been used. Request a new email.',
  'auth/user-disabled': 'This account is unavailable. Please contact the site owner.',
  'auth/requires-recent-login': 'Please sign in again before making this change.',
});
export function authErrorMessage(error) {
  return ERRORS[error?.code] || 'Something went wrong. Please try again. Your memories have not been removed.';
}
export function accountError(code) { return Object.assign(new Error(authErrorMessage({code})), {code}); }

function publicUser(user) {
  if (!user?.uid) return null;
  return Object.freeze({uid: String(user.uid), email: String(user.email || '').slice(0, 320),
    displayName: String(user.displayName || '').slice(0, 100), photoURL: String(user.photoURL || '').slice(0, 2048),
    emailVerified: user.emailVerified === true});
}

// The provider owns credentials and session persistence. This controller only
// exposes the small, normalized identity used by the page and personal store.
export function createAuthController({config = accountConfig, loadProvider = async value => {
  const {initializeFirebaseAccount} = await import('./memory-firebase.js?v=bcbd878f2df5');
  return initializeFirebaseAccount(value);
}} = {}) {
  let provider = null, stopped = false, stopProvider = null;
  let state = {configured: Boolean(config), loading: Boolean(config), user: null, error: null};
  const listeners = new Set();
  const snapshot = () => ({...state});
  const notify = () => { for (const listener of listeners) { try { listener(snapshot()); } catch {} } };
  const ready = (async () => {
    if (!config) return snapshot();
    try {
      provider = await loadProvider(config);
      if (stopped) { provider.dispose?.(); return snapshot(); }
      await new Promise((resolve, reject) => {
        stopProvider = provider.subscribe(user => {
          if (stopped) return;
          state = {...state, loading: false, user: publicUser(user), error: null}; notify(); resolve();
        }, reject);
      });
    } catch (error) {
      state = {...state, loading: false, error: accountError('account/unavailable')}; notify();
    }
    return snapshot();
  })();
  async function call(method, ...args) {
    await ready;
    if (stopped) throw accountError('account/no-user');
    // An initial offline SDK load may recover on the next explicit attempt.
    if (!provider && config) {
      try {
        provider = await loadProvider(config);
        if (stopped) { provider.dispose?.(); throw accountError('account/no-user'); }
        stopProvider = provider.subscribe(user => {
          if (stopped) return;
          state = {...state, loading: false, user: publicUser(user), error: null}; notify();
        }, () => { state = {...state, error: accountError('account/unavailable')}; notify(); });
      } catch { throw accountError('account/unavailable'); }
    }
    if (!provider || !state.configured) throw accountError(state.configured ? 'account/unavailable' : 'account/not-configured');
    const result = await provider[method](...args);
    if (stopped) return null;
    if (method === 'refreshUser') {
      state = {...state, user: publicUser(result), error: null}; notify();
    }
    return result;
  }
  const api = {
    ready, get status() { return snapshot(); }, get user() { return state.user; },
    subscribe(listener) { listeners.add(listener); listener(snapshot()); return () => listeners.delete(listener); },
    signInGoogle: () => call('signInGoogle'),
    signInEmail: (email, password) => call('signInEmail', email, password),
    signUpEmail: values => call('signUpEmail', values),
    sendPasswordReset: email => call('sendPasswordReset', email),
    sendVerification: () => call('sendVerification'),
    refreshUser: () => call('refreshUser'), signOut: () => call('signOut'),
    confirmPasswordReset: (code, password) => call('confirmPasswordReset', code, password),
    verifyPasswordResetCode: code => call('verifyPasswordResetCode', code),
    applyEmailVerification: code => call('applyEmailVerification', code),
    async createCloud() { await ready; return provider?.createCloud?.(); },
    dispose() { stopped = true; stopProvider?.(); provider?.dispose?.(); listeners.clear(); },
  };
  return api;
}
let shared = null;
export function createAccountAuth() { return shared || (shared = createAuthController()); }
