(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const cfB = () => [...document.querySelectorAll('#cfl input')];

  function getFilteredPool(D) {
    const act = $('#cp-act')?.checked;
    return act ? D.rows.filter((r) => !HR.isExitedRow(r, D)) : D.rows;
  }

  function buildGapReport() {
    const D = HR.D;
    if (!D) return { hd: [], rows: [] };
    const on = cfB().filter((c) => c.checked).map((c) => +c.value);
    const g = D.fg_st;
    const show = on.filter((i) => ![D.fe, D.fn, D.sc].includes(i));
    const rows = [];
    const pool = getFilteredPool(D);

    pool.filter((r) => D.cs.has(HR.key(r[D.sc])))
      .sort((a, b) => HR.ord(HR.key(a[D.sc]), HR.key(b[D.sc])))
      .forEach((r) => {
        const missing = on.filter((i) => {
          if (i === g) return !HR.isValidGatePass(r[i]);
          const val = String(r[i] ?? '').trim();
          return val === '' || val === '#N/A';
        });
        if (missing.length) {
          rows.push([
            rows.length + 1,
            D.fe >= 0 ? (r[D.fe] ?? '') : '',
            D.fn >= 0 ? (r[D.fn] ?? '') : '',
            HR.lab(HR.key(r[D.sc])),
            ...show.map((i) => r[i] ?? ''),
            missing.map((i) => D.headers[i]).join(', ')
          ]);
        }
      });

    return { hd: ['Sr No', 'Ep Number', 'Emp Name', 'Supplier', ...show.map((i) => D.headers[i]), 'Missing items'], rows };
  }

  function updateFooterCount() {
    const D = HR.D;
    if (!D) return;
    const b = cfB();
    const n = b.filter((c) => c.checked).length;
    const rep = buildGapReport();
    D.ct = new Set(b.filter((c) => c.checked).map((c) => +c.value));
    $('#cfc').textContent = !D.cs.size
      ? 'Choose at least one supplier above.'
      : n
        ? `${n} of ${b.length} columns selected | ${HR.N(rep.rows.length)} employees with gaps`
        : 'Select at least one required column.';
    $('#cpx').disabled = $('#cpp').disabled = !rep.rows.length;
  }

  function render() {
    const D = HR.D;
    if (!D) return;
    const checks = [
      ['Aadhaar', D.fa],
      ['UAN', D.fu],
      ['Contact', D.fc],
      ['Bank A/C', D.ba],
      ['IFSC', D.bf],
      ['Gate pass', D.fg_st, 1],
      ['Work order', D.fw]
    ].filter((f) => f[1] >= 0);

    const ok = (r, f) => (f[2] ? HR.isValidGatePass(r[f[1]]) : (String(r[f[1]] ?? '').trim() !== '' && String(r[f[1]]).trim() !== '#N/A'));
    const pool = getFilteredPool(D);

    const supMap = new Map();
    pool.forEach((r) => {
      const k = HR.key(r[D.sc]);
      if (!supMap.has(k)) supMap.set(k, []);
      supMap.get(k).push(r);
    });

    if (!D.cs) D.cs = new Set(supMap.keys());
    D.cs = new Set([...D.cs].filter((k) => supMap.has(k)));

    $('#csl').innerHTML = [...supMap.keys()].sort(HR.ord).map((k) =>
      `<label><input type="checkbox" data-k="${HR.E(k)}"${D.cs.has(k) ? ' checked' : ''}>${HR.E(HR.lab(k))}<span class="n">${HR.N(supMap.get(k).length)}</span></label>`
    ).join('');

    const R = pool.filter((r) => D.cs.has(HR.key(r[D.sc])));
    const sp = new Map();
    let gap = 0;

    R.forEach((r) => {
      const m = checks.filter((f) => !ok(r, f)).map((f) => f[0]);
      const s = HR.key(r[D.sc]);
      if (!sp.has(s)) sp.set(s, { n: 0, m: checks.map(() => 0) });
      const o = sp.get(s);
      o.n++;
      checks.forEach((f, i) => { if (!ok(r, f)) o.m[i]++; });
      if (m.length) gap++;
    });

    if (!D.ct) D.ct = new Set(checks.map((f) => f[1]));
    $('#cfl').innerHTML = D.headers.map((h, i) =>
      `<label><input type="checkbox" value="${i}"${D.ct.has(i) ? ' checked' : ''}>${HR.E(h)}</label>`
    ).join('');
    updateFooterCount();

    $('#ckp').innerHTML = [
      ['Employees Checked', HR.N(R.length)],
      ['100% Compliant', HR.N(R.length - gap)],
      ['With Missing Items', HR.N(gap)]
    ].map(([a, b]) => `<div class="k"><b>${b}</b><span>${a}</span></div>`).join('');

    const pc = (m, n) => {
      const p = n ? ((n - m) / n) * 100 : 100;
      return `<span class="pl ${p === 100 ? 'ok' : p >= 85 ? 'wn' : 'no'}">${p.toFixed(0)}%</span>${m ? ` <small class="mu">(${m} gap)</small>` : ''}`;
    };

    $('#ctb').innerHTML = `<table><thead><tr><th>Supplier</th><th class="num">Records</th>${checks.map((f) => `<th>${f[0]}</th>`).join('')}</tr></thead><tbody>` +
      [...sp.keys()].sort(HR.ord).map((s) => {
        const o = sp.get(s);
        return `<tr><td><b>${HR.E(HR.lab(s))}</b></td><td class="num">${HR.N(o.n)}</td>${o.m.map((m) => `<td>${pc(m, o.n)}</td>`).join('')}</tr>`;
      }).join('') + '</tbody></table>';
  }

  function keepScrollAndRender() {
    const y = $('#csl').scrollTop, z = $('#cfl').scrollTop;
    render();
    $('#csl').scrollTop = y;
    $('#cfl').scrollTop = z;
  }

  function init() {
    $('#cp-act').onchange = render;
    $('#csl').onchange = (e) => {
      const k = e.target.dataset.k;
      if (k === undefined) return;
      e.target.checked ? HR.D.cs.add(k) : HR.D.cs.delete(k);
      keepScrollAndRender();
    };
    $('#csa').onclick = () => {
      if (!HR.D) return;
      const pool = getFilteredPool(HR.D);
      HR.D.cs = new Set(pool.map((r) => HR.key(r[HR.D.sc])));
      keepScrollAndRender();
    };
    $('#csn').onclick = () => { if (HR.D) { HR.D.cs = new Set(); keepScrollAndRender(); } };
    $('#cfl').onchange = updateFooterCount;
    $('#cfa').onclick = () => { cfB().forEach((c) => { c.checked = true; }); updateFooterCount(); };
    $('#cfn').onclick = () => { cfB().forEach((c) => { c.checked = false; }); updateFooterCount(); };
    $('#cpx').onclick = () => {
      const rep = buildGapReport();
      if (rep.rows.length) HR.xo('#m10', HR.D.base + '_Compliance_Gaps.xlsx', () => HR.xl(rep.hd, rep.rows, 'Compliance_Gaps'));
    };
    $('#cpp').onclick = () => {
      const rep = buildGapReport();
      if (rep.rows.length) HR.xo('#m10', HR.D.base + '_Compliance_Gaps.pdf', () => HR.pdf(HR.D.base + ' | Compliance Gaps', `Suppliers: ${HR.D.cs.size} | Employees with gaps: ${HR.N(rep.rows.length)} | ${HR.meta()}`, rep.hd, rep.rows));
    };
  }

  HR.compliance = { init, refresh: render };
})(window);
