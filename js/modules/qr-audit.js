(function (w) {
  'use strict';

  const HR = w.HR || (w.HR = {});
  const $ = (id) => document.getElementById(id);

  const BANKS = {
    SBIN: 'State Bank of India',
    HDFC: 'HDFC Bank',
    UBIN: 'Union Bank of India',
    BARB: 'Bank of Baroda',
    ICIC: 'ICICI Bank',
    UTIB: 'Axis Bank',
    CBIN: 'Central Bank of India',
    BKID: 'Bank of India',
    CNRB: 'Canara Bank',
    PUNB: 'Punjab National Bank',
    IDIB: 'Indian Bank',
    AIRP: 'Airtel Payments Bank',
    KKBK: 'Kotak Mahindra Bank',
    KVBL: 'Karur Vysya Bank',
    UCBA: 'UCO Bank',
    INDB: 'IndusInd Bank',
    YESB: 'Yes Bank',
    IOBA: 'Indian Overseas Bank',
    MAHB: 'Bank of Maharashtra',
    FDRL: 'Federal Bank',
    IPOS: 'India Post Payments Bank',
    PSIB: 'Punjab & Sind Bank',
    IBKL: 'IDBI Bank',
    BDBL: 'Bandhan Bank',
    IDFB: 'IDFC FIRST Bank',
    KARB: 'Karnataka Bank',
    JAKA: 'Jammu & Kashmir Bank',
    SIBL: 'South Indian Bank',
    RATN: 'RBL Bank',
    AUBL: 'AU Small Finance Bank',
    ESFB: 'Equitas Small Finance Bank',
    FINO: 'Fino Payments Bank',
    JIOP: 'Jio Payments Bank',
    NSPB: 'NSDL Payments Bank'
  };

  const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
  const BULK_HASH = '819ab0ddc21469ce13c9ba084ab3c7557ff4f970fc8861e6b8fb197f1da7ea52';

  let initialized = false;
  let single = null;
  let modalData = null;
  let cols = [];
  let rows = [];
  let bulkFilter = 'all';
  let M = [];

  function clean(accRaw, ifRaw) {
    const notes = [];
    const acc = String(accRaw ?? '').replace(/[\s'"\-]/g, '');
    let ifsc = String(ifRaw ?? '').trim();
    const f = ifsc.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (f !== ifsc && ifsc) notes.push('Removed extra characters from IFSC');
    ifsc = f;
    if (ifsc.length === 11 && ifsc[4] === 'O') {
      ifsc = ifsc.slice(0, 4) + '0' + ifsc.slice(5);
      notes.push('Treated letter O in 5th position as 0 (zero)');
    }
    let err = '';
    if (!acc) err = 'Account number is missing';
    else if (!/^\d{9,18}$/.test(acc)) err = 'Account number looks wrong (must be 9-18 digits)';
    else if (!ifsc) err = 'IFSC code is missing';
    else if (!IFSC_RE.test(ifsc)) err = 'IFSC format is invalid (11 chars, 5th must be 0)';
    return { acc, ifsc, notes, err };
  }

  function qrCanvas(text, scale = 8, margin = 4) {
    if (typeof w.qrcode === 'undefined') {
      throw new Error('QR library failed to load.');
    }
    const q = w.qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    const s = (n + margin * 2) * scale;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) {
      for (let k = 0; k < n; k++) {
        if (q.isDark(r, k)) {
          ctx.fillRect((k + margin) * scale, (r + margin) * scale, scale, scale);
        }
      }
    }
    return c;
  }

  const upiUri = (acc, ifsc, pn = 'Account Verify') => {
    const safePn = encodeURIComponent((pn || 'Account Verify').trim() || 'Account Verify');
    return `upi://pay?pa=${acc}@${ifsc}.ifsc.npci&pn=${safePn}&cu=INR`;
  };

  function saveFile(filename, data) {
    const blob = data instanceof Blob
      ? data
      : new Blob([data], {
          type: filename.endsWith('.png')
            ? 'image/png'
            : (HR.XT || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        });
    if (HR.dl) {
      HR.dl(blob, filename);
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function setStatus(el, text, type = 'info') {
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.className = `qa-status ${type}`;
    el.textContent = text;
  }

  const norm = (v) => (
    v == null
      ? ''
      : typeof v === 'number' && Number.isInteger(v)
        ? String(v)
        : String(v).trim()
  );

  function bindDropzone(zone, input, onFile) {
    if (!zone || !input) return;
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('on');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('on'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('on');
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    });
    input.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) onFile(file);
      e.target.value = '';
    });
  }

  async function sha256Hex(str) {
    if (w.crypto?.subtle) {
      const buf = await w.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback synchronous SHA-256 for non-HTTPS contexts
    const rr = (v, a) => (v >>> a) | (v << (32 - a));
    let ascii = unescape(encodeURIComponent(str));
    const mw = Math.pow(2, 32);
    const words = [];
    const h = [];
    const k = [];
    let pc = 0;
    const abl = ascii.length * 8;
    const cmp = {};
    for (let c = 2; pc < 64; c++) {
      if (!cmp[c]) {
        for (let i = 0; i < 313; i += c) cmp[i] = c;
        h[pc] = (Math.pow(c, 0.5) * mw) | 0;
        k[pc++] = (Math.pow(c, 1 / 3) * mw) | 0;
      }
    }
    ascii += '\x80';
    while ((ascii.length % 64) - 56) ascii += '\x00';
    for (let i = 0; i < ascii.length; i++) words[i >> 2] |= ascii.charCodeAt(i) << (((3 - i) % 4) * 8);
    words[words.length] = (abl / mw) | 0;
    words[words.length] = abl;
    for (let j = 0; j < words.length;) {
      const wA = words.slice(j, (j += 16));
      const oh = h.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = wA[i - 15];
        const w2 = wA[i - 2];
        const a = h[0];
        const e = h[4];
        const t1 = h[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & h[5]) ^ (~e & h[6])) + k[i]
          + (wA[i] = i < 16 ? wA[i] : (wA[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + wA[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
        h.unshift((t1 + t2) | 0);
        h[4] = (h[4] + t1) | 0;
        h.pop();
      }
      for (let i = 0; i < 8; i++) h[i] = (h[i] + oh[i]) | 0;
    }
    let res = '';
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const x = (h[i] >> (j * 8)) & 255;
        res += (x < 16 ? '0' : '') + x.toString(16);
      }
    }
    return res;
  }

  function switchTab(n) {
    [1, 2, 3].forEach((k) => {
      if ($('qa-p' + k)) $('qa-p' + k).hidden = k !== n;
      const btn = $('qa-t' + k);
      if (btn) {
        btn.classList.toggle('on', k === n);
        btn.setAttribute('aria-selected', k === n ? 'true' : 'false');
      }
    });
  }

  /* ---------- Tab 1: Single Account ---------- */
  function loadHistory() {
    try {
      return JSON.parse(localStorage.getItem('aq_history') || '[]');
    } catch (e) {
      return [];
    }
  }

  function renderHistory() {
    const list = loadHistory();
    const wrap = $('qa-hist-wrap');
    const container = $('qa-hist-list');
    if (!wrap || !container) return;
    container.textContent = '';
    if (!list.length) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    list.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'qa-hist-chip';
      btn.textContent = item.ep ? `${item.ep} \u00B7 ${item.acc.slice(-4)} \u00B7 ${item.ifsc}` : `${item.acc.slice(-4)} \u00B7 ${item.ifsc}`;
      btn.title = `${item.name ? item.name + ' - ' : ''}${item.acc} / ${item.ifsc}`;
      btn.onclick = () => {
        if ($('qa-ep')) $('qa-ep').value = item.ep || '';
        $('qa-acc').value = item.acc;
        $('qa-ifsc').value = item.ifsc;
        if (item.ep) lookupEp(item.ep, false);
        else {
          clearEpInfo();
          updateSingle();
        }
      };
      container.appendChild(btn);
    });
  }

  function pushHistory(acc, ifsc, ep = '', name = '') {
    const list = loadHistory().filter((x) => !(x.acc === acc && x.ifsc === ifsc));
    list.unshift({ acc, ifsc, ep, name });
    try { localStorage.setItem('aq_history', JSON.stringify(list.slice(0, 6))); } catch (e) {}
    renderHistory();
  }

  function clearEpInfo() {
    const info = $('qa-ep-info');
    if (info) {
      info.hidden = true;
      info.textContent = '';
      info.className = 'qa-status info';
    }
  }

  function populateEpDatalist() {
    const dl = $('qa-ep-list');
    const badge = $('qa-ep-badge');
    if (!dl) return;
    dl.innerHTML = '';
    const D = HR.D;
    if (!D || !D.rows || !D.rows.length || D.fe < 0) {
      if (badge) badge.textContent = 'No Master Sheet loaded';
      return;
    }
    const frag = document.createDocumentFragment();
    let count = 0;
    const seen = new Set();
    for (let i = 0; i < D.rows.length; i++) {
      const r = D.rows[i];
      const ep = String(r[D.fe] ?? '').trim();
      if (!ep || seen.has(ep.toUpperCase())) continue;
      seen.add(ep.toUpperCase());
      const opt = document.createElement('option');
      opt.value = ep;
      const nm = D.fn >= 0 ? String(r[D.fn] ?? '').trim() : '';
      if (nm) opt.label = `${ep} — ${nm}`;
      frag.appendChild(opt);
      count++;
    }
    dl.appendChild(frag);
    if (badge) badge.textContent = `${count} EP${count === 1 ? '' : 's'} ready`;
  }

  function lookupEp(epRaw, fillFields = true) {
    const ep = String(epRaw ?? '').trim();
    const info = $('qa-ep-info');
    if (!ep) {
      clearEpInfo();
      return null;
    }
    const D = HR.D;
    if (!D || !D.rows || !D.rows.length || D.fe < 0) {
      if (info) {
        info.className = 'qa-status wn';
        info.textContent = 'Load a Master Sheet first to auto-fill by EP Number, or enter Account No & IFSC manually below.';
        info.hidden = false;
      }
      return null;
    }
    const target = ep.toUpperCase();
    const row = D.rows.find((r) => String(r[D.fe] ?? '').trim().toUpperCase() === target);
    if (!row) {
      if (info) {
        info.className = 'qa-status wn';
        info.textContent = `EP "${ep}" not found in loaded Master Sheet.`;
        info.hidden = false;
      }
      return null;
    }
    const acc = D.ba >= 0 ? String(row[D.ba] ?? '').trim() : '';
    const ifsc = D.bf >= 0 ? String(row[D.bf] ?? '').trim().toUpperCase() : '';
    const name = D.fn >= 0 ? String(row[D.fn] ?? '').trim() : '';
    const bankHolder = D.bp >= 0 ? String(row[D.bp] ?? '').trim() : '';
    const supplier = D.sc >= 0 ? String(row[D.sc] ?? '').trim() : '';
    const bankName = D.bn >= 0 ? String(row[D.bn] ?? '').trim() : '';

    if (fillFields) {
      if ($('qa-acc')) $('qa-acc').value = acc;
      if ($('qa-ifsc')) $('qa-ifsc').value = ifsc;
    }
    if (info) {
      const parts = [name || bankHolder || 'Matched Employee', supplier, bankName].filter(Boolean);
      info.className = (acc && ifsc) ? 'qa-status ok' : 'qa-status wn';
      info.textContent = (acc && ifsc)
        ? `Matched: ${parts.join(' \u00B7 ')}`
        : `Matched: ${parts.join(' \u00B7 ')} (Account No or IFSC missing in Master Sheet)`;
      info.hidden = false;
    }
    if (fillFields) updateSingle(bankHolder || name || 'Account Verify', ep);
    return { ep, acc, ifsc, name, bankHolder, supplier, bankName };
  }

  function updateSingle(pnOverride = '', epOverride = '') {
    const accVal = $('qa-acc')?.value || '';
    const ifscVal = $('qa-ifsc')?.value || '';
    const epVal = epOverride || ($('qa-ep')?.value || '').trim();
    const r = clean(accVal, ifscVal);
    const m1 = $('qa-m1');

    if ($('qa-qb')) $('qa-qb').hidden = true;
    if ($('qa-qr-empty')) $('qa-qr-empty').hidden = false;
    if ($('qa-dq')) $('qa-dq').disabled = true;
    if ($('qa-copy-btn')) $('qa-copy-btn').disabled = true;
    if ($('qa-lookup-btn')) $('qa-lookup-btn').hidden = true;
    if ($('qa-branch-box')) $('qa-branch-box').hidden = true;
    single = null;

    if (!accVal && !ifscVal) {
      setStatus(m1, '');
      return;
    }
    if (r.err) {
      setStatus(m1, r.err, 'er');
      return;
    }

    const bankName = BANKS[r.ifsc.slice(0, 4)] || HR.BK?.[r.ifsc.slice(0, 4)] || 'Detected Bank';
    setStatus(
      m1,
      `${bankName} \u00B7 ${r.notes.length ? r.notes.join('; ') : 'QR ready to scan'}`,
      r.notes.length ? 'wn' : 'ok'
    );
    if ($('qa-lookup-btn')) $('qa-lookup-btn').hidden = false;

    const pn = typeof pnOverride === 'string' && pnOverride.trim() ? pnOverride.trim() : 'Account Verify';
    const uri = upiUri(r.acc, r.ifsc, pn);
    const canvas = qrCanvas(uri, 10, 4);
    const cv = $('qa-cv');
    cv.width = canvas.width;
    cv.height = canvas.height;
    cv.getContext('2d').drawImage(canvas, 0, 0);

    $('qa-bank-badge').textContent = epVal ? `${bankName} \u00B7 ${epVal}` : bankName;
    $('qa-qr-empty').hidden = true;
    $('qa-qb').hidden = false;
    $('qa-dq').disabled = false;
    $('qa-copy-btn').disabled = false;
    single = { r, canvas, uri, ep: epVal, pn };
  }

  /* ---------- QR Zoom Modal ---------- */
  function openModal(title, imgSrc, meta, uri, filename) {
    modalData = { imgSrc, filename };
    $('qa-modal-title').textContent = title;
    $('qa-modal-img').src = imgSrc;
    $('qa-modal-meta').textContent = meta;
    $('qa-modal-upi').textContent = uri;
    $('qa-modal').hidden = false;
  }

  function closeModal() {
    if ($('qa-modal')) $('qa-modal').hidden = true;
  }

  /* ---------- Tab 2: Bulk Upload ---------- */
  function fromTable(arr) {
    const hi = arr.findIndex((r) => r.some((c) => /ifsc/i.test(String(c))));
    if (hi < 0) throw new Error('Couldn\u2019t find an IFSC column header');
    const h = arr[hi].map(norm);
    const ii = h.findIndex((x) => /ifsc/i.test(x));
    let ai = -1;
    for (const p of [/a\/c/i, /account\s*(no|num)/i, /^acc(ount)?\.?$/i]) {
      ai = h.findIndex((x) => p.test(x) && !/ifsc|check|contact|actual/i.test(x));
      if (ai >= 0) break;
    }
    if (ai < 0) throw new Error('Couldn\u2019t find an account number column header');
    cols = h.map((x, k) => x || 'Col ' + (k + 1));
    rows = arr
      .slice(hi + 1)
      .filter((r) => r.some((c) => norm(c) !== ''))
      .map((r) => ({
        cells: cols.map((_, k) => norm(r[k])),
        acc: norm(r[ai]),
        ifsc: norm(r[ii])
      }));
  }

  async function fromPdf(file) {
    if (!w.pdfjsLib) throw new Error('PDF library is not loaded.');
    if (w.pdfjsLib.GlobalWorkerOptions) {
      w.pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/lib/pdf.worker.min.js';
    }
    const pdf = await w.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const lines = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      const g = {};
      tc.items.forEach((it) => {
        const y = Math.round(it.transform[5] / 3);
        (g[y] = g[y] || []).push(it);
      });
      Object.keys(g)
        .sort((a, b) => b - a)
        .forEach((y) => lines.push(
          g[y]
            .sort((a, b) => a.transform[4] - b.transform[4])
            .map((i) => i.str)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
        ));
    }
    cols = ['Line (from PDF)'];
    rows = [];
    lines.forEach((l) => {
      const m = l.match(/\b[A-Za-z]{4}[0O][A-Za-z0-9]{6}\b/);
      if (!m) return;
      const rest = l.replace(m[0], '');
      const d = (rest.match(/\b\d{9,18}\b/g) || []).sort((a, b) => b.length - a.length)[0] || '';
      rows.push({ cells: [l], acc: d, ifsc: m[0] });
    });
    if (!rows.length) {
      throw new Error('No text or IFSC found in the PDF (if it\u2019s a scan, upload a screenshot instead)');
    }
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load OCR engine'));
      document.head.appendChild(s);
    });
  }

  async function fromImage(file) {
    setStatus($('qa-m2'), 'Loading local OCR engine (first time only)...', 'info');
    await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    setStatus($('qa-m2'), 'Reading screenshot locally in your browser...', 'info');
    const { data } = await w.Tesseract.recognize(file, 'eng', {
      logger: (m) => {
        if (m.status === 'recognizing text') {
          setStatus($('qa-m2'), `Reading screenshot... ${Math.round(m.progress * 100)}%`, 'info');
        }
      }
    });
    const lines = (data.text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    cols = ['OCR Line'];
    rows = [];
    lines.forEach((l) => {
      const m = l.match(/\b[A-Za-z]{4}[0O][A-Za-z0-9]{6}\b/);
      if (!m) return;
      const rest = l.replace(m[0], '');
      const d = (rest.match(/\b\d{9,18}\b/g) || []).sort((a, b) => b.length - a.length)[0] || '';
      rows.push({ cells: [l], acc: d, ifsc: m[0] });
    });
    if (!rows.length) {
      throw new Error('No valid IFSC + Account rows detected in screenshot. Try a clearer crop or Excel/CSV.');
    }
  }

  function renderBulkTable() {
    const q = ($('qa-bulk-search')?.value || '').trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (bulkFilter === 'ok' && (r.lv === 'e' || r.lv === 'w')) return false;
      if (bulkFilter === 'w' && r.lv !== 'w') return false;
      if (bulkFilter === 'e' && r.lv !== 'e') return false;
      if (q) {
        const hay = [...r.cells, r.bank, r.st].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tb = $('qa-tb');
    tb.textContent = '';
    const thead = tb.createTHead();
    const hr = thead.insertRow();
    [...cols, 'Bank', 'QR Status / Note', 'QR'].forEach((h) => {
      const th = document.createElement('th');
      th.textContent = h;
      hr.appendChild(th);
    });

    const tbody = tb.createTBody();
    filtered.slice(0, 200).forEach((r) => {
      const tr = tbody.insertRow();
      if (r.lv === 'w') tr.className = 'qa-w';
      else if (r.lv === 'e') tr.className = 'qa-e';
      [...r.cells, r.bank, r.st].forEach((v) => {
        tr.insertCell().textContent = v;
      });
      const td = tr.insertCell();
      if (r.url) {
        const im = new Image();
        im.src = r.url;
        im.alt = 'QR';
        im.className = 'qa-thumb';
        im.onclick = () => openModal(
          r.bank || 'Account QR',
          r.url,
          `A/c: ${r.c.acc} \u00B7 IFSC: ${r.c.ifsc}`,
          upiUri(r.c.acc, r.c.ifsc),
          `qr_${r.c.acc}.png`
        );
        td.appendChild(im);
      }
    });

    const note = $('qa-bulk-note');
    if (filtered.length > 200) {
      note.textContent = `Showing first 200 of ${filtered.length} matching rows. The downloaded Excel includes all ${rows.length} rows.`;
      note.hidden = false;
    } else if (!filtered.length) {
      note.textContent = 'No rows match your current search/filter.';
      note.hidden = false;
    } else {
      note.hidden = true;
    }
  }

  function buildBulk() {
    rows.forEach((r) => {
      const c = clean(r.acc, r.ifsc);
      r.c = c;
      r.bank = BANKS[c.ifsc.slice(0, 4)] || HR.BK?.[c.ifsc.slice(0, 4)] || '';
      if (c.err) {
        r.st = 'QR not created: ' + c.err;
        r.lv = 'e';
      } else {
        r.url = qrCanvas(upiUri(c.acc, c.ifsc), 8).toDataURL('image/png');
        r.st = c.notes.length ? 'QR ready. ' + c.notes.join('; ') : 'QR ready';
        r.lv = c.notes.length ? 'w' : '';
      }
    });

    const ready = rows.filter((r) => r.url).length;
    const cleaned = rows.filter((r) => r.lv === 'w').length;
    const errors = rows.filter((r) => r.lv === 'e').length;

    $('qa-bulk-kpis').innerHTML = `
      <div class="k"><b>${rows.length}</b><span>Total Rows</span></div>
      <div class="k"><b>${ready}</b><span>QR Ready</span></div>
      <div class="k warn"><b>${cleaned}</b><span>Auto-Cleaned</span></div>
      <div class="k err"><b>${errors}</b><span>Skipped / Errors</span></div>`;

    $('qa-badge-bulk').textContent = rows.length;
    $('qa-badge-bulk').hidden = false;

    setStatus(
      $('qa-sm'),
      `${rows.length} rows processed: ${ready} QR codes created, ${errors} skipped.`,
      errors ? 'wn' : 'ok'
    );

    renderBulkTable();
    $('qa-rc').hidden = false;
  }

  async function handleBulkFile(file) {
    $('qa-rc').hidden = true;
    $('qa-bulk-pill').textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    $('qa-bulk-pill').hidden = false;
    setStatus($('qa-m2'), 'Reading file...', 'info');
    try {
      const n = file.name.toLowerCase();
      if (/\.(xlsx|xls|csv)$/.test(n)) {
        if (!w.XLSX) throw new Error('Spreadsheet library is not loaded.');
        const wb = w.XLSX.read(await file.arrayBuffer(), { type: 'array' });
        fromTable(w.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }));
      } else if (n.endsWith('.pdf')) {
        await fromPdf(file);
      } else if (file.type.startsWith('image/')) {
        await fromImage(file);
      } else {
        throw new Error('This file type isn\u2019t supported');
      }
      buildBulk();
      setStatus($('qa-m2'), '');
    } catch (err) {
      setStatus($('qa-m2'), err.message || String(err), 'er');
    }
  }

  const colL = (n) => {
    let s = '';
    for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };

  async function embed(buf, imgs, col) {
    if (!imgs.length) return buf;
    w.JSZip.defaults.createFolders = false;
    const z = await w.JSZip.loadAsync(buf);
    const N = imgs.length;
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const RD = 'http://schemas.microsoft.com/office/spreadsheetml/2017/richdata';
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const RT = 'http://schemas.microsoft.com/office/2017/06/relationships/';
    const seq = (f) => Array.from({ length: N }, (_, i) => f(i)).join('');

    imgs.forEach((m, i) => z.file(`xl/media/qr${i + 1}.png`, m.b64, { base64: true }));
    z.file(
      'xl/richData/richValueRel.xml',
      H + `<richValueRels xmlns="http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel" xmlns:r="${R}">`
        + seq((i) => `<rel r:id="rId${i + 1}"/>`) + '</richValueRels>'
    );
    z.file(
      'xl/richData/_rels/richValueRel.xml.rels',
      H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + seq((i) => `<Relationship Id="rId${i + 1}" Type="${R}/image" Target="../media/qr${i + 1}.png"/>`)
        + '</Relationships>'
    );
    z.file(
      'xl/richData/rdrichvalue.xml',
      H + `<rvData xmlns="${RD}" count="${N}">` + seq((i) => `<rv s="0"><v>${i}</v><v>5</v></rv>`) + '</rvData>'
    );
    z.file(
      'xl/richData/rdrichvaluestructure.xml',
      H + `<rvStructures xmlns="${RD}" count="1"><s t="_localImage"><k n="_rvRel:LocalImageIdentifier" t="i"/><k n="CalcOrigin" t="i"/></s></rvStructures>`
    );
    const kf = (n, f) => `<key name="${n}">${f.map((x) => `<flag name="${x}" value="1"/>`).join('')}</key>`;
    const X = 'ExcludeFromCalcComparison';
    z.file(
      'xl/richData/rdRichValueTypes.xml',
      H + '<rvTypesInfo xmlns="http://schemas.openxmlformats.org/office/spreadsheetml/2017/richdata2" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" mc:Ignorable="x" xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><global><keyFlags>'
        + kf('_Self', ['ExcludeFromFile', X])
        + ['_DisplayString', '_Flags', '_Format', '_SubLabel', '_Attribution', '_Icon', '_Display', '_CanonicalPropertyNames', '_ClassificationId']
          .map((n) => kf(n, [X]))
          .join('')
        + '</keyFlags></global></rvTypesInfo>'
    );
    z.file(
      'xl/metadata.xml',
      H + `<metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:xlrd="${RD}"><metadataTypes count="1"><metadataType name="XLRICHVALUE" minSupportedVersion="120000" copy="1" pasteAll="1" pasteValues="1" merge="1" splitFirst="1" rowColShift="1" clearFormats="1" clearComments="1" assign="1" coerce="1"/></metadataTypes><futureMetadata name="XLRICHVALUE" count="${N}">`
        + seq((i) => `<bk><extLst><ext uri="{3e2802c4-a4d2-4d8b-9148-e3be6c30e623}"><xlrd:rvb i="${i}"/></ext></extLst></bk>`)
        + `</futureMetadata><valueMetadata count="${N}">`
        + seq((i) => `<bk><rc t="1" v="${i}"/></bk>`)
        + '</valueMetadata></metadata>'
    );

    let ct = await z.file('[Content_Types].xml').async('string');
    const ov = (p, t) => `<Override PartName="${p}" ContentType="${t}"/>`;
    ct = ct.replace(
      '</Types>',
      (ct.includes('Extension="png"') ? '' : '<Default Extension="png" ContentType="image/png"/>')
        + ov('/xl/metadata.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml')
        + ov('/xl/richData/rdRichValueTypes.xml', 'application/vnd.ms-excel.rdrichvaluetypes+xml')
        + ov('/xl/richData/rdrichvalue.xml', 'application/vnd.ms-excel.rdrichvalue+xml')
        + ov('/xl/richData/rdrichvaluestructure.xml', 'application/vnd.ms-excel.rdrichvaluestructure+xml')
        + ov('/xl/richData/richValueRel.xml', 'application/vnd.ms-excel.richvaluerel+xml')
        + '</Types>'
    );
    z.file('[Content_Types].xml', ct);

    let rl = await z.file('xl/_rels/workbook.xml.rels').async('string');
    rl = rl.replace(
      '</Relationships>',
      [
        ['rIdQM', R + '/sheetMetadata', 'metadata.xml'],
        ['rIdQ1', 'http://schemas.microsoft.com/office/2022/10/relationships/richValueRel', 'richData/richValueRel.xml'],
        ['rIdQ2', RT + 'rdRichValue', 'richData/rdrichvalue.xml'],
        ['rIdQ3', RT + 'rdRichValueStructure', 'richData/rdrichvaluestructure.xml'],
        ['rIdQ4', RT + 'rdRichValueTypes', 'richData/rdRichValueTypes.xml']
      ].map(([i, t, g]) => `<Relationship Id="${i}" Type="${t}" Target="${g}"/>`).join('') + '</Relationships>'
    );
    z.file('xl/_rels/workbook.xml.rels', rl);

    const sp = 'xl/worksheets/sheet1.xml';
    let x = await z.file(sp).async('string');
    let done = 0;
    const mp = new Map(imgs.map((m, i) => [String(m.row), i + 1]));
    x = x.replace(
      new RegExp(`<c r="${col}(\\d+)"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`, 'g'),
      (m, r, a) => {
        const v = mp.get(r);
        if (!v) return m;
        done++;
        const s = (a.match(/\ss="\d+"/) || [''])[0];
        return `<c r="${col}${r}"${s} t="e" vm="${v}"><v>#VALUE!</v></c>`;
      }
    );
    if (done !== N) throw new Error('Couldn\u2019t place the QR pictures in cells');
    z.file(sp, x);
    return z.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  }

  /* ---------- Tab 3: Master Sheet Audit ---------- */
  const ALLOW = [
    ['INDIAN OVERSEAS', 'IOBA'], ['INDIA POST', 'IPOS'], ['STATE BANK', 'SBIN'],
    ['PUNJAB & SIND', 'PSIB'], ['PUNJAB AND SIND', 'PSIB'], ['PUNJAB NATIONAL', 'PUNB'],
    ['BANK OF BARODA', 'BARB'], ['UNION BANK', 'UBIN ANDB CORP'], ['FINO', 'FINO'],
    ['CENTRAL BANK', 'CBIN'], ['INDIAN BANK', 'IDIB ALLA'], ['BANK OF INDIA', 'BKID'],
    ['HDFC', 'HDFC'], ['CANARA', 'CNRB SYNB'], ['AIRTEL', 'AIRP'], ['AXIS', 'UTIB'],
    ['UCO', 'UCBA'], ['KOTAK', 'KKBK'], ['ICICI', 'ICIC'], ['IDBI', 'IBKL'],
    ['INDUS', 'INDB'], ['FEDERAL', 'FDRL'], ['ALLAHABAD', 'ALLA IDIB'], ['BANDHAN', 'BDBL'],
    ['JIO', 'JIOP'], ['NSDL', 'NSPB'], ['FEDRAL', 'FDRL'], ['BANK OF BAROD', 'BARB'],
    ['YES BANK', 'YESB'], ['MAHARASTRA', 'MAHB'], ['KARNATAKA', 'KARB'], ['KARUR', 'KVBL'],
    ['IDFC', 'IDFB'], ['ORIENTAL', 'ORBC PUNB'], ['JAMMU', 'JAKA'], ['J&K', 'JAKA'],
    ['ANDHRA', 'ANDB UBIN']
  ];

  function allowed(b) {
    b = b.toUpperCase().trim();
    if (!b) return null;
    if (b === 'SBI') return ['SBIN'];
    if (/GRAMIN|U\.?P BANK/.test(b)) return /BARODA/.test(b) ? ['BARB'] : null;
    const h = ALLOW.find((x) => b.includes(x[0]));
    return h ? h[1].split(' ') : null;
  }

  const CK = [
    ['Empty account number', 'eA', 'I'],
    ['Empty IFSC', 'eI', 'J'],
    ['Invalid IFSC format', 'bI', 'K'],
    ['Invalid account number', 'bA', 'L'],
    ['Bank vs IFSC mismatch', 'mm', 'M'],
    ['Shared account (rows)', 'sh', 'N'],
    ['Rows with serious issue', 'ser', 'O'],
    ['IFSC needs cleanup', 'cl', 'P'],
    ['Bank name missing', 'bm', 'Q']
  ];

  const fill = (a) => (c) => {
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: a } };
  };

  function auditMaster(arr) {
    const hi = arr.findIndex((r) => r.some((v) => /ifsc/i.test(String(v))));
    if (hi < 0) throw new Error('Couldn\u2019t find an IFSC column header');
    const h = arr[hi].map(norm);
    const ix = (re) => h.findIndex((x) => re.test(x));
    const c = {
      sno: ix(/^sno/i),
      ep: ix(/^ep/i),
      name: ix(/^emp.*name/i),
      sup: ix(/^supplier$/i),
      bn: ix(/name as per bank/i),
      acc: ix(/a\/c/i),
      ifsc: ix(/ifsc/i),
      bank: ix(/^bank name/i)
    };
    if (c.acc < 0) c.acc = ix(/account\s*(no|num)/i);
    if (c.acc < 0) throw new Error('Couldn\u2019t find an account number column header');

    const sh = {};
    M = arr
      .slice(hi + 1)
      .filter((r) => (c.sno < 0 ? r.some((v) => norm(v) !== '') : norm(r[c.sno]) !== ''))
      .map((r) => {
        const g = (k) => (c[k] < 0 ? '' : norm(r[c[k]]));
        const d = {
          sno: g('sno'), ep: g('ep'), name: g('name'), sup: g('sup'),
          bn: g('bn'), aR: g('acc'), iR: g('ifsc'), bank: g('bank')
        };
        const x = clean(d.aR, d.iR);
        Object.assign(d, { acc: x.acc, ifsc: x.ifsc, nt: x.notes, eA: !x.acc, eI: !x.ifsc });
        d.bA = !!x.acc && !/^\d{9,18}$/.test(x.acc);
        d.bI = !!x.ifsc && !IFSC_RE.test(x.ifsc);
        d.cl = !!d.iR && x.notes.length > 0 && !d.bI;
        d.bm = !d.bank;
        const al = allowed(d.bank);
        d.mm = !!al && !!x.ifsc && !d.bI && !al.includes(x.ifsc.slice(0, 4));
        if (x.acc) (sh[x.acc] = sh[x.acc] || []).push(d);
        return d;
      });

    M.forEach((d) => {
      const g = sh[d.acc] || [];
      d.sh = !!d.acc && g.length > 1;
      d.g = g;
      const t = [];
      if (d.eA) t.push('Account number is empty');
      if (d.bA) t.push('Account number looks wrong');
      if (d.eI) t.push('IFSC is empty');
      if (d.bI) t.push('IFSC format is wrong (' + d.iR + ')');
      if (d.mm) t.push(`Bank name \u201C${d.bank}\u201D does not match IFSC prefix ${d.ifsc.slice(0, 4)}`);
      if (d.sh) t.push('Same account also on SNO ' + g.filter((o) => o !== d).map((o) => o.sno).join(', '));
      d.ser = t.length > 0;
      if (d.cl) t.push('IFSC cleanup: ' + d.nt.join('; '));
      if (d.bm) t.push('Bank name is empty');
      d.t = t;
    });
  }

  function renderAuditTable() {
    const mode = $('qa-audit-filter')?.value || 'issues';
    const q = ($('qa-audit-search')?.value || '').trim().toLowerCase();

    const filtered = M.filter((d) => {
      if (mode === 'issues' && !d.t.length) return false;
      if (mode === 'ser' && !d.ser) return false;
      if (mode === 'mm' && !d.mm) return false;
      if (mode === 'sh' && !d.sh) return false;
      if (mode === 'bad' && !(d.eA || d.eI || d.bA || d.bI)) return false;
      if (q) {
        const hay = [d.sno, d.name, d.sup, d.aR, d.iR, d.bank, d.t.join(' ')].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const tb = $('qa-mt');
    tb.textContent = '';
    const thead = tb.createTHead();
    const hr = thead.insertRow();
    ['SNO', 'Emp Name', 'SUPPLIER', 'A/c', 'IFSC', 'Bank name', 'Issues'].forEach((x) => {
      const th = document.createElement('th');
      th.textContent = x;
      hr.appendChild(th);
    });

    const tbody = tb.createTBody();
    filtered.slice(0, 300).forEach((d) => {
      const tr = tbody.insertRow();
      if (d.ser) tr.className = 'qa-w';
      [d.sno, d.name, d.sup, d.aR, d.iR, d.bank, d.t.join('; ') || 'Clean'].forEach((v) => {
        tr.insertCell().textContent = v;
      });
    });

    const note = $('qa-audit-note');
    if (filtered.length > 300) {
      note.textContent = `Showing first 300 of ${filtered.length} matching rows; the downloaded Excel includes all rows.`;
      note.hidden = false;
    } else if (!filtered.length) {
      note.textContent = 'No rows match the selected filter.';
      note.hidden = false;
    } else {
      note.hidden = true;
    }
  }

  function showAudit() {
    const serCount = M.filter((d) => d.ser).length;
    const mmCount = M.filter((d) => d.mm).length;
    const shCount = M.filter((d) => d.sh).length;
    const badAcc = M.filter((d) => d.eA || d.bA).length;
    const badIfsc = M.filter((d) => d.eI || d.bI).length;

    $('qa-ms').innerHTML = `
      <div class="k"><b>${M.length}</b><span>Total Audited</span></div>
      <div class="k ${serCount ? 'err' : ''}"><b>${serCount}</b><span>Serious Issues</span></div>
      <div class="k warn"><b>${mmCount}</b><span>Mismatch (Bank/IFSC)</span></div>
      <div class="k warn"><b>${shCount}</b><span>Shared Accounts</span></div>
      <div class="k err"><b>${badAcc}</b><span>Empty / Invalid A/c</span></div>
      <div class="k err"><b>${badIfsc}</b><span>Empty / Invalid IFSC</span></div>`;

    $('qa-badge-audit').textContent = serCount;
    $('qa-badge-audit').hidden = false;

    renderAuditTable();
    $('qa-rc3').hidden = false;
  }

  async function handleMasterFile(file) {
    $('qa-rc3').hidden = true;
    $('qa-master-pill').textContent = `${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
    $('qa-master-pill').hidden = false;
    setStatus($('qa-m3'), 'Reading master sheet...', 'info');
    try {
      if (!w.XLSX) throw new Error('Spreadsheet library is not loaded.');
      const wb = w.XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const nm = wb.SheetNames.find((s) => /master/i.test(s)) || wb.SheetNames[0];
      auditMaster(w.XLSX.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: true, defval: '' }));
      showAudit();
      setStatus($('qa-m3'), '');
    } catch (err) {
      setStatus($('qa-m3'), err.message || String(err), 'er');
    }
  }

  function auditLoadedMaster() {
    if (!HR.D || !HR.D.rows || !HR.D.rows.length) {
      setStatus($('qa-m3'), 'No Master Sheet is currently loaded in the dashboard.', 'wn');
      return;
    }
    const D = HR.D;
    const head = ['SNO', 'EP NO', 'Emp Name', 'SUPPLIER', 'Employee Name as per Bank', 'Bank A/c.no', 'IFSC CODE', 'Bank name'];
    const arr = [
      head,
      ...D.rows.map((r, idx) => [
        idx + 1,
        D.fe >= 0 ? r[D.fe] : '',
        D.fn >= 0 ? r[D.fn] : '',
        D.sc >= 0 ? r[D.sc] : '',
        D.bp >= 0 ? r[D.bp] : '',
        D.ba >= 0 ? r[D.ba] : '',
        D.bf >= 0 ? r[D.bf] : '',
        D.bn >= 0 ? r[D.bn] : ''
      ])
    ];
    try {
      auditMaster(arr);
      $('qa-master-pill').textContent = `${D.fileName || 'Loaded Master Sheet'} (${D.rows.length} rows)`;
      $('qa-master-pill').hidden = false;
      showAudit();
      setStatus($('qa-m3'), '');
    } catch (err) {
      setStatus($('qa-m3'), err.message || String(err), 'er');
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;

    $('qa-t1').onclick = () => switchTab(1);
    $('qa-t2').onclick = () => switchTab(2);
    $('qa-t3').onclick = () => switchTab(3);

    $('qa-acc').oninput = $('qa-ifsc').oninput = () => updateSingle();
    if ($('qa-ep')) {
      $('qa-ep').oninput = (e) => lookupEp(e.target.value, true);
      $('qa-ep').onchange = (e) => lookupEp(e.target.value, true);
    }
    if ($('qa-ep-clear')) {
      $('qa-ep-clear').onclick = () => {
        if ($('qa-ep')) $('qa-ep').value = '';
        $('qa-acc').value = '';
        $('qa-ifsc').value = '';
        clearEpInfo();
        updateSingle();
        $('qa-ep')?.focus();
      };
    }
    $('qa-sample-btn').onclick = () => {
      if ($('qa-ep')) $('qa-ep').value = '';
      clearEpInfo();
      $('qa-acc').value = '203456789012';
      $('qa-ifsc').value = 'SBIN0001234';
      updateSingle();
    };
    $('qa-clear-hist').onclick = () => {
      try { localStorage.removeItem('aq_history'); } catch (e) {}
      renderHistory();
    };
    $('qa-lookup-btn').onclick = async () => {
      if (!single) return;
      const btn = $('qa-lookup-btn');
      const box = $('qa-branch-box');
      btn.textContent = 'Looking up...';
      btn.disabled = true;
      try {
        const res = await fetch(`https://ifsc.razorpay.com/${single.r.ifsc}`);
        if (!res.ok) throw new Error('IFSC not found in directory');
        const d = await res.json();
        box.innerHTML = `<strong>${HR.E(d.BANK)}</strong> &mdash; ${HR.E(d.BRANCH)}<br><span class="mu">${HR.E(d.CITY)}, ${HR.E(d.STATE)} &middot; ${HR.E(d.ADDRESS || '')}</span>`;
        box.hidden = false;
        $('qa-bank-badge').textContent = d.BANK;
      } catch (err) {
        box.textContent = err.message || 'Could not fetch IFSC details';
        box.hidden = false;
      } finally {
        btn.textContent = 'Lookup Branch Details';
        btn.disabled = false;
      }
    };
    $('qa-dq').onclick = () => {
      if (!single) return;
      pushHistory(single.r.acc, single.r.ifsc, single.ep || '', single.pn || '');
      const fname = single.ep ? `qr_${single.ep}_${single.r.acc}.png` : `qr_${single.r.acc}.png`;
      single.canvas.toBlob((blob) => saveFile(fname, blob));
    };
    $('qa-copy-btn').onclick = async () => {
      if (!single) return;
      pushHistory(single.r.acc, single.r.ifsc, single.ep || '', single.pn || '');
      try {
        const blob = await new Promise((res) => single.canvas.toBlob(res, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        $('qa-copy-btn').textContent = 'Copied!';
        setTimeout(() => ($('qa-copy-btn').textContent = 'Copy Image'), 1600);
      } catch (e) {
        setStatus($('qa-m1'), 'Image copy is not supported in this browser \u2014 use Download PNG.', 'wn');
      }
    };

    // Modal
    $('qa-modal-close').onclick = closeModal;
    $('qa-modal').onclick = (e) => { if (e.target === $('qa-modal')) closeModal(); };
    $('qa-modal-dl').onclick = async () => {
      if (!modalData) return;
      const res = await fetch(modalData.imgSrc);
      saveFile(modalData.filename, await res.blob());
    };

    // Bulk password lock
    const unlockBulk = () => {
      $('qa-bulk-lock').hidden = true;
      $('qa-bulk-content').hidden = false;
    };
    if (sessionStorage.getItem('aq_bulk_unlocked') === '1') unlockBulk();
    $('qa-toggle-pass').onclick = () => {
      const inp = $('qa-bulk-pass');
      const isPass = inp.type === 'password';
      inp.type = isPass ? 'text' : 'password';
      $('qa-toggle-pass').textContent = isPass ? 'Hide' : 'Show';
    };
    $('qa-bulk-form').onsubmit = async (e) => {
      e.preventDefault();
      setStatus($('qa-bulk-err'), '');
      const inp = $('qa-bulk-pass');
      const ok = (await sha256Hex(inp.value)) === BULK_HASH;
      if (ok) {
        sessionStorage.setItem('aq_bulk_unlocked', '1');
        inp.value = '';
        unlockBulk();
      } else {
        setStatus($('qa-bulk-err'), 'Incorrect password. Please try again.', 'er');
        inp.focus();
        inp.select();
      }
    };

    // Bulk file + filters + export
    bindDropzone($('qa-dz-bulk'), $('qa-f'), handleBulkFile);
    $('qa-bulk-search').oninput = renderBulkTable;
    $('qa-bulk-filters').onclick = (e) => {
      const btn = e.target.closest('[data-qa-filter]');
      if (!btn) return;
      bulkFilter = btn.dataset.qaFilter;
      $('qa-bulk-filters').querySelectorAll('button').forEach((b) => {
        b.classList.toggle('g', b !== btn);
      });
      renderBulkTable();
    };
    $('qa-dx').onclick = async () => {
      const btn = $('qa-dx');
      btn.disabled = true;
      try {
        const wb = new w.ExcelJS.Workbook();
        const ws = wb.addWorksheet('Account QR');
        const head = [...cols, 'Bank', 'QR Status / Note', 'QR Code'];
        ws.addRow(head).font = { bold: true };
        ws.columns = head.map((h, k) => ({
          width: k === head.length - 1 ? 20 : k === head.length - 2 ? 40 : Math.max(14, Math.min(30, h.length + 8))
        }));
        const imgs = [];
        rows.forEach((r, k) => {
          const row = ws.addRow([...r.cells.map(String), r.bank, r.st, '']);
          row.height = 88;
          row.eachCell((c) => {
            c.alignment = { vertical: 'middle', wrapText: true };
            c.numFmt = '@';
          });
          if (r.lv) {
            row.eachCell((c) => {
              c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: r.lv === 'e' ? 'FFFFFF99' : 'FFFFF2CC' } };
            });
          }
          if (r.url) imgs.push({ row: k + 2, b64: r.url.split(',')[1] });
        });
        ws.views = [{ state: 'frozen', ySplit: 1 }];
        const out = await embed(await wb.xlsx.writeBuffer(), imgs, colL(head.length));
        saveFile('account_qr_list.xlsx', out);
      } catch (err) {
        setStatus($('qa-m2'), err.message || String(err), 'er');
      } finally {
        btn.disabled = false;
      }
    };

    // Master Audit
    bindDropzone($('qa-dz-master'), $('qa-mf'), handleMasterFile);
    $('qa-use-loaded').onclick = auditLoadedMaster;
    $('qa-audit-filter').onchange = renderAuditTable;
    $('qa-audit-search').oninput = renderAuditTable;

    $('qa-da').onclick = async () => {
      const btn = $('qa-da');
      btn.disabled = true;
      try {
        const wb = new w.ExcelJS.Workbook();
        const S = wb.addWorksheet('Summary');
        const I = wb.addWorksheet('Issues');
        const H = wb.addWorksheet('Shared Accounts');
        const F = wb.addWorksheet('Full Audit');
        const Y = (b) => (b ? 'Yes' : '');
        const hd = (ws, hh, wd) => {
          ws.addRow(hh).font = { bold: true };
          ws.columns = hh.map((_, k) => ({ width: wd[k] || 16 }));
          ws.views = [{ state: 'frozen', ySplit: 1 }];
        };

        hd(
          F,
          [
            'SNO', 'EP NO', 'Emp Name', 'SUPPLIER', 'Employee Name as per Bank',
            'Bank A/c.no', 'IFSC CODE', 'Bank name', 'Empty A/c', 'Empty IFSC',
            'Invalid IFSC', 'Invalid A/c', 'Bank vs IFSC mismatch', 'Shared A/c',
            'Any serious issue', 'IFSC needs cleanup', 'Bank name missing', 'Details'
          ],
          [7, 15, 26, 22, 26, 20, 14, 26, 10, 10, 10, 10, 14, 10, 12, 12, 12, 70]
        );
        M.forEach((d) => {
          const r = F.addRow([
            d.sno, d.ep, d.name, d.sup, d.bn, d.aR, d.iR, d.bank,
            Y(d.eA), Y(d.eI), Y(d.bI), Y(d.bA), Y(d.mm), Y(d.sh),
            Y(d.ser), Y(d.cl), Y(d.bm), d.t.join('; ')
          ]);
          if (d.ser) r.eachCell(fill('FFFFFF99'));
        });
        F.autoFilter = 'A1:R' + (M.length + 1);

        hd(
          I,
          ['SNO', 'EP NO', 'Emp Name', 'SUPPLIER', 'Employee Name as per Bank', 'Bank A/c.no', 'IFSC CODE', 'Bank name', 'Severity', 'Issues'],
          [7, 15, 26, 22, 26, 20, 14, 26, 10, 90]
        );
        M.filter((d) => d.t.length).forEach((d) => {
          const r = I.addRow([d.sno, d.ep, d.name, d.sup, d.bn, d.aR, d.iR, d.bank, d.ser ? 'High' : 'Low', d.t.join('; ')]);
          if (d.ser) r.eachCell(fill('FFFFFF99'));
        });

        hd(
          H,
          ['Account number', 'Rows sharing', 'SNO', 'EP NO', 'Emp Name', 'SUPPLIER', 'IFSC CODE', 'Bank name'],
          [22, 10, 8, 15, 26, 22, 14, 26]
        );
        const seen = new Set();
        M.forEach((d) => {
          if (d.sh && !seen.has(d.acc)) {
            seen.add(d.acc);
            d.g.forEach((o) => H.addRow([d.acc, d.g.length, o.sno, o.ep, o.name, o.sup, o.iR, o.bank]));
          }
        });

        S.getCell('A1').value = 'Bank details audit';
        S.getCell('A1').font = { bold: true, size: 14 };
        S.addRow([]);
        S.addRow(['Check', 'Rows flagged']).font = { bold: true };
        S.addRow(['Total rows audited', { formula: "COUNTA('Full Audit'!A:A)-1", result: M.length }]);
        CK.forEach(([t, k, l]) => S.addRow([t, { formula: `COUNTIF('Full Audit'!${l}:${l},"Yes")`, result: M.filter((d) => d[k]).length }]));
        S.addRow([]);
        S.addRow(['Bank vs IFSC mismatch covers major banks only; Gramin and small banks are not checked.']).font = { italic: true, size: 9 };
        S.getColumn(1).width = 36;
        S.getColumn(2).width = 14;

        saveFile('bank_details_audit.xlsx', await wb.xlsx.writeBuffer());
      } catch (err) {
        setStatus($('qa-m3'), err.message || String(err), 'er');
      } finally {
        btn.disabled = false;
      }
    };

    $('qa-dq3').onclick = async () => {
      const b = $('qa-dq3');
      b.disabled = true;
      try {
        const wb = new w.ExcelJS.Workbook();
        const ws = wb.addWorksheet('Account QR');
        const head = ['SNO', 'EP NO', 'Emp Name', 'SUPPLIER', 'Employee Name as per Bank', 'Bank A/c.no', 'IFSC CODE', 'Bank name', 'QR Status / Note', 'QR Code'];
        ws.addRow(head).font = { bold: true };
        ws.columns = head.map((_, k) => ({ width: [7, 15, 26, 22, 26, 20, 14, 26, 44, 18][k] }));
        ws.views = [{ state: 'frozen', ySplit: 1 }];
        const imgs = [];

        for (let k = 0; k < M.length; k++) {
          const d = M[k];
          const ok = !(d.eA || d.eI || d.bA || d.bI);
          const nt = [
            ...(d.cl ? d.nt : []),
            ...(d.mm ? ['CHECK: bank name does not match IFSC'] : []),
            ...(d.sh ? ['CHECK: account shared with another row'] : [])
          ];
          const st = ok
            ? (nt.length ? 'QR ready. ' + nt.join('; ') : 'QR ready')
            : 'QR not created: ' + [d.eA && 'account empty', d.bA && 'account format wrong', d.eI && 'IFSC empty', d.bI && 'IFSC format wrong']
              .filter(Boolean).join(', ');
          const row = ws.addRow([d.sno, d.ep, d.name, d.sup, d.bn, d.acc || d.aR, d.iR, d.bank, st, '']);
          row.height = 80;
          row.eachCell((c) => {
            c.alignment = { vertical: 'middle', wrapText: true };
            c.numFmt = '@';
          });
          if (!ok || nt.length) row.eachCell(fill(ok ? 'FFFFF2CC' : 'FFFFFF99'));
          if (ok) imgs.push({ row: k + 2, b64: qrCanvas(upiUri(d.acc, d.ifsc), 6).toDataURL('image/png').split(',')[1] });
          if (k % 50 === 0) {
            setStatus($('qa-m3'), `Building QR codes... ${k}/${M.length}`, 'info');
            await new Promise((r) => setTimeout(r));
          }
        }
        setStatus($('qa-m3'), 'Preparing the Excel file...', 'info');
        saveFile('account_qr_all_rows.xlsx', await embed(await wb.xlsx.writeBuffer(), imgs, 'J'));
        setStatus($('qa-m3'), '');
      } catch (err) {
        setStatus($('qa-m3'), err.message || String(err), 'er');
      } finally {
        b.disabled = false;
      }
    };

    renderHistory();
    refresh();
  }

  function refresh() {
    if (!initialized) return init();
    const btn = $('qa-use-loaded');
    if (btn) btn.hidden = !(HR.D && HR.D.rows && HR.D.rows.length);
    populateEpDatalist();
  }

  function prefillEp(ep) {
    if (!initialized) init();
    switchTab(1);
    if ($('qa-ep')) {
      $('qa-ep').value = String(ep || '').trim();
      lookupEp($('qa-ep').value, true);
    }
  }

  HR.qrAudit = { init, refresh, prefillEp };
})(window);
