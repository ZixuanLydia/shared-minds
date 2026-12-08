import {authErrorMessage} from './memory-auth.js?v=bcbd878f2df5';

export function mountAccountUI({auth, store, study, onImport = () => {}}) {
  const link = document.getElementById('account-signin');
  const button = document.getElementById('account-toggle');
  if (!link || !button) return {dispose() {}};
  const home = new URL('./', import.meta.url);
  const returnTo = location.pathname + location.search;
  const login = new URL('login/', home); login.searchParams.set('returnTo', returnTo);
  link.href = login.pathname + login.search;
  const panel = document.createElement('aside'); panel.id = 'account-panel'; panel.className = 'account-panel panel';
  panel.hidden = true; panel.setAttribute('aria-labelledby', 'account-heading');
  panel.innerHTML = '<header class="panel-header"><div class="panel-title-row"><h2 id="account-heading">Your account</h2><button type="button" class="icon-button" aria-label="Close account">×</button></div><p id="account-email" class="panel-subtitle"></p></header><div class="panel-body"><p id="account-sync" role="status" aria-live="polite"></p><a id="account-verify" hidden>Verify your email</a><section id="account-import" hidden><p id="account-import-copy"></p><button type="button" class="outline-button" id="account-import-button">Add memories to my account</button></section><section id="account-conflicts" hidden><h3>Changes from another device</h3><div id="account-conflict-list"></div></section><p id="account-feedback" class="panel-feedback" role="status"></p></div><footer class="panel-footer"><button type="button" class="outline-button" id="account-signout">Sign out</button></footer>';
  study.append(panel);
  const $ = id => panel.querySelector('#' + id);
  $('account-verify').href = login.pathname + login.search;
  let disposed = false, pending = false;
  function close(focus = false) {
    panel.hidden = true; button.setAttribute('aria-expanded', 'false'); delete study.dataset.accountOpen;
    if (focus) button.focus({preventScroll: true});
  }
  function toggle() {
    if (!panel.hidden) { close(true); return; }
    render(); panel.hidden = false; button.setAttribute('aria-expanded', 'true'); study.dataset.accountOpen = 'true';
    panel.querySelector('button').focus({preventScroll: true});
  }
  function statusText(status) {
    if (status.persisted === false) return 'This browser could not save your latest changes. Keep this page open until they are saved.';
    if (!auth.user?.emailVerified) return 'Verify your email to sync your memories across devices.';
    if (status.conflictCount > 0 || status.cloud === 'conflict') return 'A memory changed on another device. Both versions are kept until you choose.';
    if (status.cloud === 'offline' || status.cloud === 'error') return 'Saved on this device. Account sync will retry when connected.';
    if (status.cloud === 'pending' || status.pendingCount > 0) return 'Saving changes to your account…';
    if (status.cloud === 'synced') return 'Your memories are saved to your account.';
    return 'Connecting to your account garden…';
  }
  function render() {
    if (disposed) return;
    const user = auth.user;
    link.hidden = Boolean(user); button.hidden = !user;
    if (!user) { close(); return; }
    const name = user.displayName || user.email || 'Your account';
    button.textContent = name.slice(0, 1).toLocaleUpperCase(); button.setAttribute('aria-label', 'Open account for ' + name);
    $('account-email').textContent = user.email;
    $('account-sync').textContent = statusText(store.status);
    $('account-verify').hidden = user.emailVerified;
    const count = store.getGuestImportCount?.() || 0;
    $('account-import').hidden = count === 0;
    $('account-import-copy').textContent = count + ' ' + (count === 1 ? 'memory is' : 'memories are') + ' saved only on this device. Add them to this account to keep them across devices.';
    $('account-import-button').disabled = pending || !user.emailVerified;
    const conflicts = store.listConflicts?.() || [];
    $('account-conflicts').hidden = !conflicts.length;
    const list = $('account-conflict-list'); list.replaceChildren();
    for (const conflict of conflicts) {
      const article = document.createElement('article');
      const title = document.createElement('strong'); title.textContent = conflict.local?.title || conflict.record?.title || 'A memory'; article.append(title);
      for (const [label, value] of [['This device', conflict.local], ['Account', conflict.remote]]) {
        const copy = document.createElement('p'); copy.textContent = label + ': ' + (value?.thought || value?.record?.thought || 'Saved memory'); article.append(copy);
      }
      for (const [label, choice] of [['Keep this device’s version', 'local'], ['Use account version', 'remote']]) {
        const action = document.createElement('button'); action.type = 'button'; action.className = 'outline-button'; action.textContent = label; action.disabled = pending;
        action.addEventListener('click', () => perform(async () => { await store.resolveConflict(conflict.id, choice); onImport(); })); article.append(action);
      }
      list.append(article);
    }
  }
  async function perform(action) {
    if (pending) return;
    pending = true; $('account-feedback').textContent = ''; render();
    try { await action(); }
    catch (error) { if (!disposed) $('account-feedback').textContent = authErrorMessage(error); }
    finally { pending = false; if (!disposed) render(); }
  }
  function outside(event) { if (!panel.hidden && !panel.contains(event.target) && !button.contains(event.target)) close(); }
  function escape(event) { if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); event.stopImmediatePropagation(); close(true); } }
  const importClick = () => perform(async () => {
    const result = await store.importGuestMemories(); onImport();
    $('account-feedback').textContent = result.collisions?.length ? 'Some memories already exist with changes. Your original device copies have been kept.' : 'Memories added. Their device copies are still here.';
  });
  const signOutClick = () => perform(() => auth.signOut());
  const closeClick = () => close(true);
  button.addEventListener('click', toggle); panel.querySelector('.icon-button').addEventListener('click', closeClick);
  $('account-import-button').addEventListener('click', importClick); $('account-signout').addEventListener('click', signOutClick);
  document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape, true);
  const stopAuth = auth.subscribe(render), stopStore = store.subscribe(render);
  return {dispose() {
    disposed = true; stopAuth(); stopStore(); button.removeEventListener('click', toggle);
    document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape, true); panel.remove();
  }};
}
