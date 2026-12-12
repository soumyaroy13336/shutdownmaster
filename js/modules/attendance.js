(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const AC = ['P', 'HD', 'A', 'WO', 'H', 'L'];
  let AT = HR.loadLS('att-v1', {});
  let gridMode = false;

  const atK = (r) => {
    const D = HR.D;
    if (!D) return '';
    return String(D.fe >= 0 ? (r[D.fe] ?? '') : '').trim() || [D.fn >= 0 ? r[D.fn] : '', r[D.sc]].map((x) => HR.key(x ?? '')).join('|');
  };

  function atList() {
    const D = HR.D;
    if (!D) return [];
    const v = $('#ats').value;
    if (v === '') return [];
    let rows = v === '*' ? [...D.rows].sort((a, b) => HR.ord(HR.key(a[D.sc]), HR.key(b[D.sc]))) : (HR.G.get(v.slice(1)) || []);
    if ($('#at-act')?.checked) rows = rows.filter((r) => !HR.isExitedRow(r, D));
    return rows;
  }

  function save() {
    if (HR.saveLS('att-v1', AT, '#m12')) HR.say('#m12', 'Saved automatically in browser.', 'ok');
  }

  function setMark(k, st, ot, dateStr) {
    const d = dateStr || $('#atd').value;
    if (!d) return;
    (AT[d] || (AT[d] = {}))[k] = [st, ot];
  }

  function refreshSuppliers() {
    if (!HR.D) return;
    const o = $('#ats').value;
    $('#ats').innerHTML = '<option value="">Choose supplier</option><option value="*">All suppliers</option>' +
      [...HR.G.keys()].sort(HR.ord).map((k) => `<option value="=${HR.E(k)}">${HR.E(HR.lab(k))}</option>`).join('');
    $('#ats').value = o;
    if ($('#ats').selectedIndex < 0) $('#ats').value = '';

    const n = new Date();
    const d = [n.getFullYear(), n.getMonth() + 1, n.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
    if (!$('#atd').value) $('#atd').value = d;
    if (!$('#atm').value) $('#atm').value = d.slice(0, 7);
    if (!$('#at-grid-m').value) $('#at-grid-m').value = d.slice(0, 7);
    renderActivePane();
  }

  function renderDaily() {
    const D = HR.D;
    if (!D) return;
    const L = atList();
    const day = AT[$('#atd').value] || {};
    $('#att').innerHTML = L.length
      ? `<table><thead><tr><th>Sr No</th><th>Ep Number</th><th>Name</th><th>Trade</th><th>Supplier</th><th>Status</th><th>OT hours</th></tr></thead><tbody>` +
        L.map((r, i) => {
          const k = atK(r);
          const m = day[k] || ['', ''];
          return `<tr data-k="${HR.E(k)}"><td>${i + 1}</td><td>${HR.E(D.fe >= 0 ? (r[D.fe] ?? '') : '')}</td><td><b>${HR.E(D.fn >= 0 ? (r[D.fn] ?? '') : '')}</b></td><td>${HR.E(D.tc >= 0 ? (r[D.tc] ?? '') : '')}</td><td>${HR.E(HR.lab(HR.key(r[D.sc])))}</td><td><select aria-label="Status">${['', ...AC].map((c) => `<option${c === m[0] ? ' selected' : ''}>${c}</option>`).join('')}</select></td><td><input type="number" aria-label="OT hours" min="0" max="24" step="0.5" style="width:74px" value="${+m[1] || ''}"></td></tr>`;
        }).join('') + '</tbody></table>'
      : '<p class="mu" style="padding:14px">Choose a supplier above to mark daily attendance.</p>';
    updateSummaryText();
  }

  function renderGrid() {
    const D = HR.D;
    if (!D) return;
    const m = $('#at-grid-m').value || $('#atm').value;
    if (!m) return;
    const [y, mo] = m.split('-').map(Number);
    const dn = new Date(y, mo, 0).getDate();
    const L = atList();
    if (!L.length) {
      $('#at-grid-wrap').innerHTML = '<p class="mu" style="padding:14px">Choose a supplier above to open the 1\u2013' + dn + ' monthly grid.</p>';
      return;
    }
    const slice = L.slice(0, 180);
    const days = Array.from({ length: dn }, (_, i) => i + 1);
    $('#at-grid-wrap').innerHTML = `<table class="att-grid"><thead><tr><th>EP No</th><th>Name</th>${days.map((d) => `<th>${d}</th>`).join('')}<th>P</th><th>HD</th></tr></thead><tbody>` +
      slice.map((r) => {
        const k = atK(r);
        let pCnt = 0, hdCnt = 0;
        const cells = days.map((d) => {
          const dtStr = `${m}-${String(d).padStart(2, '0')}`;
          const st = AT[dtStr]?.[k]?.[0] || '';
          if (st === 'P') pCnt++;
          if (st === 'HD') hdCnt++;
          return `<td><button type="button" class="att-cell ${HR.E(st)}" data-gk="${HR.E(k)}" data-gd="${dtStr}">${HR.E(st || '-')}</button></td>`;
        }).join('');
        return `<tr><td>${HR.E(D.fe >= 0 ? r[D.fe] : '')}</td><td>${HR.E(D.fn >= 0 ? r[D.fn] : '')}</td>${cells}<td><b>${pCnt}</b></td><td>${hdCnt}</td></tr>`;
      }).join('') + '</tbody></table>' + (L.length > 180 ? `<p class="mu" style="padding:8px 12px">Showing first 180 employees in grid. Use Supplier filter or Daily Entry for full list.</p>` : '');
    updateSummaryText();
  }

  function renderActivePane() {
    if (gridMode) renderGrid();
    else renderDaily();
  }

  function updateSummaryText() {
    const L = atList();
    const day = AT[$('#atd').value] || {};
    const c = (x) => L.filter((r) => day[atK(r)]?.[0] === x).length;
    const dup = L.length - new Set(L.map(atK)).size;
    $('#atc').textContent = L.length
      ? `Employees ${HR.N(L.length)} | ${AC.map((x) => x + ' ' + c(x)).join(' | ')}${dup ? ` | Warning: ${dup} duplicate EP numbers share marks` : ''}`
      : 'Choose a supplier to start.';
    $('#ata').disabled = $('#at-all').disabled = $('#at-copy').disabled = $('#atx').disabled = $('#atp').disabled = !L.length;
  }

  function buildMonthlyTable() {
    const D = HR.D;
    const m = $('#atm').value;
    const [y, mo] = m.split('-').map(Number);
    const days = Array.from({ length: new Date(y, mo, 0).getDate() }, (_, i) => i + 1);
    const L = atList();
    return {
      hd: ['Sr No', 'Ep Number', 'Emp Name', 'Supplier', ...days.map(String), ...AC.map((c) => 'Total ' + c), 'OT hours'],
      rows: L.map((r, i) => {
        const k = atK(r);
        const a = days.map((d) => AT[m + '-' + String(d).padStart(2, '0')]?.[k] || ['', '']);
        return [
          i + 1,
          D.fe >= 0 ? (r[D.fe] ?? '') : '',
          D.fn >= 0 ? (r[D.fn] ?? '') : '',
          HR.lab(HR.key(r[D.sc])),
          ...a.map((x) => x[0]),
          ...AC.map((c) => a.filter((x) => x[0] === c).length),
          a.reduce((t, x) => t + (+x[1] || 0), 0)
        ];
      })
    };
  }

  async function importAttendanceExcel(file) {
    const m = $('#atm').value;
    if (!m) return HR.say('#m12', 'Choose the Export/Import Month first before importing an Excel muster.', 1);
    try {
      const wb = new w.ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const ws = wb.worksheets.find((x) => x.actualRowCount > 1);
      if (!ws) throw new Error('No data rows found.');
      const rows = [];
      ws.eachRow((r) => {
        const arr = [];
        for (let c = 1; c <= ws.columnCount; c++) arr.push(HR.nv(r.getCell(c).value));
        rows.push(arr);
      });
      const hi = rows.findIndex((r) => r.some((x) => /^1$/.test(String(x).trim())) && r.some((x) => /ep\b|name/i.test(String(x))));
      if (hi < 0) throw new Error('Could not find header row with Ep Number/Name and day columns 1..31.');
      const hd = rows[hi].map((x) => String(x).trim());
      const epCol = hd.findIndex((h) => /^ep\b|ep\s*num/i.test(h));
      const dayCols = [];
      hd.forEach((h, i) => { if (/^\d{1,2}$/.test(h) && +h >= 1 && +h <= 31) dayCols.push([+h, i]); });
      let count = 0;
      rows.slice(hi + 1).forEach((r) => {
        const ep = epCol >= 0 ? String(r[epCol] ?? '').trim() : '';
        if (!ep) return;
        dayCols.forEach(([dNum, ci]) => {
          const val = String(r[ci] ?? '').trim().toUpperCase();
          if (AC.includes(val)) {
            setMark(ep, val, '', `${m}-${String(dNum).padStart(2, '0')}`);
            count++;
          }
        });
      });
      save();
      renderActivePane();
      HR.say('#m12', `Imported ${HR.N(count)} attendance marks into ${m}.`, 'ok');
    } catch (e) {
      HR.say('#m12', 'Import failed: ' + e.message, 1);
    }
  }

  function init() {
    $('#at-tab-daily').onclick = () => {
      gridMode = false;
      $('#at-tab-daily').classList.add('on');
      $('#at-tab-grid').classList.remove('on');
      $('#at-daily-pane').hidden = false;
      $('#at-grid-pane').hidden = true;
      $('#at-date-wrap').hidden = false;
      $('#at-grid-m-wrap').hidden = true;
      renderDaily();
    };
    $('#at-tab-grid').onclick = () => {
      gridMode = true;
      $('#at-tab-grid').classList.add('on');
      $('#at-tab-daily').classList.remove('on');
      $('#at-daily-pane').hidden = true;
      $('#at-grid-pane').hidden = false;
      $('#at-date-wrap').hidden = true;
      $('#at-grid-m-wrap').hidden = false;
      renderGrid();
    };

    $('#ats').onchange = renderActivePane;
    $('#at-act').onchange = renderActivePane;
    $('#atd').onchange = renderDaily;
    $('#at-grid-m').onchange = () => { $('#atm').value = $('#at-grid-m').value; renderGrid(); };

    $('#att').onchange = (e) => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      setMark(tr.dataset.k, tr.querySelector('select').value, tr.querySelector('input').value);
      save();
      updateSummaryText();
    };

    $('#ata').onclick = () => {
      const day = AT[$('#atd').value] || {};
      atList().forEach((r) => {
        const k = atK(r), m = day[k];
        if (!m?.[0]) setMark(k, 'P', m?.[1] || '');
      });
      save();
      renderDaily();
    };

    $('#at-all').onclick = () => {
      const day = AT[$('#atd').value] || {};
      atList().forEach((r) => {
        const k = atK(r), m = day[k];
        setMark(k, 'P', m?.[1] || '');
      });
      save();
      renderDaily();
    };

    $('#at-copy').onclick = () => {
      const d = $('#atd').value;
      if (!d) return;
      const dt = new Date(d + 'T00:00:00');
      dt.setDate(dt.getDate() - 1);
      const prevStr = HR.isoFromDate(dt);
      const prev = AT[prevStr];
      if (!prev) return HR.say('#m12', 'No marks found on previous day (' + prevStr + ').', 1);
      atList().forEach((r) => {
        const k = atK(r);
        if (prev[k]) setMark(k, prev[k][0], prev[k][1]);
      });
      save();
      renderDaily();
      HR.toast('Copied marks from ' + prevStr, 'ok');
    };

    $('#at-grid-wrap').onclick = (e) => {
      const btn = e.target.closest('[data-gk]');
      if (!btn) return;
      const k = btn.dataset.gk, gd = btn.dataset.gd;
      const cur = AT[gd]?.[k]?.[0] || '';
      const order = ['', ...AC];
      const next = order[(order.indexOf(cur) + 1) % order.length];
      setMark(k, next, AT[gd]?.[k]?.[1] || '', gd);
      save();
      btn.textContent = next || '-';
      btn.className = 'att-cell ' + next;
    };

    $('#atx').onclick = () => {
      if (!$('#atm').value) return HR.say('#m12', 'Choose a month.', 1);
      const R = buildMonthlyTable();
      HR.xo('#m12', HR.D.base + '_Attendance_' + $('#atm').value + '.xlsx', () => HR.xl(R.hd, R.rows, 'Attendance'));
    };

    $('#atp').onclick = () => {
      if (!$('#atm').value) return HR.say('#m12', 'Choose a month.', 1);
      const R = buildMonthlyTable();
      HR.xo('#m12', HR.D.base + '_Attendance_' + $('#atm').value + '.pdf', () => HR.pdf('Monthly Attendance Register - ' + $('#atm').value, `${HR.N(R.rows.length)} employees | ${HR.meta()}`, R.hd, R.rows));
    };

    $('#at-imp').onchange = (e) => {
      if (e.target.files[0]) importAttendanceExcel(e.target.files[0]);
      e.target.value = '';
    };

    $('#atb').onclick = () => HR.xo('#m12', 'Attendance_Payroll_Backup.json', async () =>
      new Blob([JSON.stringify({ ...AT, _pay: HR.payroll?.getData(), _join: HR.joining?.getData() })], { type: 'application/json' })
    );

    $('#atr').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        let n = 0;
        for (const [d, v] of Object.entries(j)) {
          if (!/^\d{4}-\d\d-\d\d$/.test(d)) continue;
          for (const [k, m] of Object.entries(v)) {
            if (Array.isArray(m) && ['', ...AC].includes(m[0])) {
              (AT[d] || (AT[d] = {}))[k] = [m[0], +m[1] || ''];
              n++;
            }
          }
        }
        if (j._join) {
          const curJoin = HR.joining?.getData() || [];
          j._join.forEach((x) => { if (x?.id && !curJoin.some((y) => y.id === x.id)) curJoin.push(x); });
          HR.joining?.setData(curJoin);
        }
        if (j._pay) HR.payroll?.mergeData(j._pay);
        save();
        renderActivePane();
        HR.say('#m12', `Restored ${HR.N(n)} attendance marks.`, 'ok');
      } catch (err) {
        HR.say('#m12', 'Invalid attendance backup file.', 1);
      }
      e.target.value = '';
    };
  }

  HR.attendance = {
    init,
    refresh: refreshSuppliers,
    atK,
    getAll: () => AT,
    setAll: (obj) => { if (obj && typeof obj === 'object') { AT = obj; save(); renderActivePane(); } }
  };
})(window);
