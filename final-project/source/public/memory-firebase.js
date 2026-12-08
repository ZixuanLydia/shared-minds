import {accountError} from './memory-auth.js?v=bcbd878f2df5';

// Only Firebase's public Web SDK is loaded here. Admin/service-account keys
// are never needed in the browser. The app does not initialize Analytics.
export function createFirebaseAccountProvider({auth, sdk, makeCloud}) {
  function currentUser() {
    if (!auth.currentUser) throw accountError('account/no-user');
    return auth.currentUser;
  }
  const continueURL = new URL('login/', import.meta.url).href;
  const emailAction = {url: continueURL, handleCodeInApp: false};
  return {
    subscribe: (next, error) => sdk.onIdTokenChanged(auth, next, error),
    async signInGoogle() {
      const provider = new sdk.GoogleAuthProvider();
      provider.setCustomParameters({prompt: 'select_account'});
      const credential = await sdk.signInWithPopup(auth, provider);
      return credential.user;
    },
    async signInEmail(email, password) {
      const credential = await sdk.signInWithEmailAndPassword(auth, email.trim(), password);
      return credential.user;
    },
    async signUpEmail({email, password, displayName}) {
      if (typeof password !== 'string' || password.length < 8) throw Object.assign(new Error('Password is too short.'), {code: 'auth/weak-password'});
      const credential = await sdk.createUserWithEmailAndPassword(auth, email.trim(), password);
      if (displayName?.trim()) await sdk.updateProfile(credential.user, {displayName: displayName.trim().slice(0, 100)});
      await sdk.sendEmailVerification(credential.user, emailAction);
      return credential.user;
    },
    async sendPasswordReset(email) {
      try { await sdk.sendPasswordResetEmail(auth, email.trim(), emailAction); }
      catch (error) { if (error.code !== 'auth/user-not-found') throw error; }
    },
    sendVerification: () => sdk.sendEmailVerification(currentUser(), emailAction),
    async refreshUser() {
      const user = currentUser();
      await sdk.reload(user);
      if (auth.currentUser?.uid !== user.uid) throw accountError('account/no-user');
      await user.getIdToken(true);
      return user;
    },
    signOut: () => sdk.signOut(auth),
    confirmPasswordReset: (code, password) => {
      if (typeof password !== 'string' || password.length < 8) throw Object.assign(new Error('Password is too short.'), {code: 'auth/weak-password'});
      return sdk.confirmPasswordReset(auth, code, password);
    },
    verifyPasswordResetCode: code => sdk.verifyPasswordResetCode(auth, code),
    applyEmailVerification: code => sdk.applyActionCode(auth, code),
    async createCloud() {
      const user = currentUser();
      if (!user.emailVerified) throw accountError('account/no-user');
      const cloud = await makeCloud();
      if (auth.currentUser?.uid !== user.uid || !auth.currentUser.emailVerified) throw accountError('account/no-user');
      return cloud;
    },
    // Removing a page does not sign the person out of their browser session.
    dispose() {},
  };
}

export async function initializeFirebaseAccount(config) {
  const value = config?.firebase || config;
  if (!value?.apiKey || !value?.authDomain || !value?.projectId || !value?.appId) throw accountError('account/not-configured');
  const [appSDK, authSDK] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
  ]);
  const name = 'memory-garden-accounts';
  const app = appSDK.getApps().find(item => item.name === name) || appSDK.initializeApp(value, name);
  const auth = authSDK.getAuth(app);
  auth.useDeviceLanguage();
  try { await authSDK.setPersistence(auth, authSDK.browserLocalPersistence); }
  catch {
    try { await authSDK.setPersistence(auth, authSDK.browserSessionPersistence); }
    catch { await authSDK.setPersistence(auth, authSDK.inMemoryPersistence); }
  }
  await auth.authStateReady();
  let cloudReady = null;
  const makeCloud = () => cloudReady || (cloudReady = (async () => {
    const [firestore, {createMemoryCloud}] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js'),
      import('./memory-cloud.js?v=bcbd878f2df5'),
    ]);
    // Our UID-scoped local store owns offline data. A shared persistent
    // Firestore cache must not retain another account's documents after logout.
    const db = firestore.initializeFirestore(app, {localCache: firestore.memoryLocalCache()}, config.databaseId || '(default)');
    return createMemoryCloud({auth, db, sdk: firestore});
  })().catch(error => { cloudReady = null; throw error; }));
  return createFirebaseAccountProvider({auth, sdk: authSDK, makeCloud});
}
