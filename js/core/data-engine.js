(function (w) {
  'use strict';

  const HR = w.HR;
  HR.D = null;
  HR.S = null;
  HR.G = new Map();
  HR.selS = new Set();
  HR.selC = new Set();
  HR.rawWorkbook = null;

  HR.nv = function (v) {
    if (v == null) return '';
    if (v instanceof Date) {
      const p = (n) => String(n).padStart(2, '0');
      return p(v.getUTCDate()) + '-' + p(v.getUTCMonth() + 1) + '-' + v.getUTCFullYear();
    }
    if (typeof v === 'object') {
      if ('error' in v) return String(v.error || '#N/A');
      if ('result' in v) return HR.nv(v.result);
      if (v.richText) return v.richText.map((t) => t.text).join('').trim();
      if ('text' in v) return HR.nv(v.text);
      return '';
    }
    if (typeof v === 'number') {
      return Number.isInteger(v) && Math.abs(v) >= 1e10 ? String(v) : v;
    }
    return String(v).trim();
  };

  HR.fx = (a, b) => (HR.D ? HR.D.headers.findIndex((h) => a.test(h) && !(b && b.test(h))) : -1);

  HR.detectColumns = function (headers) {
    const ix = (a, b) => headers.findIndex((h) => a.test(h) && !(b && b.test(h)));
    let sc = ix(/^supplier$/i);
    if (sc < 0) sc = ix(/supplier|contractor|vendor/i);
    sc = Math.max(sc, 0);

    let tc = ix(/^(trade|designation)$/i);
    if (tc < 0) tc = ix(/trade|designation|skill|category/i);
    if (tc < 0) tc = Math.max(headers.findIndex((_, i) => i !== sc), 0);

    let fn = ix(/^emp(loyee)?\s*name$/i);
    if (fn < 0) fn = ix(/name/i, /father|bank|supplier/i);

    return {
      sc,
      tc,
      fg: tc,
      fe: ix(/^ep\b|ep\s*(no|num)/i),
      fn,
      ff: ix(/father/i),
      fdb: ix(/d\.?o\.?b|birth/i),
      fa: ix(/aadh?ar/i),
      fc: ix(/contact|mobile|phone/i),
      fu: ix(/uan/i),
      fo: ix(/^doj$|joining/i),
      fw: ix(/work\s*order|^wo\b/i),
      bp: ix(/as per bank/i),
      ba: ix(/a\/c|account|acct/i, /check|ifsc|name|contact/i),
      bf: ix(/ifsc/i),
      bn: ix(/^bank\s*name$/i),
      fg_st: ix(/gate\s*pass/i),
      ac: ix(/account\s*check/i),
      fr: ix(/^remarks?$/i),
      es: ix(/esic/i),
      dr: ix(/(day|daily)\s*(rate|wage)|rate\s*(per|\/)\s*day|^rate$/i)
    };
  };

  HR.buildDataset = function (fileName, headers, rows, sheetNames = ['MASTER'], activeSheetIdx = 0, isSample = false) {
    const cleanHeaders = headers.map((h, i) => String(h || '').trim() || ('Column ' + (i + 1)));
    const cols = HR.detectColumns(cleanHeaders);
    const D = {
      name: fileName,
      base: fileName.replace(/\.[^.]+$/, ''),
      headers: cleanHeaders,
      rows,
      sheetNames,
      activeSheetIdx,
      isSample,
      ...cols
    };
    D._bi = null;
    D.cs = null;
    D.ct = null;
    HR.D = D;
    HR.S = null;
    HR.selC = new Set(cleanHeaders.keys());
    HR.groupSuppliers();
    return D;
  };

  HR.groupSuppliers = function (activeOnly = false) {
    const D = HR.D;
    if (!D) return;
    D._bi = null;
    HR.G = new Map();
    const list = activeOnly ? D.rows.filter((r) => !HR.isExitedRow(r, D)) : D.rows;
    list.forEach((r) => {
      const k = HR.key(r[D.sc]);
      if (!HR.G.has(k)) HR.G.set(k, []);
      HR.G.get(k).push(r);
    });
    HR.selS = new Set(HR.G.keys());
  };

  HR.getActiveWorkOrders = function () {
    const D = HR.D;
    if (!D || D.fw < 0) return [];
    const set = new Set();
    D.rows.forEach((r) => {
      const v = String(r[D.fw] ?? '').trim();
      if (v) set.add(v);
    });
    return [...set].sort();
  };

  HR.applyParsedSheetToUI = async function (persistIDB = true) {
    const D = HR.D;
    if (!D) return;
    if (HR.$('#fn')) HR.$('#fn').textContent = D.name + ` (${HR.N(D.rows.length)} rows)`;
    if (HR.$('#idb-clear')) HR.$('#idb-clear').hidden = D.isSample && !persistIDB;
    if (HR.$('#sheet-pick-wrap')) {
      const showPick = D.sheetNames && D.sheetNames.length > 1;
      HR.$('#sheet-pick-wrap').hidden = !showPick;
      if (showPick) {
        HR.$('#sheet-pick').innerHTML = D.sheetNames.map((nm, idx) => `<option value="${idx}"${idx === D.activeSheetIdx ? ' selected' : ''}>${HR.E(nm)}</option>`).join('');
      }
    }
    HR.$('#chip').textContent = `${D.name} | ${HR.N(D.rows.length)} records`;
    HR.$('#chip').className = 'chip ok';

    // Default month across modules based on max DOJ
    let mx = null;
    if (D.fo >= 0) {
      D.rows.forEach((r) => {
        const d = HR.parseDateSmart(r[D.fo]);
        if (d && (!mx || d > mx)) mx = d;
      });
    }
    mx = mx || new Date();
    const ym = mx.getFullYear() + '-' + String(mx.getMonth() + 1).padStart(2, '0');
    if (HR.$('#fd-m') && !HR.$('#fd-m').value) HR.$('#fd-m').value = ym;

    if (persistIDB && !D.isSample) {
      await HR.idbSet('masterWorkbook', {
        name: D.name,
        headers: D.headers,
        rows: D.rows.map((r) => [...r]),
        sheetNames: D.sheetNames,
        activeSheetIdx: D.activeSheetIdx,
        savedAt: Date.now()
      });
      if (HR.$('#idb-clear')) HR.$('#idb-clear').hidden = false;
    }

    // Trigger all listeners / modules safely
    HR.onMasterLoaded?.();
  };

  HR.parseWorksheetAt = function (wb, idx) {
    const sheets = wb.worksheets.filter((w) => w.actualRowCount > 1);
    const ws = sheets[idx] || sheets[0];
    if (!ws) throw new Error('No data rows were found in this workbook.');
    const nc = ws.columnCount;
    const raw = [];
    ws.eachRow((r) => {
      const row = [];
      for (let c = 1; c <= nc; c++) row.push(HR.nv(r.getCell(c).value));
      row.rn = r.number;
      raw.push(row);
    });
    const hd = raw.shift().map(String);
    const rows = raw.filter((r) => r.some((v) => v !== ''));
    const keep = hd.map((h, i) => (h.trim() || rows.some((r) => r[i] !== '') ? i : -1)).filter((i) => i >= 0);
    const headers = keep.map((i) => hd[i].trim() || ('Column ' + (i + 1)));
    const projected = rows.map((r) => {
      const y = keep.map((i) => r[i]);
      y.rn = r.rn;
      return y;
    });
    return { headers, rows: projected, sheetNames: sheets.map((s) => s.name) };
  };

  HR.loadWorkbookFile = async function (file) {
    if (!/\.xls[xm]$/i.test(file.name)) {
      return HR.say('#m1', 'Please choose an .xlsx or .xlsm file.', 1);
    }
    HR.$('#fn').textContent = file.name;
    HR.say('#m1', 'Reading Excel workbook in browser, please wait...');
    await HR.tick();
    try {
      const wb = new w.ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const sheets = wb.worksheets.filter((ws) => ws.actualRowCount > 1);
      if (!sheets.length) throw new Error('No worksheets with data rows were found.');
      let idx = sheets.findIndex((s) => /^master$/i.test(s.name.trim()));
      if (idx < 0) idx = 0;
      HR.rawWorkbook = wb;
      const parsed = HR.parseWorksheetAt(wb, idx);
      HR.buildDataset(file.name, parsed.headers, parsed.rows, parsed.sheetNames, idx, false);
      await HR.applyParsedSheetToUI(true);
      HR.say('#m1', `Loaded ${HR.N(HR.D.rows.length)} records across ${HR.N(HR.G.size)} suppliers (${HR.D.headers.length} columns) from "${parsed.sheetNames[idx]}". Auto-saved in browser cache.`, 'ok');
      HR.toast(`Loaded ${HR.N(HR.D.rows.length)} employee records`, 'ok');
    } catch (e) {
      HR.say('#m1', 'Could not read file: ' + (e && e.message ? e.message : e), 1);
    }
  };

  HR.switchWorksheet = async function (idx) {
    if (!HR.rawWorkbook || !HR.D) return;
    try {
      const parsed = HR.parseWorksheetAt(HR.rawWorkbook, idx);
      HR.buildDataset(HR.D.name, parsed.headers, parsed.rows, parsed.sheetNames, idx, false);
      await HR.applyParsedSheetToUI(true);
      HR.say('#m1', `Switched to "${parsed.sheetNames[idx]}" (${HR.N(HR.D.rows.length)} records).`, 'ok');
    } catch (e) {
      HR.say('#m1', 'Could not switch sheet: ' + e.message, 1);
    }
  };

  HR.restoreCachedMaster = async function () {
    const cached = await HR.idbGet('masterWorkbook');
    if (!cached || !cached.headers || !cached.rows) return false;
    const rows = cached.rows.map((r, i) => {
      const a = [...r];
      a.rn = i + 2;
      return a;
    });
    HR.buildDataset(cached.name, cached.headers, rows, cached.sheetNames || ['MASTER'], cached.activeSheetIdx || 0, false);
    await HR.applyParsedSheetToUI(false);
    HR.say('#m1', `Restored "${cached.name}" from browser cache (${HR.N(rows.length)} records). Upload a new file anytime to replace.`, 'ok');
    return true;
  };

  HR.loadSampleMaster = async function () {
    const headers = [
      'SNO', 'EP NO', 'Emp Name', 'Father Name', 'D.O.B', 'Aadhar No', 'Contact No',
      'UAN .NO ', 'DESIGNATION', 'DOJ', 'SUPPLIER', 'Work Order',
      'Employee Name as per Bank', 'Bank A/c.no', 'IFSC CODE', 'Bank name',
      'GATE PASS STATUS', 'ACCOUNT  CHECK', 'Remarks'
    ];
    const suppliers = [
      'APEX MECH CONTRACTORS', 'ALPHA PIPING WORKS  ', 'NOVA STEEL ERECTORS  ',
      'VERTEX INDUSTRIAL SERVICES', 'ZENITH RIGGING CO', 'ORBIT PLANT MAINT', 'PRIME WELD TECH'
    ];
    const trades = [
      'FITTER', 'Static Fitter', 'Fabrication Fitter', 'RIGGER', 'WELDER',
      'ARC WELDER', 'HELPER', 'SAFETY SUPERVISOR', 'Safety Supervisor', 'FOREMAN', 'SCAFFOLDER', 'ELECTRICIAN'
    ];
    const workOrders = ['WO-DEMO-101', 'WO-DEMO-102', 'WO-DEMO-103', 'WO-DEMO-104', 'WO-DEMO-105'];
    const banks = [
      ['SBIN', 'STATE BANK OF INDIA'], ['PUNB', 'PUNJAB NATIONAL BANK'],
      ['BARB', 'BANK OF BARODA'], ['UBIN', 'UNION BANK OF INDIA'],
      ['HDFC', 'HDFC BANK'], ['ICIC', 'ICICI BANK'], ['FINO', 'FINO PAYMENTS BANK']
    ];
    const firstNames = ['AARAV', 'VIVAAN', 'REYANS', 'ISHAAN', 'KABIR', 'DEVANSH', 'NIHAL', 'RYAN', 'TANMAY', 'SUYASH', 'PARTH', 'KUSHAL', 'CHIRAG'];
    const lastNames = ['KULKARNI', 'DESHMUKH', 'BANSAL', 'CHOPRA', 'MALHOTRA', 'SHETTY', 'HEGDE', 'KAMAT', 'GADGIL', 'PHADKE', 'GOKHALE', 'BHATNAGAR'];

    const rows = [];
    for (let i = 1; i <= 90; i++) {
      const fn = firstNames[i % firstNames.length] + ' ' + lastNames[(i * 3) % lastNames.length];
      const fth = i === 14 ? '#N/A' : (firstNames[(i + 5) % firstNames.length] + ' ' + lastNames[(i * 3) % lastNames.length]);
      const sup = suppliers[i % suppliers.length];
      const trd = trades[i % trades.length];
      const wo = i % 19 === 0 ? '' : workOrders[i % workOrders.length];
      const bk = banks[i % banks.length];
      const dob = i === 18 ? '02-04-199' : `${String((i % 27) + 1).padStart(2, '0')}-${String((i % 12) + 1).padStart(2, '0')}-${1978 + (i % 24)}`;
      const doj = i % 3 === 0 ? `10/${String((i % 28) + 1).padStart(2, '0')}/2026` : `${String((i % 27) + 1).padStart(2, '0')}.11.2026`;
      const ep = 'DM' + String(10000 + i);
      const aadhar = i % 23 === 0 ? '9876543210' : String(450011220000 + i * 137).slice(0, 12);
      const uan = i % 13 === 0 ? '' : String(101200300000 + i * 71).slice(0, 12);
      const phone = i % 15 === 0 ? '+9198200100' + String(i % 100).padStart(2, '0') : '98' + String(10000000 + i * 12345).slice(0, 8);
      const acNo = i % 25 === 0 ? '203040506070' : i === 7 ? '' : String(300010002000 + i * 97);
      let ifsc = bk[0] + '000' + String(1000 + i);
      if (i === 11) ifsc = 'SBIN0009999\'';
      if (i === 22) ifsc = 'FINO-0000001';
      const gp = i % 7 === 0 ? 'Applied' : i % 11 === 0 ? '' : 'Valid';
      const acChk = gp === 'Valid' && acNo ? 'CHECK' : 'DOC MISSING';
      let rem = '';
      if (i % 14 === 0) rem = 'LEFT';
      else if (i === 29) rem = 'TERMINATED';
      else if (!acNo) rem = 'NO BANK DETAIL';
      const r = [i, ep, fn, fth, dob, aadhar, phone, uan, trd, doj, sup, wo, fn, acNo, ifsc, bk[1], gp, acChk, rem];
      r.rn = i + 1;
      rows.push(r);
    }

    HR.buildDataset('Sample_Shutdown_Master.xlsx', headers, rows, ['MASTER'], 0, true);
    await HR.applyParsedSheetToUI(false);
    HR.say('#m1', 'Loaded 90-record Sample Shutdown Master Sheet (with work orders, suppliers & intentional data quirks for testing).', 'ok');
    HR.toast('Sample Master Sheet ready', 'ok');
  };
})(window);
