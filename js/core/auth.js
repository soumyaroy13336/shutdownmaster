(function (w) {
  'use strict';

  const HR = w.HR;
  const SUPABASE_URL = 'https://pkgvjmgvyetjrlnyxfrh.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_DwtcLZ6XIUr-RRgYu9AwSg_Rb9NPihX';

  let client = null;
  let rememberedClient = null;
  let activeSession = null;
  let activeProfile = null;
  let useRemember = false;

  function pickStorage(remember) {
    try {
      return remember ? w.localStorage : w.sessionStorage;
    } catch (e) {
      return undefined;
    }
  }

  function getClient(remember = useRemember) {
    if (!w.supabase || !w.supabase.createClient) return null;
    if (remember) {
      if (!rememberedClient) {
        rememberedClient = w.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            storageKey: 'ms-auth-session-persist',
            storage: pickStorage(true)
          }
        });
      }
      return rememberedClient;
    }
    if (!client) {
      client = w.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: 'ms-auth-session-temp',
          storage: pickStorage(false)
        }
      });
    }
    return client;
  }

  function normalizeIdentifier(raw) {
    const val = String(raw || '').trim();
    if (!val) return { type: 'empty', value: '' };
    if (val.includes('@')) {
      return { type: 'email', value: val.toLowerCase(), isCode: val.toLowerCase().endsWith('@shutdown.local') };
    }
    const digits = val.replace(/\D/g, '');
    // Short numeric User ID (e.g. 0001 .. 0010) maps to internal Supabase Auth email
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
    const msg = String(err?.message || err || 'Authentication failed.');
    if (/invalid login credentials/i.test(msg)) return 'Invalid mobile/email or password.';
    if (/email not confirmed/i.test(msg)) return 'Please confirm your email address from your Gmail inbox first.';
    if (/phone.*provider|sms.*not.*enabled|unsupported phone/i.test(msg)) {
      return 'Mobile Number login/OTP requires SMS Provider (Twilio/MSG91) in Supabase Dashboard. Please sign in with your Gmail ID + Password for now.';
    }
    if (/otp.*disabled|signups not allowed/i.test(msg)) {
      return 'Email OTP is disabled for existing sign-ins in Supabase. Please use Gmail ID + Password (or click "Forgot?" to get an email link).';
    }
    if (/user not found/i.test(msg)) {
      return 'Account not found. Please switch to "Sign Up" to create an account first.';
    }
    if (/rate limit|too many requests/i.test(msg)) {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    if (/token has expired|invalid.*otp|invalid.*token/i.test(msg)) {
      return 'Invalid or expired OTP code. Please request a new OTP.';
    }
    return msg;
  }

  async function fetchProfile(sb, user) {
    if (!sb || !user) return null;
    try {
      const { data, error } = await sb
        .from('profiles')
        .select('id, full_name, email, phone, role, designation')
        .eq('id', user.id)
        .maybeSingle();

      if (error) {
        console.warn('Profile fetch error:', error.message);
      }
      if (data) return data;

      // Fallback: create profile row if trigger didn't run yet
      const meta = user.user_metadata || {};
      const fallbackRole = ['admin', 'hr', 'planning', 'user'].includes(String(meta.requested_role || '').toLowerCase())
        ? String(meta.requested_role).toLowerCase()
        : 'user';
      const payload = {
        id: user.id,
        full_name: String(meta.full_name || user.email?.split('@')[0] || user.phone || 'User').trim(),
        email: user.email || null,
        phone: user.phone || meta.phone || null,
        role: fallbackRole
      };
      const { data: inserted } = await sb.from('profiles').upsert(payload).select('id, full_name, email, phone, role, designation').maybeSingle();
      return inserted || payload;
    } catch (e) {
      return null;
    }
  }

  async function logAuthEvent(sb, userId, event, identifier, method) {
    if (!sb || !userId) return;
    try {
      await sb.from('auth_logs').insert({
        user_id: userId,
        event,
        identifier: String(identifier || ''),
        method: String(method || '')
      });
    } catch (e) {}
  }

  async function restoreSession() {
    if (!w.supabase) return null;
    // Check temp session first, then persisted session
    for (const rem of [false, true]) {
      const sb = getClient(rem);
      if (!sb) continue;
      const { data } = await sb.auth.getSession();
      if (data?.session?.user) {
        useRemember = rem;
        activeSession = data.session;
        activeProfile = await fetchProfile(sb, data.session.user);
        return { session: activeSession, profile: activeProfile, user: data.session.user };
      }
    }
    return null;
  }

  async function signInWithPassword(rawId, password, remember = false) {
    const id = normalizeIdentifier(rawId);
    if (id.type === 'empty') throw new Error('Enter your Mobile Number or Gmail ID.');
    if (id.type === 'invalid') throw new Error('Enter a valid 10-digit mobile number or Gmail/email address.');
    if (!password) throw new Error('Enter your password.');

    useRemember = !!remember;
    const sb = getClient(useRemember);
    if (!sb) throw new Error('Auth service is still loading. Please check internet connection and retry.');

    const creds = id.type === 'email'
      ? { email: id.value, password }
      : { phone: id.value, password };

    const { data, error } = await sb.auth.signInWithPassword(creds);
    if (error) throw new Error(friendlyError(error));

    activeSession = data.session;
    activeProfile = await fetchProfile(sb, data.user);
    logAuthEvent(sb, data.user.id, 'LOGIN', id.value, id.type + '_password');
    return { session: activeSession, profile: activeProfile, user: data.user };
  }

  async function sendOtp(rawId, remember = false) {
    const id = normalizeIdentifier(rawId);
    if (id.type === 'empty') throw new Error('Enter your Mobile Number or Gmail ID.');
    if (id.type === 'invalid') throw new Error('Enter a valid 10-digit mobile number or Gmail/email address.');

    useRemember = !!remember;
    const sb = getClient(useRemember);
    if (!sb) throw new Error('Auth service is still loading. Please check internet connection and retry.');

    const redirectTo = w.location.origin + w.location.pathname;
    const params = id.type === 'email'
      ? { email: id.value, options: { shouldCreateUser: true, emailRedirectTo: redirectTo } }
      : { phone: id.value, options: { shouldCreateUser: false } };

    const { error } = await sb.auth.signInWithOtp(params);
    if (error) throw new Error(friendlyError(error));
    return id;
  }

  async function verifyOtp(rawId, token, remember = false) {
    const id = normalizeIdentifier(rawId);
    const code = String(token || '').replace(/\D/g, '');
    if (code.length < 6) throw new Error('Enter the 6-digit OTP code.');

    useRemember = !!remember;
    const sb = getClient(useRemember);
    if (!sb) throw new Error('Auth service is still loading.');

    const params = id.type === 'email'
      ? { email: id.value, token: code, type: 'email' }
      : { phone: id.value, token: code, type: 'sms' };

    const { data, error } = await sb.auth.verifyOtp(params);
    if (error) throw new Error(friendlyError(error));

    activeSession = data.session;
    activeProfile = await fetchProfile(sb, data.user);
    logAuthEvent(sb, data.user.id, 'LOGIN', id.value, id.type + '_otp');
    return { session: activeSession, profile: activeProfile, user: data.user };
  }

  async function signUp({ name, phone, email, password, role, remember = false }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhoneRaw = String(phone || '').trim();
    const phoneObj = cleanPhoneRaw ? normalizeIdentifier(cleanPhoneRaw) : { type: 'empty', value: '' };

    if (!cleanName) throw new Error('Enter your full name.');
    if (!cleanEmail && phoneObj.type === 'empty') throw new Error('Enter your Gmail ID or Mobile Number.');
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Enter a valid email / Gmail address.');
    if (phoneObj.type === 'invalid') throw new Error('Enter a valid 10-digit mobile number.');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');

    useRemember = !!remember;
    const sb = getClient(useRemember);
    if (!sb) throw new Error('Auth service is still loading. Please check internet connection and retry.');

    const safeRole = ['admin', 'hr', 'planning', 'user'].includes(role) ? role : 'user';
    const meta = {
      full_name: cleanName,
      phone: phoneObj.type === 'phone' ? phoneObj.value : '',
      requested_role: safeRole
    };

    const redirectTo = w.location.origin + w.location.pathname;
    const payload = cleanEmail
      ? { email: cleanEmail, password, options: { data: meta, emailRedirectTo: redirectTo } }
      : { phone: phoneObj.value, password, options: { data: meta } };

    const { data, error } = await sb.auth.signUp(payload);
    if (error) throw new Error(friendlyError(error));

    // Supabase returns empty identities array when email is already registered (silent repeated signup)
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('This Gmail ID is already registered! Switch to "Sign In" tab and log in (or use "Forgot?" to reset password).');
    }

    if (data.session && data.user) {
      activeSession = data.session;
      activeProfile = await fetchProfile(sb, data.user);
      logAuthEvent(sb, data.user.id, 'SIGNUP', cleanEmail || phoneObj.value, 'password');
      return { needsConfirm: false, session: activeSession, profile: activeProfile, user: data.user };
    }
    return { needsConfirm: true, email: cleanEmail || phoneObj.value };
  }

  async function resetPassword(rawId) {
    const id = normalizeIdentifier(rawId);
    if (id.type !== 'email') throw new Error('Enter your registered Gmail / email address to reset password.');
    const sb = getClient(false);
    if (!sb) throw new Error('Auth service is still loading.');
    const { error } = await sb.auth.resetPasswordForEmail(id.value, {
      redirectTo: w.location.origin + w.location.pathname
    });
    if (error) throw new Error(friendlyError(error));
    return id.value;
  }

  async function changePassword(newPassword) {
    const pw = String(newPassword || '');
    if (pw.length < 6) throw new Error('New password must be at least 6 characters.');
    const sb = getClient(useRemember);
    if (!sb || !activeSession?.user) throw new Error('Please sign in first to change your password.');
    const { data, error } = await sb.auth.updateUser({ password: pw });
    if (error) throw new Error(friendlyError(error));
    logAuthEvent(sb, activeSession.user.id, 'PASSWORD_CHANGE', activeProfile?.email || activeProfile?.phone || '', 'settings');
    return data.user;
  }

  async function signOut() {
    const sb = getClient(useRemember);
    if (sb && activeSession?.user) {
      await logAuthEvent(sb, activeSession.user.id, 'LOGOUT', activeProfile?.email || activeProfile?.phone || '', 'manual');
    }
    for (const rem of [false, true]) {
      try {
        const c = getClient(rem);
        if (c) await c.auth.signOut();
      } catch (e) {}
    }
    activeSession = null;
    activeProfile = null;
    try {
      w.sessionStorage.removeItem('ms-auth-session-temp');
      w.localStorage.removeItem('ms-auth-session-persist');
    } catch (e) {}
  }

  HR.auth = {
    URL: SUPABASE_URL,
    KEY: SUPABASE_PUBLISHABLE_KEY,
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
    getSession: () => activeSession,
    isReady: () => !!(w.supabase && w.supabase.createClient)
  };
})(window);
