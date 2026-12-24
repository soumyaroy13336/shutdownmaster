(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const IDB_KEY = 'att-rate-adv-v1';

  let STORE = {
    version: 1,
    fileName: '',
    sheetName: '',
    uploadedAt: null,
    rowCount: 0,
    uniqueEpCount: 0,
    duplicateEpCount: 0,
    totalAdvance: 0,
    ratedCount: 0,
    advCount: 0,
    avgRate: 0,
    byEp: {},   // epNorm -> { entries: [...], isDuplicate: bool }
    byName: {}  // nameNorm -> [epNorm...]
  };

  let LOADED = false;
  let LOAD_PROMISE = null;
  let LISTENERS = [];

  function normStr(v) {
    return String(v ?? '').replace(/\s+/g, ' ').trim();
  }

  function normEp(v) {
    return normStr(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function normKey(v) {
    return normStr(v).toUpperCase();
  }

  function parseNum(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const raw = String(v).trim();
    if (!raw || /^[—–\-]+$/.test(raw)) return null;
    const cleaned = raw.replace(/[,\u20B9\s]/g, '').replace(/^(rs\.?|inr)/i, '');
    if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  function fmtInr(n) {
    const num = Number(n) || 0;
    const sign = num < 0 ? '-' : '';
    return sign + '\u20B9' + Math.abs(num).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function fmtInrDec(n) {
    const num = Number(n) || 0;
    const sign = num < 0 ? '-' : '';
    return sign + '\u20B9' + Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function r2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  const PF_PCT = 12;
  const PF_CAP = 25000;
  const PT_MIN_GROSS = 12000;
  const PT_AMT = 200;

  function calcMonthStat(basicAmt, grossAmt) {
    const b = Math.max(0, Number(basicAmt) || 0);
    const g = Math.max(0, Number(grossAmt) || 0);
    const pfBase = b > 0 ? Math.min(b, PF_CAP) : 0;
    const pfAmt = pfBase > 0 ? Math.round(pfBase * (PF_PCT / 100)) : 0;
    const ptAmt = g >= PT_MIN_GROSS ? PT_AMT : 0;
    return { pfBase: Math.round(pfBase), pfAmt, ptAmt };
  }

  /**
   * Standard Salary Estimation Calculation:
   * - Basic Amount = Present × Daily Rate
   * - OT Rate / hr = Daily Rate ÷ 12 (12 hrs OT = 1 Present)
   * - OT Amount = (OT Hrs ÷ 12) × Daily Rate
   * - Gross = Basic + OT Amount
   * - PF = 12% of Basic, capped at ₹25,000/month (per month when byMonth provided)
   * - PT = ₹200/month if monthly Gross ≥ ₹12,000 (Gujarat slab, per month when byMonth provided)
   * - Net Payable = Gross − PF − PT − Supplier Advance − HO Advance
   * Note: Fooding (P/H + F) is strictly days-only and never included in wage amount.
   */
  function calcEstimate(present, otHrs, rate, supAdv, hoAdv, byMonth) {
    const p = Number(present) || 0;
    const ot = Number(otHrs) || 0;
    const r = Number(rate) || 0;
    const sa = Number(supAdv) || 0;
    const ha = Number(hoAdv) || 0;
    const hasRate = r > 0;
    const otDays = ot > 0 ? r2(ot / 12) : 0;
    const otRateHr = hasRate ? r2(r / 12) : 0;
    const basicAmt = hasRate ? Math.round(p * r) : 0;
    const otAmt = hasRate && ot > 0 ? Math.round((ot / 12) * r) : 0;
    const grossAmt = basicAmt + otAmt;

    let pfBase = 0;
    let pfAmt = 0;
    let ptAmt = 0;
    let statMonths = 0;
    if (hasRate) {
      const mEntries = byMonth && typeof byMonth === 'object' ? Object.values(byMonth).filter(Boolean) : [];
      if (mEntries.length > 0) {
        mEntries.forEach((rec) => {
          const mp = Number(rec.sum?.p ?? rec.p) || 0;
          const mot = Number(rec.sum?.ot ?? rec.ot) || 0;
          const mb = Math.round(mp * r);
          const mg = mb + (mot > 0 ? Math.round((mot / 12) * r) : 0);
          if (mb > 0 || mg > 0) statMonths++;
          const st = calcMonthStat(mb, mg);
          pfBase += st.pfBase;
          pfAmt += st.pfAmt;
          ptAmt += st.ptAmt;
        });
      } else {
        const st = calcMonthStat(basicAmt, grossAmt);
        pfBase = st.pfBase;
        pfAmt = st.pfAmt;
        ptAmt = st.ptAmt;
        statMonths = (basicAmt > 0 || grossAmt > 0) ? 1 : 0;
      }
    }

    const totalStatDed = pfAmt + ptAmt;
    const totalAdv = Math.round(sa + ha);
    const totalDed = totalStatDed + totalAdv;
    const netAmt = grossAmt - totalDed;
    return {
      present: r2(p),
      otHrs: r2(ot),
      otDays,
      rate: r,
      otRateHr,
      hasRate,
      basicAmt,
      otAmt,
      grossAmt,
      pfBase,
      pfAmt,
      ptAmt,
      statMonths,
      totalStatDed,
      supAdv: Math.round(sa),
      hoAdv: Math.round(ha),
      totalAdv,
      totalDed,
      netAmt
    };
  }

  function findHeaderRow(rows) {
    for (let r = 0; r < Math.min(12, rows.length); r++) {
      const row = (rows[r] || []).map((c) => normStr(c));
      if (row.filter(Boolean).length < 3) continue;
      const hasEp = row.some((h) => /^ep\b|ep\s*(no|num|number|id)/i.test(h));
      const hasRate = row.some((h) => /\brate\b|daily\s*rate|wage\s*rate|per\s*day/i.test(h));
      const hasAdv = row.some((h) => /\badv(ance)?\b/i.test(h));
      const hasDay01 = row.some((h) => h === '01' || h === '1');
      if (hasEp && (hasRate || hasAdv) && !hasDay01) {
        return { hdrIdx: r, headers: row };
      }
    }
    return null;
  }

  function pickSheetAndHeader(wb) {
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) return null;
    // Prefer non-duplicate sheet (Sheet1 / Rate / Advance / Master) first
    const ordered = wb.SheetNames.slice().sort((a, b) => {
      const aDup = /dup/i.test(a) ? 1 : 0;
      const bDup = /dup/i.test(b) ? 1 : 0;
      if (aDup !== bDup) return aDup - bDup;
      const aScore = /rate|adv|sheet1|data|list/i.test(a) ? -1 : 0;
      const bScore = /rate|adv|sheet1|data|list/i.test(b) ? -1 : 0;
      return aScore - bScore;
    });

    for (const sName of ordered) {
      const ws = wb.Sheets[sName];
      if (!ws || !ws['!ref']) continue;
      const rows = w.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
      // Also guard against Form XVI Attendance sheets (day columns 01..31 on next row)
      const found = findHeaderRow(rows);
      if (!found) continue;
      const nextRow = (rows[found.hdrIdx + 1] || []).map((c) => normStr(c));
      const isForm16 = nextRow.some((c) => c === '01') && nextRow.some((c) => c === '15') && nextRow.some((c) => c === '28');
      if (isForm16) continue;
      return { sheetName: sName, rows, ...found };
    }
    return null;
  }

  function hasAttendanceSheet(wb) {
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) return false;
    return wb.SheetNames.some((n) => /^(attendance|att\b|form\s*xvi|form\s*16)/i.test(String(n).trim()));
  }

  function isRateAdvWorkbook(wb) {
    // Never hijack an Attendance / Form XVI workbook that happens to also contain a WAGES SHEET tab!
    if (hasAttendanceSheet(wb)) return false;
    return !!pickSheetAndHeader(wb);
  }

  function detectColumns(headers) {
    const ix = (re, excl) => headers.findIndex((h) => re.test(h) && !(excl && excl.test(h)));
    const ep = ix(/^ep\b|ep\s*(no|num|number|id)/i);
    const name = ix(/^emp(loyee)?\s*name$|^worker\s*name$|^name$/i, /master|father|bank|supplier/i);
    const masterName = ix(/master\s*name/i);
    const desig = ix(/desig|trade|role|category/i);
    const supplier = ix(/^sup+lier$|contractor/i, /master|adv|amt|amount/i);
    const masterSupplier = ix(/master\s*sup+lier/i);
    const rate = ix(/\brate\b|daily\s*rate|wage\s*rate|per\s*day/i, /remark|date|status/i);
    const adv = ix(/sup+lier\s*adv|adv(ance)?\s*(amt|amount)|^adv(ance)?$/i, /remark|date/i);
    const remarks = ix(/remark|note|comment|reason/i);
    return { ep, name, masterName, desig, supplier, masterSupplier, rate, adv, remarks };
  }

  function parseWorkbook(wb, fileName) {
    const hit = pickSheetAndHeader(wb);
    if (!hit) {
      throw new Error(`Could not find Rate / Advance columns (EP NO, Rate, Adv Amount) in "${fileName}".`);
    }
    const { sheetName, rows, hdrIdx, headers } = hit;
    const cols = detectColumns(headers);
    if (cols.ep < 0) {
      throw new Error(`Missing "EP NO" column in "${fileName}" (${sheetName}).`);
    }
    if (cols.rate < 0 && cols.adv < 0) {
      throw new Error(`Missing "Rate" or "Adv Amount" column in "${fileName}" (${sheetName}).`);
    }

    const byEp = {};
    const byName = {};
    let rowCount = 0;
    let totalAdvance = 0;
    let ratedCount = 0;
    let advCount = 0;
    let rateSum = 0;

    for (let r = hdrIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const epRaw = normStr(row[cols.ep]);
      const epKey = normEp(epRaw);
      const empName = cols.name >= 0 ? normStr(row[cols.name]) : '';
      const masterName = cols.masterName >= 0 ? normStr(row[cols.masterName]) : '';
      const nameClean = empName || masterName;
      if (!epKey && !nameClean) continue;
      if (/^total\b/i.test(epRaw) || /^total\b/i.test(nameClean)) continue;

      const rateVal = cols.rate >= 0 ? parseNum(row[cols.rate]) : null;
      const rateNote = cols.rate >= 0 && rateVal === null ? normStr(row[cols.rate]) : '';
      const advVal = cols.adv >= 0 ? parseNum(row[cols.adv]) : null;
      const supplier = cols.supplier >= 0 ? normStr(row[cols.supplier]) : '';
      const masterSupplier = cols.masterSupplier >= 0 ? normStr(row[cols.masterSupplier]) : '';
      const desig = cols.desig >= 0 ? normStr(row[cols.desig]) : '';
      const remarks = cols.remarks >= 0 ? normStr(row[cols.remarks]) : '';

      const rec = {
        ep: epRaw,
        epKey,
        name: nameClean,
        masterName,
        desig,
        supplier,
        masterSupplier,
        rate: rateVal !== null && rateVal >= 0 ? rateVal : null,
        rateNote: /^[—–\-]+$/.test(rateNote) ? '' : rateNote,
        adv: advVal !== null && advVal >= 0 ? advVal : null,
        remarks
      };

      rowCount++;
      if (rec.rate !== null && rec.rate > 0) {
        ratedCount++;
        rateSum += rec.rate;
      }
      if (rec.adv !== null && rec.adv > 0) {
        advCount++;
        totalAdvance += rec.adv;
      }

      if (epKey) {
        if (!byEp[epKey]) byEp[epKey] = { entries: [], isDuplicate: false };
        byEp[epKey].entries.push(rec);
        if (byEp[epKey].entries.length > 1) byEp[epKey].isDuplicate = true;
      }

      const nmKey = normKey(nameClean);
      if (nmKey && epKey) {
        if (!byName[nmKey]) byName[nmKey] = [];
        if (!byName[nmKey].includes(epKey)) byName[nmKey].push(epKey);
      }
    }

    if (!rowCount) {
      throw new Error(`No valid Rate / Advance rows found in "${fileName}" (${sheetName}).`);
    }

    const epKeys = Object.keys(byEp);
    const duplicateEpCount = epKeys.filter((k) => byEp[k].isDuplicate).length;

    return {
      version: 1,
      fileName: fileName || 'Rate_Advance.xlsx',
      sheetName,
      uploadedAt: new Date().toISOString(),
      rowCount,
      uniqueEpCount: epKeys.length,
      duplicateEpCount,
      totalAdvance: Math.round(totalAdvance * 100) / 100,
      ratedCount,
      advCount,
      avgRate: ratedCount ? Math.round((rateSum / ratedCount) * 100) / 100 : 0,
      byEp,
      byName
    };
  }

  function hasData() {
    return (STORE.rowCount || 0) > 0 && Object.keys(STORE.byEp || {}).length > 0;
  }

  function getMeta() {
    return {
      fileName: STORE.fileName,
      sheetName: STORE.sheetName,
      uploadedAt: STORE.uploadedAt,
      rowCount: STORE.rowCount || 0,
      uniqueEpCount: STORE.uniqueEpCount || 0,
      duplicateEpCount: STORE.duplicateEpCount || 0,
      totalAdvance: STORE.totalAdvance || 0,
      ratedCount: STORE.ratedCount || 0,
      advCount: STORE.advCount || 0,
      avgRate: STORE.avgRate || 0
    };
  }

  function supMatches(a, b) {
    const ka = normKey(a);
    const kb = normKey(b);
    if (!ka || !kb) return false;
    return ka === kb || ka.includes(kb) || kb.includes(ka);
  }

  /**
   * Look up Rate & Supplier Advance for an employee.
   * Prefers exact EP + Supplier match, then Master Supplier match, then rated entry.
   */
  function lookup(ep, supplierHint, nameHint) {
    if (!hasData()) return null;
    const ek = normEp(ep);
    let bucket = ek ? STORE.byEp[ek] : null;

    // Fallback by unique name match if EP missing or unmatched
    if (!bucket && nameHint) {
      const candidates = STORE.byName[normKey(nameHint)] || [];
      if (candidates.length === 1) bucket = STORE.byEp[candidates[0]];
    }
    if (!bucket || !bucket.entries || !bucket.entries.length) return null;

    const entries = bucket.entries;
    let best = null;
    if (entries.length === 1) {
      best = entries[0];
    } else {
      if (supplierHint) {
        best = entries.find((e) => supMatches(e.supplier, supplierHint))
          || entries.find((e) => supMatches(e.masterSupplier, supplierHint));
      }
      if (!best) best = entries.find((e) => e.masterSupplier && supMatches(e.supplier, e.masterSupplier));
      if (!best) best = entries.find((e) => e.rate !== null && e.rate > 0);
      if (!best) best = entries.find((e) => e.adv !== null && e.adv > 0);
      if (!best) best = entries[0];
    }

    // Aggregate note if duplicate across suppliers
    const totalAdvAll = entries.reduce((s, e) => s + (Number(e.adv) || 0), 0);
    return {
      ...best,
      isDuplicate: !!bucket.isDuplicate,
      entryCount: entries.length,
      entries,
      totalAdvAll: Math.round(totalAdvAll * 100) / 100,
      source: 'sheet'
    };
  }

  /**
   * Unified resolver combining uploaded Rate/Advance sheet + Attendance Excel embedded fallback.
   */
  function resolve(ep, supplierHint, nameHint, fallback) {
    const hit = lookup(ep, supplierHint, nameHint);
    const fbRate = fallback && fallback.rate !== null && fallback.rate !== undefined && fallback.rate !== '' ? parseNum(fallback.rate) : null;
    const fbAdv = fallback && fallback.adv !== null && fallback.adv !== undefined && fallback.adv !== '' ? parseNum(fallback.adv) : null;

    if (hit) {
      return {
        ...hit,
        rate: hit.rate !== null ? hit.rate : fbRate,
        adv: hit.adv !== null ? hit.adv : fbAdv
      };
    }
    if (fbRate !== null || fbAdv !== null) {
      return {
        ep: normStr(ep),
        epKey: normEp(ep),
        name: normStr(nameHint),
        supplier: normStr(supplierHint),
        masterSupplier: '',
        rate: fbRate,
        rateNote: '',
        adv: fbAdv,
        remarks: '',
        isDuplicate: false,
        entryCount: 1,
        entries: [],
        totalAdvAll: fbAdv || 0,
        source: 'wages'
      };
    }
    return null;
  }

  function buildDupTooltip(info) {
    if (!info || !info.isDuplicate || !info.entries?.length) return '';
    return 'Duplicate EP across suppliers:\n' + info.entries.map((e, i) => {
      const rTxt = e.rate !== null ? fmtInr(e.rate) + '/d' : 'No Rate';
      const aTxt = e.adv !== null ? 'Adv ' + fmtInr(e.adv) : 'No Adv';
      return `${i + 1}. ${e.supplier || '-'} — ${rTxt} · ${aTxt}`;
    }).join('\n');
  }

  function notify() {
    LISTENERS.forEach((fn) => {
      try { fn(getMeta()); } catch (e) {}
    });
  }

  function onChange(fn) {
    if (typeof fn === 'function' && !LISTENERS.includes(fn)) LISTENERS.push(fn);
  }

  async function load() {
    if (LOADED) return STORE;
    if (LOAD_PROMISE) return LOAD_PROMISE;
    LOAD_PROMISE = (async () => {
      try {
        const saved = await HR.idbGet?.(IDB_KEY);
        if (saved && saved.byEp && typeof saved.byEp === 'object') {
          STORE = saved;
        }
      } catch (e) {
        // ignore
      }
      LOADED = true;
      return STORE;
    })();
    return LOAD_PROMISE;
  }

  async function save(newStore) {
    STORE = newStore;
    LOADED = true;
    try {
      await HR.idbSet?.(IDB_KEY, STORE);
    } catch (e) {
      // ignore
    }
    notify();
  }

  async function importWorkbook(wb, fileName) {
    const parsed = parseWorkbook(wb, fileName);
    await save(parsed);
    return parsed;
  }

  async function importFile(file) {
    if (!file) throw new Error('No file selected.');
    if (!w.XLSX) throw new Error('Excel library still loading. Try again in a moment.');
    const buf = await file.arrayBuffer();
    const wb = w.XLSX.read(buf, { type: 'array' });
    return importWorkbook(wb, file.name);
  }

  async function clear() {
    STORE = {
      version: 1, fileName: '', sheetName: '', uploadedAt: null,
      rowCount: 0, uniqueEpCount: 0, duplicateEpCount: 0,
      totalAdvance: 0, ratedCount: 0, advCount: 0, avgRate: 0,
      byEp: {}, byName: {}
    };
    LOADED = true;
    try {
      await HR.idbDel?.(IDB_KEY);
    } catch (e) {
      // ignore
    }
    notify();
  }

  function ensureModalBindings() {
    const modal = $('#ra-dup-modal');
    if (!modal || modal.dataset.bound === '1') return modal;
    modal.dataset.bound = '1';
    const close = () => { modal.hidden = true; };
    $('#ra-dup-close')?.addEventListener('click', close);
    $('#ra-dup-done')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => {
      if (e.target.id === 'ra-dup-modal') close();
    });
    return modal;
  }

  function openDupModal(ep, empName, info) {
    const modal = ensureModalBindings();
    if (!modal || !info) return;
    const entries = info.entries?.length ? info.entries : [info];
    const title = $('#ra-dup-title');
    const sub = $('#ra-dup-sub');
    const body = $('#ra-dup-body');
    if (title) title.textContent = `${empName || info.name || 'Employee'} — Rate & Advance Details`;
    if (sub) {
      sub.textContent = `EP: ${ep || info.ep || '-'} · ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} from "${STORE.fileName || 'Embedded Wages Sheet'}"`;
    }
    if (body) {
      body.innerHTML = `
        <div class="tw" style="max-height:52vh">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Supplier (Sheet)</th>
                <th>Master Supplier</th>
                <th>Designation</th>
                <th class="num">Daily Rate</th>
                <th class="num">Supplier Adv.</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${entries.map((e, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td><b>${HR.E(e.supplier || '-')}</b></td>
                  <td>${HR.E(e.masterSupplier || '-')}</td>
                  <td>${HR.E(e.desig || '-')}</td>
                  <td class="num">${e.rate !== null ? `<b>${fmtInr(e.rate)}</b>` : (e.rateNote ? `<span class="mu">${HR.E(e.rateNote)}</span>` : '&mdash;')}</td>
                  <td class="num">${e.adv !== null ? `<b>${fmtInr(e.adv)}</b>` : '&mdash;'}</td>
                  <td><small class="mu">${HR.E(e.remarks || '')}</small></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${entries.length > 1 ? `<p class="nt" style="margin-top:10px"><b>Duplicate Notice:</b> This EP Number appears <b>${entries.length} times</b> across different suppliers. The combined advance across all entries is <b>${fmtInr(info.totalAdvAll || 0)}</b>. Verify which supplier is paying this worker before final settlement.</p>` : ''}
      `;
    }
    modal.hidden = false;
  }

  function openSummaryModal() {
    const modal = ensureModalBindings();
    if (!modal || !hasData()) return;
    const m = getMeta();
    const title = $('#ra-dup-title');
    const sub = $('#ra-dup-sub');
    const body = $('#ra-dup-body');
    const dupKeys = Object.keys(STORE.byEp).filter((k) => STORE.byEp[k].isDuplicate);
    if (title) title.textContent = 'Rate & Supplier Advance Sheet';
    if (sub) sub.textContent = `${m.fileName} (${m.sheetName}) · ${HR.N(m.rowCount)} rows · ${HR.N(m.uniqueEpCount)} unique EPs`;
    if (body) {
      const kpiHtml = `
        <div class="kp" style="margin-bottom:14px">
          <div class="k"><b>${HR.N(m.uniqueEpCount)}</b><span>Unique EPs</span><small>${HR.N(m.rowCount)} total rows</small></div>
          <div class="k"><b>${HR.N(m.ratedCount)}</b><span>With Rate</span><small>Avg ${fmtInr(m.avgRate)}/day</small></div>
          <div class="k"><b>${fmtInr(m.totalAdvance)}</b><span>Total Advance</span><small>${HR.N(m.advCount)} workers</small></div>
          <div class="k"><b>${HR.N(m.duplicateEpCount)}</b><span>Duplicate EPs</span><small>Multiple suppliers</small></div>
        </div>
      `;
      const dupRows = dupKeys.flatMap((k) => {
        const list = STORE.byEp[k].entries;
        return list.map((e) => `
          <tr>
            <td><code>${HR.E(e.ep)}</code></td>
            <td><b>${HR.E(e.name || '-')}</b></td>
            <td>${HR.E(e.supplier || '-')}</td>
            <td>${HR.E(e.masterSupplier || '-')}</td>
            <td class="num">${e.rate !== null ? fmtInr(e.rate) : '&mdash;'}</td>
            <td class="num">${e.adv !== null ? fmtInr(e.adv) : '&mdash;'}</td>
          </tr>
        `);
      });
      body.innerHTML = kpiHtml + (dupRows.length
        ? `<h4 style="margin:6px 0 8px">Duplicate EP Entries (${dupKeys.length} workers, ${dupRows.length} rows)</h4>
           <div class="tw" style="max-height:42vh"><table><thead><tr><th>EP No</th><th>Name</th><th>Supplier</th><th>Master Supplier</th><th class="num">Rate</th><th class="num">Adv Amount</th></tr></thead><tbody>${dupRows.join('')}</tbody></table></div>`
        : `<p class="mu">No duplicate EP numbers found in this sheet.</p>`);
    }
    modal.hidden = false;
  }

  HR.rateAdvance = {
    load,
    importFile,
    importWorkbook,
    isRateAdvWorkbook,
    clear,
    hasData,
    getMeta,
    lookup,
    resolve,
    fmtInr,
    fmtInrDec,
    calcEstimate,
    parseNum,
    buildDupTooltip,
    openDupModal,
    openSummaryModal,
    onChange
  };
})(window);
