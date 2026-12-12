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

  function fillFromMaster() {
    const D = HR.D;
    if (!D) return;
    const rs = HR.G.get($('#ssu').value) || [];
    const r = rs[+$('#sem').value];
    if (!r || $('#sem').value === '') return;
    const v = (i) => (i >= 0 ? String(r[i] ?? '') : '');
    $('#sn').value = v(D.fn);
    $('#sg').value = v(D.tc);
    $('#sa').value = v(D.fa);
    $('#su').value = v(D.fu);
    $('#sx').value = v(D.es) || 'N.A';
    $('#sb').value = v(D.ba);
    calcAndPreview();
  }

  function pullFromPayroll() {
    const D = HR.D;
    if (!D) return HR.say('#sms', 'Upload the master sheet first.', 1);
    const rs = HR.G.get($('#ssu').value) || [];
    const r = rs[+$('#sem').value];
    if (!r || $('#sem').value === '') return HR.say('#sms', 'Choose a supplier and employee above first.', 1);
    const ym = $('#sm').value || new Date().toISOString().slice(0, 7);
    const calc = HR.payroll?.computeForRow(r, ym);
    if (!calc) return;
    $('#sd').value = calc.days;
    $('#st').value = 'day';
    $('#sr').value = calc.rate;
    $('#h3').value = calc.otp;
    $('#d4').value = HR.r2(calc.adv + calc.oth);
    calcAndPreview();
    HR.toast(`Synced ${calc.days} days & rate \u20B9${calc.rate} from Attendance/Payroll`, 'ok');
  }

  function readFormData() {
    const n = (id) => +$(id).value || 0;
    const [y, m] = ($('#sm').value || '2026-01').split('-').map(Number);
    const dn = new Date(y, m, 0).getDate();
    const dw = n('#sd');
    const fixed = $('#st').value === 'fixed';
    const f = fixed && $('#sj').checked ? dw / dn : 1;
    const bs = fixed ? n('#h1') * f : dw * n('#sr');
    const hra = n('#h2') * (fixed ? f : 1);
    const ot = n('#h3');
    const md = n('#h4') * (fixed ? f : 1);
    const ot2 = n('#h5') * (fixed ? f : 1);
    const bn = n('#h6');
    const gross = bs + hra + ot + md + ot2 + bn;
    const pf = $('#spf').checked ? (Math.min(bs, n('#spc')) * n('#spp')) / 100 : 0;
    const es = $('#sef').checked && gross <= n('#sec') ? (gross * n('#sep')) / 100 : 0;
    const pt = n('#d1'), lw = n('#d2'), ins = n('#d3'), td = n('#d4');
    const ded = pf + es + pt + lw + ins + td;

    return {
      nm: $('#sn').value.trim(),
      dg: $('#sg').value.trim(),
      aa: $('#sa').value.trim(),
      ua: $('#su').value.trim() || '-',
      es: $('#sx').value.trim() || 'N.A',
      bk: $('#sb').value.trim(),
      md: $('#sy').value,
      mon: HR.MF[m - 1] + ' ' + y,
      mf: HR.MF[m - 1] + '_' + y,
      dw,
      fixed,
      E: [['Basic', HR.r2(bs)], ['HRA', HR.r2(hra)], ['Overtime', HR.r2(ot)], ['Medical', HR.r2(md)], ['Other', HR.r2(ot2)], ['BONUS', HR.r2(bn)]],
      D: [['Provident Fund', HR.r2(pf)], ['ESIC', HR.r2(es)], ['Profession tax', HR.r2(pt)], ['Labour Welfare Fund', HR.r2(lw)], ['Insurance', HR.r2(ins)], ['TDS', HR.r2(td)]],
      gross: HR.r2(gross),
      ded: HR.r2(ded),
      net: HR.r2(gross - ded)
    };
  }

  function calcAndPreview() {
    const fixed = $('#st').value === 'fixed';
    $('#lr').hidden = fixed;
    $('#lj').hidden = !fixed;
    $('#h1').disabled = !fixed;
    $('#lb').textContent = fixed ? 'Basic (fixed monthly)' : 'Basic (days x rate)';
    const p = readFormData();
    if (!fixed) $('#h1').value = p.E[0][1];
    const A = (n) => (n ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-');

    $('#sv').innerHTML = `
      <div class="ps-paper">
        <div style="text-align:center;margin-bottom:8px">
          <img src="${HR.LOGO}" alt="Company Logo" style="height:44px">
          <div style="font-size:16px;font-weight:700">${HR.E(HR.CO.n)}</div>
          <div style="font-size:11px;text-decoration:underline;margin-bottom:6px">${HR.E(HR.CO.a)}</div>
          <div style="font-size:14px;font-weight:700">Pay Slip for the Month of ${HR.E(p.mon)}</div>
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
            ${p.E.map((e, i) => `<tr><td>${HR.E(e[0])}</td><td class="num">${A(e[1])}</td><td>${HR.E(p.D[i][0])}</td><td class="num">${A(p.D[i][1])}</td></tr>`).join('')}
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
    d.addImage(HR.LOGO, 'PNG', 90, 12, 30, 20.8);
    d.setFont('helvetica', 'bold');
    d.setFontSize(15);
    T(HR.CO.n, 105, 40, { align: 'center' });
    d.setFontSize(8);
    const al = d.splitTextToSize(HR.CO.a, W - 8);
    al.forEach((s, i) => {
      const yLine = 45.5 + i * 4, tw = d.getTextWidth(s);
      T(s, 105, yLine, { align: 'center' });
      d.line(105 - tw / 2, yLine + 0.8, 105 + tw / 2, yLine + 0.8);
    });
    const ty = 45.5 + al.length * 4 + 4.5;
    d.setFontSize(13);
    T('Pay Slip for the Month of ' + p.mon, 105, ty, { align: 'center' });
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
    p.E.forEach((e, i) => {
      T(e[0], X + 1.5, y + 3.9);
      T(A(e[1]), c[1] + 1.5, y + 3.9);
      T(p.D[i][0], c[2] + 1.5, y + 3.9);
      T(A(p.D[i][1]), c[3] + 1.5, y + 3.9);
      y += 5.5;
      hl(y);
    });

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
    const msg = 'rotostat-payslip|' + pin;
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
    ['#sd', '#sr', '#h1', '#h2', '#h3', '#h4', '#h5', '#h6', '#d1', '#d2', '#d3', '#d4'].forEach((s) => { $(s).value = 0; });
    $('#sem').value = '';
    HR.say('#sms', '');
    calcAndPreview();
  }

  function init() {
    if (!$('#sm').value) $('#sm').value = $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    $('#ssu').onchange = populateEmployees;
    $('#sem').onchange = fillFromMaster;
    $('#ps-from-pay').onclick = pullFromPayroll;
    $('#sdl').onclick = downloadPayslip;
    $('#scl').onclick = clearForm;
    document.querySelectorAll('#v-ps input, #v-ps select').forEach((e) => {
      e.addEventListener('input', calcAndPreview);
      e.addEventListener('change', calcAndPreview);
    });
    calcAndPreview();
  }

  HR.payslip = {
    init,
    refresh: () => { populateSuppliers(); calcAndPreview(); },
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
