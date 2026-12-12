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

  // Company letterhead, Payslip PIN hash, and official logo preserved verbatim
  HR.DEFAULT_CO = {
    n: 'Rotostat Services Pvt Ltd.',
    a: '505, The Summit-Business Bay, Adjacent to Cinema Behind Guru Nanak Petrol Pump, Opp Andheri -Kurla Road Near Western Express Highway, Andheri (E), Mumbai-400069.'
  };
  HR.PH = '2932a88b5ca5d73cfffb44fb7a79dfe712502132bb579172d685138ebf881d79';
  HR.LOGO = 'data:image/png;base64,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';

  HR.CO = { ...HR.DEFAULT_CO };
  try {
    const savedCo = JSON.parse(localStorage.getItem('co-v1') || 'null');
    if (savedCo && savedCo.n) HR.CO = savedCo;
  } catch (e) {}

  HR.saveCO = (n, a) => {
    HR.CO = { n: String(n || '').trim() || HR.DEFAULT_CO.n, a: String(a || '').trim() || HR.DEFAULT_CO.a };
    try { localStorage.setItem('co-v1', JSON.stringify(HR.CO)); } catch (e) {}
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
