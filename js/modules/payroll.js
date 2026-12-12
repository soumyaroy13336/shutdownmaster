(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let PY = { rate: {}, adj: {} };
  try {
    const saved = JSON.parse(localStorage.getItem('pay-v1') || 'null');
    if (saved) Object.assign(PY, saved);
  } catch (e) {}

  function save() {
    HR.saveLS('pay-v1', PY, '#m13');
  }

  function payList(supSelectorId = '#pyv') {
    const D = HR.D;
    if (!D) return [];
    const v = $(supSelectorId).value;
    if (v === '') return [];
    let rows = v === '*' ? [...D.rows].sort((a, b) => HR.ord(HR.key(a[D.sc]), HR.key(b[D.sc]))) : (HR.G.get(v.slice(1)) || []);
    if ($('#py-act')?.checked) rows = rows.filter((r) => !HR.isExitedRow(r, D));
    return rows;
  }

  function computeForRow(r, monthOverride) {
    const D = HR.D;
    const AT = HR.attendance?.getAll() || {};
    const atK = HR.attendance?.atK || ((row) => String(row[D.fe] ?? ''));
    const n = (id) => +$(id)?.value || 0;
    const m = monthOverride || $('#pym').value;
    const k = atK(r);
    const q = HR.r2;

    let days = 0, ot = 0, marked = 0;
    for (let d = 1; d <= 31; d++) {
      const a = AT[m + '-' + String(d).padStart(2, '0')]?.[k];
      if (!a) continue;
      if (a[0]) marked++;
      ot += +a[1] || 0;
      days += {
        P: 1,
        HD: 0.5,
        WO: $('#pyw')?.checked ? 1 : 0,
        H: $('#pyd')?.checked ? 1 : 0,
        L: $('#pyx')?.checked ? 1 : 0
      }[a[0]] || 0;
    }

    const col = D.dr;
    const rate = +(PY.rate[k] ?? (col < 0 ? 0 : r[col])) || 0;
    const [adv, oth] = PY.adj[m]?.[k] || [0, 0];
    const basic = q(days * rate);
    const hpd = n('#pyh') || 8;
    const otMult = n('#pyo') || 2;
    const otp = q(hpd ? (ot * rate / hpd) * otMult : 0);
    const gross = q(basic + otp);

    const pfCap = Math.min(basic, n('#pyc') || 25000);
    const pf = q($('#pyf')?.checked ? (pfCap * (n('#pyp') || 12)) / 100 : 0);
    const esicMax = n('#pyl') || 21000;
    const esicEligible = $('#pyg')?.checked && gross > 0 && gross <= esicMax;
    const es = q(esicEligible ? (gross * (n('#pye') || 0.75)) / 100 : 0);

    // Employer statutory shares for Statutory Payroll Register
    const erPf = q($('#pyf')?.checked && pf > 0 ? pfCap * 0.12 : 0);
    const erEpf = q(erPf * (3.67 / 12));
    const erEps = q(erPf - erEpf);
    const erEsic = q(esicEligible ? gross * 0.0325 : 0);
    const net = q(gross - pf - es - (+adv || 0) - (+oth || 0));
    const ctc = q(gross + erPf + erEsic);

    return { k, marked, days, ot, rate, basic, otp, gross, pf, es, adv: +adv || 0, oth: +oth || 0, net, erPf, erEpf, erEps, erEsic, ctc };
  }

  const pyH = ['Paid days', 'OT hours', 'Day rate', 'Basic', 'OT amount', 'Gross', 'PF', 'ESIC', 'Advance', 'Other ded.', 'Net pay'];
  const pyF = ['days', 'ot', 'rate', 'basic', 'otp', 'gross', 'pf', 'es', 'adv', 'oth', 'net'];

  function refreshSelectors() {
    if (!HR.D) return;
    const opts = '<option value="">Choose supplier</option><option value="*">All suppliers</option>' +
      [...HR.G.keys()].sort(HR.ord).map((k) => `<option value="=${HR.E(k)}">${HR.E(HR.lab(k))}</option>`).join('');
    ['#pyv', '#reg-sup'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      const old = el.value;
      el.innerHTML = opts;
      el.value = old;
      if (el.selectedIndex < 0) el.value = '';
    });
    const ym = new Date().toISOString().slice(0, 7);
    if (!$('#pym').value) $('#pym').value = ym;
    if ($('#reg-m') && !$('#reg-m').value) $('#reg-m').value = $('#pym').value;
    renderPayroll();
    renderRegister();
  }

  function renderPayroll() {
    const D = HR.D;
    if (!D) return;
    const L = payList('#pyv');
    $('#pyt').innerHTML = L.length
      ? `<table><thead><tr><th>Name</th><th>Trade</th>${pyH.map((h) => `<th class="num">${h}</th>`).join('')}</tr></thead><tbody>` +
        L.map((r) => {
          const c = computeForRow(r);
          return `<tr data-k="${HR.E(c.k)}"><td><b>${HR.E(D.fn >= 0 ? (r[D.fn] ?? '') : '')}</b><br><small class="mu">${HR.E(D.fe >= 0 ? (r[D.fe] ?? '') : '')}</small></td><td>${HR.E(D.tc >= 0 ? (r[D.tc] ?? '') : '')}</td>` +
            pyF.map((x) => (['rate', 'adv', 'oth'].includes(x)
              ? `<td><input type="number" min="0" data-f="${x}" aria-label="${x}" style="width:86px" value="${c[x]}"></td>`
              : `<td class="num" data-c="${x}">${c[x]}</td>`
            )).join('') + '</tr>';
        }).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">Choose a supplier above to calculate monthly payroll from attendance.</p>';
    updateSummary();
  }

  function updateSummary() {
    const C = payList('#pyv').map((r) => computeForRow(r));
    const n = (f) => C.filter(f).length;
    $('#pyn').textContent = C.length
      ? `Employees ${HR.N(C.length)} | Net total ${HR.RS(C.reduce((t, c) => t + c.net, 0))} | No attendance ${n((c) => !c.marked)} | No day rate ${n((c) => !c.rate)} | Negative net ${n((c) => c.net < 0)}`
      : 'Choose a supplier to start.';
    $('#pyr').disabled = $('#pyrp').disabled = $('#pyb').disabled = $('#py-zip').disabled = !C.length;
  }

  function renderRegister() {
    const D = HR.D;
    if (!D || !$('#reg-tbl')) return;
    const m = $('#reg-m').value || $('#pym').value;
    const v = $('#reg-sup').value;
    const L = v === '' ? [] : payList('#reg-sup');
    if (!L.length) {
      $('#reg-kpi').innerHTML = '';
      $('#reg-tbl').innerHTML = '<p class="mu" style="padding:14px">Choose a supplier above to generate the Statutory Wage &amp; CTC Register.</p>';
      $('#reg-xl').disabled = $('#reg-pdf').disabled = true;
      $('#reg-all-xl').disabled = !D.rows.length;
      return;
    }

    const calcs = L.map((r) => ({ r, c: computeForRow(r, m) }));
    const sum = (fn) => HR.r2(calcs.reduce((t, x) => t + fn(x.c), 0));
    const totGross = sum((c) => c.gross);
    const totEmpPf = sum((c) => c.pf);
    const totErPf = sum((c) => c.erPf);
    const totEmpEsic = sum((c) => c.es);
    const totErEsic = sum((c) => c.erEsic);
    const totNet = sum((c) => c.net);
    const totCtc = sum((c) => c.ctc);

    $('#reg-kpi').innerHTML = [
      ['Headcount', HR.N(L.length)],
      ['Gross Wages', HR.RS(totGross)],
      ['Total PF (Emp + Er)', HR.RS(totEmpPf + totErPf)],
      ['Total ESIC (Emp + Er)', HR.RS(totEmpEsic + totErEsic)],
      ['Net Payable', HR.RS(totNet)],
      ['Total Employer CTC', HR.RS(totCtc)]
    ].map(([a, b]) => `<div class="k"><b>${b}</b><span>${a}</span></div>`).join('');

    $('#reg-tbl').innerHTML = `<table><thead><tr><th>Sr</th><th>EP No</th><th>Name</th><th>UAN</th><th class="num">Days</th><th class="num">Gross</th><th class="num">Emp PF</th><th class="num">Er EPF</th><th class="num">Er EPS</th><th class="num">Emp ESIC</th><th class="num">Er ESIC</th><th class="num">Net Pay</th><th class="num">Employer CTC</th></tr></thead><tbody>` +
      calcs.map(({ r, c }, idx) => `<tr><td>${idx + 1}</td><td>${HR.E(D.fe >= 0 ? (r[D.fe] ?? '') : '')}</td><td><b>${HR.E(D.fn >= 0 ? (r[D.fn] ?? '') : '')}</b></td><td>${HR.E(D.fu >= 0 ? (r[D.fu] ?? '') : '')}</td><td class="num">${c.days}</td><td class="num">${HR.axA(c.gross)}</td><td class="num">${HR.axA(c.pf)}</td><td class="num">${HR.axA(c.erEpf)}</td><td class="num">${HR.axA(c.erEps)}</td><td class="num">${HR.axA(c.es)}</td><td class="num">${HR.axA(c.erEsic)}</td><td class="num"><b>${HR.axA(c.net)}</b></td><td class="num">${HR.axA(c.ctc)}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td></td><td colspan="4">Grand Total (${HR.N(L.length)})</td><td class="num">${HR.axA(totGross)}</td><td class="num">${HR.axA(totEmpPf)}</td><td class="num">${HR.axA(sum((c) => c.erEpf))}</td><td class="num">${HR.axA(sum((c) => c.erEps))}</td><td class="num">${HR.axA(totEmpEsic)}</td><td class="num">${HR.axA(totErEsic)}</td><td class="num">${HR.axA(totNet)}</td><td class="num">${HR.axA(totCtc)}</td></tr></tfoot></table>`;

    $('#reg-xl').disabled = $('#reg-pdf').disabled = false;
    $('#reg-all-xl').disabled = false;
  }

  function regRowsFor(list, month) {
    const D = HR.D;
    const hd = ['Sr', 'EP No', 'Emp Name', 'Supplier', 'UAN', 'Paid Days', 'OT Hrs', 'Rate', 'Basic', 'OT Amt', 'Gross', 'Emp PF', 'Er EPF (3.67%)', 'Er EPS (8.33%)', 'Emp ESIC', 'Er ESIC (3.25%)', 'Adv + Other', 'Net Pay', 'Employer CTC'];
    const rows = list.map((r, idx) => {
      const c = computeForRow(r, month);
      return [idx + 1, D.fe >= 0 ? (r[D.fe] ?? '') : '', D.fn >= 0 ? (r[D.fn] ?? '') : '', HR.lab(HR.key(r[D.sc])), D.fu >= 0 ? (r[D.fu] ?? '') : '', c.days, c.ot, c.rate, c.basic, c.otp, c.gross, c.pf, c.erEpf, c.erEps, c.es, c.erEsic, HR.r2(c.adv + c.oth), c.net, c.ctc];
    });
    return { hd, rows };
  }

  async function buildBulkPayslipZip(pin) {
    const ok = await HR.payslip.verifyPin(pin);
    if (!ok) throw new Error('Incorrect PIN. Bulk payslip export denied.');

    const D = HR.D;
    const L = payList('#pyv');
    const m = $('#pym').value;
    const [y, mo] = m.split('-').map(Number);
    const Z = new w.JSZip();
    let count = 0;

    for (const r of L) {
      const c = computeForRow(r, m);
      if (!c.days && !c.gross) continue;
      HR.say('#m13', `Generating payslip ${++count} (${r[D.fn] || ''})...`);
      await HR.tick();
      const sup = HR.slug(HR.lab(HR.key(r[D.sc])), 'Supplier');
      const empNm = String(D.fn >= 0 ? (r[D.fn] ?? '') : 'Employee').trim();
      const ep = String(D.fe >= 0 ? (r[D.fe] ?? '') : '').trim();
      const p = {
        nm: empNm,
        dg: D.tc >= 0 ? String(r[D.tc] ?? '') : '',
        aa: D.fa >= 0 ? String(r[D.fa] ?? '') : '',
        ua: D.fu >= 0 ? (String(r[D.fu] ?? '') || '-') : '-',
        es: D.es >= 0 ? (String(r[D.es] ?? '') || 'N.A') : 'N.A',
        bk: D.ba >= 0 ? String(r[D.ba] ?? '') : '',
        md: 'Transfer',
        mon: HR.MF[mo - 1] + ' ' + y,
        mf: HR.MF[mo - 1] + '_' + y,
        dw: c.days,
        fixed: false,
        E: [['Basic', c.basic], ['HRA', 0], ['Overtime', c.otp], ['Medical', 0], ['Other', 0], ['BONUS', 0]],
        D: [['Provident Fund', c.pf], ['ESIC', c.es], ['Profession tax', 0], ['Labour Welfare Fund', 0], ['Insurance', 0], ['TDS', HR.r2(c.adv + c.oth)]],
        gross: c.gross,
        ded: HR.r2(c.pf + c.es + c.adv + c.oth),
        net: c.net
      };
      Z.file(`${sup}/${HR.slug(empNm + '_' + ep)}.pdf`, HR.payslip.buildPdfBlob(p));
    }
    if (!count) throw new Error('No employees have attendance marks or gross earnings for ' + m + '.');
    return Z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  function openBulkPinModal() {
    $('#pin-modal-input').value = '';
    HR.say('#pin-modal-msg', '');
    $('#pin-modal').hidden = false;
    setTimeout(() => $('#pin-modal-input').focus(), 25);
  }

  async function submitBulkPin() {
    const pin = $('#pin-modal-input').value;
    if (!pin) return HR.say('#pin-modal-msg', 'Please enter your PIN.', 1);
    const ok = await HR.payslip.verifyPin(pin);
    if (!ok) {
      $('#pin-modal-input').value = '';
      return HR.say('#pin-modal-msg', 'Incorrect PIN. Please try again.', 1);
    }
    $('#pin-modal').hidden = true;
    HR.xo('#m13', HR.D.base + '_Payslips_' + $('#pym').value + '.zip', () => buildBulkPayslipZip(pin));
  }

  function init() {
    $('#pys').onchange = () => { renderPayroll(); renderRegister(); };
    ['#pyw', '#pyd', '#pyx', '#pyf', '#pyg', '#py-act'].forEach((id) => {
      $(id).onchange = () => { renderPayroll(); renderRegister(); };
    });

    $('#pyt').onchange = (e) => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const k = tr.dataset.k, m = $('#pym').value, v = Math.max(0, +e.target.value || 0), f = e.target.dataset.f;
      if (f === 'rate') PY.rate[k] = v;
      else {
        const a = ((PY.adj[m] || (PY.adj[m] = {}))[k] ||= [0, 0]);
        a[f === 'adv' ? 0 : 1] = v;
      }
      save();
      const row = payList('#pyv').find((r) => HR.attendance.atK(r) === k);
      if (row) {
        const c = computeForRow(row);
        tr.querySelectorAll('[data-c]').forEach((td) => { td.textContent = c[td.dataset.c]; });
      }
      updateSummary();
      renderRegister();
    };

    $('#pyr').onclick = () => {
      const D = HR.D;
      const rows = payList('#pyv').map((r, i) => {
        const c = computeForRow(r);
        return [i + 1, r[D.fe] ?? '', r[D.fn] ?? '', HR.lab(HR.key(r[D.sc])), ...pyF.map((x) => c[x])];
      });
      HR.xo('#m13', D.base + '_Salary_Register_' + $('#pym').value + '.xlsx', () => HR.xl(['Sr No', 'Ep Number', 'Emp Name', 'Supplier', ...pyH], rows, 'Salary_Register'));
    };

    $('#pyrp').onclick = () => {
      const D = HR.D;
      const rows = payList('#pyv').map((r, i) => {
        const c = computeForRow(r);
        return [i + 1, r[D.fe] ?? '', r[D.fn] ?? '', HR.lab(HR.key(r[D.sc])), ...pyF.map((x) => c[x])];
      });
      HR.xo('#m13', D.base + '_Salary_Register_' + $('#pym').value + '.pdf', () => HR.pdf('Monthly Salary Register - ' + $('#pym').value, `${HR.N(rows.length)} employees | ${HR.meta()}`, ['Sr', 'EP', 'Emp Name', 'Supplier', ...pyH], rows, { signature: true }));
    };

    $('#pyb').onclick = () => {
      const D = HR.D;
      const rows = payList('#pyv').map((r) => [r, computeForRow(r).net]).filter((x) => x[1] > 0).map(([r, net], i) => [
        i + 1,
        r[D.fn] ?? '',
        HR.lab(HR.key(r[D.sc])),
        D.ba < 0 ? '' : String(r[D.ba] ?? ''),
        D.bf < 0 ? '' : String(r[D.bf] ?? ''),
        D.bn < 0 ? '' : String(r[D.bn] ?? ''),
        net
      ]);
      if (!rows.length) return HR.say('#m13', 'No employee has net pay above zero.', 1);
      HR.xo('#m13', D.base + '_Bank_Statement_' + $('#pym').value + '.xlsx', () => HR.xl(['Sr No', 'Emp Name', 'Supplier', 'Account number', 'IFSC', 'Bank Name', 'Net pay'], rows, 'Bank_Advice'));
    };

    $('#py-zip').onclick = openBulkPinModal;
    $('#pin-confirm').onclick = submitBulkPin;
    $('#pin-cancel').onclick = $('#pin-close').onclick = () => { $('#pin-modal').hidden = true; };
    $('#pin-modal').onclick = (e) => { if (e.target.id === 'pin-modal') $('#pin-modal').hidden = true; };
    $('#pin-modal-input').onkeydown = (e) => { if (e.key === 'Enter') submitBulkPin(); };
    $('#py-to-reg').onclick = () => { w.location.hash = 'register'; };

    // Statutory Payroll Register bindings
    $('#reg-sup').onchange = renderRegister;
    $('#reg-m').onchange = () => { $('#pym').value = $('#reg-m').value; renderRegister(); };
    $('#reg-xl').onclick = () => {
      const m = $('#reg-m').value;
      const tbl = regRowsFor(payList('#reg-sup'), m);
      HR.xo('#m-reg', HR.D.base + '_Statutory_Register_' + m + '.xlsx', () => HR.xl(tbl.hd, tbl.rows, 'Statutory_Register'));
    };
    $('#reg-pdf').onclick = () => {
      const m = $('#reg-m').value;
      const tbl = regRowsFor(payList('#reg-sup'), m);
      HR.xo('#m-reg', HR.D.base + '_Statutory_Register_' + m + '.pdf', () => HR.pdf('Statutory Payroll Register - ' + m, `${HR.N(tbl.rows.length)} employees | ${HR.meta()}`, tbl.hd, tbl.rows, { signature: true }));
    };
    $('#reg-all-xl').onclick = () => {
      const m = $('#reg-m').value;
      const sheets = [...HR.G.keys()].sort(HR.ord).map((k) => {
        const list = (HR.G.get(k) || []).filter((r) => !$('#py-act')?.checked || !HR.isExitedRow(r, HR.D));
        const tbl = regRowsFor(list, m);
        return { name: HR.lab(k), headers: tbl.hd, rows: tbl.rows };
      }).filter((s) => s.rows.length);
      if (!sheets.length) return HR.say('#m-reg', 'No rows to export.', 1);
      HR.xo('#m-reg', HR.D.base + '_All_Suppliers_Statutory_Register_' + m + '.xlsx', () => HR.xlMulti(sheets));
    };
  }

  HR.payroll = {
    init,
    refresh: refreshSelectors,
    computeForRow,
    getData: () => PY,
    mergeData: (p) => {
      if (p?.rate) Object.assign(PY.rate, p.rate);
      if (p?.adj) Object.assign(PY.adj, p.adj);
      save();
      renderPayroll();
      renderRegister();
    }
  };
})(window);
