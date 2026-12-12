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

  HR.CO = { ...HR.DEFAULT_CO };
  try {
    const savedCo = JSON.parse(localStorage.getItem('co-v2') || 'null');
    if (savedCo && typeof savedCo === 'object') {
      HR.CO = { n: String(savedCo.n || '').trim(), a: String(savedCo.a || '').trim() };
    }
  } catch (e) {}

  HR.saveCO = (n, a) => {
    HR.CO = { n: String(n || '').trim(), a: String(a || '').trim() };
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
  HR.isExitedRow = (r, D) => D && D.fr >= 0 && /\b(left|terminated|resigned|abscond|exit)\b/i.test(String(r[D.fr] || ''));

  HR.normalizeTrade = (v) => {
    let s = String(v ?? '').replace(/\s+/g, ' ').trim();
    if (!s) return '(Blank)';
    s = s.toUpperCase();
    // Standardize common punctuation/spacing
    s = s.replace(/\s*\/\s*/g, '/').replace(/\s*-\s*/g, '-');
    return s;
  };

  // Smart date parser handling YYYY-MM-DD, DD-MM-YYYY, DD.MM.YYYY, and mixed M/D/YYYY vs D/M/YYYY
  HR.parseDateSmart = function (v) {
    if (v instanceof Date && !isNaN(v.getTime())) {
      return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    }
    const s = String(v ?? '').trim();
    if (!s) return null;
    // ISO YYYY-MM-DD
    let m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(s);
    if (m) {
      const y = +m[1], mo = +m[2], d = +m[3];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return new Date(y, mo - 1, d);
    }
    // Slash or hyphen or dot with 4-digit year
    m = /^(\d{1,2})([-\/.])(\d{1,2})[-\/.](\d{4})$/.exec(s);
    if (m) {
      const p1 = +m[1], sep = m[2], p2 = +m[3], y = +m[4];
      if (y < 1930 || y > 2100) return null;
      let day, month;
      if (p2 > 12 && p1 <= 12) {
        // Unambiguously M/D/YYYY (like 10/21/2026)
        month = p1; day = p2;
      } else if (p1 > 12 && p2 <= 12) {
        // Unambiguously DD-MM-YYYY (like 24-01-1986)
        day = p1; month = p2;
      } else if (sep === '/') {
        // Excel CSV/US slash format vs IN: if slash & both <=12, M/D is common in Excel exports like 10/21/2026
        month = p1; day = p2;
      } else {
        // Hyphen or dot: DD-MM-YYYY / DD.MM.YYYY in India
        day = p1; month = p2;
      }
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const dt = new Date(y, month - 1, day);
        if (dt.getFullYear() === y && dt.getMonth() === month - 1 && dt.getDate() === day) return dt;
      }
    }
    return null;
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

  // LocalStorage & IndexedDB helpers
  HR.loadLS = (k, fallback = []) => {
    try {
      const v = localStorage.getItem(k);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) {
      return fallback;
    }
  };

  HR.saveLS = (k, v, msgId) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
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
})(window);
