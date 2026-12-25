(function (w) {
  'use strict';

  const HR = w.HR || (w.HR = {});
  const $ = (s) => document.querySelector(s);

  const te = new TextEncoder();
  const td = new TextDecoder();
  const CHK = '80794d835351f31077fada1dc89e893e48c152e3d0d8157609958b2dc2bbc34a';
  const IT = 150000;
  const DB_NAME = 'uan-dir-db-v1';
  const STORE_NAME = 'uan_store';

  let KEY = null;
  let R = [];
  let HIST = [];
  let HASHES = [];
  let AT = 0;
  let S = [];
  let byA = new Map();
  let byU = new Map();
  let idle = null;
  let cur = 's';
  let initialized = false;
  const MEM = new Map();

  const D = (s) => String(s ?? '').replace(/\D/g, '');
  const cln = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const esc = HR.E || ((s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c])));
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const toB = (u) => {
    let s = '';
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(s);
  };
  const fromB = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function pipe(u, Ctor) {
    if (typeof Ctor === 'function') {
      return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new Ctor('gzip'))).arrayBuffer());
    }
    return new Uint8Array(u);
  }

  function msg(t, bad) {
    const el = $('#uan-msg');
    if (!el) return;
    el.innerHTML = t ? `<p class="ms ${bad ? 'e' : 'ok'}" style="margin-bottom:10px">${esc(t)}</p>` : '';
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!w.indexedDB) return reject(new Error('IndexedDB unavailable'));
      const req = w.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
  }

  async function dbGet(key) {
    if (HR.sessionOnly && MEM.has(key)) return MEM.get(key);
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return MEM.get(key) ?? null;
    }
  }

  async function dbSet(key, val) {
    MEM.set(key, val);
    if (HR.sessionOnly) return;
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      // Fallback already persisted in MEM
    }
  }

  async function dbDel(key) {
    MEM.delete(key);
    if (HR.sessionOnly) return;
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {}
  }

  async function kdf(pw, salt, bits) {
    const b = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    const p = { name: 'PBKDF2', salt: te.encode(salt), iterations: IT, hash: 'SHA-256' };
    return bits
      ? hex(await crypto.subtle.deriveBits(p, b, 256))
      : crypto.subtle.deriveKey(p, b, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function seal(o) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const p = await pipe(te.encode(JSON.stringify(o)), w.CompressionStream);
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, KEY, p));
    const u = new Uint8Array(12 + c.length);
    u.set(iv);
    u.set(c, 12);
    return toB(u);
  }

  async function unseal(s) {
    const u = fromB(s);
    const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, KEY, u.slice(12));
    return JSON.parse(td.decode(await pipe(new Uint8Array(p), w.DecompressionStream)));
  }

  function idx() {
    byA = new Map();
    byU = new Map();
    const pushIdx = (m, k, i) => {
      const x = m.get(k);
      if (x) x.push(i);
      else m.set(k, [i]);
    };
    R.forEach((r, i) => {
      if (r.a) pushIdx(byA, r.a, i);
      if (r.u) pushIdx(byU, r.u, i);
    });
    R.forEach((r) => {
      r.st = !r.a
        ? 'Aadhar missing'
        : !r.u
          ? 'UAN missing'
          : (byA.get(r.a).length > 1 || byU.get(r.u).length > 1)
            ? 'Conflict'
            : 'OK';
    });
  }

  async function loadEncryptedVault() {
    if (!KEY) {
      R = [];
      HIST = [];
      HASHES = [];
      AT = 0;
      idx();
      return;
    }

    const full = await dbGet('vault_full');
    if (full && full.d) {
      const dec = await unseal(full.d);
      R = Array.isArray(dec.records) ? dec.records : [];
      HIST = Array.isArray(dec.hist) ? dec.hist : [];
      HASHES = Array.isArray(dec.hashes) ? dec.hashes : [];
      AT = dec.at || 0;
      idx();
      return;
    }

    // One-time migration from earlier unencrypted public_dir + vault_meta if present
    const legacyPub = await dbGet('public_dir');
    const legacyMeta = await dbGet('vault_meta');
    if (legacyPub || legacyMeta) {
      R = Array.isArray(legacyPub?.records) ? legacyPub.records : [];
      AT = legacyPub?.at || 0;
      HASHES = Array.isArray(legacyPub?.hashes) ? legacyPub.hashes : [];
      HIST = [];
      if (legacyMeta?.d) {
        try {
          const decMeta = await unseal(legacyMeta.d);
          HIST = Array.isArray(decMeta.hist) ? decMeta.hist : [];
          if (!HASHES.length && Array.isArray(decMeta.hashes)) HASHES = decMeta.hashes;
          if (!AT && decMeta.at) AT = decMeta.at;
        } catch (e) {}
      }
      await dbSet('vault_full', { d: await seal({ records: R, hist: HIST, hashes: HASHES, at: AT }) });
      await dbDel('public_dir');
      await dbDel('vault_meta');
      idx();
      return;
    }

    R = [];
    HIST = [];
    HASHES = [];
    AT = 0;
    idx();
  }

  function renderStats() {
    const stEl = $('#uan-st');
    if (!stEl) return;
    const c = R.filter((r) => r.st === 'Conflict').length;
    const m = R.filter((r) => r.st.endsWith('missing')).length;
    stEl.innerHTML = [
      ['Records', R.length],
      ['Unique Aadhar', byA.size],
      ['Unique UAN', byU.size],
      ['Conflicts', c],
      ['Missing Aadhar/UAN', m]
    ].map(([k, v]) => `<div class="uan-stat"><b>${Number(v).toLocaleString('en-IN')}</b><span>${k}</span></div>`).join('')
      + `<div class="uan-stat"><b>${AT ? new Date(AT).toLocaleDateString('en-IN') : '&ndash;'}</b><span>Last updated</span></div>`;
  }

  function renderHistory() {
    const hEl = $('#uan-hist');
    if (!hEl) return;
    hEl.innerHTML = HIST.length
      ? `<table><thead><tr><th>Date</th><th>Files</th><th>Rows read</th><th>New pairs</th><th>Repeats</th><th>Invalid</th></tr></thead><tbody>${[...HIST].reverse().map((h) => `<tr><td>${new Date(h.t).toLocaleString('en-IN')}</td><td style="white-space:normal">${esc((h.f || []).join(', '))}</td><td>${h.r}</td><td>${h.add}</td><td>${h.upd}</td><td>${h.bad}</td></tr>`).join('')}</tbody></table>`
      : '<p class="sub">No uploads saved yet.</p>';
  }

  function render() {
    if (!KEY) return;
    renderStats();
    search();
    renderHistory();
  }

  function renderRowsTable(res, mask) {
    const mk = (v) => (v ? esc(mask ? 'XXXXXXXX' + v.slice(-4) : v) : '<span class="mu">&ndash;</span>');
    return `<p class="sub" style="margin-bottom:8px">${res.length} match${res.length > 1 ? 'es' : ''}${res.length > 100 ? ' (showing first 100)' : ''}</p>
      <table><thead><tr><th>Aadhar No</th><th>UAN</th><th>Name</th><th>Father</th><th>DOB</th><th>Seen</th><th>Status</th></tr></thead><tbody>${
        res.slice(0, 100).map((r) => `<tr><td class="uan-num">${mk(r.a)}</td><td class="uan-num">${mk(r.u)}</td><td>${esc(r.n)}</td><td>${esc(r.f)}</td><td>${esc(r.d)}</td><td>${r.c || 1}&times;</td><td><span class="uan-chip ${r.st === 'OK' ? 'ok' : 'bad'}">${esc(r.st || 'OK')}</span></td></tr>`).join('')
      }</tbody></table>`;
  }

  let sugIdx = -1;

  function hideSug() {
    const sug = $('#uan-sug');
    if (sug) {
      sug.hidden = true;
      sug.innerHTML = '';
    }
    sugIdx = -1;
  }

  function pickSug(val) {
    const qEl = $('#uan-q');
    if (!qEl || !val) return;
    qEl.value = val;
    search(true);
    hideSug();
  }

  function renderSuggestions(res, isDigit, z, t, mask) {
    const sug = $('#uan-sug');
    if (!sug) return;
    // Hide suggestion list once an exact 12-digit key is entered and matched
    if (!res.length || (isDigit && z.length === 12)) {
      hideSug();
      return;
    }
    const mk = (v) => (v ? esc(mask ? 'XXXXXXXX' + v.slice(-4) : v) : '&ndash;');
    const items = res.slice(0, 8);
    sugIdx = -1;
    sug.innerHTML = `<div class="uan-sug-hd">Suggestions (${res.length > 8 ? 'top 8 of ' + res.length : res.length}) &mdash; click or press &darr; &amp; Enter</div>`
      + items.map((r, i) => {
        let pickVal = r.a || r.u || '';
        let tag = 'Name';
        if (isDigit) {
          const uHit = r.u && (r.u.startsWith(z) || (!r.a?.startsWith(z) && r.u.includes(z)));
          pickVal = uHit ? r.u : (r.a || r.u);
          tag = uHit ? 'UAN' : 'Aadhar';
        }
        return `<button type="button" class="uan-sug-item" data-uan-sug="${esc(pickVal)}" data-idx="${i}">
          <span class="uan-sug-main">
            <span class="uan-sug-nums">Aadhar: ${mk(r.a)} &nbsp;|&nbsp; UAN: ${mk(r.u)}</span>
            <span class="uan-sug-sub">${esc(r.n || '(No name)')}${r.f ? ' &middot; S/o ' + esc(r.f) : ''}</span>
          </span>
          <span class="uan-chip ${r.st === 'OK' ? 'ok' : 'bad'}">${tag} &middot; ${esc(r.st || 'OK')}</span>
        </button>`;
      }).join('');
    sug.hidden = false;
  }

  function search(suppressSug) {
    if (!KEY) return;
    const qEl = $('#uan-q');
    const o = $('#uan-res');
    if (!qEl || !o) return;
    const q = cln(qEl.value);
    if (!R.length) {
      hideSug();
      o.innerHTML = '<p class="sub">The saved directory is empty. Use the Import tab to upload your first file.</p>';
      return;
    }
    if (!q) {
      hideSug();
      o.innerHTML = '<p class="sub">Type any digits of Aadhar or UAN, or part of a name for live suggestions.</p>';
      return;
    }
    let res = [];
    const z = D(q);
    const isDigit = /^[\d\s-]+$/.test(q) && z.length > 0;
    const t = q.toLowerCase();
    if (isDigit) {
      if (z.length === 12) {
        const seenIdx = new Set([...(byA.get(z) || []), ...(byU.get(z) || [])]);
        res = [...seenIdx].map((i) => R[i]);
      } else {
        const pref = [];
        const mid = [];
        for (let i = 0; i < R.length; i++) {
          const r = R[i];
          if ((r.a && r.a.startsWith(z)) || (r.u && r.u.startsWith(z))) pref.push(r);
          else if ((r.a && r.a.includes(z)) || (r.u && r.u.includes(z))) mid.push(r);
        }
        res = pref.concat(mid);
      }
    } else if (q.length >= 2) {
      const pref = [];
      const mid = [];
      for (let i = 0; i < R.length; i++) {
        const r = R[i];
        const nl = (r.n || '').toLowerCase();
        if (nl.startsWith(t)) pref.push(r);
        else if ((nl + ' ' + (r.f || '').toLowerCase()).includes(t)) mid.push(r);
      }
      res = pref.concat(mid);
    } else {
      hideSug();
      o.innerHTML = '<p class="sub">Type at least 1 digit or 2 letters for suggestions.</p>';
      return;
    }
    const mask = !!$('#uan-mask')?.checked;
    if (!suppressSug) renderSuggestions(res, isDigit, z, t, mask);
    if (!res.length) {
      hideSug();
      o.innerHTML = '<p class="ms e">No match found in saved records.</p>';
      return;
    }
    o.innerHTML = renderRowsTable(res, mask);
  }

  const RX = {
    a: /a{1,2}dh?a{1,2}r|uid/i,
    u: /\buan\b|universal/i,
    f: /father|husband|guardian|relation|parent/i,
    n: /name/i,
    d: /dob|d\.o\.b|birth/i
  };
  const NM = () => ({ a: -1, u: -1, n: -1, f: -1, d: -1 });

  function hmap(cells) {
    const m = NM();
    cells.forEach((x, j) => {
      const v = cln(x);
      if (!v) return;
      for (const k of ['a', 'u', 'f', 'n', 'd']) {
        if (m[k] < 0 && RX[k].test(v)) {
          m[k] = j;
          break;
        }
      }
    });
    return m;
  }

  function detect(rows) {
    for (let i = 0; i < Math.min(25, rows.length); i++) {
      const m = hmap(rows[i] || []);
      if (m.a >= 0 || m.u >= 0) return { hdr: i + 1, map: m };
    }
    return { hdr: 0, map: NM() };
  }

  const normD = (s) => {
    const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
    return m ? `${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}-${m[3]}` : s;
  };

  function ser(n) {
    try {
      const o = n >= 10000 && n <= 50000 && w.XLSX?.SSF?.parse_date_code(n);
      return o ? `${String(o.d).padStart(2, '0')}-${String(o.m).padStart(2, '0')}-${o.y}` : '';
    } catch (e) {
      return '';
    }
  }

  function extract(s) {
    const o = { recs: [], bad: [], skip: 0 };
    const m = s.map;
    const pat = m.a < 0 && m.u < 0;
    for (let i = s.hdr; i < s.rows.length; i++) {
      const raw = s.rows[i] || [];
      const c = raw.map(cln);
      if (!c.some(Boolean)) continue;
      let ra = '', ru = '', n = '', f = '', d = '';
      if (!pat) {
        ra = c[m.a] || '';
        ru = c[m.u] || '';
        n = c[m.n] || '';
        f = c[m.f] || '';
        d = typeof raw[m.d] === 'number' ? (ser(raw[m.d]) || String(raw[m.d])) : (c[m.d] || '');
      } else {
        c.forEach((x) => {
          const z = D(x);
          if (/^[\d\s-]+$/.test(x) && z.length === 12) {
            if (z[0] === '1') ru = ru || z;
            else ra = ra || z;
          } else if (/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(x)) {
            d = d || x;
          } else if (/^[A-Za-z][A-Za-z .'-]{2,}$/.test(x)) {
            if (n) f = f || x;
            else n = x;
          }
        });
      }
      const a = D(ra);
      const u = D(ru);
      if (!a && !u) {
        o.skip++;
        continue;
      }
      const why = [];
      if (a && a.length !== 12) why.push('Aadhar is not 12 digits');
      if (u && u.length !== 12) why.push('UAN is not 12 digits');
      if (why.length) {
        o.bad.push({ row: i + 1, why: why.join(', '), v: ra + ' / ' + ru });
        continue;
      }
      o.recs.push({ a, u, n, f, d: normD(d) });
    }
    return o;
  }

  async function pdfRows(buf) {
    if (!w.pdfjsLib) throw new Error('PDF library is not loaded.');
    if (w.pdfjsLib.GlobalWorkerOptions) {
      w.pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/lib/pdf.worker.min.js';
    }
    const pdf = await w.pdfjsLib.getDocument({ data: buf }).promise;
    const rows = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const t = await (await pdf.getPage(p)).getTextContent();
      const L = {};
      t.items.forEach((it) => {
        if (!it.str.trim()) return;
        const y = Math.round(it.transform[5] / 3);
        (L[y] = L[y] || []).push({ x: it.transform[4], s: it.str.trim() });
      });
      Object.keys(L).sort((a, b) => b - a).forEach((y) => {
        rows.push(L[y].sort((a, b) => a.x - b.x).map((i) => i.s).join('  ').split(/\s{2,}/));
      });
    }
    return rows;
  }

  async function pick(files) {
    if (!KEY || !files || !files.length) return;
    S = [];
    const box = $('#uan-imp');
    if (box) box.innerHTML = '<p class="sub">Reading files...</p>';
    const seen = new Set(HASHES);
    for (const f of files) {
      const base = { file: f.name, dupe: false, hdr: 0, map: NM(), rows: [], sheet: '\u2013' };
      const ext = f.name.split('.').pop().toLowerCase();
      try {
        const buf = await f.arrayBuffer();
        base.hash = hex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 16);
        base.dupe = seen.has(base.hash);
        if (ext === 'pdf') {
          const rows = await pdfRows(buf);
          S.push({
            ...base,
            sheet: 'PDF',
            rows,
            pdf: 1,
            err: rows.length ? '' : 'No selectable text found (scanned PDF). OCR is not available on this page.'
          });
        } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
          if (!w.XLSX) throw new Error('Spreadsheet library is not loaded.');
          const wb = w.XLSX.read(buf, { type: 'array' });
          wb.SheetNames.forEach((nm) => {
            const rows = w.XLSX.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: true, defval: '' });
            if (rows.length) S.push({ ...base, sheet: nm, rows, ...detect(rows) });
          });
        } else {
          S.push({ ...base, err: 'Unsupported file type' });
        }
      } catch (e) {
        S.push({ ...base, err: 'Could not read this file: ' + (e.message || e) });
      }
    }
    S.forEach((s) => { s.out = extract(s); });
    drawImp();
  }

  function setMap(i, k, v) {
    if (!S[i]) return;
    S[i].map[k] = +v;
    S[i].out = extract(S[i]);
    drawImp();
  }

  function setHdr(i, v) {
    const s = S[i];
    if (!s) return;
    s.hdr = Math.max(0, +v || 0);
    s.map = s.hdr ? hmap(s.rows[s.hdr - 1] || []) : NM();
    s.out = extract(s);
    drawImp();
  }

  function sel(i, k, s) {
    const cols = Math.max(0, ...s.rows.slice(0, 60).map((r) => r.length));
    const hd = s.hdr > 0 ? s.rows[s.hdr - 1] || [] : [];
    return `<select data-uan-map="${i}" data-uan-key="${k}">
      <option value="-1">auto</option>
      ${Array.from({ length: cols }, (_, j) => `<option value="${j}"${s.map[k] === j ? ' selected' : ''}>${esc(cln(hd[j]) || ('Col ' + (j + 1)))}</option>`).join('')}
    </select>`;
  }

  function filterLocalPreview(recs) {
    const q = cln($('#uan-loc-q')?.value || '');
    const out = $('#uan-loc-res');
    if (!out) return;
    if (!q) {
      out.innerHTML = recs.length
        ? `<div class="tw"><table><thead><tr><th>Aadhar</th><th>UAN</th><th>Name</th><th>Father</th><th>DOB</th></tr></thead><tbody>${recs.slice(0, 12).map((r) => `<tr><td class="uan-num">${esc(r.a) || '&ndash;'}</td><td class="uan-num">${esc(r.u) || '&ndash;'}</td><td>${esc(r.n)}</td><td>${esc(r.f)}</td><td>${esc(r.d)}</td></tr>`).join('')}</tbody></table></div>`
        : '';
      return;
    }
    const z = D(q);
    let hit = [];
    if (/^[\d\s-]+$/.test(q) && z.length >= 4) {
      hit = recs.filter((r) => (r.a && r.a.includes(z)) || (r.u && r.u.includes(z)));
    } else if (q.length >= 2) {
      const t = q.toLowerCase();
      hit = recs.filter((r) => (r.n + ' ' + r.f).toLowerCase().includes(t));
    } else {
      out.innerHTML = '<p class="sub">Type at least 4 digits or 2 letters to search local uploaded rows.</p>';
      return;
    }
    out.innerHTML = hit.length
      ? renderRowsTable(hit.map((r) => ({ ...r, c: 1, st: 'Local Preview' })), false)
      : '<p class="ms e">No match found in this local upload.</p>';
  }

  function drawImp() {
    const box = $('#uan-imp');
    if (!box || !S.length) return;
    HR.expandUploadTile?.('uan-fi');
    const all = !!$('#uan-re')?.checked;
    const use = S.filter((s) => !s.err && (!s.dupe || all));
    const recs = use.flatMap((s) => s.out.recs);
    const bad = use.flatMap((s) => s.out.bad.map((b) => ({ ...b, w: s.file + ' \u00B7 ' + s.sheet })));
    const skip = use.reduce((n, s) => n + s.out.skip, 0);
    const keys = new Set(recs.map((r) => r.a + '|' + r.u));
    const have = new Set(R.map((r) => r.a + '|' + r.u));
    let nw = 0;
    keys.forEach((k) => { if (!have.has(k)) nw++; });

    box.innerHTML = S.map((s, i) => `
      <div class="pn" style="margin-bottom:10px">
        <div class="row" style="justify-content:space-between">
          <div>
            <strong>${esc(s.file)}</strong> &middot; ${esc(s.sheet)}
            <span class="mu">(${s.rows.length} rows)</span>
            ${s.dupe ? `<span class="uan-chip bad">already imported${all ? ' (will repeat)' : ' &ndash; skipped'}</span>` : ''}
          </div>
        </div>
        ${s.err
          ? `<p class="ms e" style="margin-top:6px">${esc(s.err)}</p>`
          : `<p class="sub" style="margin-top:4px">Valid ${s.out.recs.length} &middot; Invalid ${s.out.bad.length} &middot; Blank/other rows skipped ${s.out.skip}</p>`}
        ${s.pdf || s.err ? '' : `
          <div class="uan-map">
            <label>Header row<input type="number" min="0" value="${s.hdr}" data-uan-hdr="${i}"></label>
            ${[['a', 'Aadhar'], ['u', 'UAN'], ['n', 'Name'], ['f', 'Father'], ['d', 'DOB']].map(([k, l]) => `<label>${l}${sel(i, k, s)}</label>`).join('')}
          </div>`}
      </div>`).join('')
      + `<div class="pn">
          <div class="tb" style="justify-content:space-between">
            <strong>Import Preview &amp; Local Search</strong>
            <span class="sub">${recs.length} valid rows &rarr; <b>${nw}</b> new Aadhar+UAN pairs, ${Math.max(0, keys.size - nw)} already in saved directory &middot; ${bad.length} invalid &middot; ${skip} skipped</span>
          </div>
          ${bad.length ? `<div class="tw" style="margin-bottom:10px"><table><thead><tr><th>Where</th><th>Row</th><th>Value</th><th>Problem</th></tr></thead><tbody>${bad.slice(0, 12).map((b) => `<tr><td>${esc(b.w)}</td><td>${b.row}</td><td>${esc(b.v)}</td><td style="color:var(--er)">${esc(b.why)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${recs.length ? `<input id="uan-loc-q" type="search" placeholder="Search within these uploaded rows (Aadhar, UAN, or Name)..." style="width:100%;margin-bottom:10px">` : ''}
          <div id="uan-loc-res"></div>
          <div class="row" style="margin-top:12px">
            <button class="bt" id="uan-cf" type="button" ${recs.length ? '' : 'disabled'}>Confirm &amp; Save to UAN Directory</button>
            <span id="uan-cs" class="sub"></span>
          </div>
        </div>`;

    filterLocalPreview(recs);
    const lq = $('#uan-loc-q');
    if (lq) lq.oninput = () => filterLocalPreview(recs);
    const cf = $('#uan-cf');
    if (cf) cf.onclick = commit;
  }

  async function unlock() {
    const pwEl = $('#uan-pw');
    const e = $('#uan-gerr');
    const go = $('#uan-go');
    if (!pwEl || !e || !go) return;
    const pw = pwEl.value;
    e.textContent = '';
    go.disabled = true;
    let ok = false;
    try {
      if (await kdf(pw, 'uan-dir-chk-v1', 1) === CHK) {
        KEY = await kdf(pw, 'uan-dir-enc-v1', 0);
        ok = true;
      } else {
        await new Promise((r) => setTimeout(r, 800));
      }
    } catch (x) {
      e.textContent = 'Browser crypto is unavailable.';
    }
    go.disabled = false;
    if (!ok) {
      if (!e.textContent) e.textContent = 'Incorrect password.';
      return;
    }
    pwEl.value = '';
    bump();
    try {
      msg('Loading encrypted UAN directory...');
      await loadEncryptedVault();
      msg('');
      render();
      view();
    } catch (x) {
      KEY = null;
      msg('Could not load directory vault: ' + (x.message || x), 1);
      view();
    }
  }

  function lock() {
    KEY = null;
    R = [];
    HIST = [];
    HASHES = [];
    AT = 0;
    S = [];
    byA = new Map();
    byU = new Map();
    clearTimeout(idle);
    hideSug();
    if ($('#uan-q')) $('#uan-q').value = '';
    if ($('#uan-res')) $('#uan-res').innerHTML = '';
    if ($('#uan-imp')) $('#uan-imp').innerHTML = '';
    if ($('#uan-hist')) $('#uan-hist').innerHTML = '';
    if ($('#uan-st')) $('#uan-st').innerHTML = '';
    if ($('#uan-gerr')) $('#uan-gerr').textContent = '';
    msg('');
    cur = 's';
    ['s', 'i', 'h'].forEach((k) => $('#uan-b' + k)?.classList.toggle('on', k === 's'));
    view();
  }

  function bump() {
    clearTimeout(idle);
    idle = setTimeout(() => { if (KEY) lock(); }, 15 * 60 * 1000);
  }

  async function commit() {
    if (!KEY) {
      view();
      $('#uan-pw')?.focus();
      return;
    }
    const b = $('#uan-cf');
    const st = (t) => { const el = $('#uan-cs'); if (el) el.textContent = t; };
    if (b) b.disabled = true;
    try {
      st('Checking latest saved directory...');
      await loadEncryptedVault();
      const use = S.filter((s) => !s.err && (!s.dupe || $('#uan-re')?.checked));
      const inc = use.flatMap((s) => s.out.recs.map((r) => ({ ...r, s: s.file })));
      if (!inc.length) throw new Error('There are no valid records to save.');

      const m = new Map(R.map((r) => [r.a + '|' + r.u, { ...r }]));
      let add = 0;
      let upd = 0;
      inc.forEach((x) => {
        const k = x.a + '|' + x.u;
        const e = m.get(k);
        if (e) {
          e.c = (e.c || 1) + 1;
          ['n', 'f', 'd'].forEach((t) => { if (!e[t] && x[t]) e[t] = x[t]; });
          upd++;
        } else {
          m.set(k, { a: x.a, u: x.u, n: x.n, f: x.f, d: x.d, c: 1, s: x.s });
          add++;
        }
      });

      const out = [...m.values()].map(({ a, u, n, f, d, c, s }) => ({ a, u, n, f, d, c, s }));
      const newHashes = [...new Set([...HASHES, ...use.map((s) => s.hash).filter(Boolean)])];
      const now = Date.now();
      const hist = [
        ...HIST,
        {
          t: now,
          f: [...new Set(use.map((s) => s.file))],
          h: [...new Set(use.map((s) => s.hash))],
          r: inc.length,
          add,
          upd,
          bad: use.reduce((n, s) => n + s.out.bad.length, 0)
        }
      ].slice(-300);

      st('Encrypting and saving directory...');
      await dbSet('vault_full', { d: await seal({ records: out, hist, hashes: newHashes, at: now }) });

      await loadEncryptedVault();
      render();
      S = [];
      const impEl = $('#uan-imp');
      if (impEl) {
        impEl.innerHTML = `<div class="pn"><p class="ms ok"><b>Saved.</b> ${add} new pairs added and ${upd} repeat occurrences recorded. The directory now has ${R.length.toLocaleString('en-IN')} records.</p></div>`;
      }
      HR.addAudit?.('UAN_IMPORT', 'UAN Directory', '', `${add} new, ${upd} repeat`, use.map((u) => u.file).join(', '));
    } catch (e) {
      st('Could not save: ' + (e.message || e));
      if (b) b.disabled = false;
    }
  }

  function exportX() {
    if (!KEY) {
      view();
      $('#uan-pw')?.focus();
      return;
    }
    if (!w.XLSX) {
      msg('Spreadsheet export library is not loaded.', 1);
      return;
    }
    const wb = w.XLSX.utils.book_new();
    const H = ['Sr No', 'Aadhar No', 'UAN', 'Employee Name', 'Father\u2019s Name', 'Date of Birth', 'Times Seen', 'First Source File', 'Status'];
    const row = (r, i) => [i + 1, r.a, r.u, r.n, r.f, r.d, r.c || 1, r.s || '', r.st || ''];
    const add = (nm, aoa, widths) => {
      const ws = w.XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = widths.map((x) => ({ wch: x }));
      const range = w.XLSX.utils.decode_range(ws['!ref'] || 'A1');
      if (aoa[0] && aoa[0][1] === 'Aadhar No') {
        for (let r = 1; r <= range.e.r; r++) {
          [1, 2].forEach((c) => {
            const addr = w.XLSX.utils.encode_cell({ r, c });
            if (ws[addr]) ws[addr].t = 's';
          });
        }
      }
      w.XLSX.utils.book_append_sheet(wb, ws, nm);
    };
    const W = [7, 16, 16, 28, 28, 14, 10, 34, 18];
    add('UAN Directory', [H, ...R.map(row)], W);
    add('Conflicts', [H, ...R.filter((r) => r.st === 'Conflict').map(row)], W);
    add('Missing Aadhar or UAN', [H, ...R.filter((r) => (r.st || '').endsWith('missing')).map(row)], W);
    add('Summary', [
      ['Metric', 'Value'],
      ['Total records', R.length],
      ['Unique Aadhar', byA.size],
      ['Unique UAN', byU.size],
      ['Conflict records', R.filter((r) => r.st === 'Conflict').length],
      ['Missing Aadhar or UAN', R.filter((r) => (r.st || '').endsWith('missing')).length],
      ['Last updated', AT ? new Date(AT).toLocaleString('en-IN') : '']
    ], [26, 24]);
    add('Upload History', [
      ['Date', 'Files', 'Rows read', 'New pairs', 'Repeat occurrences', 'Invalid rows'],
      ...HIST.map((h) => [new Date(h.t).toLocaleString('en-IN'), (h.f || []).join(', '), h.r, h.add, h.upd, h.bad])
    ], [22, 60, 10, 10, 18, 12]);

    try {
      const fname = 'UAN_Directory_' + new Date().toISOString().slice(0, 10) + '.xlsx';
      const ab = w.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([ab], { type: HR.XT || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      if (HR.dl) {
        HR.dl(blob, fname);
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      }
      HR.addAudit?.('UAN_EXPORT', fname, '', `${R.length} records`, 'Full 5-sheet export');
    } catch (e) {
      msg('Download failed: ' + (e.message || e), 1);
    }
  }

  function tab(n) {
    if (!KEY) return;
    cur = n;
    ['s', 'i', 'h'].forEach((k) => $('#uan-b' + k)?.classList.toggle('on', k === n));
    view();
  }

  function view() {
    const lk = !KEY;
    if ($('#uan-lp')) $('#uan-lp').hidden = !lk;
    if ($('#uan-body')) $('#uan-body').hidden = lk;
    if ($('#uan-lk')) $('#uan-lk').hidden = lk;
    if (!lk) {
      if ($('#uan-ts')) $('#uan-ts').hidden = cur !== 's';
      if ($('#uan-ti')) $('#uan-ti').hidden = cur !== 'i';
      if ($('#uan-th')) $('#uan-th').hidden = cur !== 'h';
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;

    $('#uan-go') && ($('#uan-go').onclick = unlock);
    $('#uan-pw') && ($('#uan-pw').onkeydown = (e) => { if (e.key === 'Enter') unlock(); });
    $('#uan-lk') && ($('#uan-lk').onclick = lock);
    $('#uan-ex') && ($('#uan-ex').onclick = exportX);

    $('#uan-bs') && ($('#uan-bs').onclick = () => tab('s'));
    $('#uan-bi') && ($('#uan-bi').onclick = () => tab('i'));
    $('#uan-bh') && ($('#uan-bh').onclick = () => tab('h'));

    $('#uan-q') && ($('#uan-q').oninput = () => search(false));
    $('#uan-q') && ($('#uan-q').onkeydown = (e) => {
      const sug = $('#uan-sug');
      if (!sug || sug.hidden) return;
      const items = [...sug.querySelectorAll('.uan-sug-item')];
      if (!items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        sugIdx = (sugIdx + 1) % items.length;
        items.forEach((el, idx2) => el.classList.toggle('active', idx2 === sugIdx));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        sugIdx = (sugIdx - 1 + items.length) % items.length;
        items.forEach((el, idx2) => el.classList.toggle('active', idx2 === sugIdx));
      } else if (e.key === 'Enter' && sugIdx >= 0 && items[sugIdx]) {
        e.preventDefault();
        pickSug(items[sugIdx].dataset.uanSug);
      } else if (e.key === 'Escape') {
        hideSug();
      }
    });
    $('#uan-sug') && ($('#uan-sug').onclick = (e) => {
      const btn = e.target.closest('[data-uan-sug]');
      if (btn) pickSug(btn.dataset.uanSug);
    });
    $('#uan-mask') && ($('#uan-mask').onchange = () => search(false));
    $('#uan-re') && ($('#uan-re').onchange = drawImp);
    $('#uan-fi') && ($('#uan-fi').onchange = (e) => { pick([...e.target.files]); e.target.value = ''; });

    const dz = $('#uan-dz');
    if (dz) {
      dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('on'); };
      dz.ondragleave = () => dz.classList.remove('on');
      dz.ondrop = (e) => {
        e.preventDefault();
        dz.classList.remove('on');
        pick([...e.dataTransfer.files]);
      };
    }

    const imp = $('#uan-imp');
    if (imp) {
      imp.addEventListener('change', (e) => {
        const t = e.target;
        if (t.dataset.uanMap !== undefined) setMap(+t.dataset.uanMap, t.dataset.uanKey, t.value);
        else if (t.dataset.uanHdr !== undefined) setHdr(+t.dataset.uanHdr, t.value);
      });
    }

    ['click', 'keydown'].forEach((ev) => w.addEventListener(ev, () => { if (KEY) bump(); }));
    view();
  }

  function refresh() {
    if (!initialized) init();
    view();
    if (!KEY) setTimeout(() => $('#uan-pw')?.focus(), 50);
  }

  HR.uan = { init, refresh, setMap, setHdr, commit, lock };
})(window);
