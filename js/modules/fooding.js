(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  function fillSuppliers() {
    const D = HR.D;
    if (!D) return;
    const old = $('#fs').value;
    const keys = [...HR.G.keys()].sort(HR.ord);
    $('#fs').innerHTML = keys.map((k) =>
      `<option value="${HR.E(k)}">${HR.E(HR.lab(k))} (${HR.N(HR.G.get(k).length)})</option>`
    ).join('');
    if (old && HR.G.has(old)) $('#fs').value = old;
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
      rs = rs.filter((r) => !HR.isExitedRow(r, D));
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
    return {
      days: dn,
      title: `Supplier Name- ${HR.lab(k)} ${HR.MN[m - 1]}'${y}`,
      hd: ['Sr. No.', 'Ep Number', 'Emp Name', 'Designation', ...Array.from({ length: dn }, (_, i) => String(i + 1)), 'Total', 'Remark'],
      rows: rs.map((r, i) => [i + 1, g(r, D.fe), g(r, D.fn), g(r, D.tc), ...Array(dn).fill(''), '', ''])
    };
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

    if (!f.rows.length) {
      $('#fd-prev').innerHTML = '<p class="mu" style="padding:14px">No employees match the selected supplier, month &amp; status filters.</p>';
      return;
    }
    const slice = f.rows.slice(0, 50);
    $('#fd-prev').innerHTML = `<table><thead><tr>${f.hd.map((h) => `<th>${HR.E(h)}</th>`).join('')}</tr></thead><tbody>` +
      slice.map((r) => `<tr>${r.map((val2) => `<td>${HR.E(val2)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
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

  function init() {
    ['#fs', '#fd-m', '#fj', '#fx'].forEach((s) => $(s).addEventListener('change', updateCountAndPreview));
    $('#fe').onclick = () => exportFooding('e');
    $('#fp').onclick = () => exportFooding('p');
    $('#fz').onclick = () => exportFooding('z');
  }

  HR.fooding = { init, refresh: fillSuppliers };
})(window);
