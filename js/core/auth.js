(function (w) {
  'use strict';

  const HR = w.HR;
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyAVCOcXPu8U22dkQ26cNdFyQCESaIyRbVI',
    authDomain: 'master-shutdown-hr.firebaseapp.com',
    projectId: 'master-shutdown-hr',
    storageBucket: 'master-shutdown-hr.firebasestorage.app',
    messagingSenderId: '464428823621',
    appId: '1:464428823621:web:525f4fa5110b30b9639f2c'
  };

  // Fallback role mapping only if Firestore DB is still being initialized
  const DEFAULT_CODE_ROLES = {
    '0001': 'admin', '0002': 'admin',
    '0003': 'hr', '0004': 'hr', '0005': 'hr',
    '0006': 'planning', '0007': 'planning',
    '0008': 'user', '0009': 'user', '0010': 'user'
  };

  let app = null;
  let auth = null;
  let db = null;
  let activeUser = null;
  let activeProfile = null;
  let confirmationResult = null;
  let recaptchaVerifier = null;

  function ensureFirebase() {
    if (!w.firebase || !w.firebase.initializeApp) return false;
    if (!app) {
      app = w.firebase.apps && w.firebase.apps.length
        ? w.firebase.app()
        : w.firebase.initializeApp(FIREBASE_CONFIG);
      auth = w.firebase.auth();
      if (w.firebase.firestore) db = w.firebase.firestore();
    }
    return true;
  }

  function normalizeIdentifier(raw) {
    const val = String(raw || '').trim();
    if (!val) return { type: 'empty', value: '' };
    if (val.includes('@')) {
      const lower = val.toLowerCase();
      return { type: 'email', value: lower, isCode: lower.endsWith('@shutdown.local'), code: lower.endsWith('@shutdown.local') ? lower.split('@')[0] : '' };
    }
    const digits = val.replace(/\D/g, '');
    // Short numeric User ID (e.g. 0001 .. 0010) maps to internal Firebase Auth email
    if (/^\d{3,8}$/.test(val)) {
      return { type: 'email', value: `${val}@shutdown.local`, isCode: true, code: val };
    }
    if (val.startsWith('+') && digits.length >= 10) {
      return { type: 'phone', value: '+' + digits };
    }
    if (digits.length === 10) {
      return { type: 'phone', value: '+91' + digits };
    }
    if (digits.length === 11 && digits.startsWith('0')) {
      return { type: 'phone', value: '+91' + digits.slice(1) };
    }
    if (digits.length === 12 && digits.startsWith('91')) {
      return { type: 'phone', value: '+' + digits };
    }
    return { type: 'invalid', value: val };
  }

  function friendlyError(err) {
    const code = String(err?.code || '');
    const msg = String(err?.message || err || 'Authentication failed.');
    if (/invalid-credential|wrong-password|user-not-found|invalid-login-credentials/i.test(code + msg)) {
      return 'Invalid User ID / email or password.';
    }
    if (/email-already-in-use/i.test(code + msg)) {
      return 'This Gmail ID is already registered! Switch to "Sign In" tab and log in (or click "Forgot?").';
    }
    if (/operation-not-allowed/i.test(code + msg)) {
      return 'Mobile SMS OTP provider is not enabled yet in Firebase Console (Authentication -> Sign-in method -> Phone). Use User ID or Gmail ID + Password for now.';
    }
    if (/invalid-verification-code/i.test(code + msg)) {
      return 'Invalid OTP code. Please check the 6-digit SMS code and try again.';
    }
    if (/too-many-requests/i.test(code + msg)) {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    if (/weak-password/i.test(code + msg)) {
      return 'Password must be at least 6 characters.';
    }
    if (/requires-recent-login/i.test(code + msg)) {
      return 'For security, please sign out and sign in again before changing your password.';
    }
    if (/billing-not-enabled|quota-exceeded/i.test(code + msg)) {
      return 'Firebase Phone SMS requires billing/quota setup in Firebase Console. Use User ID or Gmail ID + Password for now.';
    }
    if (/unauthorized-domain/i.test(code + msg)) {
      return 'Add this domain under Firebase Console -> Authentication -> Settings -> Authorized domains.';
    }
    return msg;
  }

  function inferFallbackRole(user) {
    const email = String(user?.email || '').toLowerCase();
    if (email === 'soumyaroy13336@gmail.com') return 'admin';
    if (email.endsWith('@shutdown.local')) {
      const code = email.split('@')[0];
      if (DEFAULT_CODE_ROLES[code]) return DEFAULT_CODE_ROLES[code];
    }
    return 'user';
  }

  async function fetchProfile(user) {
    if (!user) return null;
    const base = {
      uid: user.uid,
      id: user.uid,
      full_name: user.displayName || (user.email ? user.email.split('@')[0] : user.phoneNumber || 'User'),
      email: user.email || null,
      phone: user.phoneNumber || null,
      role: inferFallbackRole(user),
      designation: ''
    };
    if (!db) return base;
    try {
      const docRef = db.collection('profiles').doc(user.uid);
      const snap = await docRef.get();
      if (snap.exists) {
        const d = snap.data() || {};
        return {
          uid: user.uid,
          id: user.uid,
          full_name: d.full_name || base.full_name,
          email: d.email ?? base.email,
          phone: d.phone ?? base.phone,
          role: ['admin', 'hr', 'planning', 'user'].includes(d.role) ? d.role : base.role,
          designation: d.designation || ''
        };
      }
      // First sign-in: create profile doc in Firestore
      const now = new Date().toISOString();
      const created = {
        uid: user.uid,
        full_name: base.full_name,
        email: base.email,
        phone: base.phone,
        role: base.role,
        designation: '',
        created_at: now,
        updated_at: now
      };
      await docRef.set(created);
      return created;
    } catch (e) {
      return base;
    }
  }

  async function logAuthEvent(userId, event, identifier, method) {
    if (!db || !userId) return;
    try {
      await db.collection('auth_logs').add({
        user_id: userId,
        event,
        identifier: String(identifier || '').slice(0, 200),
        method: String(method || '').slice(0, 50),
        created_at: new Date().toISOString()
      });
    } catch (e) {}
  }

  async function setPersistence(remember) {
    if (!auth || !w.firebase?.auth?.Auth?.Persistence) return;
    const mode = remember
      ? w.firebase.auth.Auth.Persistence.LOCAL
      : w.firebase.auth.Auth.Persistence.SESSION;
    try {
      await auth.setPersistence(mode);
    } catch (e) {}
  }

  function restoreSession() {
    return new Promise((resolve) => {
      if (!ensureFirebase()) return resolve(null);
      let settled = false;
      const unsub = auth.onAuthStateChanged(async (user) => {
        if (settled) return;
        settled = true;
        try { unsub(); } catch (e) {}
        if (user) {
          activeUser = user;
          activeProfile = await fetchProfile(user);
          resolve({ user, profile: activeProfile });
        } else {
          resolve(null);
        }
      });
      setTimeout(() => {
        if (!settled) { settled = true; resolve(null); }
      }, 4500);
    });
  }

  async function signInWithPassword(rawId, password, remember = false) {
    const id = normalizeIdentifier(rawId);
    if (id.type === 'empty') throw new Error('Enter your User ID (e.g. 0001) or Gmail ID.');
    if (id.type === 'phone') throw new Error('For Mobile Number login, switch to the "OTP Code" tab — or sign in using your User ID / Gmail ID + Password.');
    if (id.type === 'invalid') throw new Error('Enter a valid User ID (0001–0010), Mobile Number, or Gmail ID.');
    if (!password) throw new Error('Enter your password.');
    if (!ensureFirebase()) throw new Error('Firebase SDK is still loading. Please check internet and retry.');

    await setPersistence(remember);
    try {
      const cred = await auth.signInWithEmailAndPassword(id.value, password);
      activeUser = cred.user;
      activeProfile = await fetchProfile(cred.user);
      logAuthEvent(cred.user.uid, 'LOGIN', id.value, id.isCode ? 'userid_password' : 'email_password');
      return { user: cred.user, profile: activeProfile };
    } catch (err) {
      throw new Error(friendlyError(err));
    }
  }

  function ensureRecaptcha() {
    if (!ensureFirebase()) return null;
    if (recaptchaVerifier) return recaptchaVerifier;
    let holder = document.getElementById('fb-recaptcha-holder');
    if (!holder) {
      holder = document.createElement('div');
      holder.id = 'fb-recaptcha-holder';
      document.body.appendChild(holder);
    }
    recaptchaVerifier = new w.firebase.auth.RecaptchaVerifier(holder, { size: 'invisible' });
    return recaptchaVerifier;
  }

  async function sendOtp(rawId, remember = false) {
    const id = normalizeIdentifier(rawId);
    if (id.type === 'empty') throw new Error('Enter your 10-digit Mobile Number for SMS OTP.');
    if (id.type === 'email') {
      throw new Error('Firebase OTP uses Mobile SMS. For Gmail ID, please use Password login (or click "Forgot?" to get an email link).');
    }
    if (id.type === 'invalid') throw new Error('Enter a valid 10-digit mobile number (e.g. 9876543210).');
    if (!ensureFirebase()) throw new Error('Firebase SDK is still loading. Please retry.');

    await setPersistence(remember);
    try {
      const verifier = ensureRecaptcha();
      confirmationResult = await auth.signInWithPhoneNumber(id.value, verifier);
      return id;
    } catch (err) {
      try { recaptchaVerifier?.clear(); } catch (e) {}
      recaptchaVerifier = null;
      throw new Error(friendlyError(err));
    }
  }

  async function verifyOtp(rawId, token, remember = false) {
    const code = String(token || '').replace(/\D/g, '');
    if (code.length < 6) throw new Error('Enter the 6-digit SMS OTP code.');
    if (!confirmationResult) throw new Error('Please click "Send OTP" first.');
    if (!ensureFirebase()) throw new Error('Firebase SDK is still loading.');

    await setPersistence(remember);
    try {
      const cred = await confirmationResult.confirm(code);
      activeUser = cred.user;
      activeProfile = await fetchProfile(cred.user);
      logAuthEvent(cred.user.uid, 'LOGIN', cred.user.phoneNumber || rawId, 'phone_otp');
      confirmationResult = null;
      return { user: cred.user, profile: activeProfile };
    } catch (err) {
      throw new Error(friendlyError(err));
    }
  }

  async function signUp({ name, phone, email, password, role, remember = false }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhoneRaw = String(phone || '').trim();
    const phoneObj = cleanPhoneRaw ? normalizeIdentifier(cleanPhoneRaw) : { type: 'empty', value: '' };

    if (!cleanName) throw new Error('Enter your full name.');
    if (!cleanEmail) throw new Error('Enter your Gmail / email address.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Enter a valid Gmail / email address.');
    if (phoneObj.type === 'invalid') throw new Error('Enter a valid 10-digit mobile number.');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');
    if (!ensureFirebase()) throw new Error('Firebase SDK is still loading. Please retry.');

    await setPersistence(remember);
    try {
      const cred = await auth.createUserWithEmailAndPassword(cleanEmail, password);
      await cred.user.updateProfile({ displayName: cleanName });
      const safeRole = ['admin', 'hr', 'planning', 'user'].includes(role) ? role : 'user';
      const now = new Date().toISOString();
      const profileDoc = {
        uid: cred.user.uid,
        full_name: cleanName,
        email: cleanEmail,
        phone: phoneObj.type === 'phone' ? phoneObj.value : null,
        role: safeRole,
        designation: '',
        created_at: now,
        updated_at: now
      };
      if (db) {
        try { await db.collection('profiles').doc(cred.user.uid).set(profileDoc); } catch (e) {}
      }
      activeUser = cred.user;
      activeProfile = { ...profileDoc, id: cred.user.uid };
      logAuthEvent(cred.user.uid, 'SIGNUP', cleanEmail, 'email_password');
      return { needsConfirm: false, user: cred.user, profile: activeProfile };
    } catch (err) {
      throw new Error(friendlyError(err));
    }
  }

  async function resetPassword(rawId) {
    const id = normalizeIdentifier(rawId);
    if (id.type !== 'email' || id.isCode) {
      throw new Error('Enter your registered Gmail / email address to receive a password reset link.');
    }
    if (!ensureFirebase()) throw new Error('Firebase SDK is still loading.');
    try {
      await auth.sendPasswordResetEmail(id.value);
      return id.value;
    } catch (err) {
      throw new Error(friendlyError(err));
    }
  }

  async function changePassword(newPassword) {
    const pw = String(newPassword || '');
    if (pw.length < 6) throw new Error('New password must be at least 6 characters.');
    if (!ensureFirebase() || !auth.currentUser) throw new Error('Please sign in first to change your password.');
    try {
      await auth.currentUser.updatePassword(pw);
      logAuthEvent(auth.currentUser.uid, 'PASSWORD_CHANGE', activeProfile?.email || activeProfile?.phone || '', 'settings');
      return auth.currentUser;
    } catch (err) {
      throw new Error(friendlyError(err));
    }
  }

  async function signOut() {
    if (ensureFirebase()) {
      if (auth.currentUser) {
        await logAuthEvent(auth.currentUser.uid, 'LOGOUT', activeProfile?.email || activeProfile?.phone || '', 'manual');
      }
      try { await auth.signOut(); } catch (e) {}
    }
    activeUser = null;
    activeProfile = null;
    confirmationResult = null;
  }

  HR.auth = {
    PROVIDER: 'firebase',
    PROJECT_ID: FIREBASE_CONFIG.projectId,
    normalizeIdentifier,
    restoreSession,
    signInWithPassword,
    sendOtp,
    verifyOtp,
    signUp,
    resetPassword,
    changePassword,
    signOut,
    getProfile: () => activeProfile,
    getSession: () => activeUser,
    isReady: () => ensureFirebase()
  };
})(window);
