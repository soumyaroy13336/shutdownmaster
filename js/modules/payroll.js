(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const DEFAULTS = {
    hrs: 8, otMult: 2, pfPct: 12, pfCap: 25000, esicPct: 0.75, esicCap: 21000,
    pWO: false, pH: false, pL: false, fPF: true, fESIC: true
  };

  function loadPayStore() {
    const raw = HR.loadLS('pay-v1', {});
    const py = raw && typeof raw === 'object' ? raw : {};
    if (!py.rate) py.rate = {};
    if (!py.adj) py.adj = {};
    if (!py.rateHistory) py.rateHistory = {};
    if (!py.locked) py.locked = {};
    if (!py.batches) py.batches = {};
    if (!py.utr) py.utr = {};
    if (!py.revisions) py.revisions = {};
    if (!py.rules) py.rules = { ...DEFAULTS };
    return py;
  }

  let PY = loadPayStore();

  function save() {
    return HR.saveLS('pay-v1', PY, '#m13');
  }

  const pid = () => HR.getProjectId();

  function getRules() {
    const hasDom = $('#pyh') && $('#pyf');
    if (hasDom) {
      return {
        hrs: +$('#pyh').value || 8,
        otMult: +$('#pyo').value || 0,
        pfPct: +$('#pyp').value || 0,
        pfCap: +$('#pyc').value || 0,
        esicPct: +$('#pye').value || 0,
        esicCap: +$('#pyl').value || 0,
        pWO: !!$('#pyw').checked,
        pH: !!$('#pyd').checked,
        pL: !!$('#pyx').checked,
        fPF: !!$('#pyf').checked,
        fESIC: !!$('#pyg').checked
      };
    }
    return { ...DEFAULTS, ...(PY.rules || {}) };
  }

  function persistRules() {
    PY.rules = getRules();
    save();
  }

  function applyRulesToDom(r) {
    if (!$('#pyh')) return;
    $('#pyh').value = r.hrs;
    $('#pyo').value = r.otMult;
    $('#pyp').value = r.pfPct;
    $('#pyc').value = r.pfCap;
    $('#pye').value = r.esicPct;
    $('#pyl').value = r.esicCap;
    $('#pyw').checked = !!r.pWO;
    $('#pyd').checked = !!r.pH;
    $('#pyx').checked = !!r.pL;
    $('#pyf').checked = r.fPF !== false;
    $('#pyg').checked = r.fESIC !== false;
  }

  function getLockedMonth(m) {
    const p = pid();
    return PY.locked?.[p]?.[m] || null;
  }

  function getAdj(p, m, uid, r) {
    const scoped = PY.adj?.[p]?.[m]?.[uid];
    if (Array.isArray(scoped)) return scoped;
    if (p === 'default' && HR.D) {
      const legacyKey = (HR.D.fe >= 0 ? String(r[HR.D.fe] ?? '').trim() : '') || [HR.D.fn >= 0 ? r[HR.D.fn] : '', r[HR.D.sc]].map((x) => HR.key(x ?? '')).join('|');
      const leg = PY.adj?.[m]?.[legacyKey];
      if (Array.isArray(leg)) return leg;
    }
    return [0, 0];
  }

  function setAdj(p, m, uid, adv, oth) {
    if (!PY.adj[p]) PY.adj[p] = {};
    if (!PY.adj[p][m]) PY.adj[p][m] = {};
    PY.adj[p][m][uid] = [adv, oth];
  }

  function getEffectiveRate(r, rowIdx, m) {
    const D = HR.D;
    const p = pid();
    const uid = HR.getRowUid(r, rowIdx);
    const hist = PY.rateHistory?.[uid];
    if (hist && typeof hist === 'object') {
      const eligible = Object.keys(hist).filter((em) => em <= m).sort();
      if (eligible.length) return +hist[eligible[eligible.length - 1]] || 0;
    }
    if (p === 'default' && D) {
      const legKey = (D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '') || [D.fn >= 0 ? r[D.fn] : '', r[D.sc]].map((x) => HR.key(x ?? '')).join('|');
      if (PY.rate[legKey] != null) return +PY.rate[legKey] || 0;
    }
    const col = D ? (D.dr >= 0 ? D.dr : HR.fx(/(day|daily)\s*(rate|wage)|rate\s*(per|\/)\s*day|^rate$/i)) : -1;
    return col >= 0 ? (+r[col] || 0) : 0;
  }

  function setEffectiveRate(r, rowIdx, m, val) {
    const uid = HR.getRowUid(r, rowIdx);
    const oldVal = getEffectiveRate(r, rowIdx, m);
    if (!PY.rateHistory[uid]) PY.rateHistory[uid] = {};
    PY.rateHistory[uid][m] = +val || 0;
    if (oldVal !== (+val || 0)) {
      const D = HR.D;
      const ep = D && D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '-';
      const nm = D && D.fn >= 0 ? String(r[D.fn] ?? '').trim() : '-';
      HR.audit('RATE_CHANGE', `${nm} (EP ${ep})`, oldVal, +val || 0, `Effective from ${m}`);
    }
    save();
  }

  function hasMonthActivity(r, rowIdx, m) {
    const p = pid();
    const uid = HR.getRowUid(r, rowIdx);
    const dim = HR.daysInMonth(m);
    for (let d = 1; d <= dim; d++) {
      const ds = `${m}-${String(d).padStart(2, '0')}`;
      const mk = HR.attendance?.getRowMark ? HR.attendance.getRowMark(r, rowIdx, ds) : null;
      if (mk && (mk[0] || mk[1])) return true;
    }
    const [adv, oth] = getAdj(p, m, uid, r);
    return !!(adv || oth || getLockedMonth(m)?.snapshots?.[uid]);
  }

  function payList(monthOverride, ignoreSupFilter = false) {
    const D = HR.D;
    if (!D) return [];
    const m = monthOverride || $('#pym')?.value || new Date().toISOString().slice(0, 7);
    const sup = ignoreSupFilter ? '*' : ($('#pyv')?.value || '*');
    const act = $('#py-act')?.checked ?? true;
    const end = new Date(+m.slice(0, 4), +m.slice(5, 7), 0);

    let list = sup === '*' ? D.rows : (HR.G.get(sup) || []);
    return list.filter((r) => {
      const idx = D.rows.indexOf(r);
      if (D.fo >= 0 && r[D.fo]) {
        const doj = HR.parseDateSmart(r[D.fo]);
        if (doj && doj > end) return false;
      }
      if (!act) return true;
      if (!HR.isExitedBeforeMonth(r, D, m)) return true;
      return hasMonthActivity(r, idx, m);
    });
  }

  function computeForRow(r, monthOverride, opts = {}) {
    const D = HR.D;
    const p = pid();
    const rowIdx = D ? D.rows.indexOf(r) : -1;
    const uid = HR.getRowUid(r, rowIdx);
    const m = monthOverride || $('#pym')?.value || new Date().toISOString().slice(0, 7);

    const lockObj = !opts.ignoreLock ? getLockedMonth(m) : null;
    if (lockObj && lockObj.snapshots && lockObj.snapshots[uid]) {
      return { ...lockObj.snapshots[uid], k: uid, locked: true, revision: lockObj.revision || 1 };
    }

    const rules = opts.rules || getRules();
    const dim = HR.daysInMonth(m);
    let days = 0, ot = 0, marked = 0;

    for (let d = 1; d <= dim; d++) {
      const ds = `${m}-${String(d).padStart(2, '0')}`;
      const x = HR.attendance?.getRowMark ? HR.attendance.getRowMark(r, rowIdx, ds) : null;
      if (x) {
        marked++;
        const s = x[0];
        if (s === 'P') days += 1;
        else if (s === 'HD') days += 0.5;
        else if (s === 'WO' && rules.pWO) days += 1;
        else if (s === 'H' && rules.pH) days += 1;
        else if (s === 'L' && rules.pL) days += 1;
        ot += +x[1] || 0;
      }
    }

    const rate = getEffectiveRate(r, rowIdx, m);
    const [adv, oth] = getAdj(p, m, uid, r);

    const basic = HR.r2(days * rate);
    const otp = rules.hrs > 0 ? HR.r2(ot * (rate / rules.hrs) * rules.otMult) : 0;
    const gross = HR.r2(basic + otp);
    const pfBase = Math.min(basic, rules.pfCap || Infinity);
    const pf = rules.fPF ? HR.r2(pfBase * (rules.pfPct / 100)) : 0;
    const es = rules.fESIC && gross > 0 && gross <= rules.esicCap ? HR.r2(gross * (rules.esicPct / 100)) : 0;
    const net = HR.r2(gross - pf - es - (+adv || 0) - (+oth || 0));

    const erEpf = rules.fPF ? HR.r2(pfBase * 0.0367) : 0;
    const erEps = rules.fPF ? HR.r2(pfBase * 0.0833) : 0;
    const erPf = HR.r2(erEpf + erEps);
    const erEsic = rules.fESIC && gross > 0 && gross <= rules.esicCap ? HR.r2(gross * 0.0325) : 0;
    const ctc = HR.r2(gross + erPf + erEsic);

    return {
      k: uid, marked, days, ot, rate, basic, otp, gross,
      pf, es, adv: +adv || 0, oth: +oth || 0, net,
      erPf, erEpf, erEps, erEsic, ctc,
      locked: false, revision: PY.revisions?.[p]?.[m] || 0
    };
  }

  function computePayslipModel(r, monthOverride, opts = {}) {
    const D = HR.D;
    const m = monthOverride || $('#pym')?.value || new Date().toISOString().slice(0, 7);
    const c = computeForRow(r, m, opts);
    const g = (i) => (D && i >= 0 ? String(r[i] ?? '').trim() : '');
    const mask = !!opts.maskPII || HR.getRole() === 'supervisor';
    const [y, mo] = m.split('-').map(Number);

    const aadRaw = g(D?.fa);
    const uanRaw = g(D?.fu) || '-';
    const bkRaw = g(D?.ba);

    return {
      nm: g(D?.fn) || 'Employee',
      dg: g(D?.tc) || '-',
      aa: mask && aadRaw ? HR.maskAadhaar(aadRaw) : (aadRaw || '-'),
      ua: mask && uanRaw !== '-' && uanRaw.length > 4 ? ('XXXXXXXX' + uanRaw.slice(-4)) : uanRaw,
      es: g(D?.es) || 'N.A',
      bk: mask && bkRaw ? HR.maskBank(bkRaw) : bkRaw,
      md: 'Transfer',
      mon: HR.MF[mo - 1] + ' ' + y,
      mf: HR.MF[mo - 1] + '_' + y,
      dw: c.days,
      fixed: false,
      E: [['Basic', c.basic], ['HRA', 0], ['Overtime', c.otp], ['Medical', 0], ['Other', 0], ['BONUS', 0]],
      D: [
        ['Provident Fund', c.pf],
        ['ESIC', c.es],
        ['Profession tax', 0],
        ['Labour Welfare Fund', 0],
        ['Insurance', 0],
        ['Advance', c.adv],
        ['Other Deduction', c.oth],
        ['TDS', 0]
      ],
      gross: c.gross,
      ded: HR.r2(c.pf + c.es + c.adv + c.oth),
      net: c.net,
      calc: c,
      locked: c.locked,
      revision: c.revision
    };
  }

  function renderLockAndBankBanner() {
    const D = HR.D;
    if (!D) return;
    const m = $('#pym')?.value || new Date().toISOString().slice(0, 7);
    const lockObj = getLockedMonth(m);
    const rev = lockObj?.revision || PY.revisions?.[pid()]?.[m] || 0;

    if ($('#py-lock-pill')) {
      $('#py-lock-pill').textContent = lockObj
        ? `Locked \u00B7 Approved Rev #${lockObj.revision || 1}`
        : (rev ? `Draft (Reopened \u00B7 Prev Rev #${rev})` : 'Draft / Editable');
      $('#py-lock-pill').className = 'pl ' + (lockObj ? 'ok' : 'in');
    }
    if ($('#py-lock-btn')) $('#py-lock-btn').hidden = !!lockObj;
    if ($('#py-reopen-btn')) $('#py-reopen-btn').hidden = !lockObj;

    // Gate rule inputs cleanly while locked
    ['#pyh', '#pyo', '#pyp', '#pyc', '#pye', '#pyl', '#pyw', '#pyd', '#pyx', '#pyf', '#pyg'].forEach((s) => {
      if ($(s)) $(s).disabled = !!lockObj;
    });

    // Live Bank Readiness preview on positive pay list
    const L = payList(m);
    const pos = L.map((r) => [r, computeForRow(r, m)]).filter((x) => x[1].net > 0);
    if (pos.length && HR.bank?.checkPayoutReadiness) {
      const rm = HR.bank.checkPayoutReadiness(pos.map((x) => x[0]));
      let okCnt = 0, okAmt = 0, holdCnt = 0, holdAmt = 0;
      pos.forEach(([r, c]) => {
        const res = rm.get(r);
        if (!res || res.ready) { okCnt++; okAmt += c.net; }
        else { holdCnt++; holdAmt += c.net; }
      });
      if ($('#py-bank-gate')) {
        $('#py-bank-gate').innerHTML = `Bank Gate: <b style="color:var(--ok)">${okCnt} Ready (${HR.RS(okAmt)})</b> &middot; <b style="color:${holdCnt ? 'var(--er)' : 'var(--mu)'}">${holdCnt} Review Hold (${HR.RS(holdAmt)})</b>`;
      }
    } else if ($('#py-bank-gate')) {
      $('#py-bank-gate').textContent = '';
    }
  }

  function renderPayroll() {
    const D = HR.D;
    if (!D) return;
    if (!$('#pym').value) $('#pym').value = $('#atm')?.value || $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    const L = payList();
    const m = $('#pym').value;
    const locked = !!getLockedMonth(m);
    renderLockAndBankBanner();

    if (!L.length) {
      $('#pyn').textContent = '0 employees match';
      $('#pyt').innerHTML = '<p class="mu" style="padding:14px">No employees match the selected supplier &amp; status filters.</p>';
      renderSettlementTable();
      return;
    }

    const dis = locked ? ' disabled' : '';
    const slice = L.slice(0, 100);
    $('#pyt').innerHTML = '<table><thead><tr><th>EP No</th><th>Emp Name</th><th>Trade</th><th class="num">Paid Days</th><th class="num">OT Hrs</th><th class="num">Daily Rate</th><th class="num">Gross</th><th class="num">PF</th><th class="num">ESIC</th><th class="num">Advance</th><th class="num">Other Ded</th><th class="num">Net Payable</th></tr></thead><tbody>' +
      slice.map((r) => {
        const rowIdx = D.rows.indexOf(r);
        const c = computeForRow(r, m);
        const fnfTag = HR.isExitedRow(r, D) ? ' <span class="pl wn">F&amp;F</span>' : '';
        return `<tr data-ridx="${rowIdx}"><td>${HR.E(D.fe >= 0 ? (r[D.fe] || '-') : '-')}</td><td>${HR.E(D.fn >= 0 ? r[D.fn] : '-')}${fnfTag}</td><td>${HR.E(D.tc >= 0 ? r[D.tc] : '')}</td>` +
          `<td class="num">${c.days}</td><td class="num">${c.ot || 0}</td>` +
          `<td><input class="pi" data-f="r" type="number" min="0" step="1" value="${c.rate}"${dis}></td>` +
          `<td class="num" data-c="g">${HR.RS(c.gross)}</td><td class="num" data-c="p">${HR.RS(c.pf)}</td><td class="num" data-c="e">${HR.RS(c.es)}</td>` +
          `<td><input class="pi" data-f="a" type="number" min="0" step="10" value="${c.adv || ''}"${dis}></td>` +
          `<td><input class="pi" data-f="o" type="number" min="0" step="10" value="${c.oth || ''}"${dis}></td>` +
          `<td class="num" data-c="n"><b>${HR.RS(c.net)}</b></td></tr>`;
      }).join('') + '</tbody></table>';

    updateSummary(L);
    renderSettlementTable();
  }

  function updateSummary(listOverride) {
    const D = HR.D;
    if (!D) return;
    const L = listOverride || payList();
    const m = $('#pym').value;
    let tg = 0, tn = 0, mk = 0;
    L.forEach((r) => {
      const c = computeForRow(r, m);
      tg += c.gross;
      tn += c.net;
      if (c.marked) mk++;
    });
    $('#pyn').textContent = `${HR.N(L.length)} employees${L.length > 100 ? ' (showing first 100 in table; export includes all)' : ''} | Attendance marked for ${HR.N(mk)} | Gross ${HR.RS(tg)} | Net payable ${HR.RS(tn)}`;
  }

  function renderRegister() {
    const D = HR.D;
    if (!D || !$('#reg-tbl')) return;
    const m = $('#reg-m').value || $('#pym').value || new Date().toISOString().slice(0, 7);
    const sup = $('#reg-sup').value || '*';
    const act = $('#py-act')?.checked ?? true;
    const end = new Date(+m.slice(0, 4), +m.slice(5, 7), 0);

    let L = sup === '*' ? D.rows : (HR.G.get(sup) || []);
    L = L.filter((r) => {
      const idx = D.rows.indexOf(r);
      if (D.fo >= 0 && r[D.fo]) {
        const doj = HR.parseDateSmart(r[D.fo]);
        if (doj && doj > end) return false;
      }
      return !act || !HR.isExitedBeforeMonth(r, D, m) || hasMonthActivity(r, idx, m);
    });

    let tGross = 0, tEmpPf = 0, tEmpEs = 0, tNet = 0, tErPf = 0, tErEs = 0, tCtc = 0;
    const regRows = L.map((r) => {
      const c = computeForRow(r, m);
      tGross += c.gross; tEmpPf += c.pf; tEmpEs += c.es; tNet += c.net;
      tErPf += c.erPf; tErEs += c.erEsic; tCtc += c.ctc;
      return { r, c };
    });

    const lockObj = getLockedMonth(m);
    $('#reg-kpi').innerHTML = [
      ['Workforce in Register', HR.N(L.length), lockObj ? `Locked Rev #${lockObj.revision}` : 'Live calculation'],
      ['Total Gross Wages', HR.RS(tGross), 'Basic + OT'],
      ['Employee Deductions', HR.RS(tEmpPf + tEmpEs), `PF ${HR.RS(tEmpPf)} \u00B7 ESIC ${HR.RS(tEmpEs)}`],
      ['Total Net Payable', HR.RS(tNet), 'To disburse'],
      ['Employer Statutory', HR.RS(tErPf + tErEs), `PF 12% ${HR.RS(tErPf)} \u00B7 ESIC 3.25% ${HR.RS(tErEs)}`],
      ['Total Employer CTC', HR.RS(tCtc), 'Gross + Er PF + Er ESIC']
    ].map(([l, v, s]) => `<div class="k"><b>${v}</b><span>${l}</span><small>${s}</small></div>`).join('');

    $('#reg-tbl').innerHTML = regRows.length
      ? `<table><thead><tr><th>EP No</th><th>Name</th><th>Supplier</th><th>Trade</th><th class="num">Days</th><th class="num">Basic</th><th class="num">OT</th><th class="num">Gross</th><th class="num">Emp PF</th><th class="num">Emp ESIC</th><th class="num">Adv+Oth</th><th class="num">Net Pay</th><th class="num">Er EPF+EPS</th><th class="num">Er ESIC</th><th class="num">CTC</th></tr></thead><tbody>` +
        regRows.slice(0, 100).map(({ r, c }) =>
          `<tr><td>${HR.E(D.fe >= 0 ? r[D.fe] || '-' : '-')}</td><td><b>${HR.E(D.fn >= 0 ? r[D.fn] : '-')}</b></td><td>${HR.E(HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')))}</td><td>${HR.E(D.tc >= 0 ? r[D.tc] : '-')}</td>` +
          `<td class="num">${c.days}</td><td class="num">${HR.RS(c.basic)}</td><td class="num">${HR.RS(c.otp)}</td><td class="num"><b>${HR.RS(c.gross)}</b></td>` +
          `<td class="num">${HR.RS(c.pf)}</td><td class="num">${HR.RS(c.es)}</td><td class="num">${HR.RS(c.adv + c.oth)}</td><td class="num"><b>${HR.RS(c.net)}</b></td>` +
          `<td class="num">${HR.RS(c.erPf)}</td><td class="num">${HR.RS(c.erEsic)}</td><td class="num"><b>${HR.RS(c.ctc)}</b></td></tr>`
        ).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">No records match for the selected supplier and month.</p>';

    HR.say('#m-reg', L.length > 100 ? `Showing first 100 of ${HR.N(L.length)} employees. Download Excel/PDF for complete register.` : '');
  }

  function regRowsFor(list, m) {
    const D = HR.D;
    return list.map((r, i) => {
      const c = computeForRow(r, m);
      return [
        i + 1, D.fe >= 0 ? (r[D.fe] ?? '') : '', D.fn >= 0 ? (r[D.fn] ?? '') : '',
        HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')), D.tc >= 0 ? (r[D.tc] ?? '') : '',
        c.days, c.ot, c.rate, c.basic, c.otp, c.gross,
        c.pf, c.es, c.adv, c.oth, c.net,
        c.erEpf, c.erEps, c.erPf, c.erEsic, c.ctc
      ];
    });
  }

  function buildHoldSplit(rows, m) {
    const D = HR.D;
    const pos = rows.map((r) => [r, computeForRow(r, m)]).filter((x) => x[1].net > 0);
    const readiness = HR.bank?.checkPayoutReadiness ? HR.bank.checkPayoutReadiness(pos.map((x) => x[0])) : new Map();
    const ready = [], hold = [];
    let readyAmt = 0, holdAmt = 0;

    pos.forEach(([r, c]) => {
      const chk = readiness.get(r);
      if (!chk || chk.ready) {
        ready.push({ r, c });
        readyAmt = HR.r2(readyAmt + c.net);
      } else {
        hold.push({ r, c, reason: chk.reasons, details: chk.details, fix: chk.suggestedIfsc });
        holdAmt = HR.r2(holdAmt + c.net);
      }
    });

    const totalPos = HR.r2(readyAmt + holdAmt);
    const diff = HR.r2(totalPos - (readyAmt + holdAmt));
    return { ready, hold, readyAmt, holdAmt, totalPos, diff, D };
  }

  function exportBankAdviceGate() {
    const D = HR.D;
    if (!D) return;
    if (!HR.canRole('bankAdvice')) return HR.say('#m13', 'Switch Role View to Accounts or Admin to export Bank Payment Advice.', 1);
    const m = $('#pym').value;
    const L = payList(m);
    const split = buildHoldSplit(L, m);
    if (!split.ready.length && !split.hold.length) {
      return HR.say('#m13', 'No employees with Net Payable > 0 in this selection.', 1);
    }

    const p = pid();
    if (!PY.batches[p]) PY.batches[p] = [];
    const seq = PY.batches[p].length + 1;
    const ymCompact = m.replace('-', '');
    const batchId = `BATCH-${ymCompact}-${String(seq).padStart(2, '0')}`;
    const batchRows = {};

    const readyRows = split.ready.map(({ r, c }, idx) => {
      const payRef = `PAY-${ymCompact}-${String(idx + 1).padStart(4, '0')}`;
      const ac = D.ba >= 0 ? String(r[D.ba] ?? '').trim() : '';
      const ifsc = D.bf >= 0 ? String(r[D.bf] ?? '').trim() : '';
      const nm = D.bp >= 0 && r[D.bp] ? r[D.bp] : (D.fn >= 0 ? r[D.fn] : '');
      const uid = HR.getRowUid(r);
      batchRows[payRef] = {
        payRef, uid, ep: D.fe >= 0 ? String(r[D.fe] ?? '') : '', name: String(nm),
        ac, ifsc, amount: c.net, supplier: HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')),
        status: 'Pending', utr: '', reason: ''
      };
      return [
        payRef, batchId, idx + 1, D.fe >= 0 ? (r[D.fe] ?? '') : '',
        D.fn >= 0 ? (r[D.fn] ?? '') : '', nm, ac, ifsc,
        D.bn >= 0 ? (r[D.bn] ?? '') : '', HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')),
        c.days, c.net, `SALARY ${m} (${payRef})`
      ];
    });

    const holdRows = split.hold.map(({ r, c, reason, details, fix }, idx) => [
      idx + 1,
      D.fe >= 0 ? (r[D.fe] ?? '') : '',
      D.fn >= 0 ? (r[D.fn] ?? '') : '',
      HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')),
      D.ba >= 0 ? (r[D.ba] ?? '') : '',
      D.bf >= 0 ? (r[D.bf] ?? '') : '',
      D.bn >= 0 ? (r[D.bn] ?? '') : '',
      c.net,
      reason,
      details,
      fix || ''
    ]);

    PY.batches[p].push({
      batchId, month: m, createdAt: new Date().toISOString(),
      readyCount: split.ready.length, holdCount: split.hold.length,
      readyAmount: split.readyAmt, holdAmount: split.holdAmt,
      rows: batchRows
    });
    save();
    HR.audit('BANK_ADVICE_EXPORT', `${batchId} (${m})`, '', `Ready: ${split.ready.length} (${HR.RS(split.readyAmt)}), Review Hold: ${split.hold.length} (${HR.RS(split.holdAmt)})`, 'Exported Ready vs Review split bank advice');
    renderSettlementTable();

    HR.xo('#m13', `Bank_Advice_${batchId}.xlsx`, () => HR.xlMulti([
      {
        name: 'Approved_Bank_Advice',
        headers: ['Payment Ref', 'Batch Ref', 'Sr No', 'EP No', 'Emp Name', 'Beneficiary Name', 'Account No', 'IFSC Code', 'Bank Name', 'Supplier', 'Paid Days', 'Net Payable', 'Narration'],
        rows: readyRows
      },
      {
        name: 'Hold_For_Review',
        headers: ['Sr No', 'EP No', 'Emp Name', 'Supplier', 'Account No', 'IFSC Code', 'Bank Name', 'Net Payable', 'Hold Reason', 'Audit Details', 'Suggested IFSC'],
        rows: holdRows.length ? holdRows : [['-', '-', 'No held rows', '-', '-', '-', '-', 0, 'All positive pay rows passed bank check', '', '']]
      },
      {
        name: 'Reconciliation_Summary',
        headers: ['Category', 'Employee Count', 'Amount (INR)'],
        rows: [
          ['Total Positive Net Pay', split.ready.length + split.hold.length, split.totalPos],
          ['Approved Ready (Bank Advice)', split.ready.length, split.readyAmt],
          ['Hold For Review (Excluded from Bank Advice)', split.hold.length, split.holdAmt],
          ['Reconciliation Difference (Positive - Ready - Hold)', 0, split.diff]
        ]
      }
    ]));
  }

  // Post-Export Bank Settlement & UTR Reconciliation
  let lastFollowUp = [];

  function renderSettlementTable() {
    const p = pid();
    const batches = PY.batches?.[p] || [];
    if (!$('#py-utr-tbl')) return;
    if (!batches.length) {
      $('#py-utr-tbl').innerHTML = '<p class="mu" style="padding:10px">Export a Bank Advice above first to start tracking Payment Refs &amp; UTR confirmations.</p>';
      if ($('#py-utr-xl')) $('#py-utr-xl').disabled = true;
      return;
    }

    lastFollowUp = [];
    const summaries = batches.slice().reverse().map((b) => {
      const list = Object.values(b.rows || {});
      let paidCnt = 0, paidAmt = 0, failCnt = 0, failAmt = 0, pendCnt = 0, pendAmt = 0;
      list.forEach((row) => {
        if (row.status === 'Paid') { paidCnt++; paidAmt = HR.r2(paidAmt + row.amount); }
        else if (row.status === 'Failed') {
          failCnt++; failAmt = HR.r2(failAmt + row.amount);
          lastFollowUp.push([b.batchId, row.payRef, row.ep, row.name, row.supplier, row.ac, row.amount, 'Failed', row.reason || 'Bank return', row.utr || '']);
        } else {
          pendCnt++; pendAmt = HR.r2(pendAmt + row.amount);
          lastFollowUp.push([b.batchId, row.payRef, row.ep, row.name, row.supplier, row.ac, row.amount, 'Pending Result', 'Awaiting UTR', '']);
        }
      });
      return { b, paidCnt, paidAmt, failCnt, failAmt, pendCnt, pendAmt };
    });

    const extraUnmatched = PY.utr?.[p]?.unmatched || [];
    extraUnmatched.forEach((u) => {
      lastFollowUp.push(['UNMATCHED', u.payRef || '-', '-', u.name || '-', '-', u.ac || '-', u.amount || 0, 'Unmatched Bank Entry', u.reason || 'Ref/Amount not matched in exported batch', u.utr || '']);
    });

    if ($('#py-utr-xl')) $('#py-utr-xl').disabled = lastFollowUp.length === 0;
    $('#py-utr-tbl').innerHTML = `<table><thead><tr><th>Batch Ref</th><th>Month</th><th class="num">Sent</th><th class="num">Paid (UTR)</th><th class="num">Failed</th><th class="num">Pending</th><th>Unmatched</th></tr></thead><tbody>` +
      summaries.map(({ b, paidCnt, paidAmt, failCnt, failAmt, pendCnt, pendAmt }) =>
        `<tr><td><b>${HR.E(b.batchId)}</b></td><td>${HR.E(b.month)}</td>` +
        `<td class="num">${HR.N(b.readyCount)} (${HR.RS(b.readyAmount)})</td>` +
        `<td class="num"><span class="pl ok">${paidCnt} &middot; ${HR.RS(paidAmt)}</span></td>` +
        `<td class="num">${failCnt ? `<span class="pl no">${failCnt} &middot; ${HR.RS(failAmt)}</span>` : '0'}</td>` +
        `<td class="num">${pendCnt ? `<span class="pl wn">${pendCnt} &middot; ${HR.RS(pendAmt)}</span>` : '0'}</td>` +
        `<td>${extraUnmatched.length ? `<span class="pl no">${extraUnmatched.length} unmatched</span>` : '<span class="mu">0</span>'}</td></tr>`
      ).join('') + '</tbody></table>';
  }

  async function importUtrExcel(f) {
    if (!f) return;
    if (!HR.canRole('utr')) return HR.say('#m-utr', 'Switch Role View to Accounts/Admin to import bank settlement returns.', 1);
    const p = pid();
    const batches = PY.batches?.[p] || [];
    if (!batches.length) return HR.say('#m-utr', 'No exported Bank Advice batch found for this project yet.', 1);

    HR.say('#m-utr', 'Reading bank return / UTR file...');
    await HR.tick();
    try {
      const wb = new w.ExcelJS.Workbook();
      await wb.xlsx.load(await f.arrayBuffer());
      const ws = wb.worksheets.find((s) => s.actualRowCount > 1);
      if (!ws) throw new Error('No data rows found in bank return file.');
      const nc = ws.columnCount;
      const rows = [];
      ws.eachRow((r) => {
        const a = [];
        for (let c = 1; c <= nc; c++) a.push(HR.nv(r.getCell(c).value));
        rows.push(a);
      });
      const hd = rows.shift().map((x) => String(x || '').trim());
      const find = (re, noRe) => hd.findIndex((h) => re.test(h) && !(noRe && noRe.test(h)));
      const cRef = find(/payment\s*ref|batch\s*row|^ref$/i);
      const cAc = find(/a\/c|account|acct/i);
      const cUtr = find(/utr|transaction\s*id|chq|bank\s*ref/i);
      const cSt = find(/status|result|state/i);
      const cRe = find(/reason|remark|fail/i);
      const cAmt = find(/amount|net|payable|amt/i);
      const cNm = find(/name|beneficiary/i);

      if (cRef < 0 && cAc < 0) throw new Error('Could not find a Payment Ref or Account No column in this file.');

      // Index all batch rows by PayRef and by ac+amount
      const byRef = new Map();
      const byAcAmt = new Map();
      batches.forEach((b) => {
        Object.values(b.rows || {}).forEach((row) => {
          byRef.set(row.payRef, row);
          const acClean = String(row.ac || '').replace(/\D/g, '');
          const amtKey = acClean + '|' + HR.r2(row.amount);
          if (!byAcAmt.has(amtKey)) byAcAmt.set(amtKey, []);
          byAcAmt.get(amtKey).push(row);
        });
      });

      if (!PY.utr[p]) PY.utr[p] = { seenKeys: {}, unmatched: [] };
      const unmatched = [];
      let matchedPaid = 0, matchedFail = 0, dupSkip = 0;

      rows.forEach((r) => {
        if (!r.some((v) => v !== '')) return;
        const payRef = cRef >= 0 ? String(r[cRef] ?? '').trim() : '';
        const ac = cAc >= 0 ? String(r[cAc] ?? '').replace(/\D/g, '') : '';
        const utr = cUtr >= 0 ? String(r[cUtr] ?? '').trim() : '';
        const stRaw = cSt >= 0 ? String(r[cSt] ?? '').trim().toLowerCase() : '';
        const reason = cRe >= 0 ? String(r[cRe] ?? '').trim() : '';
        const amt = cAmt >= 0 ? (+String(r[cAmt] ?? '').replace(/[,₹\s]/g, '') || 0) : 0;
        const nm = cNm >= 0 ? String(r[cNm] ?? '').trim() : '';

        const isFail = /fail|reject|return|bounce|dishon|error/.test(stRaw);
        const isPaid = !isFail && (/paid|success|credit|settled|clear|ok|utr/.test(stRaw) || !!utr);

        let target = payRef ? byRef.get(payRef) : null;
        if (!target && ac) {
          const candidates = (amt ? byAcAmt.get(ac + '|' + HR.r2(amt)) : null) || [...byRef.values()].filter((x) => x.ac.replace(/\D/g, '') === ac && x.status === 'Pending');
          if (candidates && candidates.length === 1) target = candidates[0];
        }

        if (!target) {
          unmatched.push({ payRef, ac, utr, amount: amt, name: nm, reason: reason || 'Not matched to exported row' });
          return;
        }

        const dedupSig = `${target.payRef}|${isFail ? 'Failed' : 'Paid'}|${utr}`;
        if ((target.status === 'Paid' && isPaid) || PY.utr[p].seenKeys[dedupSig]) {
          dupSkip++;
          return;
        }
        PY.utr[p].seenKeys[dedupSig] = true;

        if (isFail) {
          target.status = 'Failed';
          target.reason = reason || stRaw || 'Bank failed';
          target.utr = utr;
          matchedFail++;
        } else if (isPaid) {
          target.status = 'Paid';
          target.utr = utr || ('UTR-' + target.payRef);
          target.reason = '';
          matchedPaid++;
        } else {
          unmatched.push({ payRef: target.payRef, ac, utr, amount: amt || target.amount, name: target.name, reason: `Unclear status "${stRaw}"` });
        }
      });

      PY.utr[p].unmatched = unmatched;
      save();
      renderSettlementTable();
      HR.audit('BANK_UTR_IMPORT', f.name, '', `Paid: ${matchedPaid}, Failed: ${matchedFail}, Unmatched: ${unmatched.length}, Duplicates ignored: ${dupSkip}`, 'Imported Bank Settlement Result');
      HR.say('#m-utr', `Imported UTR results: ${matchedPaid} Confirmed Paid, ${matchedFail} Failed, ${unmatched.length} Unmatched (not counted as paid), ${dupSkip} duplicate rows skipped.`, matchedFail || unmatched.length ? 1 : 'ok');
    } catch (e) {
      HR.say('#m-utr', 'Could not import bank return: ' + (e && e.message || e), 1);
    }
  }

  async function buildBulkPayslipZip(pin, maskPII = false) {
    const D = HR.D;
    if (!D) return;
    if (!HR.payslip?.verifyPin) return;
    const ok = await HR.payslip.verifyPin(pin);
    if (!ok) throw new Error('Incorrect Payslip PIN. Please try again.');

    const m = $('#pym').value;
    const L = payList(m);
    if (!L.length) throw new Error('No employees in the current payroll selection.');

    const z = new w.JSZip();
    let count = 0;
    for (let i = 0; i < L.length; i++) {
      const r = L[i];
      const model = computePayslipModel(r, m, { maskPII });
      if (model.dw <= 0 && model.gross <= 0) continue;
      const sup = HR.slug(HR.lab(HR.key(D.sc >= 0 ? r[D.sc] : '')));
      const ep = HR.slug(D.fe >= 0 ? r[D.fe] : '');
      const blob = await HR.payslip.buildPdfBlob(model);
      z.file(`${sup}/${HR.slug(model.nm)}_${ep || (i + 1)}.pdf`, blob);
      count++;
      if (count % 15 === 0) await HR.tick();
    }
    if (!count) throw new Error('No employees with paid days > 0 in this month.');
    HR.audit('BULK_PAYSLIP_ZIP', `${m} (${count} slips)`, '', `Masked PII: ${!!maskPII}`, 'Generated bulk supplier payslip ZIP');
    return await z.generateAsync({ type: 'blob' });
  }

  function openBulkPinModal() {
    if (!HR.D) return;
    const m = $('#pin-modal');
    if (!m) return;
    $('#pin-modal-input').value = '';
    if ($('#pin-mask-pii')) $('#pin-mask-pii').checked = HR.getRole() === 'supervisor';
    HR.say('#pin-modal-msg', '');
    m.hidden = false;
    setTimeout(() => $('#pin-modal-input').focus(), 20);
  }

  async function submitBulkPin() {
    const pin = $('#pin-modal-input').value;
    if (!pin) return HR.say('#pin-modal-msg', 'Enter your Payslip PIN.', 1);
    const maskPII = !!$('#pin-mask-pii')?.checked;
    $('#pin-modal-msg').textContent = 'Generating ZIP Archive (please wait)...';
    $('#pin-confirm').disabled = true;
    try {
      const blob = await buildBulkPayslipZip(pin, maskPII);
      $('#pin-modal').hidden = true;
      HR.saveBlob(`Bulk_Payslips_${$('#pym').value}${maskPII ? '_Masked' : ''}.zip`, blob, '#m13');
      HR.toast('Bulk Payslip ZIP downloaded!', 'ok');
    } catch (e) {
      HR.say('#pin-modal-msg', e && e.message ? e.message : 'Failed to verify PIN.', 1);
    } finally {
      $('#pin-confirm').disabled = false;
    }
  }

  function lockActiveMonth() {
    const D = HR.D;
    if (!D) return;
    const m = $('#pym').value || new Date().toISOString().slice(0, 7);
    const pendingDrafts = HR.attendance?.countPendingDrafts ? HR.attendance.countPendingDrafts(m) : 0;
    if (pendingDrafts > 0) {
      return HR.say('#m13', `Cannot lock ${m}: ${pendingDrafts} unresolved mobile Field Attendance draft(s) exist for this month. Review & confirm or discard drafts in Attendance Register first.`, 1);
    }
    const p = pid();
    const list = payList(m, true);
    const rules = getRules();
    const snapshots = {};
    let totalNet = 0;

    list.forEach((r) => {
      const c = computeForRow(r, m, { ignoreLock: true, rules });
      snapshots[c.k] = {
        marked: c.marked, days: c.days, ot: c.ot, rate: c.rate,
        basic: c.basic, otp: c.otp, gross: c.gross, pf: c.pf, es: c.es,
        adv: c.adv, oth: c.oth, net: c.net, erPf: c.erPf, erEpf: c.erEpf,
        erEps: c.erEps, erEsic: c.erEsic, ctc: c.ctc
      };
      totalNet = HR.r2(totalNet + c.net);
    });

    if (!PY.revisions[p]) PY.revisions[p] = {};
    const rev = (PY.revisions[p][m] || 0) + 1;
    PY.revisions[p][m] = rev;
    if (!PY.locked[p]) PY.locked[p] = {};
    PY.locked[p][m] = {
      month: m,
      revision: rev,
      lockedAt: new Date().toISOString(),
      rules,
      totalNet,
      workerCount: list.length,
      snapshots
    };
    save();
    HR.audit('PAYROLL_MONTH_LOCK', `${m} (${p})`, 'Draft', `Locked Rev #${rev} (Net ${HR.RS(totalNet)})`, 'Month approved & snapshot frozen');
    renderPayroll();
    renderRegister();
    HR.payslip?.refresh?.();
    HR.toast(`Locked ${m} (Revision #${rev}) — historical amounts frozen!`, 'ok');
  }

  function openReopenModal() {
    if (!$('#lock-modal')) return;
    const m = $('#pym').value;
    const lockObj = getLockedMonth(m);
    if (!lockObj) return;
    $('#lock-title').textContent = `Reopen Approved Month ${m} (Rev #${lockObj.revision})`;
    $('#lock-sub').textContent = `Previous Net Total: ${HR.RS(lockObj.totalNet)} (${HR.N(lockObj.workerCount)} employees). Enter a correction reason to unlock & increment revision.`;
    $('#lock-reason').value = '';
    HR.say('#lock-msg', '');
    $('#lock-modal').hidden = false;
    setTimeout(() => $('#lock-reason').focus(), 20);
  }

  function refresh() {
    if (!HR.D) return;
    const s = ['<option value="*">All suppliers</option>', ...[...HR.G.keys()].sort(HR.ord).map((k) => `<option value="${HR.E(k)}">${HR.E(HR.lab(k))}</option>`)].join('');
    ['#pyv', '#reg-sup'].forEach((id) => {
      if (!$(id)) return;
      const old = $(id).value;
      $(id).innerHTML = s;
      $(id).value = old === '*' || HR.G.has(old) ? old : '*';
    });
    if (!$('#pym').value) $('#pym').value = $('#atm')?.value || $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    if ($('#reg-m')) $('#reg-m').value = $('#pym').value;
    // Only render the currently visible tab (avoids building 6,800+ DOM nodes at once!)
    const pyVis = $('#v-py') && !$('#v-py').hidden;
    const regVis = $('#v-reg') && !$('#v-reg').hidden;
    if (pyVis || !regVis) renderPayroll();
    if (regVis) renderRegister();
  }

  function init() {
    applyRulesToDom(PY.rules || DEFAULTS);

    $('#pyt').oninput = (e) => {
      const tr = e.target.closest('tr[data-ridx]');
      if (!tr || !HR.D) return;
      const m = $('#pym').value;
      if (getLockedMonth(m)) return;
      const r = HR.D.rows[+tr.dataset.ridx];
      if (!r) return;
      const uid = HR.getRowUid(r, +tr.dataset.ridx);
      const p = pid();
      const f = e.target.dataset.f;
      if (f === 'r') setEffectiveRate(r, +tr.dataset.ridx, m, +e.target.value || 0);
      else {
        const cur = getAdj(p, m, uid, r);
        const adv = f === 'a' ? (+e.target.value || 0) : cur[0];
        const oth = f === 'o' ? (+e.target.value || 0) : cur[1];
        setAdj(p, m, uid, adv, oth);
        save();
      }
      const c = computeForRow(r, m);
      tr.querySelector('[data-c="g"]').textContent = HR.RS(c.gross);
      tr.querySelector('[data-c="p"]').textContent = HR.RS(c.pf);
      tr.querySelector('[data-c="e"]').textContent = HR.RS(c.es);
      tr.querySelector('[data-c="n"]').innerHTML = `<b>${HR.RS(c.net)}</b>`;
      updateSummary();
      renderLockAndBankBanner();
    };

    let ruleTimer = null;
    const reRenderBoth = () => {
      persistRules();
      if ($('#reg-m')) $('#reg-m').value = $('#pym').value;
      if ($('#v-py') && !$('#v-py').hidden) renderPayroll();
      if ($('#v-reg') && !$('#v-reg').hidden) renderRegister();
    };
    const debouncedRuleRender = () => {
      if (ruleTimer) clearTimeout(ruleTimer);
      ruleTimer = setTimeout(reRenderBoth, 180);
    };
    ['#pyv', '#pym', '#py-act', '#pyw', '#pyd', '#pyx', '#pyf', '#pyg'].forEach((s) => {
      if ($(s)) $(s).onchange = reRenderBoth;
    });
    ['#pyh', '#pyo', '#pyp', '#pyc', '#pye', '#pyl'].forEach((s) => {
      if ($(s)) $(s).oninput = debouncedRuleRender;
    });

    if ($('#reg-sup')) $('#reg-sup').onchange = renderRegister;
    if ($('#reg-m')) $('#reg-m').onchange = () => { $('#pym').value = $('#reg-m').value; renderPayroll(); renderRegister(); };
    if ($('#py-to-reg')) $('#py-to-reg').onclick = () => { w.location.hash = 'register'; };
    if ($('#py-zip')) $('#py-zip').onclick = openBulkPinModal;
    if ($('#pin-close')) $('#pin-close').onclick = $('#pin-cancel').onclick = () => { $('#pin-modal').hidden = true; };
    if ($('#pin-modal')) $('#pin-modal').onclick = (e) => { if (e.target.id === 'pin-modal') $('#pin-modal').hidden = true; };
    if ($('#pin-confirm')) $('#pin-confirm').onclick = submitBulkPin;
    if ($('#pin-modal-input')) $('#pin-modal-input').onkeydown = (e) => { if (e.key === 'Enter') submitBulkPin(); };

    if ($('#py-lock-btn')) $('#py-lock-btn').onclick = lockActiveMonth;
    if ($('#py-reopen-btn')) $('#py-reopen-btn').onclick = openReopenModal;
    if ($('#lock-close')) $('#lock-close').onclick = $('#lock-cancel').onclick = () => { $('#lock-modal').hidden = true; };
    if ($('#lock-modal')) $('#lock-modal').onclick = (e) => { if (e.target.id === 'lock-modal') $('#lock-modal').hidden = true; };
    if ($('#lock-confirm')) $('#lock-confirm').onclick = () => {
      const reason = ($('#lock-reason').value || '').trim();
      if (!reason) return HR.say('#lock-msg', 'Please enter a reason to reopen this approved month.', 1);
      const m = $('#pym').value;
      const p = pid();
      const prev = getLockedMonth(m);
      delete PY.locked[p][m];
      save();
      HR.audit('PAYROLL_MONTH_REOPEN', `${m} (${p})`, `Locked Rev #${prev?.revision || 1} (Net ${HR.RS(prev?.totalNet || 0)})`, 'Reopened Draft', reason);
      $('#lock-modal').hidden = true;
      renderPayroll();
      renderRegister();
      HR.payslip?.refresh?.();
      HR.toast(`Month ${m} reopened for correction (Audit logged)`, '');
    };

    const hdFull = ['Sr No', 'EP No', 'Emp Name', 'Supplier', 'Trade', 'Paid Days', 'OT Hrs', 'Daily Rate', 'Basic', 'OT Pay', 'Gross', 'Emp PF', 'Emp ESIC', 'Advance', 'Other Ded', 'Net Payable', 'Er EPF 3.67%', 'Er EPS 8.33%', 'Er PF Total', 'Er ESIC 3.25%', 'Total CTC'];

    $('#pyr').onclick = () => {
      const L = payList(), m = $('#pym').value;
      HR.xo('#m13', `Salary_Register_${m}.xlsx`, () => HR.xl(`Salary & Statutory Register (${m})`, HR.meta(), hdFull, regRowsFor(L, m)));
    };
    $('#pyrp').onclick = () => {
      const L = payList(), m = $('#pym').value;
      const sh = ['EP No', 'Emp Name', 'Trade', 'Days', 'Rate', 'Basic', 'OT Pay', 'Gross', 'PF', 'ESIC', 'Adv+Oth', 'Net Payable'];
      const sr = L.map((r) => {
        const c = computeForRow(r, m);
        return [HR.D.fe >= 0 ? r[HR.D.fe] : '', HR.D.fn >= 0 ? r[HR.D.fn] : '', HR.D.tc >= 0 ? r[HR.D.tc] : '', c.days, c.rate, c.basic, c.otp, c.gross, c.pf, c.es, c.adv + c.oth, c.net];
      });
      HR.xo('#m13', `Salary_Register_${m}.pdf`, () => HR.pdf(`Salary Register (${m})`, HR.meta(), sh, sr, { signature: true }));
    };

    if ($('#reg-xl')) $('#reg-xl').onclick = () => {
      const D = HR.D, m = $('#reg-m').value || $('#pym').value, sup = $('#reg-sup').value;
      const L = sup === '*' ? D.rows : (HR.G.get(sup) || []);
      HR.xo('#m-reg', `Statutory_Register_${m}.xlsx`, () => HR.xl(`Statutory Payroll Register (${m})`, HR.meta(), hdFull, regRowsFor(L, m)));
    };
    if ($('#reg-pdf')) $('#reg-pdf').onclick = () => {
      const D = HR.D, m = $('#reg-m').value || $('#pym').value, sup = $('#reg-sup').value;
      const L = sup === '*' ? D.rows : (HR.G.get(sup) || []);
      const ph = ['EP No', 'Name', 'Trade', 'Days', 'Gross', 'Emp PF', 'Emp ESIC', 'Net Pay', 'Er PF', 'Er ESIC', 'CTC'];
      const pr = L.map((r) => {
        const c = computeForRow(r, m);
        return [D.fe >= 0 ? r[D.fe] : '', D.fn >= 0 ? r[D.fn] : '', D.tc >= 0 ? r[D.tc] : '', c.days, c.gross, c.pf, c.es, c.net, c.erPf, c.erEsic, c.ctc];
      });
      HR.xo('#m-reg', `Statutory_Register_${m}.pdf`, () => HR.pdf(`Statutory Payroll Register (${m})`, HR.meta(), ph, pr, { signature: true }));
    };
    if ($('#reg-all-xl')) $('#reg-all-xl').onclick = () => {
      const D = HR.D, m = $('#reg-m').value || $('#pym').value;
      const sheets = [{ name: 'All_Consolidated', headers: hdFull, rows: regRowsFor(D.rows, m) }];
      [...HR.G.keys()].sort(HR.ord).forEach((k) => {
        sheets.push({ name: HR.lab(k), headers: hdFull, rows: regRowsFor(HR.G.get(k), m) });
      });
      HR.xo('#m-reg', `Statutory_Register_Multi_${m}.xlsx`, () => HR.xlMulti(sheets));
    };

    $('#pyb').onclick = exportBankAdviceGate;
    if ($('#py-utr-imp')) $('#py-utr-imp').onchange = (e) => {
      const f = e.target.files[0];
      if (f) importUtrExcel(f);
      e.target.value = '';
    };
    if ($('#py-utr-xl')) $('#py-utr-xl').onclick = () => {
      if (!lastFollowUp.length) return HR.toast('No pending/failed/unmatched settlement rows');
      HR.xo('#m-utr', `Settlement_FollowUp_${pid()}.xlsx`, () => HR.xl(
        'Bank Settlement Follow-Up & Reconcile',
        HR.meta(),
        ['Batch Ref', 'Payment Ref', 'EP No', 'Employee Name', 'Supplier', 'Account No', 'Amount', 'Status', 'Reason / Note', 'UTR'],
        lastFollowUp
      ));
    };
  }

  HR.payroll = {
    init,
    refresh,
    computeForRow,
    computePayslipModel,
    getRules,
    isMonthLocked: (m) => !!getLockedMonth(m || $('#pym')?.value),
    payList,
    getApprovedTotalsBySupplier: (m) => {
      const D = HR.D;
      if (!D) return new Map();
      const map = new Map();
      const targetM = m || $('#pym')?.value || new Date().toISOString().slice(0, 7);
      const list = payList(targetM, true);
      list.forEach((r) => {
        const c = computeForRow(r, targetM);
        const s = HR.key(D.sc >= 0 ? r[D.sc] : '');
        const prev = map.get(s) || { gross: 0, net: 0, ctc: 0, count: 0 };
        prev.gross = HR.r2(prev.gross + c.gross);
        prev.net = HR.r2(prev.net + c.net);
        prev.ctc = HR.r2(prev.ctc + c.ctc);
        prev.count++;
        map.set(s, prev);
      });
      return map;
    },
    getData: () => PY,
    setData: (d, mode = 'replace') => {
      if (!d || typeof d !== 'object') return;
      if (mode === 'replace') {
        PY = {
          rate: d.rate || {}, adj: d.adj || {}, rateHistory: d.rateHistory || {},
          locked: d.locked || {}, batches: d.batches || {}, utr: d.utr || {},
          revisions: d.revisions || {}, rules: { ...DEFAULTS, ...(d.rules || {}) }
        };
      } else {
        Object.assign(PY.rate, d.rate || {});
        Object.entries(d.rateHistory || {}).forEach(([u, hist]) => {
          PY.rateHistory[u] = { ...(hist || {}), ...(PY.rateHistory[u] || {}) };
        });
        Object.entries(d.adj || {}).forEach(([k, val]) => {
          if (!PY.adj[k]) PY.adj[k] = val;
        });
        Object.entries(d.locked || {}).forEach(([pKey, months]) => {
          if (!PY.locked[pKey]) PY.locked[pKey] = {};
          Object.entries(months || {}).forEach(([moKey, snap]) => {
            if (!PY.locked[pKey][moKey]) PY.locked[pKey][moKey] = snap;
          });
        });
      }
      applyRulesToDom(PY.rules || DEFAULTS);
      save();
      refresh();
    },
    mergeData: (d) => HR.payroll.setData(d, 'merge')
  };
})(window);
