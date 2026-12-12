(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let colOrder = [];
  let selectedCols = new Set();

  function applyPreset(preset) {
    const D = HR.D;
    if (!D) return;
    const pick = (...idxs) => idxs.filter((i) => i >= 0 && i < D.headers.length);
    let wanted = [];
    if (preset === 'farmate') {
      wanted = pick(D.fe, D.fn, D.fa, D.tc, D.sc);
      $('#fm-title').value = 'FARMATE Manpower Statement';
    } else if (preset === 'wo') {
      wanted = pick(D.fe, D.fn, D.tc, D.sc, D.fw, D.fo, D.fg_st);
      $('#fm-title').value = 'Work Order Manpower Deployment';
    } else if (preset === 'bank') {
      wanted = pick(D.fe, D.fn, D.sc, D.bp, D.ba, D.bf, D.bn, D.ac);
      $('#fm-title').value = 'Bank Account Verification Statement';
    } else if (preset === 'kyc') {
      wanted = pick(D.fe, D.fn, D.ff, D.fdb, D.fa, D.fu, D.fc, D.sc, D.fg_st);
      $('#fm-title').value = 'KYC & Statutory Compliance Extract';
    } else {
      wanted = D.headers.map((_, i) => i);
      $('#fm-title').value = 'Master Manpower Roster';
    }
    if (!wanted.length) wanted = D.headers.slice(0, 6).map((_, i) => i);
    const rest = D.headers.map((_, i) => i).filter((i) => !wanted.includes(i));
    colOrder = [...wanted, ...rest];
    selectedCols = new Set(wanted);
    renderColPicker();
    renderPreview();
  }

  function populateFilters() {
    const D = HR.D;
    if (!D) return;
    if (!colOrder.length || colOrder.length !== D.headers.length) {
      applyPreset($('#fm-preset').value || 'farmate');
    }

    const fill = (id, colIdx, allLabel, normFn) => {
      const el = $(id);
      const old = el.value;
      if (colIdx < 0) {
        el.innerHTML = `<option value="*">${allLabel}</option>`;
        return;
      }
      const set = new Set();
      D.rows.forEach((r) => {
        const val = normFn ? normFn(r[colIdx]) : (String(r[colIdx] ?? '').trim() || '(Blank)');
        set.add(val);
      });
      const vals = [...set].sort((a, b) => (a === '(Blank)' ? 1 : b === '(Blank)' ? -1 : a.localeCompare(b)));
      el.innerHTML = `<option value="*">${allLabel}</option>` + vals.map((v) => `<option value="${HR.E(v)}">${HR.E(v)}</option>`).join('');
      el.value = vals.includes(old) || old === '*' ? old : '*';
    };

    fill('#fm-sup', D.sc, 'All suppliers', (v) => HR.lab(HR.key(v)));
    fill('#fm-wo', D.fw, 'All work orders');
    fill('#fm-des', D.tc, 'All designations', HR.normalizeTrade);
    fill('#fm-gp', D.fg_st, 'All gate pass statuses');
    fill('#fm-ac', D.ac, 'All account check statuses');
    renderPreview();
  }

  function renderColPicker() {
    const D = HR.D;
    if (!D) return;
    $('#fm-cols').innerHTML = colOrder.map((ci, pos) => `
      <div class="col-pill">
        <input type="checkbox" data-fc="${ci}"${selectedCols.has(ci) ? ' checked' : ''}>
        <span>${HR.E(D.headers[ci])}</span>
        <span class="mv">
          <button type="button" class="bt g s" data-mv="-1" data-pos="${pos}" aria-label="Move up" ${pos === 0 ? 'disabled' : ''}>&uarr;</button>
          <button type="button" class="bt g s" data-mv="1" data-pos="${pos}" aria-label="Move down" ${pos === colOrder.length - 1 ? 'disabled' : ''}>&darr;</button>
        </span>
      </div>`).join('');
  }

  function getFiltered() {
    const D = HR.D;
    if (!D) return { hd: [], rows: [], rawRows: [] };
    const sup = $('#fm-sup').value;
    const wo = $('#fm-wo').value;
    const des = $('#fm-des').value;
    const gp = $('#fm-gp').value;
    const ac = $('#fm-ac').value;
    const q = $('#fm-q').value.trim().toLowerCase();
    const act = $('#fm-act').checked;
    const mask = $('#fm-mask').checked;

    const rows = D.rows.filter((r) => {
      if (act && HR.isExitedRow(r, D)) return false;
      if (sup !== '*' && HR.lab(HR.key(r[D.sc])) !== sup) return false;
      if (wo !== '*' && D.fw >= 0 && (String(r[D.fw] ?? '').trim() || '(Blank)') !== wo) return false;
      if (des !== '*' && D.tc >= 0 && HR.normalizeTrade(r[D.tc]) !== des) return false;
      if (gp !== '*' && D.fg_st >= 0 && (String(r[D.fg_st] ?? '').trim() || '(Blank)') !== gp) return false;
      if (ac !== '*' && D.ac >= 0 && (String(r[D.ac] ?? '').trim() || '(Blank)') !== ac) return false;
      if (q && !r.join('|').toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => HR.ord(HR.key(a[D.sc]), HR.key(b[D.sc])));

    const activeCols = colOrder.filter((ci) => selectedCols.has(ci));
    const hd = ['Sr. No', ...activeCols.map((ci) => D.headers[ci])];
    const project = (r, i) => [i + 1, ...activeCols.map((ci) => {
      let val = r[ci] ?? '';
      if (mask && (ci === D.fa)) return HR.maskAadhaar(val);
      if (mask && (ci === D.ba)) return HR.maskBank(val);
      return val;
    })];

    return { hd, rows: rows.map(project), rawRows: rows, activeCols, project };
  }

  function renderPreview() {
    if (!HR.D) return;
    const ext = getFiltered();
    $('#fm-cnt').textContent = `${HR.N(ext.rows.length)} matching employees | ${ext.hd.length - 1} columns`;
    $('#fm-xl').disabled = $('#fm-pdf').disabled = $('#fm-zip').disabled = !ext.rows.length || ext.hd.length <= 1;

    if (!ext.rows.length) {
      $('#fm-prev').innerHTML = '<p class="mu" style="padding:14px">No records match the current filters.</p>';
      return;
    }
    const slice = ext.rows.slice(0, 80);
    $('#fm-prev').innerHTML = `<table><thead><tr>${ext.hd.map((h) => `<th>${HR.E(h)}</th>`).join('')}</tr></thead><tbody>` +
      slice.map((r) => `<tr>${r.map((v) => `<td>${HR.E(v)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
  }

  async function exportZip() {
    const D = HR.D;
    const ext = getFiltered();
    if (!ext.rawRows.length) return;
    const map = new Map();
    ext.rawRows.forEach((r) => {
      const k = HR.lab(HR.key(r[D.sc]));
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    });
    const Z = new w.JSZip();
    const used = new Set();
    let idx = 0;
    const title = $('#fm-title').value.trim() || 'FARMATE Extract';
    const sign = $('#fm-sign').checked;
    const keys = [...map.keys()].sort();
    for (const k of keys) {
      HR.say('#m-fm', `Preparing ${++idx} of ${keys.length}: ${k}`);
      await HR.tick();
      let nm = HR.slug(k, 'Supplier');
      while (used.has(nm.toUpperCase())) nm += '_' + idx;
      used.add(nm.toUpperCase());
      const body = map.get(k).map(ext.project);
      Z.file('Excel/' + nm + '.xlsx', await HR.xl(ext.hd, body, nm));
      Z.file('PDF/' + nm + '.pdf', HR.pdf(`${title} | ${k}`, `${HR.N(body.length)} employees | ${HR.meta()}`, ext.hd, body, { signature: sign }));
    }
    return Z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  function init() {
    $('#fm-preset').onchange = (e) => applyPreset(e.target.value);
    ['#fm-sup', '#fm-wo', '#fm-des', '#fm-gp', '#fm-ac', '#fm-act', '#fm-mask'].forEach((id) => {
      $(id).onchange = renderPreview;
    });
    $('#fm-q').oninput = renderPreview;
    $('#fm-cols').onclick = (e) => {
      const btn = e.target.closest('[data-mv]');
      if (!btn) return;
      const pos = +btn.dataset.pos;
      const dir = +btn.dataset.mv;
      const target = pos + dir;
      if (target < 0 || target >= colOrder.length) return;
      [colOrder[pos], colOrder[target]] = [colOrder[target], colOrder[pos]];
      renderColPicker();
      renderPreview();
    };
    $('#fm-cols').onchange = (e) => {
      const ci = e.target.dataset.fc;
      if (ci === undefined) return;
      e.target.checked ? selectedCols.add(+ci) : selectedCols.delete(+ci);
      renderPreview();
    };

    $('#fm-xl').onclick = () => {
      const ext = getFiltered();
      const t = HR.slug($('#fm-title').value || 'FARMATE');
      HR.xo('#m-fm', `${HR.D.base}_${t}.xlsx`, () => HR.xl(ext.hd, ext.rows, 'FARMATE'));
    };
    $('#fm-pdf').onclick = () => {
      const ext = getFiltered();
      const title = $('#fm-title').value.trim() || 'FARMATE Extract';
      HR.xo('#m-fm', `${HR.D.base}_${HR.slug(title)}.pdf`, () => HR.pdf(title, `${HR.N(ext.rows.length)} employees | ${HR.meta()}`, ext.hd, ext.rows, { signature: $('#fm-sign').checked }));
    };
    $('#fm-zip').onclick = () => {
      const title = HR.slug($('#fm-title').value || 'FARMATE');
      HR.xo('#m-fm', `${HR.D.base}_${title}_Supplier_ZIP.zip`, exportZip);
    };
  }

  HR.farmate = { init, refresh: populateFilters };
})(window);
