(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  let scanResult = null;
  let curPage = 1;
  const PAGE_SIZE = 50;

  function standardizeBank(name) {
    const s = String(name ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!s) return '';
    if (s === 'SBI' || s === 'STATE BANK') return 'STATE BANK OF INDIA';
    if (s === 'PNB') return 'PUNJAB NATIONAL BANK';
    if (s === 'BOB') return 'BANK OF BARODA';
    if (s === 'UBI' || s === 'UNION BANK') return 'UNION BANK OF INDIA';
    if (s === 'BOI') return 'BANK OF INDIA';
    if (s === 'CBI') return 'CENTRAL BANK OF INDIA';
    if (s === 'HDFC') return 'HDFC BANK';
    if (s === 'ICICI') return 'ICICI BANK';
    return s;
  }

  function scanMaster() {
    const D = HR.D;
    if (!D) return;
    const issues = [];
    const aadharCount = new Map();
    if (D.fa >= 0) {
      D.rows.forEach((r) => {
        const d = String(r[D.fa] ?? '').replace(/\D/g, '');
        if (d.length === 12) aadharCount.set(d, (aadharCount.get(d) || 0) + 1);
      });
    }

    const catCounts = new Map();
    const bump = (cat) => catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    const cleanedRows = [];
    const exitedRows = [];
    let fixableCount = 0;

    D.rows.forEach((orig, idx) => {
      const rn = orig.rn || (idx + 2);
      const r = [...orig];
      const sup = HR.lab(HR.key(r[D.sc]));
      const ep = D.fe >= 0 ? String(r[D.fe] ?? '').trim() : '';
      const nm = D.fn >= 0 ? String(r[D.fn] ?? '').trim() : '';

      const addIssue = (cat, colName, rawVal, suggestion, safeFix) => {
        bump(cat);
        if (safeFix) fixableCount++;
        issues.push({ rn, ep, nm, sup, cat, colName, rawVal: String(rawVal ?? ''), suggestion, safeFix });
      };

      // 1. Whitespace & error cells across columns
      D.headers.forEach((h, ci) => {
        const raw = String(r[ci] ?? '');
        if (raw === '#N/A' || raw === '#REF!' || raw === '#VALUE!') {
          addIssue('Formula Error (#N/A)', h, raw, 'Clear error cell', true);
          r[ci] = '';
        } else if (raw !== raw.replace(/\s+/g, ' ').trim()) {
          addIssue('Extra Whitespace', h, raw, raw.replace(/\s+/g, ' ').trim(), true);
          r[ci] = raw.replace(/\s+/g, ' ').trim();
        }
      });

      // 2. Trade & Bank normalization
      if (D.tc >= 0 && r[D.tc]) {
        const rawT = String(r[D.tc]).trim();
        const normT = HR.normalizeTrade(rawT);
        if (rawT !== normT) {
          addIssue('Trade Casing Variant', D.headers[D.tc], rawT, normT, true);
          r[D.tc] = normT;
        }
      }
      if (D.bn >= 0 && r[D.bn]) {
        const rawB = String(r[D.bn]).trim();
        const normB = standardizeBank(rawB);
        if (rawB !== normB) {
          addIssue('Bank Name Variant', D.headers[D.bn], rawB, normB, true);
          r[D.bn] = normB;
        }
      }

      // 3. IFSC Cleanup & Validation
      if (D.bf >= 0 && r[D.bf]) {
        const rawIf = String(r[D.bf]).trim();
        let normIf = rawIf.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (/^[A-Z]{4}O[A-Z0-9]{6}$/.test(normIf)) normIf = normIf.slice(0, 4) + '0' + normIf.slice(5);
        const validIf = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(normIf);
        if (rawIf !== normIf || !validIf) {
          addIssue(validIf ? 'IFSC Formatting Typo' : 'Invalid IFSC Length/Format', D.headers[D.bf], rawIf, validIf ? normIf : 'Verify with passbook (must be 11 chars)', validIf);
          if (validIf) r[D.bf] = normIf;
        }
      }

      // 4. Contact No cleanup (+91 stripping)
      if (D.fc >= 0 && r[D.fc]) {
        const rawPh = String(r[D.fc]).trim();
        const digits = rawPh.replace(/\D/g, '');
        if (digits.length === 12 && digits.startsWith('91')) {
          const clean10 = digits.slice(2);
          addIssue('Contact +91 Prefix', D.headers[D.fc], rawPh, clean10, true);
          r[D.fc] = clean10;
        } else if (digits.length !== 10) {
          addIssue('Invalid Contact Number', D.headers[D.fc], rawPh, 'Must be 10 digits', false);
        }
      }

      // 5. Aadhaar & UAN checks
      if (D.fa >= 0) {
        const rawAa = String(r[D.fa] ?? '').trim();
        const dAa = rawAa.replace(/\D/g, '');
        if (!rawAa) addIssue('Missing Aadhaar', D.headers[D.fa], '', 'Collect 12-digit Aadhaar', false);
        else if (dAa.length !== 12) addIssue('Invalid Aadhaar Length', D.headers[D.fa], rawAa, `Found ${dAa.length} digits (need 12)`, false);
        else if ((aadharCount.get(dAa) || 0) > 1) addIssue('Duplicate Aadhaar', D.headers[D.fa], dAa, `Appears ${aadharCount.get(dAa)} times in sheet`, false);
      }
      if (D.fu >= 0 && r[D.fu]) {
        const uanD = String(r[D.fu]).replace(/\D/g, '');
        if (uanD.length !== 12) addIssue('Invalid UAN Length', D.headers[D.fu], r[D.fu], `Found ${uanD.length} digits (need 12)`, false);
      }

      // 6. Date standardization (DOB / DOJ)
      [['DOB', D.fdb], ['DOJ', D.fo]].forEach(([lbl, ci]) => {
        if (ci < 0 || !r[ci]) return;
        const rawDt = String(r[ci]).trim();
        const parsed = HR.parseDateSmart(rawDt);
        if (!parsed) {
          addIssue(`Malformed ${lbl} Date`, D.headers[ci], rawDt, 'Fix invalid year/date syntax', false);
        } else {
          const std = HR.fmtDate(parsed);
          if (rawDt !== std) {
            addIssue(`Mixed ${lbl} Date Format`, D.headers[ci], rawDt, std, true);
            r[ci] = std;
          }
        }
      });

      // 7. Missing Work Order & Exited status
      if (D.fw >= 0 && !String(r[D.fw] ?? '').trim()) {
        addIssue('Missing Work Order', D.headers[D.fw], '', 'Assign valid Work Order', false);
      }
      if (HR.isExitedRow(orig, D)) {
        exitedRows.push(r);
        addIssue('Exited Workforce (LEFT/TERM)', D.headers[D.fr], orig[D.fr], 'Archive from active payroll', false);
      } else {
        cleanedRows.push(r);
      }
      r.rn = rn;
    });

    scanResult = {
      issues,
      catCounts,
      fixableCount,
      cleanedActive: cleanedRows,
      exitedRows,
      allCleaned: [...cleanedRows, ...exitedRows].sort((a, b) => a.rn - b.rn)
    };
    curPage = 1;
    populateCleanerFilters();
    renderScanResult();
    $('#cl-apply').disabled = !fixableCount;
    $('#cl-dl-xl').disabled = $('#cl-dl-pdf').disabled = false;
    HR.say('#m-cl', `Scanned ${HR.N(D.rows.length)} rows: found ${HR.N(issues.length)} issues (${HR.N(fixableCount)} auto-fixable).`, 'ok');
  }

  function populateCleanerFilters() {
    if (!scanResult) return;
    const cats = [...scanResult.catCounts.entries()].sort((a, b) => b[1] - a[1]);
    $('#cl-cat').innerHTML = '<option value="">All issues (' + HR.N(scanResult.issues.length) + ')</option>' +
      cats.map(([c, n]) => `<option value="${HR.E(c)}">${HR.E(c)} (${HR.N(n)})</option>`).join('');

    const sups = [...new Set(scanResult.issues.map((x) => x.sup))].sort();
    $('#cl-sup').innerHTML = '<option value="">All suppliers</option>' +
      sups.map((s) => `<option value="${HR.E(s)}">${HR.E(s)}</option>`).join('');
  }

  function getFilteredIssues() {
    if (!scanResult) return [];
    const cat = $('#cl-cat').value;
    const sup = $('#cl-sup').value;
    const q = $('#cl-search').value.trim().toLowerCase();
    return scanResult.issues.filter((x) =>
      (!cat || x.cat === cat) &&
      (!sup || x.sup === sup) &&
      (!q || [x.ep, x.nm, x.sup, x.cat, x.rawVal, x.suggestion].join('|').toLowerCase().includes(q))
    );
  }

  function renderScanResult() {
    const D = HR.D;
    if (!scanResult || !D) return;
    $('#cl-kpi').innerHTML = [
      ['Total Rows Scanned', HR.N(D.rows.length), '', ''],
      ['Active Pool After Split', HR.N(scanResult.cleanedActive.length), `${HR.N(scanResult.exitedRows.length)} exited`, ''],
      ['Total Issues Found', HR.N(scanResult.issues.length), '', scanResult.issues.length ? 'warn' : ''],
      ['Auto-Fixable Cells', HR.N(scanResult.fixableCount), 'Safe whitespace/case/date/IFSC', '']
    ].map(([a, b, s, c]) => `<div class="k ${c}"><b>${b}</b><span>${a}</span>${s ? `<small>${s}</small>` : ''}</div>`).join('');

    const catEntries = [...scanResult.catCounts.entries()].sort((a, b) => b[1] - a[1]);
    $('#cl-summary').innerHTML = catEntries.length
      ? `<div class="tb">${catEntries.map(([c, n]) => `<button type="button" class="ch" data-pick-cat="${HR.E(c)}" style="cursor:pointer">${HR.E(c)} <b>${HR.N(n)}</b></button>`).join('')}</div>`
      : '';

    const list = getFilteredIssues();
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (curPage > totalPages) curPage = totalPages;
    const slice = list.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

    $('#cl-tbl').innerHTML = slice.length
      ? `<table><thead><tr><th>Row</th><th>EP No</th><th>Employee</th><th>Supplier</th><th>Category</th><th>Column</th><th>Current Value</th><th>Suggested Fix</th><th>Auto-Fix</th></tr></thead><tbody>` +
        slice.map((x) => `<tr><td>${x.rn}</td><td>${HR.E(x.ep || '-')}</td><td>${HR.E(x.nm || '-')}</td><td>${HR.E(x.sup)}</td><td><span class="pl ${x.safeFix ? 'wn' : 'no'}">${HR.E(x.cat)}</span></td><td>${HR.E(x.colName)}</td><td><code>${HR.E(x.rawVal || '(blank)')}</code></td><td>${HR.E(x.suggestion)}</td><td>${x.safeFix ? '<span class="pl ok">Safe Auto</span>' : '<span class="pl in">Manual</span>'}</td></tr>`).join('') +
        '</tbody></table>'
      : '<p class="mu" style="padding:14px">No issues match the current filter.</p>';

    $('#cl-pager').innerHTML = `<span>Showing ${HR.N(slice.length)} of ${HR.N(list.length)} issues (Page ${curPage} of ${totalPages})</span>
      <span class="row">
        <button type="button" class="bt g s" id="cl-prev" ${curPage <= 1 ? 'disabled' : ''}>&larr; Prev</button>
        <button type="button" class="bt g s" id="cl-next" ${curPage >= totalPages ? 'disabled' : ''}>Next &rarr;</button>
      </span>`;
  }

  async function applyAutoFixes() {
    if (!scanResult || !HR.D) return;
    HR.D.rows = scanResult.allCleaned.map((r) => [...r]);
    HR.D.rows.forEach((r, idx) => { r.rn = idx + 2; });
    await HR.applyParsedSheetToUI(!HR.D.isSample);
    HR.toast(`Applied ${HR.N(scanResult.fixableCount)} safe auto-fixes across master sheet`, 'ok');
    scanMaster();
  }

  function exportCleanedWorkbook() {
    if (!scanResult || !HR.D) return;
    const D = HR.D;
    const issueHd = ['Sheet Row', 'EP No', 'Employee Name', 'Supplier', 'Issue Category', 'Column', 'Current Value', 'Suggested Action', 'Type'];
    const issueRows = scanResult.issues.map((x) => [x.rn, x.ep, x.nm, x.sup, x.cat, x.colName, x.rawVal, x.suggestion, x.safeFix ? 'Auto-Fixed' : 'Manual Review']);
    return HR.xo('#m-cl', D.base + '_CLEANED_MASTER.xlsx', () => HR.xlMulti([
      { name: 'Cleaned_Active_MASTER', headers: D.headers, rows: scanResult.cleanedActive },
      { name: 'Exited_LEFT_Archive', headers: D.headers, rows: scanResult.exitedRows },
      { name: 'Quality_Issue_Log', headers: issueHd, rows: issueRows }
    ]));
  }

  function exportAuditPdf() {
    if (!scanResult || !HR.D) return;
    const D = HR.D;
    const list = getFilteredIssues().slice(0, 1200);
    const hd = ['Row', 'EP No', 'Employee', 'Supplier', 'Issue Category', 'Column', 'Value', 'Suggested Action'];
    const rows = list.map((x) => [x.rn, x.ep, x.nm, x.sup, x.cat, x.colName, x.rawVal, x.suggestion]);
    return HR.xo('#m-cl', D.base + '_Quality_Audit.pdf', () => HR.pdf(`${D.base} | Data Quality Audit`, `Scanned: ${HR.N(D.rows.length)} rows | Issues: ${HR.N(scanResult.issues.length)} | Auto-fixable: ${HR.N(scanResult.fixableCount)} | ${HR.meta()}`, hd, rows));
  }

  function init() {
    $('#cl-scan').onclick = scanMaster;
    $('#cl-apply').onclick = applyAutoFixes;
    $('#cl-dl-xl').onclick = exportCleanedWorkbook;
    $('#cl-dl-pdf').onclick = exportAuditPdf;
    $('#cl-cat').onchange = () => { curPage = 1; renderScanResult(); };
    $('#cl-sup').onchange = () => { curPage = 1; renderScanResult(); };
    const debouncedCl = HR.debounce ? HR.debounce(() => { curPage = 1; renderScanResult(); }, 140) : () => { curPage = 1; renderScanResult(); };
    $('#cl-search').oninput = debouncedCl;
    $('#cl-summary').onclick = (e) => {
      const btn = e.target.closest('[data-pick-cat]');
      if (!btn) return;
      $('#cl-cat').value = btn.dataset.pickCat;
      curPage = 1;
      renderScanResult();
    };
    $('#cl-pager').onclick = (e) => {
      if (e.target.id === 'cl-prev' && curPage > 1) { curPage--; renderScanResult(); }
      if (e.target.id === 'cl-next') { curPage++; renderScanResult(); }
    };
  }

  HR.cleaner = { init, refresh: () => { scanResult = null; if (HR.D) scanMaster(); } };
})(window);
