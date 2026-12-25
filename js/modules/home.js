(function (w) {
  'use strict';

  const HR = w.HR;
  let AN = { hd: [], rows: [] };

  function renderAnalytics() {
    const D = HR.D;
    const $ = HR.$;
    if (!D) {
      $('#hk').hidden = true;
      $('#anw').hidden = true;
      return;
    }

    const activeOnly = $('#an-active')?.checked;
    const baseRows = activeOnly ? D.rows.filter((r) => !HR.isExitedRow(r, D)) : D.rows;
    const Gmap = new Map();
    baseRows.forEach((r) => {
      const k = HR.key(r[D.sc]);
      if (!Gmap.has(k)) Gmap.set(k, []);
      Gmap.get(k).push(r);
    });

    const sel = $('#ans');
    const old = sel.value;
    const hasPrev = sel.options.length > 0;
    sel.innerHTML = '<option value="*">All suppliers</option>' +
      [...Gmap.keys()].sort(HR.ord).map((k) => `<option value="${HR.E(k)}">${HR.E(HR.lab(k))} (${HR.N(Gmap.get(k).length)})</option>`).join('');
    sel.value = hasPrev && old !== '*' && Gmap.has(old) ? old : '*';

    const R = sel.value === '*' ? baseRows : (Gmap.get(sel.value) || []);
    const has = (r, i) => i >= 0 && String(r[i] ?? '').trim() !== '' && String(r[i]).trim() !== '#N/A';
    const g = D.fg_st;
    const valid = (r) => HR.isWorkerCurrentlyValidGatePass(r, D);

    const checks = [
      ['Aadhaar', D.fa],
      ['UAN', D.fu],
      ['Contact', D.fc],
      ['Bank account', D.ba],
      ['IFSC', D.bf],
      ['Work order', D.fw]
    ].filter((f) => f[1] >= 0);

    const pend = g < 0 ? [] : R.filter((r) => !valid(r)).sort((a, b) => HR.ord(HR.key(a[D.sc]), HR.key(b[D.sc])));
    const gaps = R.filter((r) => checks.some((f) => !has(r, f[1]))).length;
    const exited = D.rows.filter((r) => HR.isExitedRow(r, D)).length;
    const woCount = new Set(R.map((r) => String(r[D.fw] ?? '').trim()).filter(Boolean)).size;
    const pc = (n) => (R.length ? Math.round((n / R.length) * 100) : 0);

    AN = {
      hd: ['Sr No', 'Ep Number', 'Emp Name', 'Supplier', 'Work Order', 'Trade', 'Gate pass status', 'Missing Docs / Remarks'],
      rows: pend.map((r, idx) => [
        idx + 1,
        D.fe >= 0 ? (r[D.fe] ?? '') : '',
        D.fn >= 0 ? (r[D.fn] ?? '') : '',
        HR.lab(HR.key(r[D.sc])),
        D.fw >= 0 ? (r[D.fw] ?? '') : '',
        D.tc >= 0 ? (r[D.tc] ?? '') : '',
        r[g] ?? '',
        checks.filter((f) => !has(r, f[1])).map((f) => f[0] + ' missing').join(', ')
      ])
    };

    const kpis = [
      ['Employees', HR.N(R.length), activeOnly ? 'Active pool' : `${HR.N(exited)} exited in sheet`, ''],
      ['Suppliers', HR.N(sel.value === '*' ? Gmap.size : 1), D.fw >= 0 ? `${HR.N(woCount)} work orders` : '', ''],
      ['Gate pass valid', g < 0 ? '-' : HR.N(R.length - pend.length), g < 0 ? '' : `${pc(R.length - pend.length)}% cleared`, ''],
      ['Gate pass pending', g < 0 ? '-' : HR.N(pend.length), pend.length ? 'Needs follow-up' : 'All cleared', pend.length ? 'warn' : ''],
      ['With doc gaps', HR.N(gaps), 'Missing KYC / Bank / WO', gaps ? 'err' : '']
    ];
    $('#hk').innerHTML = kpis.map(([lbl, val, sub, cls]) =>
      `<div class="k ${cls}"><b>${val}</b><span>${lbl}</span>${sub ? `<small>${sub}</small>` : ''}</div>`
    ).join('');
    $('#hk').hidden = false;

    const bar = (l, v, w) => `<div class="br"><div><span>${HR.E(l)}</span><span>${HR.E(v)}</span></div><i><b style="width:${Math.max(0, Math.min(100, w))}%"></b></i></div>`;
    const card = (t, h) => `<section class="cd" style="margin:0"><h3>${t}</h3>${h}</section>`;
    const topList = (colIdx, normalizeFn) => {
      if (colIdx < 0) return '<p class="mu">Column not found.</p>';
      const m = new Map();
      R.forEach((r) => {
        const k = normalizeFn ? normalizeFn(r[colIdx]) : (HR.key(r[colIdx]) || '(Blank)');
        m.set(k, (m.get(k) || 0) + 1);
      });
      const a = [...m].sort((x, y) => y[1] - x[1]).slice(0, 7);
      if (!a.length) return '<p class="mu">No records.</p>';
      return a.map(([k, n]) => bar(k, HR.N(n), (n / a[0][1]) * 100)).join('');
    };

    const pValid = pc(R.length - pend.length);
    const woCard = D.fw >= 0 ? card('Top work orders', topList(D.fw, (v) => String(v ?? '').trim() || '(No WO)')) : '';
    const bkCard = D.bn >= 0 ? card('Top bank networks', topList(D.bn)) : '';

    $('#ang').innerHTML =
      card('Gate pass clearance', g < 0
        ? '<p class="mu">No gate pass column found.</p>'
        : `<div class="dn" style="background:conic-gradient(var(--ok) ${pValid}%, var(--ac) 0)"><span>${pValid}%</span></div><p class="mu" style="text-align:center">${HR.N(R.length - pend.length)} valid &middot; ${HR.N(pend.length)} pending</p>`) +
      card('Document completeness', checks.map((f) => {
        const v = pc(R.filter((r) => has(r, f[1])).length);
        return bar(f[0], v + '%', v);
      }).join('')) +
      card('Top trades (normalized)', topList(D.tc, HR.normalizeTrade)) +
      card('Top suppliers', topList(D.sc)) +
      woCard +
      bkCard;

    $('#anw').hidden = false;
    $('#anx').disabled = $('#anp').disabled = !pend.length;
  }

  function bindHome() {
    const $ = HR.$;
    const dz = $('#dz');
    if ($('#fi')) $('#fi').onchange = (e) => e.target.files[0] && HR.loadWorkbookFile(e.target.files[0]);
    if (dz) {
      ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('on'); }));
      ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('on'); }));
      dz.addEventListener('drop', (e) => {
        const f = e.dataTransfer.files[0];
        if (f) HR.loadWorkbookFile(f);
      });
    }

    $('#demo-load').onclick = () => HR.loadSampleMaster();
    if ($('#idb-clear')) $('#idb-clear').onclick = async () => {
      await HR.idbDel('masterWorkbook');
      HR.D = null;
      HR.S = null;
      HR.G = new Map();
      if ($('#fn')) $('#fn').textContent = 'No file selected';
      if ($('#chip')) { $('#chip').textContent = 'No file loaded'; $('#chip').className = 'chip'; }
      if ($('#hk')) $('#hk').hidden = true;
      if ($('#anw')) $('#anw').hidden = true;
      if ($('#idb-clear')) $('#idb-clear').hidden = true;
      if ($('#sheet-pick-wrap')) $('#sheet-pick-wrap').hidden = true;
      HR.refreshUploadHub?.();
      HR.reportUploadStatus?.('fi', 'Cleared cached master sheet.', '');
      HR.say('#m1', 'Cleared cached master sheet from browser.');
      HR.toast('Cached master sheet cleared');
    };

    $('#sheet-pick').onchange = (e) => HR.switchWorksheet(+e.target.value);
    $('#ans').onchange = renderAnalytics;
    $('#an-active').onchange = renderAnalytics;
    $('#anx').onclick = () => {
      if (AN.rows.length) HR.xo('#m11', HR.D.base + '_Pending_Gate_Pass.xlsx', () => HR.xl(AN.hd, AN.rows, 'Pending_Gate_Pass'));
    };
    $('#anp').onclick = () => {
      if (AN.rows.length) HR.xo('#m11', HR.D.base + '_Pending_Gate_Pass.pdf', () => HR.pdf(HR.D.base + ' | Pending Gate Pass', `Employees pending: ${HR.N(AN.rows.length)} | Generated: ${new Date().toLocaleDateString('en-GB')}`, AN.hd, AN.rows));
    };
  }

  HR.home = { init: bindHome, render: renderAnalytics };
})(window);
