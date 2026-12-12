(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;
  let AG = new Map();

  function activeFilterRows() {
    const D = HR.D;
    if (!D) return [];
    const act = $('#an-act')?.checked;
    return act ? D.rows.filter((r) => !HR.isExitedRow(r, D)) : D.rows;
  }

  function refreshSelectors() {
    const D = HR.D;
    if (!D) return;
    $('#sc').innerHTML = D.headers.map((h, i) => `<option value="${i}"${i === D.sc ? ' selected' : ''}>${HR.E(h)}</option>`).join('');
    $('#tc').innerHTML = D.headers.map((h, i) => `<option value="${i}"${i === D.tc ? ' selected' : ''}>${HR.E(h)}</option>`).join('');

    const rows = activeFilterRows();
    AG = new Map();
    rows.forEach((r) => {
      const k = HR.key(r[D.sc]);
      if (!AG.has(k)) AG.set(k, []);
      AG.get(k).push(r);
    });
    HR.selS = new Set(AG.keys());
    $('#q').value = '';
    renderSuppliers();
    renderColumns();
    updateCount();
  }

  function renderSuppliers() {
    $('#sl').innerHTML = [...AG.keys()].sort(HR.ord).map((k) =>
      `<label><input type="checkbox" data-k="${HR.E(k)}"${HR.selS.has(k) ? ' checked' : ''}>${HR.E(HR.lab(k))}<span class="n">${HR.N(AG.get(k).length)}</span></label>`
    ).join('');
  }

  function renderColumns() {
    $('#cl').innerHTML = HR.D.headers.map((h, i) =>
      `<label><input type="checkbox" data-c="${i}"${HR.selC.has(i) ? ' checked' : ''}>${HR.E(h)}</label>`
    ).join('');
  }

  function updateCount() {
    if (!HR.D) return;
    let n = 0;
    HR.selS.forEach((k) => { n += (AG.get(k) || []).length; });
    $('#cnt').textContent = `${HR.selS.size} of ${AG.size} suppliers | ${HR.selC.size} of ${HR.D.headers.length} columns | ${HR.N(n)} records selected`;
    $('#go').disabled = !HR.selS.size || !HR.selC.size;
  }

  function renderPivot() {
    const D = HR.D;
    const S = HR.S;
    if (!S || !D) return;
    const tc = D.tc;
    const norm = $('#pv-norm')?.checked;
    const tk = (v) => (norm ? HR.normalizeTrade(v) : (HR.key(v) || '(Blank)'));
    const tot = new Map();

    const ps = S.blocks.map((b) => {
      const m = new Map();
      for (const r of b.rows) {
        const t = tk(r[tc]);
        m.set(t, (m.get(t) || 0) + 1);
        tot.set(t, (tot.get(t) || 0) + 1);
      }
      return { k: b.k, m, n: b.rows.length };
    });

    const ts = [...tot.keys()].sort((a, b) => (a === '(Blank)' ? 1 : b === '(Blank)' ? -1 : tot.get(b) - tot.get(a) || a.localeCompare(b)));
    let mx = 1;
    ps.forEach((p) => p.m.forEach((v) => { if (v > mx) mx = v; }));
    const gt = ps.reduce((s, p) => s + p.n, 0);

    $('#t3').innerHTML = `<table class="pv"><thead><tr><th>Supplier</th>${ts.map((t) => `<th>${HR.E(t)}</th>`).join('')}<th>Total</th></tr></thead><tbody>` +
      ps.map((p) => `<tr><td>${HR.E(HR.lab(p.k))}</td>${ts.map((t) => {
        const v = p.m.get(t);
        return v ? `<td style="background:rgba(212,168,60,${(0.12 + 0.45 * (v / mx)).toFixed(2)})">${HR.N(v)}</td>` : '<td class="mu">-</td>';
      }).join('')}<td class="tt">${HR.N(p.n)}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td>Grand total</td>${ts.map((t) => `<td>${HR.N(tot.get(t))}</td>`).join('')}<td>${HR.N(gt)}</td></tr></tfoot></table>`;

    S.tables.pivot = {
      fn: 'Trade_wise_Pivot',
      title: `Trade-wise Manpower Pivot (${D.headers[tc]})`,
      sub: HR.meta(),
      hd: ['Supplier', ...ts, 'Total'],
      rows: [
        ...ps.map((p) => [HR.lab(p.k), ...ts.map((t) => p.m.get(t) || ''), p.n]),
        ['Grand total', ...ts.map((t) => tot.get(t)), gt]
      ]
    };
  }

  function renderWorkOrderSummary(all, blocks) {
    const D = HR.D;
    const fw = D.fw;
    const S = HR.S;
    if (fw < 0) {
      $('#wo-tbl').innerHTML = '<p class="mu" style="padding:12px">No Work Order column was detected in this file.</p>';
      S.tables.wo = { fn: 'Work_Order_Summary', title: 'Work Order Summary', sub: HR.meta(), hd: ['Info'], rows: [['No Work Order column detected']] };
      S.woBlocks = [];
      return;
    }

    const woMap = new Map();
    all.forEach((r) => {
      const k = String(r[fw] ?? '').trim();
      if (!woMap.has(k)) woMap.set(k, []);
      woMap.get(k).push(r);
    });

    const list = [...woMap.entries()].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : b[1].length - a[1].length));
    const n = all.length;

    const woRows = list.map(([wo, rs], i) => {
      const sups = new Set(rs.map((r) => HR.key(r[D.sc]))).size;
      const gpValid = D.fg_st >= 0 ? rs.filter((r) => HR.isValidGatePass(r[D.fg_st])).length : rs.length;
      const exited = rs.filter((r) => HR.isExitedRow(r, D)).length;
      const topTr = (() => {
        const tm = new Map();
        rs.forEach((r) => {
          const t = HR.normalizeTrade(r[D.tc]);
          tm.set(t, (tm.get(t) || 0) + 1);
        });
        return [...tm].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, c]) => `${t} (${c})`).join(', ');
      })();
      return { wo, rs, idx: i + 1, label: wo || HR.WO_BL, count: rs.length, share: n ? (rs.length / n) * 100 : 0, sups, gpValid, exited, topTr };
    });

    $('#wo-tbl').innerHTML = `<table><thead><tr><th>#</th><th>Work Order</th><th class="num">Employees</th><th>Share</th><th class="num">Suppliers</th><th class="num">Gate Pass Valid</th><th class="num">Exited</th><th>Top Trades</th></tr></thead><tbody>` +
      woRows.map((x) => `<tr><td>${x.idx}</td><td><b>${HR.E(x.label)}</b></td><td class="num">${HR.N(x.count)}</td><td><span class="bar-inline" style="width:${Math.max(x.share * 1.5, 4)}px"></span>${x.share.toFixed(1)}%</td><td class="num">${HR.N(x.sups)}</td><td class="num">${HR.N(x.gpValid)}</td><td class="num">${HR.N(x.exited)}</td><td>${HR.E(x.topTr)}</td></tr>`).join('') +
      `</tbody></table>`;

    S.woBlocks = list.map(([wo, rows]) => ({ k: wo, rows }));
    S.tables.wo = {
      fn: 'Work_Order_Summary',
      title: 'Work Order-wise Manpower Summary',
      sub: HR.meta(),
      hd: ['#', 'Work Order', 'Employees', 'Share (%)', 'Suppliers', 'Gate Pass Valid', 'Exited', 'Top Trades'],
      rows: woRows.map((x) => [x.idx, x.label, x.count, +x.share.toFixed(1), x.sups, x.gpValid, x.exited, x.topTr])
    };
  }

  function generate() {
    const D = HR.D;
    if (!D || !HR.selS.size || !HR.selC.size) return;
    const cols = [...HR.selC].sort((a, b) => a - b);
    const blocks = [...HR.selS].sort(HR.ord).map((k) => ({ k, rows: AG.get(k) || [] })).filter((b) => b.rows.length);
    const all = blocks.flatMap((b) => b.rows);
    const n = all.length;
    const cells = n * cols.length;

    const S = {
      cols,
      blocks,
      all,
      hd: cols.map((c) => D.headers[c]),
      proj: (rs) => rs.map((r) => cols.map((c) => r[c])),
      tables: {}
    };
    HR.S = S;

    let filled = 0, rb = 0;
    for (const r of all) {
      let miss = 0;
      for (const c of cols) {
        const val = String(r[c] ?? '').trim();
        val === '' || val === '#N/A' ? miss++ : filled++;
      }
      if (miss) rb++;
    }

    const cs = cols.map((c) => {
      const m = new Map();
      let f = 0;
      for (const r of all) {
        const v = String(r[c] ?? '').trim();
        if (v !== '' && v !== '#N/A') {
          f++;
          const x = HR.key(v);
          m.set(x, (m.get(x) || 0) + 1);
        }
      }
      let rep = 0;
      const top = [];
      for (const [x, y] of m) {
        if (y > 1) { rep += y; top.push([x, y]); }
      }
      top.sort((a, b) => b[1] - a[1]);
      return { h: D.headers[c], f, u: m.size, rep, top: top.slice(0, 4) };
    });

    $('#rs').textContent = `Report for ${blocks.length} supplier(s) and ${cols.length} column(s) from "${D.name}". Grouping by "${D.headers[D.sc]}".`;
    const pctComp = (cells ? (filled / cells) * 100 : 0).toFixed(1);
    $('#kp').innerHTML = [
      ['Total records', HR.N(n)],
      ['Suppliers', HR.N(blocks.length)],
      ['Columns', HR.N(cols.length)],
      ['Completeness', pctComp + '%'],
      ['Rows with blanks', HR.N(rb)]
    ].map(([a, b]) => `<div class="k"><b>${b}</b><span>${a}</span></div>`).join('');

    const sp = blocks.map((b) => {
      let m = 0;
      for (const r of b.rows) for (const c of cols) if (!String(r[c] ?? '').trim() || r[c] === '#N/A') m++;
      return { k: b.k, n: b.rows.length, m };
    }).sort((a, b) => b.n - a.n);

    $('#t1').innerHTML = `<table><thead><tr><th>#</th><th>Supplier</th><th class="num">Records</th><th>Share</th><th class="num">Blank / Error cells</th></tr></thead><tbody>` +
      sp.map((s, i) => {
        const p = n ? (s.n / n) * 100 : 0;
        return `<tr><td>${i + 1}</td><td>${HR.E(HR.lab(s.k))}</td><td class="num">${HR.N(s.n)}</td><td><span class="bar-inline" style="width:${Math.max(p * 1.6, 3)}px"></span>${p.toFixed(1)}%</td><td class="num">${HR.N(s.m)}</td></tr>`;
      }).join('') + '</tbody></table>';

    $('#t2').innerHTML = `<table><thead><tr><th>Column</th><th class="num">Filled</th><th class="num">Blank</th><th class="num">Unique</th><th class="num">Repeated rows</th><th>Most frequent values</th></tr></thead><tbody>` +
      cs.map((s) => `<tr><td>${HR.E(s.h)}</td><td class="num">${HR.N(s.f)} (${n ? ((s.f / n) * 100).toFixed(1) : 0}%)</td><td class="num">${HR.N(n - s.f)}</td><td class="num">${HR.N(s.u)}</td><td class="num">${HR.N(s.rep)}</td><td>${!s.f ? '<span class="mu">No data</span>' : s.top.length ? s.top.map(([x, y]) => `<span class="ch">${HR.E(x)} <b>${HR.N(y)}</b></span>`).join('') : '<span class="mu">All unique</span>'}</td></tr>`).join('') + '</tbody></table>';

    const T = S.tables;
    const regTbl = (k, fn, title, hd, rows) => { T[k] = { fn, title, sub: HR.meta(), hd, rows }; };
    regTbl('kpi', 'Overview', 'Summary Overview', ['Metric', 'Value'], [
      ['Total records', n], ['Suppliers', blocks.length], ['Columns', cols.length], ['Data completeness (%)', +pctComp], ['Rows with blanks', rb]
    ]);
    regTbl('sup', 'Supplier_wise_Overview', 'Supplier-wise Overview', ['#', 'Supplier', 'Records', 'Share (%)', 'Blank cells'],
      sp.map((s, i) => [i + 1, HR.lab(s.k), s.n, +(n ? (s.n / n) * 100 : 0).toFixed(1), s.m]));
    regTbl('col', 'Column_wise_Analysis', 'Column-wise A to Z Analysis', ['Column', 'Filled', 'Filled (%)', 'Blank', 'Unique', 'Repeated rows', 'Top Repeated Values'],
      cs.map((s) => [s.h, s.f, n ? +((s.f / n) * 100).toFixed(1) : 0, n - s.f, s.u, s.rep, !s.f ? 'No data' : s.top.length ? s.top.map(([x, y]) => `${x} (${y})`).join(', ') : 'All unique']));

    renderPivot();
    renderWorkOrderSummary(all, blocks);
    $('#bwz').disabled = !(S.woBlocks && S.woBlocks.length);

    $('#res').hidden = false;
    $('#dls').hidden = false;
    HR.say('#m3', '');
  }

  async function buildPackZip(blocks, prefixLabel) {
    const Z = new w.JSZip();
    const used = new Set();
    let i = 0;
    for (const b of blocks) {
      const label = b.k || (prefixLabel === 'WorkOrder' ? 'No_Work_Order' : HR.BL);
      HR.say('#m3', `Packing ${++i} of ${blocks.length}: ${label}`);
      await HR.tick();
      let nm = HR.slug(label, prefixLabel);
      while (used.has(nm.toUpperCase())) nm += '_' + i;
      used.add(nm.toUpperCase());
      const body = HR.S.proj(b.rows);
      Z.file('Excel/' + nm + '.xlsx', await HR.xl(HR.S.hd, body, nm));
      Z.file('PDF/' + nm + '.pdf', HR.pdf(`${prefixLabel}: ${label}`, `${HR.N(b.rows.length)} records | ${HR.meta()}`, HR.S.hd, body));
    }
    HR.say('#m3', 'Compressing ZIP archive...');
    await HR.tick();
    return Z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  function initAnalyzer() {
    $('#sc').onchange = () => { HR.D.sc = +$('#sc').value; HR.groupSuppliers(); HR.onMasterLoaded?.(); $('#res').hidden = $('#dls').hidden = true; };
    $('#an-act').onchange = () => { refreshSelectors(); if (!$('#res').hidden) generate(); };
    $('#q').oninput = () => {
      const q = $('#q').value.trim().toUpperCase();
      $('#sl').querySelectorAll('label').forEach((l) => {
        l.hidden = !!q && !HR.lab(l.firstChild.dataset.k).toUpperCase().includes(q);
      });
    };
    $('#sel').addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.k !== undefined) t.checked ? HR.selS.add(t.dataset.k) : HR.selS.delete(t.dataset.k);
      else if (t.dataset.c !== undefined) t.checked ? HR.selC.add(+t.dataset.c) : HR.selC.delete(+t.dataset.c);
      else return;
      updateCount();
    });
    $('#sel').addEventListener('click', (e) => {
      const a = e.target.dataset.a;
      if (!a) return;
      const on = a[1] === 'a';
      (a[0] === 's' ? $('#sl').querySelectorAll('label:not([hidden]) input') : $('#cl').querySelectorAll('input')).forEach((inp) => {
        inp.checked = on;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    $('#tc').onchange = () => { HR.D.tc = +$('#tc').value; renderPivot(); };
    $('#pv-norm').onchange = renderPivot;
    $('#go').onclick = () => { generate(); $('#res').scrollIntoView({ behavior: 'smooth' }); };

    $('#res').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-e]');
      if (!b || !HR.S) return;
      const T = HR.S.tables[b.dataset.e];
      if (!T) return;
      const isX = b.dataset.t === 'x';
      const old = b.textContent;
      b.textContent = 'Exporting...';
      const ok = await HR.out(HR.D.base + '_' + T.fn + (isX ? '.xlsx' : '.pdf'), () => isX ? HR.xl(T.hd, T.rows, T.fn) : HR.pdf(T.title, T.sub, T.hd, T.rows));
      b.textContent = ok ? 'Saved' : 'Failed';
      setTimeout(() => { b.textContent = old; }, 2200);
    });

    $('#bx').onclick = () => HR.S && HR.out(HR.D.base + '_Selected.xlsx', () => HR.xl(HR.S.hd, HR.S.proj(HR.S.all), 'Selected_Data'));
    $('#bp').onclick = () => HR.S && HR.out(HR.D.base + '_Selected.pdf', () => HR.pdf(HR.D.base + ' | Supplier-wise Data', `Suppliers: ${HR.S.blocks.length} | Records: ${HR.N(HR.S.all.length)} | ${HR.meta()}`, HR.S.hd, HR.S.proj(HR.S.all)));
    $('#bz').onclick = () => HR.S && HR.out(HR.D.base + '_Supplier_wise.zip', () => buildPackZip(HR.S.blocks, 'Supplier'));
    $('#bwz').onclick = () => HR.S && HR.S.woBlocks.length && HR.out(HR.D.base + '_WorkOrder_wise.zip', () => buildPackZip(HR.S.woBlocks, 'WorkOrder'));
  }

  HR.analyzer = { init: initAnalyzer, refresh: refreshSelectors, ensureGenerated: generate };
})(window);
