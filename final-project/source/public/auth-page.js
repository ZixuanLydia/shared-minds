import {createAccountAuth, authErrorMessage, safeReturnPath} from './memory-auth.js?v=bcbd878f2df5';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const allowedModes = new Set(['login', 'signup', 'reset']);
let mode = allowedModes.has(params.get('mode')) ? params.get('mode') : 'login';
let action = ['resetPassword', 'verifyEmail'].includes(params.get('mode')) ? params.get('mode') : null;
const actionCode = params.get('oobCode') || '';
const candidateReturn = safeReturnPath(params.get('returnTo'), location.origin);
const returnPath = /^\/login(?:\/|$|\?)/.test(candidateReturn) ? '/' : candidateReturn;
let auth, unsubscribe, initialized = false, pending = false, alive = true, redirecting = false;
let snapshot = {configured: false, loading: true, user: null, error: null};
let actionState = action ? 'checking' : null, resetEmail = '';
let primaryAction = null, secondaryAction = null;

function setNotice(message = '', tone = 'info') {
  $('auth-notice').textContent = message;
  $('auth-notice').hidden = !message;
  $('auth-notice').dataset.tone = tone;
}

function clearErrors() {
  for (const name of ['email', 'password']) {
    $('auth-' + name).removeAttribute('aria-invalid');
    $('auth-' + name + '-error').textContent = '';
    $('auth-' + name + '-error').hidden = true;
  }
}

function fieldError(name, message) {
  const input = $('auth-' + name), error = $('auth-' + name + '-error');
  input.setAttribute('aria-invalid', 'true'); error.textContent = message; error.hidden = false;
  input.focus();
}

function passwordVisibility(show = false) {
  $('auth-password').type = show ? 'text' : 'password';
  $('auth-password-toggle').textContent = show ? 'Hide' : 'Show';
  $('auth-password-toggle').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  $('auth-password-toggle').setAttribute('aria-pressed', String(show));
}

function goToGarden() {
  if (!alive || redirecting) return;
  redirecting = true;
  location.replace(returnPath);
}

function setMode(next, {history = true, focus = true} = {}) {
  mode = allowedModes.has(next) ? next : 'login'; action = null; actionState = null;
  $('auth-password').value = ''; passwordVisibility(); clearErrors(); setNotice();
  if (history) {
    const url = new URL(location.href); url.search = '';
    if (mode !== 'login') url.searchParams.set('mode', mode);
    if (returnPath !== '/') url.searchParams.set('returnTo', returnPath);
    window.history.pushState(null, '', url.pathname + url.search);
  }
  render();
  if (focus && !$('auth-form').hidden) $('auth-email').focus();
}

function messageView(title, subtitle, copy, {detail = '', primary, secondary, differentAccount = false} = {}) {
  $('auth-title').textContent = title; $('auth-subtitle').textContent = subtitle;
  $('auth-methods').hidden = true; $('auth-form').hidden = true; $('auth-switch-copy').hidden = true;
  $('auth-message').hidden = false; $('auth-message-copy').textContent = copy;
  $('auth-message-detail').textContent = detail; $('auth-message-detail').hidden = !detail;
  primaryAction = primary?.run ?? null; secondaryAction = secondary?.run ?? null;
  for (const [id, value] of [['auth-message-primary', primary], ['auth-message-secondary', secondary]]) {
    $(id).hidden = !value; $(id).textContent = value?.label ?? '';
    $(id).disabled = pending || (!snapshot.configured && value?.requiresAuth !== false);
  }
  $('auth-use-another').hidden = !differentAccount;
  $('auth-use-another').disabled = pending;
}

function render() {
  if (!alive) return;
  const loading = !initialized || snapshot.loading;
  document.querySelector('.auth-card').setAttribute('aria-busy', String(loading || pending));
  $('auth-loading').hidden = !loading;
  $('auth-unavailable').hidden = loading || snapshot.configured;
  const unavailable = loading || !snapshot.configured || pending;
  $('auth-google').disabled = unavailable; $('auth-submit').disabled = unavailable;
  $('auth-email').disabled = pending; $('auth-password').disabled = pending;
  $('auth-password-toggle').disabled = pending;

  if (action) {
    if (initialized && !snapshot.configured) {
      messageView('Sign-in is unavailable', 'You can still explore the garden.',
        'We can’t check this account link until sign-in is available.',
        {primary: {label: 'Back to sign in', requiresAuth: false, run: () => setMode('login')}});
    } else if (actionState === 'checking') {
      messageView(action === 'verifyEmail' ? 'Verifying your email' : 'Reset your password',
        'A moment for your account.', action === 'verifyEmail' ? 'Checking your verification link…' : 'Checking your reset link…');
    } else if (actionState === 'error') {
      messageView('This link could not be used', 'You can request a new email and try again.',
        action === 'verifyEmail' ? 'Sign in to request another verification email.' : 'Request a new password reset link.',
        {primary: {label: action === 'verifyEmail' ? 'Back to sign in' : 'Request a new link', requiresAuth: false, run: () => setMode(action === 'verifyEmail' ? 'login' : 'reset')}});
    } else if (actionState === 'complete') {
      const verifiedSession = action === 'verifyEmail' && (auth.user ?? snapshot.user)?.emailVerified;
      messageView(action === 'verifyEmail' ? 'Email verified' : 'Password updated',
        action === 'verifyEmail' ? 'Your garden is ready for you.' : 'You can use your new password to sign in.',
        action === 'verifyEmail' ? 'Your email address is now verified.' : 'Your new password has been saved.',
        {primary: {label: verifiedSession ? 'Continue to Garden' : 'Sign in', requiresAuth: false, run: verifiedSession ? goToGarden : () => setMode('login')}});
    } else {
      $('auth-title').textContent = 'Choose a new password'; $('auth-subtitle').textContent = resetEmail ? `For ${resetEmail}` : 'Make it something only you know.';
      $('auth-methods').hidden = true; $('auth-message').hidden = true; $('auth-form').hidden = false;
      $('auth-email-field').hidden = true; $('auth-email').required = false;
      $('auth-password-field').hidden = false; $('auth-password').required = true; $('auth-password').minLength = 8;
      $('auth-password').autocomplete = 'new-password'; $('auth-password-label').textContent = 'New password';
      $('auth-password-help').hidden = false; $('auth-forgot').hidden = true; $('auth-switch-copy').hidden = true;
      $('auth-submit').textContent = pending ? 'Updating password…' : 'Save new password';
    }
    document.title = $('auth-title').textContent + ' · Memory Garden';
    return;
  }

  const user = auth?.user ?? snapshot.user;
  if (initialized && user && !user.emailVerified) {
    messageView('Check your email', 'Verify your email to finish signing in.',
      'Open the verification link, then come back here.', {detail: user.email || '', differentAccount: true,
        primary: {label: pending ? 'Checking…' : "I've verified my email", run: refreshVerification},
        secondary: {label: 'Resend email', run: resendVerification}});
  } else {
    $('auth-message').hidden = true; $('auth-form').hidden = false;
    $('auth-methods').hidden = mode === 'reset'; $('auth-switch-copy').hidden = false;
    $('auth-email-field').hidden = false; $('auth-email').required = true;
    $('auth-password-field').hidden = mode === 'reset'; $('auth-password').required = mode !== 'reset';
    $('auth-password').minLength = mode === 'signup' ? 8 : 0;
    $('auth-password').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    $('auth-password-label').textContent = 'Password'; $('auth-password-help').hidden = mode !== 'signup';
    $('auth-forgot').hidden = mode !== 'login';
    const copy = {
      login: ['Welcome back', 'Sign in to keep your memories across devices.', 'Sign in', 'Signing in…', 'New here?', 'Create account', 'signup'],
      signup: ['Create your account', 'A private place for your memories, wherever you are.', 'Create account', 'Creating account…', 'Already have an account?', 'Sign in', 'login'],
      reset: ['Reset your password', "We'll email you a link to choose a new password.", 'Send reset link', 'Sending…', 'Remember your password?', 'Back to sign in', 'login']
    }[mode];
    $('auth-title').textContent = copy[0]; $('auth-subtitle').textContent = copy[1];
    $('auth-submit').textContent = pending ? copy[3] : copy[2];
    $('auth-switch-label').textContent = copy[4]; $('auth-switch').textContent = copy[5];
    $('auth-switch').href = copy[6] === 'login' ? '?' : '?mode=' + copy[6];
    $('auth-switch').dataset.mode = copy[6];
  }
  document.title = $('auth-title').textContent + ' · Memory Garden';
  if (initialized && !snapshot.loading && !pending && user?.emailVerified) goToGarden();
}

async function operation(run, success) {
  if (pending || !initialized || !snapshot.configured) return;
  pending = true; clearErrors(); setNotice(); render();
  try {
    const result = await run();
    if (alive) await success?.(result);
  } catch (error) {
    if (alive) setNotice(authErrorMessage(error), 'error');
  } finally { pending = false; render(); }
}

async function resendVerification() {
  await operation(() => auth.sendVerification(), () => setNotice('Verification email sent. Check your inbox.', 'success'));
}

async function refreshVerification() {
  await operation(() => auth.refreshUser(), () => {
    if ((auth.user ?? snapshot.user)?.emailVerified) goToGarden();
    else setNotice('Your email is not verified yet. Open the link in your email, then try again.');
  });
}

$('auth-password-toggle').addEventListener('click', () => passwordVisibility($('auth-password').type === 'password'));
$('auth-google').addEventListener('click', () => operation(() => auth.signInGoogle()));
$('auth-forgot').addEventListener('click', event => {event.preventDefault(); if (!pending) setMode('reset');});
$('auth-switch').addEventListener('click', event => {event.preventDefault(); if (!pending) setMode($('auth-switch').dataset.mode);});
$('auth-message-primary').addEventListener('click', () => {if (!pending) primaryAction?.();});
$('auth-message-secondary').addEventListener('click', () => {if (!pending) secondaryAction?.();});
$('auth-use-another').addEventListener('click', () => operation(() => auth.signOut(), () => setMode('login')));
for (const name of ['email', 'password']) $('auth-' + name).addEventListener('input', () => {
  $('auth-' + name).removeAttribute('aria-invalid'); $('auth-' + name + '-error').hidden = true;
});
$('auth-form').addEventListener('submit', event => {
  event.preventDefault();
  if (pending || !initialized || !snapshot.configured) return;
  clearErrors(); setNotice();
  const email = $('auth-email').value.trim(), password = $('auth-password').value;
  if (!action && (!email || $('auth-email').validity.typeMismatch)) {
    fieldError('email', email ? 'Enter a valid email address.' : 'Enter your email address.'); return;
  }
  if ((action === 'resetPassword' || mode !== 'reset') && !password) {
    fieldError('password', 'Enter your password.'); return;
  }
  if ((action === 'resetPassword' || mode === 'signup') && password.length < 8) {
    fieldError('password', 'Use at least 8 characters.'); return;
  }
  if (action === 'resetPassword' && actionState === 'ready') {
    void operation(() => auth.confirmPasswordReset(actionCode, password), () => {
      $('auth-password').value = ''; passwordVisibility(); actionState = 'complete';
    });
  } else if (mode === 'reset') {
    void operation(async () => {
      try {await auth.sendPasswordReset(email);} catch (error) {if (error?.code !== 'auth/user-not-found') throw error;}
    }, () => setNotice('If an account exists for this email, we’ve sent a password reset link. Check your inbox.', 'success'));
  } else if (mode === 'signup') {
    void operation(() => auth.signUpEmail({email, password}), () => {
      $('auth-password').value = ''; passwordVisibility();
      setNotice('Verification email sent. Check your inbox.', 'success');
    });
  } else void operation(() => auth.signInEmail(email, password));
});

window.addEventListener('popstate', () => {
  const next = new URLSearchParams(location.search).get('mode') || 'login';
  if (allowedModes.has(next)) setMode(next, {history: false}); else location.reload();
});
window.addEventListener('pagehide', () => {alive = false; unsubscribe?.(); $('auth-password').value = '';}, {once: true});

async function initialize() {
  try {
    auth = createAccountAuth();
    unsubscribe = auth.subscribe(value => {
      snapshot = value; render();
      if (initialized && !action && !pending && !value.loading && value.user?.emailVerified) goToGarden();
    });
    snapshot = await auth.ready;
    if (!alive) return;
    initialized = true; render();
    if (!snapshot.configured) return;
    if (action) {
      if (!actionCode) throw Object.assign(new Error('Incomplete link'), {code: 'auth/invalid-action-code'});
      if (action === 'verifyEmail') {
        await auth.applyEmailVerification(actionCode);
        if (auth.user) await auth.refreshUser();
        if (!alive) return;
        actionState = 'complete'; render();
      } else {
        const result = await auth.verifyPasswordResetCode(actionCode);
        if (!alive) return;
        resetEmail = typeof result === 'string' ? result : result?.email || '';
        actionState = 'ready'; render(); $('auth-password').focus();
      }
    } else if ((auth.user ?? snapshot.user)?.emailVerified) goToGarden();
  } catch (error) {
    if (!alive) return;
    initialized = true;
    if (action) actionState = 'error';
    snapshot = {...snapshot, loading: false};
    render(); setNotice(authErrorMessage(error), 'error');
  }
}

void initialize();
