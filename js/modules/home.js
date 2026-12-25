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
      ['Total', HR.N(R.length), activeOnly ? 'Active' : `${HR.N(exited)} left`, ''],
      ['Suppliers', HR.N(sel.value === '*' ? Gmap.size : 1), D.fw >= 0 ? `${HR.N(woCount)} WOs` : '', ''],
      ['GP Valid', g < 0 ? '-' : HR.N(R.length - pend.length), g < 0 ? '' : `${pc(R.length - pend.length)}%`, 'ok'],
      ['GP Pending', g < 0 ? '-' : HR.N(pend.length), pend.length ? 'Action' : 'Clear', pend.length ? 'warn' : ''],
      ['Doc Gaps', HR.N(gaps), 'KYC / Bank', gaps ? 'err' : '']
    ];
    $('#hk').innerHTML = kpis.map(([lbl, val, sub, cls]) =>
      `<div class="k ${cls}"><b>${val}</b><span>${lbl}</span>${sub ? `<small>${sub}</small>` : ''}</div>`
    ).join('');
    $('#hk').hidden = false;

    const bar = (l, v, w, tone) =>
      `<div class="br ${tone || ''}"><div><span class="br-l" title="${HR.E(l)}">${HR.E(l)}</span><span class="br-v">${HR.E(v)}</span></div><i><b style="width:${Math.max(w > 0 ? 4 : 0, Math.min(100, w))}%"></b></i></div>`;
    const card = (t, h, cls) => `<section class="cd an-card ${cls || ''}"><h3>${t}</h3>${h}</section>`;
    const topList = (colIdx, normalizeFn, tone) => {
      if (colIdx < 0) return '<p class="mu">N/A</p>';
      const m = new Map();
      R.forEach((r) => {
        const k = normalizeFn ? normalizeFn(r[colIdx]) : (HR.key(r[colIdx]) || '(Blank)');
        m.set(k, (m.get(k) || 0) + 1);
      });
      const a = [...m].sort((x, y) => y[1] - x[1]).slice(0, 5);
      if (!a.length) return '<p class="mu">No data</p>';
      return a.map(([k, n]) => bar(k, HR.N(n), (n / a[0][1]) * 100, tone)).join('');
    };

    const pValid = pc(R.length - pend.length);
    const woCard = D.fw >= 0 ? card('Work Orders', topList(D.fw, (v) => String(v ?? '').trim() || '(No WO)', 'tone-cyan')) : '';
    const bkCard = D.bn >= 0 ? card('Top Banks', topList(D.bn, null, 'tone-violet')) : '';

    $('#ang').innerHTML =
      card('Gate Pass', g < 0
        ? '<p class="mu">No column</p>'
        : `<div class="an-gp-wrap"><div class="dn" style="background:conic-gradient(#10b981 ${pValid}%, #4349F5 0)"><span>${pValid}%</span></div><div class="an-gp-pills"><span class="an-pill ok"><b>${HR.N(R.length - pend.length)}</b> Valid</span><span class="an-pill wn"><b>${HR.N(pend.length)}</b> Pend</span></div></div>`, 'an-card-gp') +
      card('Documents', checks.map((f) => {
        const v = pc(R.filter((r) => has(r, f[1])).length);
        const tone = v >= 95 ? 'tone-mint' : v >= 80 ? 'tone-blue' : 'tone-amber';
        return bar(f[0], v + '%', v, tone);
      }).join('')) +
      card('Top Trades', topList(D.tc, HR.normalizeTrade, 'tone-blue')) +
      card('Top Suppliers', topList(D.sc, null, 'tone-amber')) +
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
