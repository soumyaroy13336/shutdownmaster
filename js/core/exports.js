(function (w) {
  'use strict';

  const HR = w.HR;

  HR.slug = (s, fb = 'Export') => {
    const out = String(s || '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
    return out || fb;
  };

  HR.safeFilename = (name) => {
    const clean = String(name || 'export.bin').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim();
    return clean || 'export.bin';
  };

  HR.meta = () => {
    const src = HR.D ? HR.D.name : (HR.CO.n || 'Shutdown HR Dashboard');
    return `Source: ${src} | Generated: ${new Date().toLocaleDateString('en-GB')}`;
  };

  let lastFallbackUrl = null;
  HR.saveBlob = async function (rawName, blob, msgId) {
    if (!blob || !(blob instanceof Blob) || blob.size === 0) {
      throw new Error('Generated file was empty.');
    }
    const name = HR.safeFilename(rawName);
    if (w.navigator && typeof w.navigator.msSaveOrOpenBlob === 'function') {
      w.navigator.msSaveOrOpenBlob(blob, name);
    } else {
      if (lastFallbackUrl) {
        try { URL.revokeObjectURL(lastFallbackUrl); } catch (e) {}
      }
      const u = URL.createObjectURL(blob);
      lastFallbackUrl = u;
      const a = document.createElement('a');
      a.href = u;
      a.download = name;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { try { a.remove(); } catch (e) {} }, 250);

      if (msgId) {
        const el = HR.$(msgId);
        if (el) {
          el.className = 'ms ok';
          el.innerHTML = '';
          el.appendChild(document.createTextNode('Ready: ' + name + ' \u2014 '));
          const link = document.createElement('a');
          link.href = u;
          link.download = name;
          link.textContent = 'Click here if download did not start';
          link.style.color = 'var(--pb)';
          link.style.fontWeight = '600';
          el.appendChild(link);
        }
      }
    }
    HR.toast('Downloaded ' + name, 'ok');
  };

  HR.xo = async function (msgId, name, makeFn) {
    const btns = HR.$$('.view .bt');
    const prevDisabled = btns.map((b) => b.disabled);
    btns.forEach((b) => { b.disabled = true; });
    if (msgId) HR.say(msgId, 'Preparing ' + name + '...');
    await HR.tick();
    let ok = true;
    try {
      const blob = await makeFn();
      await HR.saveBlob(name, blob, msgId);
    } catch (e) {
      ok = false;
      const errMsg = 'Could not export: ' + (e && e.message ? e.message : String(e));
      if (msgId) HR.say(msgId, errMsg, 1);
      HR.toast(errMsg, 'er');
    } finally {
      btns.forEach((b, i) => { b.disabled = prevDisabled[i]; });
    }
    return ok;
  };

  HR.out = (name, makeFn) => HR.xo('#m3', name, makeFn);

  function addStyledSheet(wb, name, hd, body, freezeRow = 1) {
    const safeName = String(name || 'Data').replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Data';
    const ws = wb.addWorksheet(safeName, { views: [{ state: 'frozen', ySplit: freezeRow }] });
    ws.addRow(hd);
    body.forEach((r) => ws.addRow(r.map((v) => (v === '' || v == null ? null : v))));
    hd.forEach((h, i) => {
      let maxLen = Math.min(Math.max(String(h || '').length, 8), 24);
      for (let k = 0; k < Math.min(body.length, 400); k++) {
        const len = String(body[k][i] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      ws.getColumn(i + 1).width = Math.min(maxLen + 3, 46);
    });
    const hdrRow = ws.getRow(1);
    hdrRow.height = 28;
    hdrRow.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });
    const border = { style: 'thin', color: { argb: 'FFD9E1EE' } };
    for (let rIdx = 2; rIdx <= body.length + 1; rIdx++) {
      const row = ws.getRow(rIdx);
      for (let cIdx = 1; cIdx <= hd.length; cIdx++) {
        const cell = row.getCell(cIdx);
        cell.border = { top: border, left: border, bottom: border, right: border };
        if (typeof cell.value === 'number') {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        }
      }
    }
    if (hd.length > 0) {
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: hd.length } };
    }
    ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' };
    return ws;
  }

  HR.xl = async function (hd, body, sheetName = 'Data', maybeRows) {
    if (!w.ExcelJS) throw new Error('Excel engine not loaded yet.');
    // Backward-compatible: accept both (headers, rows, sheetName) AND (title, subtitle, headers, rows)
    let actualHd = hd;
    let actualBody = body;
    let actualSheet = sheetName || 'Data';
    if (typeof hd === 'string' && Array.isArray(sheetName) && Array.isArray(maybeRows)) {
      actualSheet = hd.replace(/[\\/?*[\]:]/g, '_').slice(0, 28) || 'Data';
      actualHd = sheetName;
      actualBody = maybeRows;
    }
    const wb = new w.ExcelJS.Workbook();
    wb.creator = HR.CO.n || 'Shutdown HR Dashboard';
    addStyledSheet(wb, actualSheet, actualHd, actualBody);
    return new Blob([await wb.xlsx.writeBuffer()], { type: HR.XT });
  };

  HR.xlMulti = async function (sheets) {
    if (!w.ExcelJS) throw new Error('Excel engine not loaded yet.');
    const wb = new w.ExcelJS.Workbook();
    wb.creator = HR.CO.n || 'Shutdown HR Dashboard';
    const used = new Set();
    sheets.forEach((s, i) => {
      let nm = String(s.name || ('Sheet' + (i + 1))).replace(/[\\/?*[\]:]/g, '_').slice(0, 28) || ('Sheet' + (i + 1));
      let unique = nm;
      let suffix = 2;
      while (used.has(unique.toUpperCase())) unique = nm.slice(0, 26) + '_' + (suffix++);
      used.add(unique.toUpperCase());
      addStyledSheet(wb, unique, s.headers, s.rows, s.freezeRow || 1);
    });
    return new Blob([await wb.xlsx.writeBuffer()], { type: HR.XT });
  };

  HR.pdf = function (title, sub, hd, rows, opts = {}) {
    if (!w.jspdf || !w.jspdf.jsPDF) throw new Error('PDF engine not loaded yet.');
    const { jsPDF } = w.jspdf;
    const body = rows.map((r) => r.map((v) => String(v ?? '')));
    const stats = hd.map((h, i) => {
      let mx = String(h).length;
      let wd = Math.max(...String(h).split(' ').map((x) => x.length));
      for (const r of body) {
        const s = r[i] || '';
        if (s.length > mx) mx = s.length;
        for (const word of s.split(' ')) {
          if (word.length > wd) wd = word.length;
        }
      }
      return [mx, wd];
    });
    const lay = (av, fs) => {
      const cw = fs * 0.26;
      const bounds = stats.map(([m, wd]) => {
        const mn = Math.min(Math.max(wd, 3), 16) * cw + 2.4;
        return [mn, Math.max(mn, Math.min(m, 32) * cw + 2.4)];
      });
      const sm = bounds.reduce((s, x) => s + x[0], 0);
      const sp = bounds.reduce((s, x) => s + x[1], 0);
      if (sm > av) return null;
      return sp <= av
        ? bounds.map((x) => x[1] * Math.min(av / sp, 1.15))
        : bounds.map((x) => x[0] + ((x[1] - x[0]) * (av - sm)) / Math.max(sp - sm, 1));
    };

    let fmt = 'a3', fs = 5, colWidths = null;
    for (const [pf, W, sizes] of [['a4', 281, [8, 7, 6.5, 6]], ['a3', 404, [9, 8, 7, 6.5, 6, 5.5, 5, 4.5]]]) {
      for (const s of sizes) {
        const t = lay(W, s);
        if (t) { fmt = pf; fs = s; colWidths = t; break; }
      }
      if (colWidths) break;
    }
    if (!colWidths) colWidths = hd.map(() => 404 / Math.max(hd.length, 1));

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: fmt });
    const PW = doc.internal.pageSize.getWidth();
    doc.autoTable({
      head: [hd],
      body,
      margin: { top: 22, left: 8, right: 8, bottom: opts.signature ? 22 : 12 },
      tableWidth: colWidths.reduce((a, b) => a + b, 0),
      theme: 'grid',
      showHead: 'everyPage',
      styles: {
        fontSize: fs, cellPadding: 1, overflow: 'linebreak',
        lineColor: [205, 212, 226], lineWidth: 0.1, textColor: [20, 33, 61], valign: 'middle'
      },
      headStyles: { fillColor: [31, 58, 95], textColor: 255, halign: 'center', fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 247, 251] },
      columnStyles: Object.fromEntries(colWidths.map((x, i) => [i, { cellWidth: x }])),
      didDrawPage: () => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(31, 58, 95);
        doc.text(String(title || ''), 8, 10);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(90, 103, 133);
        doc.text(String(sub || ''), 8, 15);
        if (HR.CO.n) doc.text(HR.CO.n, PW - 8, 10, { align: 'right' });
      }
    });

    const pages = doc.getNumberOfPages();
    const PH = doc.internal.pageSize.getHeight();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(7.5);
      doc.setTextColor(90, 103, 133);
      doc.text(`Page ${i} of ${pages}`, PW - 8, PH - 5, { align: 'right' });
      doc.text((HR.CO.n ? HR.CO.n + ' | ' : '') + 'Shutdown HR & Payroll System', 8, PH - 5);
    }

    if (opts.signature) {
      doc.setPage(pages);
      const ySig = Math.min((doc.lastAutoTable ? doc.lastAutoTable.finalY : PH - 30) + 12, PH - 14);
      doc.setDrawColor(140);
      doc.setFontSize(8);
      doc.setTextColor(40);
      const labels = ['Prepared By (HR / Time Office)', 'Checked By (Contractor / Admin)', 'Approved By (Site / Plant Head)'];
      const xs = [16, PW / 2 - 22, PW - 68];
      labels.forEach((lbl, idx) => {
        doc.line(xs[idx], ySig, xs[idx] + 52, ySig);
        doc.text(lbl, xs[idx], ySig + 4);
      });
    }

    return doc.output('blob');
  };
})(window);
