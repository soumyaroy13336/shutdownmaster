(function (w) {
  'use strict';

  const HR = w.HR || (w.HR = {});

  HR.$ = (s, root = document) => root.querySelector(s);
  HR.$$ = (s, root = document) => [...root.querySelectorAll(s)];

  HR.E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  HR.N = (n) => Number(n || 0).toLocaleString('en-IN');
  HR.RS = (n) => '\u20B9' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  HR.axA = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  HR.r2 = (x) => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;
  HR.tick = () => new Promise((r) => setTimeout(r, 20));
  HR.debounce = (fn, ms = 120) => {
    let t = 0;
    return function (...args) {
      if (t) clearTimeout(t);
      t = setTimeout(() => { t = 0; fn.apply(this, args); }, ms);
    };
  };

  HR.BL = '(Supplier not mentioned)';
  HR.WO_BL = '(No Work Order)';
  HR.key = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  HR.lab = (k) => k || HR.BL;
  HR.ord = (a, b) => (a === '' ? 1 : b === '' ? -1 : String(a).localeCompare(String(b)));
  HR.XT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  HR.MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  HR.MF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // Optional user-configured company details (blank by default) & Payslip PIN hash
  HR.DEFAULT_CO = { n: '', a: '' };
  HR.PH = '2932a88b5ca5d73cfffb44fb7a79dfe712502132bb579172d685138ebf881d79';

  // Volatile in-memory fallback & Private Session Mode
  const MEM_LS = new Map();
  const MEM_IDB = new Map();
  HR.sessionOnly = false;
  HR.ALL_LS_KEYS = [
    'co-v2', 'att-v1', 'att-drafts-v1', 'att-batches-v1', 'pay-v1', 'join-v1',
    'acc-v1', 'room-v1', 'cash-v1', 'plan-v1', 'budget-v1', 'audit-v1',
    'proj-v1', 'role-v1', 'datepref-v1', 'privacy-v1', 'utr-v1', 'food-v1'
  ];

  HR.CO = { ...HR.DEFAULT_CO };
  try {
    const savedCo = JSON.parse(localStorage.getItem('co-v2') || 'null');
    if (savedCo && typeof savedCo === 'object') {
      HR.CO = { n: String(savedCo.n || '').trim(), a: String(savedCo.a || '').trim() };
    }
  } catch (e) {}

  HR.saveCO = (n, a) => {
    HR.CO = { n: String(n || '').trim(), a: String(a || '').trim() };
    if (HR.sessionOnly) {
      MEM_LS.set('co-v2', JSON.stringify(HR.CO));
      return;
    }
    try { localStorage.setItem('co-v2', JSON.stringify(HR.CO)); } catch (e) {}
  };

  // Expanded Bank IFSC dictionary (Scheduled, PSU, Private, SFB, Gramin, Payments)
  HR.BK = {
    SBIN: 'State Bank of India', PUNB: 'Punjab National Bank', BARB: 'Bank of Baroda',
    UBIN: 'Union Bank of India', CNRB: 'Canara Bank', BKID: 'Bank of India',
    CBIN: 'Central Bank of India', IDIB: 'Indian Bank', IOBA: 'Indian Overseas Bank',
    UCBA: 'UCO Bank', MAHB: 'Bank of Maharashtra', PSIB: 'Punjab & Sind Bank',
    HDFC: 'HDFC Bank', ICIC: 'ICICI Bank', UTIB: 'Axis Bank', KKBK: 'Kotak Mahindra Bank',
    INDB: 'IndusInd Bank', YESB: 'Yes Bank', IDFB: 'IDFC FIRST Bank', FDRL: 'Federal Bank',
    KARB: 'Karnataka Bank', SIBL: 'South Indian Bank', RATN: 'RBL Bank', BDBL: 'Bandhan Bank',
    IBKL: 'IDBI Bank', CIUB: 'City Union Bank', TMBL: 'Tamilnad Mercantile Bank',
    KVBL: 'Karur Vysya Bank', DLXB: 'Dhanlaxmi Bank', JAKA: 'Jammu & Kashmir Bank',
    AUBL: 'AU Small Finance Bank', ESFB: 'Equitas Small Finance Bank', USFB: 'Ujjivan Small Finance Bank',
    UJVN: 'Ujjivan Small Finance Bank', UTKS: 'Utkarsh Small Finance Bank', SURY: 'Suryoday Small Finance Bank',
    ESMF: 'ESAF Small Finance Bank', FINO: 'Fino Payments Bank', IPOS: 'India Post Payments Bank',
    AIRP: 'Airtel Payments Bank', PYTM: 'Paytm Payments Bank', JIOP: 'Jio Payments Bank',
    NSPB: 'NSDL Payments Bank', RMGB: 'Rajasthan Marudhara Gramin Bank',
    CSBK: 'CSB Bank', DCBL: 'DCB Bank', DBSS: 'DBS Bank India', SCBL: 'Standard Chartered Bank',
    HSBC: 'HSBC', CITI: 'Citibank', GSCB: 'Gujarat State Co-operative Bank',
    SRCB: 'Saraswat Co-operative Bank', KJSB: 'Kalyan Janata Sahakari Bank'
  };

  HR.AL = {
    SBIN: 'SBI|STATE BANK', PUNB: 'PNB|PUNJAB NATIONAL|MADHYANCHAL|PRATHAMA|SARVA',
    BARB: 'BARODA|BOB|BARODA U\\.?P', UBIN: 'UNION|UBI|ANDHRA|CORPORATION',
    CNRB: 'CANARA|SYNDICATE', BKID: '(?<!STATE |CENTRAL )BANK OF INDIA|BOI|ARYAVART',
    CBIN: 'CENTRAL|CBI', IDIB: 'INDIAN BANK|ALLAHABAD', IOBA: 'OVERSEAS|IOB',
    UCBA: 'UCO', MAHB: 'MAHARASHTRA|BOM', PSIB: 'SIND|P ?& ?S',
    IPOS: 'POST|IPPB', IDFB: 'IDFC', UTIB: 'AXIS', KKBK: 'KOTAK', IBKL: 'IDBI',
    FINO: 'FINO', AIRP: 'AIRTEL', JIOP: 'JIO', PYTM: 'PAYTM'
  };

  HR.bmatch = function (code, bankName) {
    const n = String(bankName || '').toUpperCase();
    if (/GRAMIN|CO-?OP|COOPERATIVE|SAHAKARI|KSHETRIYA/.test(n)) return null;
    if (HR.AL[code]) return new RegExp(HR.AL[code]).test(n);
    const b = HR.BK[code];
    if (!b) return null;
    const w = b.toUpperCase().split(/[^A-Z]+/).filter((x) => x.length > 3 && !/^(BANK|INDIA|SMALL|FINANCE|PAYMENTS|STATE|NATIONAL)$/.test(x));
    return w.length ? w.some((x) => n.includes(x)) : null;
  };

  // Status & compliance helpers
  HR.isValidGatePass = (v) => /\bvalid\b/i.test(String(v || '')) && !/not\s*valid/i.test(String(v || ''));
  HR.isWorkerCurrentlyValidGatePass = (r, D) => {
    if (!D || D.fg_st < 0) return false;
    if (!HR.isValidGatePass(r[D.fg_st])) return false;
    if (D.gp_exp >= 0 && r[D.gp_exp]) {
      const exp = HR.parseDateSmart(r[D.gp_exp]);
      if (exp) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        if (exp < today) return false;
      }
    }
    return true;
  };
  HR.isExitedRow = (r, D) => D && D.fr >= 0 && /\b(left|terminated|resigned|abscond|exit)\b/i.test(String(r[D.fr] || ''));

  HR.daysInMonth = (ym) => {
    const [y, m] = String(ym || '').split('-').map(Number);
    if (!y || !m) return 30;
    return new Date(y, m, 0).getDate();
  };

  HR.isExitedBeforeMonth = (r, D, ym) => {
    if (!HR.isExitedRow(r, D)) return false;
    const rem = String(r[D.fr] || '');
    const m = /(\d{1,4}[-\/.]\d{1,2}[-\/.]\d{2,4})/.exec(rem);
    if (m && ym) {
      const dt = HR.parseDateSmart(m[1]);
      if (dt) {
        const exitYm = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
        return exitYm < ym;
      }
    }
    return true;
  };

  HR.normalizeTrade = (v) => {
    let s = String(v ?? '').replace(/\s+/g, ' ').trim();
    if (!s) return '(Blank)';
    s = s.toUpperCase();
    // Standardize common punctuation/spacing
    s = s.replace(/\s*\/\s*/g, '/').replace(/\s*-\s*/g, '-');
    return s;
  };

  // Explicit Date Preference ('auto' | 'DMY' | 'MDY')
  HR.datePref = 'auto';
  try {
    const dp = JSON.parse(localStorage.getItem('datepref-v1') || '"auto"');
    if (dp === 'DMY' || dp === 'MDY' || dp === 'auto') HR.datePref = dp;
  } catch (e) {}

  HR.setDatePref = (pref) => {
    HR.datePref = (pref === 'DMY' || pref === 'MDY') ? pref : 'auto';
    HR.saveLS('datepref-v1', HR.datePref);
  };

  // Smart date parser handling YYYY-MM-DD, DD-MM-YYYY, DD.MM.YYYY, and mixed M/D/YYYY vs D/M/YYYY
  HR.parseDateSmart = function (v, prefOverride) {
    if (v instanceof Date && !isNaN(v.getTime())) {
      return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    }
    const s = String(v ?? '').trim();
    if (!s) return null;
    // ISO YYYY-MM-DD (optionally followed by T...)
    let m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
    if (m) {
      const y = +m[1], mo = +m[2], d = +m[3];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        const dt = new Date(y, mo - 1, d);
        if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) return dt;
      }
    }
    const pref = prefOverride || HR.datePref || 'auto';
    // Slash or hyphen or dot with 4-digit year
    m = /^(\d{1,2})([-\/.])(\d{1,2})[-\/.](\d{4})$/.exec(s);
    if (m) {
      const p1 = +m[1], sep = m[2], p2 = +m[3], y = +m[4];
      if (y < 1930 || y > 2100) return null;
      let day, month;
      if (p2 > 12 && p1 <= 12) {
        month = p1; day = p2;
      } else if (p1 > 12 && p2 <= 12) {
        day = p1; month = p2;
      } else if (pref === 'DMY') {
        day = p1; month = p2;
      } else if (pref === 'MDY') {
        month = p1; day = p2;
      } else if (sep === '/') {
        month = p1; day = p2;
      } else {
        day = p1; month = p2;
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const dt = new Date(y, month - 1, day);
        if (dt.getFullYear() === y && dt.getMonth() === month - 1 && dt.getDate() === day) return dt;
      }
    }
    return null;
  };

  HR.fmtDateReadable = (v, prefOverride) => {
    const dt = HR.parseDateSmart(v, prefOverride);
    if (!dt) return '';
    return String(dt.getDate()).padStart(2, '0') + ' ' + HR.MN[dt.getMonth()] + ' ' + dt.getFullYear();
  };

  HR.fmtDate = (dt) => {
    if (!dt) return '';
    return String(dt.getDate()).padStart(2, '0') + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + dt.getFullYear();
  };

  HR.isoFromDate = (dt) => {
    if (!dt) return '';
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  };

  HR.calcAge = (dobStr) => {
    const dt = HR.parseDateSmart(dobStr);
    if (!dt) return null;
    const now = new Date();
    let age = now.getFullYear() - dt.getFullYear();
    const m = now.getMonth() - dt.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < dt.getDate())) age--;
    return age >= 14 && age <= 90 ? age : null;
  };

  HR.maskAadhaar = (v) => {
    const d = String(v ?? '').replace(/\D/g, '');
    if (d.length < 4) return String(v ?? '');
    return 'XXXX-XXXX-' + d.slice(-4);
  };

  HR.maskBank = (v) => {
    const s = String(v ?? '').replace(/\s+/g, '');
    if (s.length <= 4) return s;
    return 'X'.repeat(Math.min(8, s.length - 4)) + s.slice(-4);
  };

  // Status banner + Toast notification
  HR.say = (id, text, isErr) => {
    const el = HR.$(id);
    if (el) {
      el.textContent = text || '';
      el.className = 'ms' + (isErr === 1 || isErr === true ? ' e' : isErr === 'ok' ? ' ok' : '');
    }
  };

  HR.toast = (msg, type = '') => {
    const box = HR.$('#toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast' + (type ? ' ' + type : '');
    t.textContent = msg;
    t.title = 'Click to dismiss';
    t.onclick = () => t.remove();
    box.appendChild(t);
    setTimeout(() => { t.remove(); }, 3400);
  };

  // LocalStorage & IndexedDB helpers (respecting Private Session Mode)
  HR.loadLS = (k, fallback = []) => {
    try {
      if (MEM_LS.has(k)) return JSON.parse(MEM_LS.get(k));
      if (HR.sessionOnly) return fallback;
      const v = localStorage.getItem(k);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  };

  HR.saveLS = (k, v, msgId) => {
    const raw = JSON.stringify(v);
    if (HR.sessionOnly) {
      MEM_LS.set(k, raw);
      return true;
    }
    try {
      localStorage.setItem(k, raw);
      return true;
    } catch (e) {
      if (msgId) HR.say(msgId, 'Could not save in browser storage.', 1);
      return false;
    }
  };

  const DB_NAME = 'hr-master-idb', STORE_NAME = 'kv';
  function openIDB() {
    return new Promise((resolve, reject) => {
      if (!w.indexedDB) return reject(new Error('IndexedDB unavailable'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  HR.idbGet = async (key) => {
    if (MEM_IDB.has(key)) return MEM_IDB.get(key);
    if (HR.sessionOnly) return null;
    try {
      const db = await openIDB();
      return await new Promise((res, rej) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const rq = tx.objectStore(STORE_NAME).get(key);
        rq.onsuccess = () => res(rq.result || null);
        rq.onerror = () => rej(rq.error);
      });
    } catch (e) {
      return null;
    }
  };

  HR.idbSet = async (key, val) => {
    if (HR.sessionOnly) {
      MEM_IDB.set(key, val);
      return true;
    }
    try {
      const db = await openIDB();
      return await new Promise((res, rej) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => res(true);
        tx.onerror = () => rej(tx.error);
      });
    } catch (e) {
      return false;
    }
  };

  HR.idbDel = async (key) => {
    MEM_IDB.delete(key);
    if (HR.sessionOnly) return true;
    try {
      const db = await openIDB();
      return await new Promise((res, rej) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => res(true);
        tx.onerror = () => rej(tx.error);
      });
    } catch (e) {
      return false;
    }
  };

  HR.setSessionOnly = async (on, wipeDisk = false) => {
    HR.sessionOnly = !!on;
    if (on && wipeDisk) {
      HR.ALL_LS_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
      try {
        const db = await openIDB();
        await new Promise((res) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = res;
          tx.onerror = res;
        });
      } catch (e) {}
    }
    document.body?.classList.toggle('session-private', HR.sessionOnly);
    HR.onPrivacyChange?.();
  };

  HR.wipeAllLocalData = async () => {
    MEM_LS.clear();
    MEM_IDB.clear();
    HR.ALL_LS_KEYS.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
    try {
      const db = await openIDB();
      await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = res;
        tx.onerror = res;
      });
    } catch (e) {}
    HR.CO = { ...HR.DEFAULT_CO };
  };

  // Project Scope & Worker Assignment Identity
  let PROJ = HR.loadLS('proj-v1', { active: 'default', list: { default: { name: 'Default Project', updatedAt: Date.now() } } });
  if (!PROJ || typeof PROJ !== 'object') PROJ = { active: 'default', list: {} };
  if (!PROJ.list) PROJ.list = {};

  HR.getProjectId = () => (HR.D && HR.D.projectId) || PROJ.active || 'default';
  HR.getProjects = () => PROJ.list || {};
  HR.setActiveProject = (id, name, meta = {}) => {
    const pid = String(id || 'default').trim() || 'default';
    PROJ.active = pid;
    PROJ.list[pid] = { ...(PROJ.list[pid] || {}), id: pid, name: name || pid, ...meta, updatedAt: Date.now() };
    HR.saveLS('proj-v1', PROJ);
    return pid;
  };
  HR.replaceProjects = (next) => {
    if (next && typeof next === 'object') {
      PROJ = { active: next.active || 'default', list: next.list || {} };
      HR.saveLS('proj-v1', PROJ);
    }
  };
  HR.exportProjects = () => ({ active: HR.getProjectId(), list: PROJ.list || {} });

  HR.getRowUid = (r, rowIdx) => {
    const D = HR.D;
    if (!r) return '';
    if (r._uid) return r._uid;
    if (D && D.uids && rowIdx != null && rowIdx >= 0 && D.uids[rowIdx]) return D.uids[rowIdx];
    const pid = HR.getProjectId();
    const ep = D && D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '';
    if (ep) return `${pid}::ep:${ep}`;
    const fallback = D ? [D.fn >= 0 ? r[D.fn] : '', D.sc >= 0 ? r[D.sc] : ''].map((x) => HR.key(x ?? '')).join('|') : '';
    return `${pid}::nm:${fallback || String(rowIdx ?? 0)}`;
  };

  // Client-Side Role & User Profile Session (All 4 roles currently grant full workspace access)
  HR.ROLES = {
    admin: 'Administrator',
    hr: 'HR / Payroll',
    planning: 'Planning / QC',
    user: 'User'
  };
  HR.ROLE_META = {
    admin: { label: 'Administrator', badge: 'Owner', desc: 'Full workspace command, approvals, settings & audit control' },
    hr: { label: 'HR / Payroll', badge: 'HR', desc: 'Employee 360, attendance register, monthly payroll & compliance' },
    planning: { label: 'Planning / QC', badge: 'QC', desc: 'Manpower planning, budget estimation, data quality & bank audits' },
    user: { label: 'User', badge: 'Ops', desc: 'Daily operations, reports, directory lookup & QR verification' }
  };

  let CUR_ROLE = HR.loadLS('role-v1', 'admin');
  if (!HR.ROLES[CUR_ROLE]) {
    CUR_ROLE = CUR_ROLE === 'accounts' ? 'hr' : (CUR_ROLE === 'supervisor' ? 'user' : 'admin');
    HR.saveLS('role-v1', CUR_ROLE);
  }
  HR.getRole = () => CUR_ROLE;
  HR.setRole = (role) => {
    if (!HR.ROLES[role]) return;
    const prev = CUR_ROLE;
    CUR_ROLE = role;
    HR.saveLS('role-v1', role);
    const prof = HR.getUserProfile();
    if (prof && prof.name) {
      prof.role = role;
      HR.saveLS('user-profile-v1', prof);
    }
    if (prev !== role) HR.audit('ROLE_VIEW_CHANGE', 'Workspace Role', prev, role, 'Active user role changed');
    HR.onRoleChange?.(role);
  };
  HR.canRole = () => true;

  HR.getUserProfile = () => {
    const p = HR.loadLS('user-profile-v1', null);
    return p && typeof p === 'object' ? p : null;
  };
  HR.setUserProfile = (profile) => {
    const clean = {
      name: String(profile?.name || '').trim(),
      email: String(profile?.email || '').trim(),
      phone: String(profile?.phone || '').trim(),
      designation: String(profile?.designation || '').trim(),
      role: HR.ROLES[profile?.role] ? profile.role : CUR_ROLE,
      loginAt: profile?.loginAt || new Date().toISOString()
    };
    HR.saveLS('user-profile-v1', clean);
    try { sessionStorage.setItem('sd_auth_ok', '1'); } catch (e) {}
    CUR_ROLE = clean.role;
    HR.saveLS('role-v1', clean.role);
    HR.audit('USER_LOGIN', clean.name || 'User', '', HR.ROLES[clean.role], clean.designation || 'Workspace login');
    HR.onRoleChange?.(clean.role);
    return clean;
  };
  HR.isLoggedIn = () => {
    const prof = HR.getUserProfile();
    if (!prof || !prof.name) return false;
    try {
      return sessionStorage.getItem('sd_auth_ok') === '1' || localStorage.getItem('sd_keep_login') === '1';
    } catch (e) {
      return true;
    }
  };
  HR.logoutUser = () => {
    try {
      sessionStorage.removeItem('sd_auth_ok');
      localStorage.removeItem('sd_keep_login');
    } catch (e) {}
    HR.audit('USER_LOGOUT', HR.getUserProfile()?.name || 'User', CUR_ROLE, '', 'Signed out to login wizard');
  };

  // Local Immutable Change Audit Log
  let AUDIT = HR.loadLS('audit-v1', []);
  if (!Array.isArray(AUDIT)) AUDIT = [];
  HR.audit = (action, entity, beforeVal = '', afterVal = '', reason = '') => {
    const entry = {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      ts: new Date().toISOString(),
      projectId: HR.getProjectId(),
      role: CUR_ROLE,
      action,
      entity: String(entity || ''),
      before: typeof beforeVal === 'object' ? JSON.stringify(beforeVal) : String(beforeVal ?? ''),
      after: typeof afterVal === 'object' ? JSON.stringify(afterVal) : String(afterVal ?? ''),
      reason: String(reason || '')
    };
    AUDIT.unshift(entry);
    if (AUDIT.length > 800) AUDIT = AUDIT.slice(0, 800);
    HR.saveLS('audit-v1', AUDIT);
    HR.onAuditChange?.();
    return entry;
  };
  HR.getAuditLog = () => AUDIT.slice();
  HR.setAuditLog = (list) => { AUDIT = Array.isArray(list) ? list.slice(0, 800) : []; HR.saveLS('audit-v1', AUDIT); };

  // Browser-native AES-256-GCM encryption for portable Workspace Backup v2
  const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  HR.encryptJSON = async (obj, passphrase) => {
    if (!w.crypto?.subtle) throw new Error('Web Crypto is unavailable in this browser.');
    const enc = new TextEncoder();
    const salt = w.crypto.getRandomValues(new Uint8Array(16));
    const iv = w.crypto.getRandomValues(new Uint8Array(12));
    const keyMat = await w.crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    const key = await w.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMat,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );
    const pt = enc.encode(JSON.stringify(obj));
    const ct = await w.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pt);
    return {
      encrypted: true,
      alg: 'AES-256-GCM-PBKDF2',
      version: 2,
      salt: toB64(salt),
      iv: toB64(iv),
      ct: toB64(ct)
    };
  };

  HR.decryptJSON = async (env, passphrase) => {
    if (!w.crypto?.subtle) throw new Error('Web Crypto is unavailable in this browser.');
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const keyMat = await w.crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    const key = await w.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: fromB64(env.salt), iterations: 100000, hash: 'SHA-256' },
      keyMat,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const pt = await w.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(env.iv) }, key, fromB64(env.ct));
    return JSON.parse(dec.decode(pt));
  };
})(window);
