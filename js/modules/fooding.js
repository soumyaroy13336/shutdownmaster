(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let FOOD = HR.loadLS('food-v1', { actuals: {}, rate: 0 });
  if (!FOOD || typeof FOOD !== 'object') FOOD = { actuals: {}, rate: 0 };
  if (!FOOD.actuals) FOOD.actuals = {};

  function saveFood() {
    HR.saveLS('food-v1', FOOD, '#m4');
  }

  function fillSuppliers() {
    const D = HR.D;
    if (!D) return;
    const old = $('#fs').value;
    const keys = [...HR.G.keys()].sort(HR.ord);
    $('#fs').innerHTML = keys.map((k) =>
      `<option value="${HR.E(k)}">${HR.E(HR.lab(k))} (${HR.N(HR.G.get(k).length)})</option>`
    ).join('');
    if (old && HR.G.has(old)) $('#fs').value = old;
    if ($('#f-rate') && !$('#f-rate').value && FOOD.rate) $('#f-rate').value = FOOD.rate;
    updateCountAndPreview();
  }

  function getRows(k, y, m) {
    const D = HR.D;
    if (!D) return [];
    const end = new Date(y, m, 0);
    let rs = HR.G.get(k) || [];
    if ($('#fj').checked && D.fo >= 0) {
      rs = rs.filter((r) => {
        const d = HR.parseDateSmart(r[D.fo]);
        return !d || d <= end;
      });
    }
    if ($('#fx').checked) {
      rs = rs.filter((r) => !HR.isExitedBeforeMonth(r, D, y + '-' + String(m).padStart(2, '0')));
    }
    return rs;
  }

  function buildFoodingData(k) {
    const D = HR.D;
    const val = $('#fd-m').value || new Date().toISOString().slice(0, 7);
    const [y, m] = val.split('-').map(Number);
    const dn = new Date(y, m, 0).getDate();
    const g = (r, i) => (i >= 0 ? (r[i] ?? '') : '');
    const rs = getRows(k, y, m);
    const useAtt = $('#f-att') ? $('#f-att').checked : true;
    const pid = HR.getProjectId();

    let expTot = 0, actTot = 0;
    const rowsMeta = [];

    const rows = rs.map((r, i) => {
      const rIdx = D.rows.indexOf(r);
      const uid = HR.getRowUid(r, rIdx);
      let rowExp = 0;
      const dayMarks = Array.from({ length: dn }, (_, di) => {
        if (!useAtt || !HR.attendance?.getRowMark) return '';
        const ds = `${val}-${String(di + 1).padStart(2, '0')}`;
        const mk = HR.attendance.getRowMark(r, rIdx, ds);
        if (!mk || !mk[0]) return '';
        if (mk[0] === 'P') { rowExp += 1; return 1; }
        if (mk[0] === 'HD') { rowExp += 0.5; return 0.5; }
        return '';
      });
      const ak = `${pid}|${val}|${uid}`;
      const actual = FOOD.actuals[ak] !== undefined ? +FOOD.actuals[ak] : rowExp;
      expTot += rowExp;
      actTot += actual;
      rowsMeta.push({ uid, ak, rowExp, actual });
      return [i + 1, g(r, D.fe), g(r, D.fn), g(r, D.tc), ...dayMarks, actual, rowExp && actual !== rowExp ? `Exp ${rowExp}` : ''];
    });

    return {
      ym: val,
      days: dn,
      title: `Supplier Name- ${HR.lab(k)} ${HR.MN[m - 1]}'${y}`,
      hd: ['Sr. No.', 'Ep Number', 'Emp Name', 'Designation', ...Array.from({ length: dn }, (_, i) => String(i + 1)), 'Total', 'Remark'],
      rows,
      rowsMeta,
      expTot: HR.r2(expTot),
      actTot: HR.r2(actTot)
    };
  }

  function updateFoodingKpi(f) {
    if (!$('#fd-kpi')) return;
    const rate = +($('#f-rate')?.value ?? FOOD.rate ?? 0) || 0;
    FOOD.rate = rate;
    const variance = HR.r2(f.actTot - f.expTot);
    const totalCost = HR.r2(f.actTot * rate);
    $('#fd-kpi').innerHTML = [
      ['Expected (from Attendance)', HR.N(f.expTot), 'P = 1, HD = 0.5'],
      ['Actual Confirmed Meals', HR.N(f.actTot), 'Editable per worker'],
      ['Meal Variance', (variance > 0 ? '+' : '') + HR.N(variance), variance ? 'Actual - Expected' : 'Matched'],
      ['Actual Fooding Cost', HR.RS(totalCost), `@ ${HR.RS(rate)} / meal`]
    ].map(([l, v, s]) => `<div class="k"><b>${v}</b><span>${l}</span><small>${s}</small></div>`).join('');
  }

  function updateCountAndPreview() {
    if (!HR.D || !HR.G.size) return;
    const v = $('#fd-m').value || new Date().toISOString().slice(0, 7);
    if (!$('#fd-m').value) $('#fd-m').value = v;
    const k = $('#fs').value;
    const f = buildFoodingData(k);
    const [y, m] = v.split('-').map(Number);
    $('#fc').textContent = `${HR.N(f.rows.length)} employees | ${f.days} day columns | ${HR.MN[m - 1]}'${y}`;
    $('#fe').disabled = $('#fp').disabled = !f.rows.length;
    updateFoodingKpi(f);

    if (!f.rows.length) {
      $('#fd-prev').innerHTML = '<p class="mu" style="padding:14px">No employees match the selected supplier, month &amp; status filters.</p>';
      return;
    }
    const slice = f.rows.slice(0, 50);
    const totColIdx = 4 + f.days;
    $('#fd-prev').innerHTML = `<table><thead><tr>${f.hd.map((h) => `<th>${HR.E(h)}</th>`).join('')}</tr></thead><tbody>` +
      slice.map((r, ri) => {
        const meta = f.rowsMeta[ri];
        return `<tr>${r.map((val2, ci) => {
          if (ci === totColIdx) {
            return `<td><input class="pi" type="number" min="0" step="0.5" data-fd-ak="${HR.E(meta.ak)}" data-fd-exp="${meta.rowExp}" value="${val2}" style="width:68px"></td>`;
          }
          return `<td>${HR.E(val2)}</td>`;
        }).join('')}</tr>`;
      }).join('') + '</tbody></table>';
  }

  function foodingPdf(f) {
    const { jsPDF } = w.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const W = 285, fw = [9, 24, 52, 40], tl = [10, 20];
    const dw = (W - fw.reduce((a, b) => a + b) - tl.reduce((a, b) => a + b)) / f.days;
    const widths = [...fw, ...Array(f.days).fill(dw), ...tl];

    doc.autoTable({
      head: [f.hd],
      body: f.rows.map((r) => r.map(String)),
      margin: { top: 16, left: 6, right: 6, bottom: 6 },
      tableWidth: W,
      theme: 'grid',
      showHead: 'everyPage',
      styles: { fontSize: 7, cellPadding: { top: 0.5, bottom: 0.5, left: 0.8, right: 0.8 }, minCellHeight: 4.6, overflow: 'ellipsize', valign: 'middle', halign: 'center', lineColor: [60, 60, 60], lineWidth: 0.15, textColor: [0, 0, 0] },
      headStyles: { fillColor: [230, 233, 240], textColor: 0, fontStyle: 'bold', fontSize: 6.5 },
      columnStyles: Object.fromEntries(widths.map((x, i) => [i, { cellWidth: x, halign: i === 2 || i === 3 ? 'left' : 'center' }])),
      didDrawPage: () => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(0);
        doc.text(f.title, 6, 10);
      }
    });
    return doc.output('blob');
  }

  async function foodingXl(f) {
    const nc = f.hd.length;
    const wb = new w.ExcelJS.Workbook();
    const ws = wb.addWorksheet('Fooding', { views: [{ state: 'frozen', ySplit: 2 }] });
    ws.addRow([f.title]);
    ws.mergeCells(1, 1, 1, nc);
    ws.addRow(f.hd);
    f.rows.forEach((r) => ws.addRow(r.map((v) => (v === '' ? null : v))));
    [7, 16, 32, 26, ...Array(f.days).fill(4.2), 8, 16].forEach((x, i) => { ws.getColumn(i + 1).width = x; });
    ws.getCell(1, 1).font = { bold: true, size: 13 };
    ws.getRow(1).height = 24;
    const bd = { style: 'thin', color: { argb: 'FF444444' } };
    for (let i = 2; i <= f.rows.length + 2; i++) {
      const r = ws.getRow(i);
      for (let j = 1; j <= nc; j++) {
        const c = r.getCell(j);
        c.border = { top: bd, left: bd, bottom: bd, right: bd };
        c.alignment = { vertical: 'middle', horizontal: j === 3 || j === 4 ? 'left' : 'center' };
        if (i === 2) {
          c.font = { bold: true };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6E9F0' } };
        }
      }
    }
    ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:2' };
    return new Blob([await wb.xlsx.writeBuffer()], { type: HR.XT });
  }

  async function foodingZip() {
    const Z = new w.JSZip();
    const used = new Set();
    const ks = [...HR.G.keys()].sort(HR.ord);
    let i = 0, c = 0;
    for (const k of ks) {
      HR.say('#m4', `Preparing ${++i} of ${ks.length}: ${HR.lab(k)}`);
      await HR.tick();
      const f = buildFoodingData(k);
      if (!f.rows.length) continue;
      let nm = HR.slug(HR.lab(k), 'Supplier').slice(0, 50);
      while (used.has(nm.toUpperCase())) nm += '_' + i;
      used.add(nm.toUpperCase());
      Z.file('Excel/' + nm + '.xlsx', await foodingXl(f));
      Z.file('PDF/' + nm + '.pdf', foodingPdf(f));
      c++;
    }
    if (!c) throw new Error('No employees found for the selected month & filters.');
    HR.say('#m4', 'Compressing ZIP archive...');
    await HR.tick();
    return Z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  async function exportFooding(type) {
    if (!$('#fd-m').value) return HR.say('#m4', 'Please select a month.', 1);
    const k = $('#fs').value;
    const f = type === 'z' ? null : buildFoodingData(k);
    if (f && !f.rows.length) return HR.say('#m4', 'No employees found for this supplier and month.', 1);
    const base = type === 'z' ? 'All_Suppliers' : HR.slug(HR.lab(k), 'Supplier').slice(0, 50);
    const nm = base + '_Fooding_' + $('#fd-m').value + (type === 'e' ? '.xlsx' : type === 'p' ? '.pdf' : '.zip');
    await HR.xo('#m4', nm, () => (type === 'e' ? foodingXl(f) : type === 'p' ? foodingPdf(f) : foodingZip()));
  }

  function getActualCostSummary(ymOverride) {
    const D = HR.D;
    if (!D) return { expected: 0, actual: 0, mealRate: +FOOD.rate || 0, totalCost: 0 };
    const ym = ymOverride || $('#fd-m')?.value || new Date().toISOString().slice(0, 7);
    const [y, m] = ym.split('-').map(Number);
    const dn = HR.daysInMonth(ym);
    const pid = HR.getProjectId();
    let expected = 0, actual = 0;

    D.rows.forEach((r, rIdx) => {
      if (D.fo >= 0 && r[D.fo]) {
        const dt = HR.parseDateSmart(r[D.fo]);
        if (dt && dt > new Date(y, m, 0)) return;
      }
      if (HR.isExitedBeforeMonth(r, D, ym)) return;
      const uid = HR.getRowUid(r, rIdx);
      let rowExp = 0;
      if (HR.attendance?.getRowMark) {
        for (let d = 1; d <= dn; d++) {
          const mk = HR.attendance.getRowMark(r, rIdx, `${ym}-${String(d).padStart(2, '0')}`);
          if (mk && mk[0] === 'P') rowExp += 1;
          else if (mk && mk[0] === 'HD') rowExp += 0.5;
        }
      }
      const ak = `${pid}|${ym}|${uid}`;
      const rowAct = FOOD.actuals[ak] !== undefined ? +FOOD.actuals[ak] : rowExp;
      expected += rowExp;
      actual += rowAct;
    });

    const mealRate = +($('#f-rate')?.value ?? FOOD.rate ?? 0) || 0;
    return { expected: HR.r2(expected), actual: HR.r2(actual), mealRate, totalCost: HR.r2(actual * mealRate) };
  }

  function init() {
    ['#fs', '#fd-m', '#fj', '#fx', '#f-att'].forEach((s) => {
      if ($(s)) $(s).addEventListener('change', updateCountAndPreview);
    });
    if ($('#f-rate')) $('#f-rate').addEventListener('input', () => {
      FOOD.rate = +$('#f-rate').value || 0;
      saveFood();
      updateCountAndPreview();
      HR.planning?.refreshBudget?.();
    });
    if ($('#fd-prev')) $('#fd-prev').addEventListener('input', (e) => {
      const ak = e.target.dataset?.fdAk;
      if (!ak) return;
      FOOD.actuals[ak] = Math.max(0, +e.target.value || 0);
      saveFood();
      if (HR.D && HR.G.size) updateFoodingKpi(buildFoodingData($('#fs').value));
      HR.planning?.refreshBudget?.();
    });
    $('#fe').onclick = () => exportFooding('e');
    $('#fp').onclick = () => exportFooding('p');
    $('#fz').onclick = () => exportFooding('z');
  }

  HR.fooding = { init, refresh: fillSuppliers, getActualCostSummary };
})(window);
