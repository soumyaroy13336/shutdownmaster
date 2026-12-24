(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let curPage = 1;
  const PAGE_SIZE = 75;
  let lastFiltered = [];

  function populateDropdowns() {
    const D = HR.D;
    if (!D) return;
    const fill = (selId, ci, label, norm) => {
      const el = $(selId);
      const old = el.value;
      if (ci < 0) {
        el.innerHTML = `<option value="*">${label}</option>`;
        return;
      }
      const set = new Set();
      D.rows.forEach((r) => set.add(norm ? norm(r[ci]) : (String(r[ci] ?? '').trim() || '(Blank)')));
      const vals = [...set].sort((a, b) => (a === '(Blank)' ? 1 : b === '(Blank)' ? -1 : a.localeCompare(b)));
      el.innerHTML = `<option value="*">${label}</option>` + vals.map((v) => `<option value="${HR.E(v)}">${HR.E(v)}</option>`).join('');
      el.value = vals.includes(old) || old === '*' ? old : '*';
    };

    fill('#dir-sup', D.sc, 'All suppliers', (v) => HR.lab(HR.key(v)));
    fill('#dir-wo', D.fw, 'All work orders');
    fill('#dir-des', D.tc, 'All designations', HR.normalizeTrade);
    fill('#dir-gp', D.fg_st, 'All gate pass statuses');
  }

  function hasGap(r, D) {
    const chk = [D.fa, D.fu, D.ba, D.fw].filter((i) => i >= 0);
    return chk.some((i) => !String(r[i] ?? '').trim() || String(r[i]).trim() === '#N/A');
  }

  function render() {
    const D = HR.D;
    if (!D) return;
    const q = $('#dq').value.trim().toLowerCase();
    const sup = $('#dir-sup').value;
    const wo = $('#dir-wo').value;
    const des = $('#dir-des').value;
    const gp = $('#dir-gp').value;
    const st = $('#dir-st').value;
    const iss = $('#dir-iss').value;
    const isSup = HR.getRole() === 'supervisor';
    if ($('#dir-mask')) {
      if (isSup) $('#dir-mask').checked = true;
      $('#dir-mask').disabled = isSup;
    }
    const mask = isSup || $('#dir-mask').checked;

    let searchCache = D._searchCache;
    if (!searchCache || searchCache.len !== D.rows.length || searchCache.ref !== D.rows) {
      searchCache = {
        len: D.rows.length,
        ref: D.rows,
        arr: D.rows.map((row) => row.join('|').toLowerCase())
      };
      D._searchCache = searchCache;
    }

    const filteredPairs = [];
    for (let i = 0; i < D.rows.length; i++) {
      const r = D.rows[i];
      const exited = HR.isExitedRow(r, D);
      if (st === 'active' && exited) continue;
      if (st === 'exited' && !exited) continue;
      if (sup !== '*' && HR.lab(HR.key(r[D.sc])) !== sup) continue;
      if (wo !== '*' && D.fw >= 0 && (String(r[D.fw] ?? '').trim() || '(Blank)') !== wo) continue;
      if (des !== '*' && D.tc >= 0 && HR.normalizeTrade(r[D.tc]) !== des) continue;
      if (gp !== '*' && D.fg_st >= 0 && (String(r[D.fg_st] ?? '').trim() || '(Blank)') !== gp) continue;
      if (iss === 'gaps' && !hasGap(r, D)) continue;
      if (iss === 'gp_pend' && D.fg_st >= 0 && HR.isWorkerCurrentlyValidGatePass(r, D)) continue;
      if (q && !searchCache.arr[i].includes(q)) continue;
      filteredPairs.push({ r, idx: i });
    }

    lastFiltered = filteredPairs.map((x) => x.r);
    const cols = [D.fe, D.fn, D.tc, D.sc, D.fw, D.fa, D.fc, D.ba, D.fg_st, D.fr].filter((i, j, a) => i >= 0 && a.indexOf(i) === j);
    const totalPages = Math.max(1, Math.ceil(filteredPairs.length / PAGE_SIZE));
    if (curPage > totalPages) curPage = totalPages;
    const slice = filteredPairs.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

    const fmtVal = (r, ci) => {
      const v = r[ci] ?? '';
      if (!v) return '';
      if (mask && ci === D.fa) return HR.maskAadhaar(v);
      if (mask && ci === D.ba) return HR.maskBank(v);
      return v;
    };

    $('#dc').textContent = `Showing ${HR.N(slice.length)} of ${HR.N(filteredPairs.length)} matching employees (click any row for 360\u00B0 profile)`;
    $('#dt').innerHTML = slice.length
      ? `<table><thead><tr>${cols.map((c) => `<th>${HR.E(D.headers[c])}</th>`).join('')}</tr></thead><tbody>` +
        slice.map(({ r, idx: origIdx }) => {
          return `<tr class="clickable" data-emp-idx="${origIdx}">${cols.map((c) => {
            const raw = fmtVal(r, c);
            if (c === D.fg_st) {
              const okGp = HR.isWorkerCurrentlyValidGatePass(r, D);
              const expDt = D.gp_exp >= 0 && r[D.gp_exp] ? ` (Exp: ${r[D.gp_exp]})` : '';
              return `<td><span class="pl ${okGp ? 'ok' : 'wn'}">${HR.E((raw || 'Blank') + (okGp ? '' : expDt))}</span></td>`;
            }
            if (c === D.fr && HR.isExitedRow(r, D)) {
              return `<td><span class="pl no">${HR.E(raw)}</span></td>`;
            }
            return `<td>${HR.E(raw)}</td>`;
          }).join('')}</tr>`;
        }).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">No employees match the current filters.</p>';

    $('#dir-pager').innerHTML = `<span>Page ${curPage} of ${totalPages} (${HR.N(filteredPairs.length)} total)</span>
      <span class="row">
        <button type="button" class="bt g s" id="dir-prev" ${curPage <= 1 ? 'disabled' : ''}>&larr; Prev</button>
        <button type="button" class="bt g s" id="dir-next" ${curPage >= totalPages ? 'disabled' : ''}>Next &rarr;</button>
      </span>`;
  }

  function exportFiltered(type) {
    const D = HR.D;
    if (!D || !lastFiltered.length) return HR.say('#m6', 'No rows to export.', 1);
    const isSup = HR.getRole() === 'supervisor';
    const mask = isSup || $('#dir-mask').checked;
    const cols = (isSup
      ? [D.fe, D.fn, D.tc, D.sc, D.fw, D.fg_st, D.fr]
      : [D.fe, D.fn, D.ff, D.fdb, D.fa, D.fc, D.fu, D.tc, D.fo, D.sc, D.fw, D.ba, D.bf, D.bn, D.fg_st, D.ac, D.fr]
    ).filter((i, j, a) => i >= 0 && a.indexOf(i) === j);
    const hd = ['Sr No', ...cols.map((c) => D.headers[c])];
    const rows = lastFiltered.map((r, idx) => [idx + 1, ...cols.map((c) => {
      const v = r[c] ?? '';
      if (mask && c === D.fa) return HR.maskAadhaar(v);
      if (mask && c === D.ba) return HR.maskBank(v);
      if (mask && c === D.fu && v) return 'XXXXXXXX' + String(v).slice(-4);
      return v;
    })]);

    if (type === 'xl') {
      HR.xo('#m6', D.base + '_Directory_Filtered.xlsx', () => HR.xl(hd, rows, 'Employees'));
    } else {
      HR.xo('#m6', D.base + '_Directory_Filtered.pdf', () => HR.pdf(D.base + ' | Employee Directory', `${HR.N(rows.length)} employees${isSup ? ' (Supervisor PII-Safe)' : ''} | ${HR.meta()}`, hd, rows));
    }
  }

  function init() {
    ['#dir-sup', '#dir-wo', '#dir-des', '#dir-gp', '#dir-st', '#dir-iss', '#dir-mask'].forEach((id) => {
      $(id).onchange = () => { curPage = 1; render(); };
    });
    const debouncedDir = HR.debounce ? HR.debounce(() => { curPage = 1; render(); }, 120) : () => { curPage = 1; render(); };
    $('#dq').oninput = debouncedDir;
    $('#dir-pager').onclick = (e) => {
      if (e.target.id === 'dir-prev' && curPage > 1) { curPage--; render(); }
      if (e.target.id === 'dir-next') { curPage++; render(); }
    };
    $('#dt').onclick = (e) => {
      const tr = e.target.closest('[data-emp-idx]');
      if (tr) HR.openEmployeeDrawer(+tr.dataset.empIdx);
    };
    $('#dx').onclick = () => exportFiltered('xl');
    $('#dxp').onclick = () => exportFiltered('pdf');
  }

  HR.directory = {
    init,
    refresh: () => { populateDropdowns(); curPage = 1; render(); }
  };
})(window);
