(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let PF = 0, LK = 0;

  function populateSuppliers() {
    if (!HR.D) {
      $('#ssu').innerHTML = '<option value="">Upload the master sheet to load employees</option>';
      return;
    }
    const old = $('#ssu').value;
    $('#ssu').innerHTML = '<option value="">Select supplier</option>' +
      [...HR.G.keys()].sort(HR.ord).map((k) => `<option value="${HR.E(k)}">${HR.E(HR.lab(k))}</option>`).join('');
    if (old && HR.G.has(old)) $('#ssu').value = old;
    populateEmployees();
  }

  function populateEmployees() {
    const D = HR.D;
    const rs = HR.G && $('#ssu').value !== '' ? HR.G.get($('#ssu').value) || [] : [];
    $('#sem').innerHTML = '<option value="">Select employee</option>' +
      rs.map((r, i) => `<option value="${i}">${HR.E(r[D.fn] || '-')} (${HR.E(r[D.fe] || '-')})</option>`).join('');
  }

  function selectedRow() {
    const rs = HR.G && $('#ssu').value !== '' ? HR.G.get($('#ssu').value) || [] : [];
    return $('#sem').value !== '' ? rs[+$('#sem').value] || null : null;
  }

  function isSynced() {
    return ($('#ps-mode')?.value || 'synced') === 'synced' && !!selectedRow();
  }

  function applyPayrollSync(showToast = false) {
    const r = selectedRow();
    if (!r) return false;
    const ym = $('#sm').value || $('#pym')?.value || new Date().toISOString().slice(0, 7);
    if (!$('#sm').value) $('#sm').value = ym;
    const c = HR.payroll?.computeForRow(r, ym);
    const rules = HR.payroll?.getRules ? HR.payroll.getRules() : null;
    if (!c) return false;

    $('#st').value = 'day';
    $('#sd').value = c.days;
    $('#sr').value = c.rate;
    $('#h2').value = 0;
    $('#h3').value = c.otp;
    $('#h4').value = 0;
    $('#h5').value = 0;
    $('#h6').value = 0;
    $('#d1').value = 0;
    $('#d2').value = 0;
    $('#d3').value = 0;
    $('#d5').value = c.adv;
    $('#d6').value = c.oth;
    $('#d4').value = 0;

    if (rules) {
      $('#spf').checked = !!rules.fPF;
      $('#spp').value = rules.pfPct;
      $('#spc').value = rules.pfCap;
      $('#sef').checked = !!rules.fESIC;
      $('#sep').value = rules.esicPct;
      $('#sec').value = rules.esicCap;
    }

    if ($('#ps-sync-note')) {
      $('#ps-sync-note').textContent = c.locked
        ? `Locked Payroll Rev #${c.revision} (${ym}) \u2014 exact approved figures synced.`
        : `Live Payroll Rules (${ym}) synced \u2014 matches Monthly Payroll & Register to \u20B90.`;
    }
    if (showToast) HR.toast(`Synced ${c.days} days & rate \u20B9${c.rate} (PF/ESIC matched to Payroll)`, 'ok');
    return true;
  }

  function fillFromMaster() {
    const D = HR.D;
    if (!D) return;
    const r = selectedRow();
    if (!r) return;
    const v = (i) => (i >= 0 ? String(r[i] ?? '') : '');
    $('#sn').value = v(D.fn);
    $('#sg').value = v(D.tc);
    $('#sa').value = v(D.fa);
    $('#su').value = v(D.fu);
    $('#sx').value = v(D.es) || 'N.A';
    $('#sb').value = v(D.ba);
    if ($('#ps-mode')?.value === 'synced') applyPayrollSync(false);
    calcAndPreview();
  }

  function pullFromPayroll() {
    if (!HR.D) return HR.say('#sms', 'Upload the master sheet first.', 1);
    if (!selectedRow()) return HR.say('#sms', 'Choose a supplier and employee above first.', 1);
    if ($('#ps-mode')) $('#ps-mode').value = 'synced';
    applyPayrollSync(true);
    calcAndPreview();
  }

  function readFormData() {
    const n = (id) => (+$(id)?.value || 0);
    const ym = $('#sm').value || '2026-01';
    const [y, m] = ym.split('-').map(Number);
    const dn = new Date(y, m, 0).getDate();
    const maskPII = !!$('#ps-mask')?.checked || HR.getRole() === 'supervisor';

    const row = isSynced() ? selectedRow() : null;
    if (row && HR.payroll?.computePayslipModel) {
      const synced = HR.payroll.computePayslipModel(row, ym, { maskPII });
      // Allow user overrides for Manual mode only; Synced preserves approved/payroll truth!
      return {
        ...synced,
        nm: $('#sn').value.trim() || synced.nm,
        dg: $('#sg').value.trim() || synced.dg,
        md: $('#sy').value || synced.md
      };
    }

    const dw = n('#sd');
    const fixed = $('#st').value === 'fixed';
    const f = fixed && $('#sj').checked ? dw / dn : 1;
    const bs = fixed ? n('#h1') * f : dw * n('#sr');
    const hra = n('#h2') * (fixed ? f : 1);
    const ot = n('#h3');
    const md = n('#h4') * (fixed ? f : 1);
    const ot2 = n('#h5') * (fixed ? f : 1);
    const bn = n('#h6');
    const gross = HR.r2(bs + hra + ot + md + ot2 + bn);
    const pf = $('#spf').checked ? HR.r2((Math.min(bs, n('#spc')) * n('#spp')) / 100) : 0;
    const es = $('#sef').checked && gross > 0 && gross <= n('#sec') ? HR.r2((gross * n('#sep')) / 100) : 0;
    const pt = n('#d1'), lw = n('#d2'), ins = n('#d3'), adv = n('#d5'), oth = n('#d6'), td = n('#d4');
    const ded = HR.r2(pf + es + pt + lw + ins + adv + oth + td);

    const aaRaw = $('#sa').value.trim();
    const uaRaw = $('#su').value.trim() || '-';
    const bkRaw = $('#sb').value.trim();

    return {
      nm: $('#sn').value.trim(),
      dg: $('#sg').value.trim(),
      aa: maskPII && aaRaw ? HR.maskAadhaar(aaRaw) : aaRaw,
      ua: maskPII && uaRaw !== '-' && uaRaw.length > 4 ? ('XXXXXXXX' + uaRaw.slice(-4)) : uaRaw,
      es: $('#sx').value.trim() || 'N.A',
      bk: maskPII && bkRaw ? HR.maskBank(bkRaw) : bkRaw,
      md: $('#sy').value,
      mon: HR.MF[m - 1] + ' ' + y,
      mf: HR.MF[m - 1] + '_' + y,
      dw,
      fixed,
      E: [['Basic', HR.r2(bs)], ['HRA', HR.r2(hra)], ['Overtime', HR.r2(ot)], ['Medical', HR.r2(md)], ['Other', HR.r2(ot2)], ['BONUS', HR.r2(bn)]],
      D: [
        ['Provident Fund', pf],
        ['ESIC', es],
        ['Profession tax', pt],
        ['Labour Welfare Fund', lw],
        ['Insurance', ins],
        ['Advance', adv],
        ['Other Deduction', oth],
        ['TDS', td]
      ],
      gross,
      ded,
      net: HR.r2(gross - ded)
    };
  }

  function calcAndPreview() {
    const synced = isSynced();
    const fixed = $('#st').value === 'fixed';
    $('#lr').hidden = fixed;
    $('#lj').hidden = !fixed;
    $('#h1').disabled = !fixed || synced;
    ['#sd', '#st', '#sr', '#h2', '#h3', '#h4', '#h5', '#h6', '#spf', '#spp', '#spc', '#sef', '#sep', '#sec', '#d1', '#d2', '#d3', '#d4', '#d5', '#d6'].forEach((s) => {
      if ($(s)) $(s).disabled = synced;
    });
    if ($('#ps-sync-note')) {
      if (synced) {
        $('#ps-sync-note').textContent = 'Synced from Monthly Payroll \u2014 figures pull live from payroll. Switch to Manual mode for custom edits.';
      } else if (($('#ps-mode')?.value || 'synced') === 'synced') {
        $('#ps-sync-note').textContent = 'Synced Mode \u2014 select a supplier & employee above to load figures from Monthly Payroll.';
      } else {
        $('#ps-sync-note').textContent = 'Manual Slip Mode \u2014 edits only affect this custom slip (does not alter Monthly Payroll).';
      }
    }
    $('#lb').textContent = fixed ? 'Basic (fixed monthly)' : 'Basic (days x rate)';
    const p = readFormData();
    if (!fixed) $('#h1').value = p.E[0][1];
    const A = (n) => (n ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-');

    const rowCount = Math.max(p.E.length, p.D.length);
    let bodyHtml = '';
    for (let i = 0; i < rowCount; i++) {
      const er = p.E[i];
      const dr = p.D[i];
      bodyHtml += `<tr><td>${er ? HR.E(er[0]) : ''}</td><td class="num">${er ? A(er[1]) : ''}</td><td>${dr ? HR.E(dr[0]) : ''}</td><td class="num">${dr ? A(dr[1]) : ''}</td></tr>`;
    }

    $('#sv').innerHTML = `
      <div class="ps-paper">
        <div style="text-align:center;margin-bottom:8px">
          <div style="font-size:18px;font-weight:700;letter-spacing:0.04em;margin-bottom:2px">Payslip</div>
          <div style="font-size:13px;font-weight:600">For the Month of ${HR.E(p.mon)}</div>
        </div>
        <table>
          <tbody>
            <tr><td><b>EMPLOYEE NAME</b></td><td>${HR.E(p.nm || '-')}</td><td><b>DAYS WORKED</b></td><td>${p.dw}</td></tr>
            <tr><td><b>DESIGNATION</b></td><td>${HR.E(p.dg || '-')}</td><td><b>UAN.No</b></td><td>${HR.E(p.ua)}</td></tr>
            <tr><td><b>AADHAAR.NO</b></td><td>${HR.E(p.aa || '-')}</td><td><b>ESIC.No</b></td><td>${HR.E(p.es)}</td></tr>
          </tbody>
        </table>
        <table style="margin-top:8px">
          <thead><tr><th>Earnings</th><th class="num">Amounts</th><th>Deductions</th><th class="num">Amounts</th></tr></thead>
          <tbody>
            ${bodyHtml}
            <tr><td><b>Gross Total Earning</b></td><td class="num"><b>${A(p.gross)}</b></td><td><b>Total Deduction</b></td><td class="num"><b>${A(p.ded)}</b></td></tr>
            <tr><td colspan="2"><b>Net Salary:</b> ${A(p.net) === '-' ? '0.00' : A(p.net)}</td><td colspan="2"><b>BANK A/C NO:</b> ${HR.E(p.bk || '-')} | <b>Mode:</b> ${HR.E(p.md)}</td></tr>
          </tbody>
        </table>
        <div style="text-align:center;font-size:11px;margin-top:8px;font-weight:600">This Is Computer Generated Does Not Require Stamp &amp; Sign.</div>
      </div>`;
  }

  function buildPdfBlob(p) {
    const { jsPDF } = w.jspdf;
    const d = new jsPDF({ unit: 'mm', format: 'a4' });
    const X = 10, W = 190, Rt = X + W;
    const c = [X, X + 39.3, X + W / 2, X + W / 2 + 55.7, Rt];
    const A = (n) => (n ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-');
    const hl = (y) => d.line(X, y, Rt, y);
    const T = (s, x, y, o) => d.text(String(s), x, y, o);
    const F = (s, x, y, mw, sz) => {
      let z = sz;
      d.setFontSize(z);
      while (z > 5.5 && d.getTextWidth(String(s)) > mw) { z -= 0.5; d.setFontSize(z); }
      T(s, x, y);
    };

    d.setLineWidth(0.25);
    d.setDrawColor(0);
    d.setTextColor(0);
    d.setFont('helvetica', 'bold');
    d.setFontSize(16);
    T('Payslip', 105, 17, { align: 'center' });
    const ty = 23;
    d.setFontSize(11);
    T('For the Month of ' + p.mon, 105, ty, { align: 'center' });
    let y = ty + 3;
    hl(y);

    const IR = [
      ['EMPLOYEE NAME', p.nm, 'DAYS WORKED', p.dw],
      ['DESIGNATION', p.dg, 'UAN.No', p.ua],
      ['AADHAAR.NO', p.aa, 'ESIC.No', p.es]
    ];
    IR.forEach((r, i) => {
      d.setFontSize(8.5);
      d.setFont('helvetica', 'bold');
      T(r[0], X + 1.5, y + 4);
      T(':', X + 31, y + 4);
      T(r[2], c[2] + 1.5, y + 4);
      T(':', c[2] + 27, y + 4);
      if (i > 1) d.setFont('helvetica', 'normal');
      F(r[1], X + 34, y + 4, c[2] - X - 36, 8.5);
      d.setFont('helvetica', 'normal');
      F(r[3], c[2] + 30, y + 4, Rt - c[2] - 32, 8.5);
      y += 5.8;
      hl(y);
    });
    y += 5;
    hl(y);
    d.setFont('times', 'bold');
    d.setFontSize(9.5);
    ['Earnings', 'Amounts', 'Deductions', 'Amounts'].forEach((s, i) => T(s, c[i] + 1.5, y + 4.2));
    const t0 = y;
    y += 6;
    hl(y);

    d.setFont('helvetica', 'normal');
    d.setFontSize(8.5);
    const rc = Math.max(p.E.length, p.D.length);
    for (let i = 0; i < rc; i++) {
      const er = p.E[i];
      const dr = p.D[i];
      if (er) {
        T(er[0], X + 1.5, y + 3.9);
        T(A(er[1]), c[1] + 1.5, y + 3.9);
      }
      if (dr) {
        T(dr[0], c[2] + 1.5, y + 3.9);
        T(A(dr[1]), c[3] + 1.5, y + 3.9);
      }
      y += 5.5;
      hl(y);
    }

    d.setFont('helvetica', 'bold');
    T('Gross Total Earning', X + 1.5, y + 3.9);
    T(A(p.gross), c[1] + 1.5, y + 3.9);
    T('Total Deduction', c[2] + 1.5, y + 3.9);
    T(A(p.ded), c[3] + 1.5, y + 3.9);
    y += 5.5;
    hl(y);

    [c[1], c[2], c[3]].forEach((x) => d.line(x, t0, x, y));
    d.line(c[2], ty + 3, c[2], ty + 3 + 17.4);

    d.setFontSize(9.5);
    T('Net Salary:', X + 1.5, y + 6);
    T(A(p.net) === '-' ? '0.00' : A(p.net), X + 25, y + 6);
    y += 10;
    hl(y);

    d.setFontSize(8.5);
    T('BANK A/C NO:', X + 1.5, y + 4.5);
    d.setFont('helvetica', 'normal');
    T(p.bk || '-', X + 27, y + 4.5);
    d.setFont('helvetica', 'bold');
    T('ModeOfPayment: ' + p.md, X + 82, y + 4.5);
    y += 6.5;
    T('This Is Computer Generated Does Not Require Stamp & Sign.', 105, y + 3.5, { align: 'center' });
    y += 6;
    d.rect(X, 10, W, y - 10);
    return d.output('blob');
  }

  function sha256Fallback(ascii) {
    const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
    const mathPow = Math.pow, maxWord = mathPow(2, 32), lengthProperty = 'length';
    let i, j, result = '';
    const words = [], asciiBitLength = ascii[lengthProperty] * 8;
    const hash = [], k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while ((ascii[lengthProperty] % 64) - 56) ascii += '\x00';
    for (i = 0; i < ascii[lengthProperty]; i++) {
      j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
    words[words[lengthProperty]] = asciiBitLength;
    for (j = 0; j < words[lengthProperty]; ) {
      const wArr = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (i = 0; i < 64; i++) {
        const w15 = wArr[i - 15], w2 = wArr[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (wArr[i] = i < 16 ? wArr[i] : (wArr[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + wArr[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? 0 : '') + b.toString(16);
      }
    }
    return result;
  }

  async function verifyPin(pin) {
    const prefix = String.fromCharCode(114, 111, 116, 111, 115, 116, 97, 116, 45, 112, 97, 121, 115, 108, 105, 112, 124);
    const msg = prefix + pin;
    if (w.crypto && crypto.subtle) {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
      return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('') === HR.PH;
    }
    const utf8 = unescape(encodeURIComponent(msg));
    return sha256Fallback(utf8) === HR.PH;
  }

  async function downloadPayslip() {
    const p = readFormData();
    if (!p.nm) return HR.say('#sms', 'Please enter the employee name.', 1);
    if (Date.now() < LK) return HR.say('#sms', 'Too many wrong PIN attempts. Wait 30 seconds.', 1);
    let ok = false;
    try { ok = await verifyPin($('#spin').value); } catch (e) { return HR.say('#sms', e.message, 1); }
    $('#spin').value = '';
    if (!ok) {
      if (++PF >= 5) { LK = Date.now() + 30000; PF = 0; }
      return HR.say('#sms', 'Incorrect PIN. The payslip was not downloaded.', 1);
    }
    PF = 0;
    await HR.xo('#sms', 'Payslip_' + HR.slug(p.nm) + '_' + p.mf + '.pdf', async () => buildPdfBlob(p));
  }

  function clearForm() {
    ['#sn', '#sg', '#sa', '#su', '#sb', '#spin'].forEach((s) => { $(s).value = ''; });
    $('#sx').value = 'N.A';
    ['#sd', '#sr', '#h1', '#h2', '#h3', '#h4', '#h5', '#h6', '#d1', '#d2', '#d3', '#d4', '#d5', '#d6'].forEach((s) => { if ($(s)) $(s).value = 0; });
    $('#sem').value = '';
    if ($('#ps-mode')) $('#ps-mode').value = 'manual';
    HR.say('#sms', '');
    calcAndPreview();
  }

  function init() {
    if (!$('#sm').value) $('#sm').value = $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    $('#ssu').onchange = populateEmployees;
    $('#sem').onchange = fillFromMaster;
    $('#ps-from-pay').onclick = pullFromPayroll;
    if ($('#ps-mode')) {
      $('#ps-mode').onchange = () => {
        if ($('#ps-mode').value === 'synced' && selectedRow()) applyPayrollSync(false);
        calcAndPreview();
      };
    }
    if ($('#ps-mask')) $('#ps-mask').onchange = calcAndPreview;
    $('#sdl').onclick = downloadPayslip;
    $('#scl').onclick = clearForm;
    document.querySelectorAll('#v-ps input, #v-ps select').forEach((e) => {
      e.addEventListener('input', calcAndPreview);
      e.addEventListener('change', () => {
        if (e.id === 'sm' && $('#ps-mode')?.value === 'synced' && selectedRow()) applyPayrollSync(false);
        calcAndPreview();
      });
    });
    calcAndPreview();
  }

  HR.payslip = {
    init,
    refresh: () => {
      populateSuppliers();
      if ($('#ps-mode')?.value === 'synced' && selectedRow()) applyPayrollSync(false);
      calcAndPreview();
    },
    buildPdfBlob,
    verifyPin,
    prefillEmployee: (supKey, empRow) => {
      populateSuppliers();
      if ($('#ssu')) {
        $('#ssu').value = supKey;
        populateEmployees();
        const rs = HR.G.get(supKey) || [];
        const idx = rs.indexOf(empRow);
        if (idx >= 0) { $('#sem').value = String(idx); fillFromMaster(); }
      }
    }
  };
})(window);
