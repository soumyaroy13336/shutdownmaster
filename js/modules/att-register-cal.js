(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;

  const IDB_KEY = 'att-reg-cal-v1';
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const CODE_META = {
    P: { label: 'Present', cls: 'p' },
    'H/D': { label: 'Half Day', cls: 'hd' },
    HD: { label: 'Half Day', cls: 'hd' },
    AB: { label: 'Absent', cls: 'ab' },
    A: { label: 'Absent', cls: 'ab' },
    'W/OFF': { label: 'Weekoff', cls: 'wo' },
    WO: { label: 'Weekoff', cls: 'wo' },
    'C/OFF': { label: 'Comp Off', cls: 'wo' },
    L: { label: 'Leave', cls: 'lv' },
    'P/H': { label: 'Paid Holiday', cls: 'ph' },
    H: { label: 'Holiday', cls: 'ph' },
    PP: { label: 'Nat. Holiday', cls: 'ph' },
    F: { label: 'Only for Fooding', cls: 'fd' }
  };

  const PALETTE_TOOLS = [
    { key: 'P', label: 'P', title: 'Present (Key: P or 1)', cls: 'st-p' },
    { key: 'H/D', label: 'H/D', title: 'Half Day (Key: H or 2)', cls: 'st-hd' },
    { key: 'AB', label: 'AB', title: 'Absent (Key: A or 3)', cls: 'st-ab' },
    { key: 'W/OFF', label: 'W/OFF', title: 'Weekoff (Key: W or 4)', cls: 'st-wo' },
    { key: 'C/OFF', label: 'C/OFF', title: 'Comp Off', cls: 'st-wo' },
    { key: 'L', label: 'L', title: 'Leave (Key: L or 5)', cls: 'st-lv' },
    { key: 'P/H', label: 'P/H', title: 'Paid Holiday (Key: 6)', cls: 'st-ph' },
    { key: 'PP', label: 'PP', title: 'National Holiday', cls: 'st-ph' },
    { key: 'F', label: 'F', title: 'Fooding Only (Key: F)', cls: 'st-fd' },
    { key: '__OT__', label: 'OT', title: 'Overtime Hours Mode (or right-click any day)', cls: 'st-ot-tool' },
    { key: '', label: 'Clear', title: 'Clear Day Entry (Key: 0 / Del)', cls: 'st-clr' }
  ];

  const SUP_NONE = '(No Supplier)';

  let STORE = { version: 1, months: {}, selectedEmpKey: '', activeMonthKey: '' };
  let LOADED_IDB = false;
  let BOUND = false;
  let ACTIVE_TOOL = 'P';
  let ACTIVE_FILTER = 'all';
  let KB_IDX = -1;
  let UNDO_STACK = []; // array of batches: [{ monthKey, empKey, day, kind, prevVal, nextVal }]
  let SAVE_QUEUE = Promise.resolve();
  let SAVE_STATE = 'idle'; // 'idle' | 'saving' | 'saved' | 'error'
  let LAST_SAVE_ERR = '';
  let LINKED_HANDLES = {}; // monthKey -> FileSystemFileHandle (session-only unless re-picked)
  let DRAG = null; // { monthKey, empKey, cardEl, startDay, seenDays:Set, toolCode, startedMoved:bool }
  let OT_POP = null; // DOM element
  let OT_TARGET = null; // { monthKey, empKey, day }
  let SUPPRESS_NEXT_CLICK = false;

  function normStr(v) {
    return String(v ?? '').replace(/\s+/g, ' ').trim();
  }

  function normEp(v) {
    return normStr(v).toUpperCase();
  }

  function empKeyOf(emp) {
    return emp.ep || `NAME:${(emp.name || '').toUpperCase()}`;
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) {
      return '';
    }
  }

  function fmtExcelDate(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const utc = Math.round((v - 25569) * 86400 * 1000);
      const d = new Date(utc);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = SHORT_MONTHS[d.getUTCMonth()];
        const yy = d.getUTCFullYear();
        return `${dd}-${mm}-${yy}`;
      }
    }
    return normStr(v);
  }

  function toUint8(buf) {
    if (!buf) return null;
    if (buf instanceof Uint8Array) return buf;
    if (buf instanceof ArrayBuffer) return new Uint8Array(buf);
    if (ArrayBuffer.isView(buf)) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    return null;
  }

  function calcSummary(emp) {
    let p = 0, wo = 0, ph = 0, lv = 0, ab = 0, nh = 0, inlineF = 0;
    const days = emp.days || {};
    Object.values(days).forEach((raw) => {
      const code = normStr(raw).toUpperCase();
      if (!code) return;
      if (code === 'P') p += 1;
      else if (code === 'H/D' || code === 'HD') p += 0.5;
      else if (code === 'PP') { p += 1; nh += 1; }
      else if (code === 'W/OFF' || code === 'WO' || code === 'C/OFF') wo += 1;
      else if (code === 'P/H' || code === 'H') ph += 1;
      else if (code === 'L') lv += 1;
      else if (code === 'AB' || code === 'A') ab += 1;
      else if (code === 'F') inlineF += 1;
    });
    const otSum = Object.values(emp.ot || {}).reduce((s, v) => s + (Number(v) || 0), 0);
    const f = (Number(emp.tailF) || 0) + inlineF;
    emp.f = f;
    emp.sum = {
      p,
      wo,
      ph,
      lv,
      ab,
      nh,
      paid: p + wo + ph + lv,
      ot: Math.round(otSum * 100) / 100
    };
    return emp.sum;
  }

  function hasActivity(emp) {
    if (!emp) return false;
    return Object.keys(emp.days || {}).length > 0 || (emp.f || 0) > 0 || (emp.sum?.ot || 0) > 0 || (emp.sum?.p || 0) > 0;
  }

  function getMonthEditCount(m) {
    return m && m.edits ? Object.keys(m.edits).length : 0;
  }

  function getTotalEditCount() {
    return Object.values(STORE.months).reduce((s, m) => s + getMonthEditCount(m), 0);
  }

  function getEmpEditCountInMonth(m, empKey) {
    if (!m || !m.edits) return 0;
    let c = 0;
    for (const e of Object.values(m.edits)) {
      if (e.empKey === empKey) c++;
    }
    return c;
  }

  function getEmpTotalEdits(empKey) {
    return Object.values(STORE.months).reduce((s, m) => s + getEmpEditCountInMonth(m, empKey), 0);
  }

  function codeForMonth(m, toolKey) {
    if (!toolKey || toolKey === '__OT__') return toolKey;
    return (m?.codeMap && m.codeMap[toolKey]) ? m.codeMap[toolKey] : toolKey;
  }

  function detectMonthYear(rows, dayStart = 8, fallbackName = '') {
    let monthIdx = -1;
    let year = new Date().getFullYear();

    for (let r = 0; r < Math.min(18, rows.length); r++) {
      const row = rows[r] || [];
      const joined = row.map((x) => normStr(x)).filter(Boolean).join(' ');
      if (/for the month/i.test(joined)) {
        for (const cell of row) {
          const s = normStr(cell).toLowerCase();
          const m = MONTH_NAMES.findIndex((mn) => mn.toLowerCase() === s || SHORT_MONTHS[MONTH_NAMES.indexOf(mn)]?.toLowerCase() === s);
          if (m >= 0) monthIdx = m;
          const y = Number(cell);
          if (y >= 2000 && y <= 2100) year = y;
        }
      }
      const pm = joined.match(/from\s+\d{1,2}-([A-Za-z]{3})-(\d{2,4})/i);
      if (pm && monthIdx < 0) {
        const m = SHORT_MONTHS.findIndex((sm) => sm.toLowerCase() === pm[1].toLowerCase());
        if (m >= 0) monthIdx = m;
        const y = Number(pm[2]);
        if (!isNaN(y)) year = y < 100 ? 2000 + y : y;
      }
    }

    if (monthIdx < 0) {
      const checkCols = dayStart !== 8 ? [dayStart, 8] : [8];
      for (let r = 0; r < Math.min(18, rows.length) && monthIdx < 0; r++) {
        for (const c of checkCols) {
          const s = normStr((rows[r] || [])[c]).toLowerCase();
          const m = MONTH_NAMES.findIndex((mn) => mn.toLowerCase() === s);
          if (m >= 0) {
            monthIdx = m;
            break;
          }
        }
      }
    }

    // Fallback: inspect filename e.g. Nov_2026 / December 2026 / 2026-11
    if (monthIdx < 0 && fallbackName) {
      const fn = String(fallbackName);
      const ym = /(20\d{2})[-_](\d{1,2})/.exec(fn);
      if (ym) {
        year = Number(ym[1]);
        const mi = Number(ym[2]) - 1;
        if (mi >= 0 && mi <= 11) monthIdx = mi;
      } else {
        for (let i = 0; i < 12; i++) {
          if (new RegExp(`\\b(${MONTH_NAMES[i]}|${SHORT_MONTHS[i]})\\b`, 'i').test(fn)) {
            monthIdx = i;
            break;
          }
        }
        const yr = /\b(20\d{2})\b/.exec(fn);
        if (yr) year = Number(yr[1]);
      }
    }

    if (monthIdx < 0) monthIdx = new Date().getMonth();
    const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    return { monthKey, monthIdx, monthName: MONTH_NAMES[monthIdx], year, daysInMonth };
  }

  function buildWagesLookup(wb) {
    const map = new Map();
    const wagesSheetName = wb.SheetNames.find((n) => /wages\s*sheet/i.test(n.trim()));
    if (!wagesSheetName) return map;
    const ws = wb.Sheets[wagesSheetName];
    if (!ws) return map;
    const rows = w.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

    let hdrIdx = -1;
    for (let r = 0; r < Math.min(20, rows.length); r++) {
      if ((rows[r] || []).some((c) => /ep\s*number/i.test(normStr(c)))) {
        hdrIdx = r;
        break;
      }
    }
    if (hdrIdx < 0) return map;
    const hdr = rows[hdrIdx] || [];
    const colOf = (rx, def = -1) => {
      const idx = hdr.findIndex((c) => rx.test(normStr(c)));
      return idx >= 0 ? idx : def;
    };
    const epCol = colOf(/ep\s*number/i, -1);
    if (epCol < 0) return map;
    const supCol = colOf(/sd\s*sup+lier|sup+lier/i, -1);
    const dojCol = colOf(/date\s*of\s*joining/i, -1);
    const uanCol = colOf(/uan\s*no/i, -1);
    const desigCol = colOf(/designation/i, -1);
    const rateCol = colOf(/daily\s*rate|wage\s*rate|per\s*day|\brate\b/i, -1);
    const advCol = colOf(/sup+lier\s*adv|adv(ance)?\s*(amt|amount)|^adv(ance)?$/i, -1);

    for (let r = hdrIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const ep = normEp(row[epCol]);
      if (!ep) continue;
      map.set(ep, {
        sup: supCol >= 0 ? normStr(row[supCol]) : '',
        doj: dojCol >= 0 ? fmtExcelDate(row[dojCol]) : '',
        uan: uanCol >= 0 ? normStr(row[uanCol]) : '',
        desig: desigCol >= 0 ? normStr(row[desigCol]) : '',
        rate: rateCol >= 0 ? (HR.rateAdvance?.parseNum?.(row[rateCol]) ?? null) : null,
        adv: advCol >= 0 ? (HR.rateAdvance?.parseNum?.(row[advCol]) ?? null) : null
      });
    }
    return map;
  }

  function findHeaderInfo(rows) {
    // Pass 1: Form XVI header (same exact detector as att-calendar.js)
    let hdrIdx = -1;
    for (let r = 0; r < Math.min(30, rows.length); r++) {
      const row = rows[r] || [];
      const hasEp = row.some((c) => /ep\s*number|^ep\s*(no|num)?$/i.test(normStr(c)));
      const hasName = row.some((c) => /employee.*name|name\s*of\s*workman|emp\.?\s*name|^name$/i.test(normStr(c)));
      if (hasEp && hasName) {
        hdrIdx = r;
        break;
      }
    }
    if (hdrIdx < 0) return null;

    const hdr = rows[hdrIdx] || [];
    const colOf = (rx, def = -1) => {
      const idx = hdr.findIndex((c) => rx.test(normStr(c)));
      return idx >= 0 ? idx : def;
    };

    const epCol = colOf(/ep\s*number|^ep\s*(no|num)?$/i, 1);
    const uanCol = colOf(/uan\s*no|^uan$/i, -1);
    const workmanNameCol = colOf(/name\s*of\s*workman/i, -1);
    const fullNameCol = colOf(/employee.*full\s*name|employee.*name|emp\.?\s*name|^name$/i, 3);
    const nameCol = workmanNameCol >= 0 ? workmanNameCol : fullNameCol;
    const rowTypeCol = colOf(/attendance\s*\/\s*overtime|overtime\s*hours/i, -1);
    const desigCol = colOf(/designation|trade/i, -1);
    const supCol = colOf(/sup+lier/i, -1);
    const dojCol = colOf(/date\s*of\s*joining|^doj$/i, -1);

    // Day columns: check hdrIdx + 1 first (Form XVI), then hdrIdx itself (generic matrix)
    const nextRow = rows[hdrIdx + 1] || [];
    let dayStart = nextRow.findIndex((c) => normStr(c) === '01' || normStr(c) === '1');
    let dataStartRow = hdrIdx + 2;
    let format = 'form16';

    if (dayStart < 0) {
      const sameRowD1 = hdr.findIndex((c) => {
        const s = normStr(c);
        return s === '01' || s === '1';
      });
      if (sameRowD1 >= 0) {
        dayStart = sameRowD1;
        dataStartRow = hdrIdx + 1;
        format = 'matrix';
      } else {
        dayStart = 8;
      }
    }

    const remarkCol = colOf(/remark/i, dayStart + 41);
    return {
      format,
      hdrIdx,
      dataStartRow,
      epCol,
      uanCol,
      nameCol,
      workmanNameCol,
      fullNameCol,
      rowTypeCol,
      desigCol,
      supCol,
      dojCol,
      dayStart,
      mobileCol: colOf(/mobile/i, -1),
      remarkCol
    };
  }

  function detectCodeConvention(employees) {
    const counts = { 'H/D': 0, HD: 0, AB: 0, A: 0, 'W/OFF': 0, WO: 0, 'P/H': 0, H: 0 };
    for (const emp of employees) {
      for (const v of Object.values(emp.origDays || {})) {
        const c = normStr(v).toUpperCase();
        if (counts[c] !== undefined) counts[c]++;
      }
    }
    return {
      'H/D': counts.HD > counts['H/D'] ? 'HD' : 'H/D',
      AB: counts.A > counts.AB ? 'A' : 'AB',
      'W/OFF': counts.WO > counts['W/OFF'] ? 'WO' : 'W/OFF',
      'P/H': counts.H > counts['P/H'] ? 'H' : 'P/H'
    };
  }

  function parseWorkbook(wb, buf, fileName) {
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) {
      throw new Error(`No sheets found in ${fileName}`);
    }
    const sheetName = wb.SheetNames.find((n) => /^attendance$/i.test(n.trim())) || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws['!ref']) {
      throw new Error(`Worksheet "${sheetName}" in ${fileName} is empty.`);
    }

    // Force range start to (0, 0) so rows[r][c] ALWAYS maps to Excel row (r+1) and col c (0-based)!
    const origRange = w.XLSX.utils.decode_range(ws['!ref']);
    const rows = w.XLSX.utils.sheet_to_json(ws, {
      header: 1,
      defval: '',
      range: { s: { r: 0, c: 0 }, e: origRange.e }
    });

    const info = findHeaderInfo(rows);
    if (!info) {
      throw new Error(`Could not find Attendance headers (EP Number / Employee Name / Day columns 01..31) in "${fileName}" (${sheetName}).`);
    }

    const meta = detectMonthYear(rows, info.dayStart, fileName);
    const wagesLookup = buildWagesLookup(wb);
    const tailStart = Math.max((info.remarkCol >= 0 ? info.remarkCol : info.dayStart + meta.daysInMonth) + 1, info.dayStart + meta.daysInMonth + 10);
    const employees = [];
    let emptyStreak = 0;
    let hasAnyOtRow = false;

    for (let r = info.dataStartRow; r < rows.length; r++) {
      const row = rows[r] || [];
      const rowType = info.rowTypeCol >= 0 ? normStr(row[info.rowTypeCol]) : '';
      const ep = normEp(row[info.epCol]);
      const name = normStr(row[info.nameCol]) || (info.fullNameCol >= 0 ? normStr(row[info.fullNameCol]) : '');

      if (!ep && !name) {
        if (!rowType) {
          emptyStreak++;
          if (emptyStreak > 200) break;
        } else {
          emptyStreak = 0;
        }
        continue;
      }
      emptyStreak = 0;
      if (rowType && !/^attendance$/i.test(rowType)) continue;
      if (/^total\b/i.test(ep) || /^total\b/i.test(name)) continue;

      const excelRow = r + 1; // exact 1-based Excel row number!
      const days = {};
      const origDays = {};
      for (let d = 1; d <= meta.daysInMonth; d++) {
        const val = normStr(row[info.dayStart + d - 1]).toUpperCase();
        if (val) {
          days[d] = val;
          origDays[d] = val;
        }
      }

      // Check next row for Overtime Hours (Form XVI)
      let otExcelRow = null;
      const ot = {};
      const origOt = {};
      const nextRow = rows[r + 1] || [];
      if (info.rowTypeCol >= 0 && /overtime/i.test(normStr(nextRow[info.rowTypeCol]))) {
        otExcelRow = r + 2; // exact 1-based Excel row number!
        hasAnyOtRow = true;
        for (let d = 1; d <= meta.daysInMonth; d++) {
          const rawOt = nextRow[info.dayStart + d - 1];
          const num = Number(rawOt);
          if (rawOt !== '' && rawOt !== null && !isNaN(num) && num > 0) {
            ot[d] = num;
            origOt[d] = num;
          }
        }
      }

      let tailF = 0;
      if (info.format === 'form16') {
        for (let c = tailStart; c < row.length; c++) {
          if (normStr(row[c]).toUpperCase() === 'F') tailF++;
        }
      }

      const wExtra = ep ? wagesLookup.get(ep) : null;
      const rec = {
        ep,
        uan: (info.uanCol >= 0 ? normStr(row[info.uanCol]) : '') || wExtra?.uan || '',
        name,
        desig: (info.desigCol >= 0 ? normStr(row[info.desigCol]) : '') || wExtra?.desig || '',
        sup: (info.supCol >= 0 ? normStr(row[info.supCol]) : '') || wExtra?.sup || '',
        doj: (info.dojCol >= 0 ? fmtExcelDate(row[info.dojCol]) : '') || wExtra?.doj || '',
        mob: info.mobileCol >= 0 ? normStr(row[info.mobileCol]) : '',
        rem: info.remarkCol >= 0 ? normStr(row[info.remarkCol]) : '',
        rate: wExtra?.rate ?? null,
        adv: wExtra?.adv ?? null,
        excelRow,
        otExcelRow,
        dayStartCol: info.dayStart,
        origDays,
        origOt,
        days,
        ot,
        tailF,
        f: 0,
        sum: { p: 0, wo: 0, ph: 0, lv: 0, ab: 0, paid: 0, nh: 0, ot: 0 }
      };
      calcSummary(rec);
      employees.push(rec);
    }

    if (!employees.length) {
      throw new Error(`No employee rows found in "${fileName}" (${sheetName}).`);
    }

    const codeMap = detectCodeConvention(employees);
    const origBytes = new Uint8Array(buf.slice(0));

    return {
      monthKey: meta.monthKey,
      monthIdx: meta.monthIdx,
      monthName: meta.monthName,
      year: meta.year,
      daysInMonth: meta.daysInMonth,
      fileName,
      sheetName,
      format: info.format,
      dayStartCol: info.dayStart,
      hasOtRow: hasAnyOtRow,
      codeMap,
      uploadedAt: new Date().toISOString(),
      lastSavedAt: null,
      totalCount: employees.length,
      activeCount: employees.filter(hasActivity).length,
      foodingCount: employees.filter((e) => e.f > 0).length,
      origBuffer: origBytes,
      liveBuffer: origBytes.slice(),
      edits: {},
      employees
    };
  }

  function updateMonthCounts(m) {
    m.totalCount = (m.employees || []).length;
    m.activeCount = (m.employees || []).filter(hasActivity).length;
    m.foodingCount = (m.employees || []).filter((e) => e.f > 0).length;
  }

  function buildUnifiedIndex() {
    const map = new Map();
    const monthKeys = Object.keys(STORE.months).sort();
    for (const mk of monthKeys) {
      const m = STORE.months[mk];
      for (const emp of m.employees || []) {
        const key = empKeyOf(emp);
        if (!map.has(key)) {
          map.set(key, {
            key,
            ep: emp.ep,
            uan: emp.uan,
            name: emp.name,
            desig: emp.desig,
            sup: emp.sup,
            doj: emp.doj,
            mob: emp.mob,
            rate: emp.rate ?? null,
            adv: emp.adv ?? null,
            byMonth: {},
            hasAtt: false,
            hasFooding: false,
            hasOt: false,
            hasEdits: false,
            totalPresent: 0,
            totalPaid: 0,
            totalOt: 0,
            totalFooding: 0
          });
        }
        const entry = map.get(key);
        if (!entry.uan && emp.uan) entry.uan = emp.uan;
        if (!entry.desig && emp.desig) entry.desig = emp.desig;
        if (!entry.sup && emp.sup) entry.sup = emp.sup;
        if (!entry.doj && emp.doj) entry.doj = emp.doj;
        if (!entry.mob && emp.mob) entry.mob = emp.mob;
        if (entry.rate === null && emp.rate !== null && emp.rate !== undefined) entry.rate = emp.rate;
        if (entry.adv === null && emp.adv !== null && emp.adv !== undefined) entry.adv = emp.adv;

        entry.byMonth[mk] = emp;
        if (Object.keys(emp.days || {}).length > 0 || (emp.sum?.p || 0) > 0) entry.hasAtt = true;
        if ((emp.f || 0) > 0) entry.hasFooding = true;
        if ((emp.sum?.ot || 0) > 0 || Object.keys(emp.ot || {}).length > 0) entry.hasOt = true;
        if (getEmpEditCountInMonth(m, key) > 0) entry.hasEdits = true;
        entry.totalPresent += emp.sum?.p || 0;
        entry.totalPaid += emp.sum?.paid || 0;
        entry.totalOt += emp.sum?.ot || 0;
        entry.totalFooding += emp.f || 0;
      }
    }
    return { monthKeys, list: Array.from(map.values()) };
  }

  function getEmpRateAdv(emp) {
    if (!emp || !HR.rateAdvance) return null;
    return HR.rateAdvance.resolve(emp.ep, emp.sup, emp.name, { rate: emp.rate, adv: emp.adv });
  }

  function renderRateAdvChip() {
    const chip = $('#ar-ra-chip');
    if (!chip) return;
    if (!HR.rateAdvance?.hasData?.()) {
      chip.hidden = true;
      chip.innerHTML = '';
      return;
    }
    const m = HR.rateAdvance.getMeta();
    chip.hidden = false;
    chip.title = `${m.fileName} (${m.sheetName}) — ${HR.N(m.uniqueEpCount)} unique EPs, ${HR.N(m.ratedCount)} rated, ${HR.N(m.advCount)} with advance${m.duplicateEpCount ? `, ${m.duplicateEpCount} duplicate EPs` : ''}. Click to view summary.`;
    chip.innerHTML = `
      <button type="button" class="ra-chip-main" data-ra-info="1">
        <b>Rate/Adv</b>
        <small>${HR.N(m.uniqueEpCount)}</small>
        ${m.duplicateEpCount ? `<small class="ra-dup-mini">${m.duplicateEpCount} dup</small>` : ''}
      </button>
      <button type="button" class="ra-chip-del" data-ra-clear="1" title="Remove Rate &amp; Advance sheet">&times;</button>
    `;
  }

  function getFilteredSortedList(list, q) {
    let out = list;
    if (ACTIVE_FILTER === 'att') out = out.filter((e) => e.hasAtt);
    else if (ACTIVE_FILTER === 'edited') out = out.filter((e) => e.hasEdits);
    else if (ACTIVE_FILTER === 'fooding') out = out.filter((e) => e.hasFooding);
    else if (ACTIVE_FILTER === 'ot') out = out.filter((e) => e.hasOt);
    else if (ACTIVE_FILTER === 'adv') out = out.filter((e) => (getEmpRateAdv(e)?.adv || 0) > 0);
    else if (ACTIVE_FILTER === 'dup') out = out.filter((e) => !!getEmpRateAdv(e)?.isDuplicate);

    const needle = normStr(q).toLowerCase();
    if (!needle) {
      return out.slice().sort((a, b) => {
        const sA = (a.hasEdits ? 4 : 0) + (a.hasAtt ? 2 : 0) + (a.hasFooding ? 1 : 0);
        const sB = (b.hasEdits ? 4 : 0) + (b.hasAtt ? 2 : 0) + (b.hasFooding ? 1 : 0);
        return sB - sA || (a.name || '').localeCompare(b.name || '');
      });
    }

    return out
      .filter((e) =>
        (e.ep || '').toLowerCase().includes(needle) ||
        (e.name || '').toLowerCase().includes(needle) ||
        (e.sup || '').toLowerCase().includes(needle) ||
        (e.desig || '').toLowerCase().includes(needle)
      )
      .sort((a, b) => {
        const aExact = (a.ep || '').toLowerCase() === needle || (a.name || '').toLowerCase() === needle ? 2 : 0;
        const bExact = (b.ep || '').toLowerCase() === needle || (b.name || '').toLowerCase() === needle ? 2 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aStarts = (a.ep || '').toLowerCase().startsWith(needle) || (a.name || '').toLowerCase().startsWith(needle) ? 1 : 0;
        const bStarts = (b.ep || '').toLowerCase().startsWith(needle) || (b.name || '').toLowerCase().startsWith(needle) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
        return (b.hasAtt ? 1 : 0) - (a.hasAtt ? 1 : 0) || (a.name || '').localeCompare(b.name || '');
      });
  }

  function persistStoreToIDB() {
    if (!HR.idbSet) return Promise.resolve(false);
    const payload = {
      version: 1,
      selectedEmpKey: STORE.selectedEmpKey || '',
      activeMonthKey: STORE.activeMonthKey || '',
      months: STORE.months
    };
    return HR.idbSet(IDB_KEY, payload);
  }

  async function loadStoreFromIDB() {
    if (LOADED_IDB) return;
    LOADED_IDB = true;
    try {
      const saved = await HR.idbGet?.(IDB_KEY);
      if (saved && saved.months && typeof saved.months === 'object') {
        Object.values(saved.months).forEach((m) => {
          if (m.origBuffer) m.origBuffer = toUint8(m.origBuffer);
          if (m.liveBuffer) m.liveBuffer = toUint8(m.liveBuffer);
          if (!m.edits || typeof m.edits !== 'object') m.edits = {};
          if (!m.liveBuffer && m.origBuffer) m.liveBuffer = m.origBuffer.slice();
        });
        STORE = {
          version: 1,
          months: saved.months,
          selectedEmpKey: saved.selectedEmpKey || '',
          activeMonthKey: saved.activeMonthKey || ''
        };
        const keys = Object.keys(STORE.months).sort();
        if (!STORE.activeMonthKey || !STORE.months[STORE.activeMonthKey]) {
          STORE.activeMonthKey = keys[keys.length - 1] || '';
        }
        if (keys.length) {
          SAVE_STATE = getTotalEditCount() > 0 ? 'saved' : 'idle';
        }
      }
    } catch (e) {
      // ignore corrupted cache
    }
  }

  function renderSavePill() {
    const pill = $('#ar-save-pill');
    const dlBtn = $('#ar-dl-xl');
    const fsBtn = $('#ar-link-fs');
    const keys = Object.keys(STORE.months).sort();
    const hasMonths = keys.length > 0;
    const totalEdits = getTotalEditCount();
    const activeM = STORE.months[STORE.activeMonthKey] || STORE.months[keys[keys.length - 1]];

    if (dlBtn) {
      dlBtn.hidden = !hasMonths;
      if (activeM) {
        const ec = getMonthEditCount(activeM);
        dlBtn.textContent = keys.length > 1
          ? `Download ${SHORT_MONTHS[activeM.monthIdx]} ${String(activeM.year).slice(-2)}${ec ? ` (${ec})` : ''}`
          : `Download Excel${ec ? ` (${ec})` : ''}`;
        dlBtn.title = `Download exact original "${activeM.fileName}" with ${ec} updated cell(s)`;
      }
    }

    if (fsBtn) {
      const canFs = typeof w.showOpenFilePicker === 'function';
      fsBtn.hidden = !hasMonths || !canFs;
      if (activeM && canFs) {
        const linked = !!LINKED_HANDLES[activeM.monthKey];
        fsBtn.classList.toggle('ar-fs-linked', linked);
        fsBtn.textContent = linked ? 'PC Auto-Save ON' : 'Auto-Save PC';
        fsBtn.title = linked
          ? `Every entry is written directly to the linked .xlsx file on your PC. Click to unlink.`
          : `Optional: link the original .xlsx file on your PC to auto-save directly to disk after every entry.`;
      }
    }

    if (!pill) return;
    if (!hasMonths) {
      pill.hidden = true;
      return;
    }
    pill.hidden = false;
    pill.className = 'ar-save-pill';
    if (SAVE_STATE === 'saving') {
      pill.classList.add('saving');
      pill.innerHTML = `<span class="ar-save-dot"></span><span>Saving Excel...</span>`;
    } else if (SAVE_STATE === 'error') {
      pill.classList.add('error');
      pill.innerHTML = `<span class="ar-save-dot"></span><span>Save Error</span>`;
      pill.title = LAST_SAVE_ERR || 'Failed to patch Excel file';
    } else if (totalEdits > 0 || SAVE_STATE === 'saved') {
      pill.classList.add('saved');
      const ts = activeM?.lastSavedAt ? ` · ${fmtTime(activeM.lastSavedAt)}` : '';
      pill.innerHTML = `<span class="ar-save-dot"></span><span>Excel Saved${ts}${totalEdits ? ` · <b>${totalEdits}</b>` : ''}</span>`;
      pill.title = `Updated Excel is saved locally in your browser${activeM?.fileName ? ' (' + activeM.fileName + ')' : ''}. Click Download Excel anytime.`;
    } else {
      pill.classList.add('ready');
      pill.innerHTML = `<span class="ar-save-dot"></span><span>Excel Ready</span>`;
      pill.title = 'Click or drag any day on the calendar to enter attendance straight into Excel.';
    }
  }

  /**
   * Queue an atomic lossless Excel patch + IndexedDB save for the affected month(s).
   * Runs sequentially so rapid clicks/drags never race or drop edits.
   */
  function scheduleExcelSave(affectedMonthKeys) {
    const uniqueKeys = [...new Set((affectedMonthKeys || []).filter((k) => STORE.months[k]))];
    if (!uniqueKeys.length) return;

    SAVE_STATE = 'saving';
    LAST_SAVE_ERR = '';
    renderSavePill();

    SAVE_QUEUE = SAVE_QUEUE.then(async () => {
      try {
        for (const mk of uniqueKeys) {
          const m = STORE.months[mk];
          if (!m || !m.origBuffer) continue;
          const editList = Object.values(m.edits || {}).map((e) => ({
            row: e.row,
            col: e.col,
            type: e.type,
            value: e.value
          }));

          const patched = await HR.xlsxPatcher.patchCells(m.origBuffer, m.sheetName, editList, {
            fullCalcOnLoad: true
          });
          m.liveBuffer = patched;
          m.lastSavedAt = new Date().toISOString();

          // Optional direct-to-PC write if user linked a local file handle
          const handle = LINKED_HANDLES[mk];
          if (handle && typeof handle.createWritable === 'function') {
            try {
              const writable = await handle.createWritable();
              await writable.write(patched);
              await writable.close();
            } catch (fsErr) {
              // Permission may have been revoked; notify & unlink gracefully
              delete LINKED_HANDLES[mk];
              HR.toast(`PC Auto-Save paused for ${m.fileName}: ${fsErr.message || 'permission needed'}`, 'er');
            }
          }
        }

        await persistStoreToIDB();
        SAVE_STATE = 'saved';
      } catch (err) {
        SAVE_STATE = 'error';
        LAST_SAVE_ERR = err && err.message ? err.message : String(err);
        HR.say('#ar-msg', `Excel save failed: ${LAST_SAVE_ERR}`, 1);
      } finally {
        renderSavePill();
        renderMonthsBar();
      }
    });
  }

  function applyEditToCell(monthKey, empKey, day, kind, nextVal, batchLog) {
    const m = STORE.months[monthKey];
    if (!m) return false;
    const emp = m.employees.find((e) => empKeyOf(e) === empKey);
    if (!emp) return false;
    if (day < 1 || day > m.daysInMonth) return false;

    if (kind === 'ot') {
      if (!emp.otExcelRow) {
        HR.toast(`No Overtime row found for ${emp.name || emp.ep} in this sheet`, 'er');
        return false;
      }
      const num = nextVal === '' || nextVal === null || nextVal === undefined ? 0 : Number(nextVal);
      const cleanNext = (!isNaN(num) && num > 0) ? Math.round(num * 100) / 100 : '';
      const prevVal = emp.ot[day] !== undefined ? emp.ot[day] : '';
      if (String(prevVal) === String(cleanNext)) return false;

      if (cleanNext === '') delete emp.ot[day];
      else emp.ot[day] = cleanNext;

      const origVal = emp.origOt[day] !== undefined ? emp.origOt[day] : '';
      const row = emp.otExcelRow;
      const col = emp.dayStartCol + day - 1;
      const eKey = `${row}:${col}`;
      if (String(cleanNext) === String(origVal)) {
        delete m.edits[eKey];
      } else {
        m.edits[eKey] = {
          row, col, type: 'number', value: cleanNext,
          origValue: origVal, empKey, empName: emp.name, ep: emp.ep,
          day, kind: 'ot', ts: new Date().toISOString()
        };
      }

      if (batchLog) batchLog.push({ monthKey, empKey, day, kind: 'ot', prevVal, nextVal: cleanNext });
      calcSummary(emp);
      updateMonthCounts(m);
      return true;
    }

    // Attendance code entry
    const cleanNext = normStr(nextVal).toUpperCase();
    const prevVal = emp.days[day] !== undefined ? emp.days[day] : '';
    if (prevVal === cleanNext) return false;

    if (!cleanNext) delete emp.days[day];
    else emp.days[day] = cleanNext;

    const origVal = emp.origDays[day] !== undefined ? emp.origDays[day] : '';
    const row = emp.excelRow;
    const col = emp.dayStartCol + day - 1;
    const eKey = `${row}:${col}`;
    if (cleanNext === origVal) {
      delete m.edits[eKey];
    } else {
      m.edits[eKey] = {
        row, col, type: 'string', value: cleanNext,
        origValue: origVal, empKey, empName: emp.name, ep: emp.ep,
        day, kind: 'att', ts: new Date().toISOString()
      };
    }

    if (batchLog) batchLog.push({ monthKey, empKey, day, kind: 'att', prevVal, nextVal: cleanNext });
    calcSummary(emp);
    updateMonthCounts(m);
    return true;
  }

  function commitBatch(batch, toastText) {
    if (!batch || !batch.length) return;
    UNDO_STACK.push(batch);
    if (UNDO_STACK.length > 60) UNDO_STACK.shift();
    const mKeys = [...new Set(batch.map((b) => b.monthKey))];
    if (mKeys.length) STORE.activeMonthKey = mKeys[0];
    scheduleExcelSave(mKeys);
    refreshEmpViewInPlace();
    if (toastText) HR.toast(toastText, 'ok');
  }

  function undoLastBatch() {
    if (!UNDO_STACK.length) return HR.toast('Nothing to undo');
    const batch = UNDO_STACK.pop();
    const mKeys = [];
    for (let i = batch.length - 1; i >= 0; i--) {
      const b = batch[i];
      if (applyEditToCell(b.monthKey, b.empKey, b.day, b.kind, b.prevVal, null)) {
        if (!mKeys.includes(b.monthKey)) mKeys.push(b.monthKey);
      }
    }
    if (mKeys.length) {
      scheduleExcelSave(mKeys);
      refreshEmpViewInPlace();
      HR.toast(`Undid ${batch.length} change(s) & re-saved Excel`, 'ok');
    } else {
      renderUndoBtn();
    }
  }

  function renderUndoBtn() {
    const btn = $('#ar-undo-btn');
    if (btn) {
      btn.disabled = UNDO_STACK.length === 0;
      btn.textContent = UNDO_STACK.length ? `Undo (${UNDO_STACK.length})` : 'Undo';
    }
  }

  function renderMonthsBar() {
    const bar = $('#ar-months-bar');
    const searchCard = $('#ar-search-card');
    const filterSel = $('#ar-filter-sel');
    const clearBtn = $('#ar-clear');
    const emptyBox = $('#ar-empty');
    if (!bar) return;

    const keys = Object.keys(STORE.months).sort();
    if (!keys.length) {
      bar.hidden = true;
      if (searchCard) searchCard.hidden = true;
      if (filterSel) filterSel.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      if (emptyBox) emptyBox.hidden = false;
      const rep = $('#ar-report');
      if (rep) rep.hidden = true;
      renderSavePill();
      return;
    }

    if (!STORE.activeMonthKey || !STORE.months[STORE.activeMonthKey]) {
      STORE.activeMonthKey = keys[keys.length - 1];
    }

    bar.hidden = false;
    if (searchCard) searchCard.hidden = false;
    if (filterSel) filterSel.hidden = false;
    if (clearBtn) clearBtn.hidden = false;
    if (emptyBox) emptyBox.hidden = true;

    bar.innerHTML = keys.map((k) => {
      const m = STORE.months[k];
      const shortM = SHORT_MONTHS[m.monthIdx];
      const shortY = String(m.year).slice(-2);
      const ec = getMonthEditCount(m);
      const isAct = k === STORE.activeMonthKey;
      return `
        <span class="ac-mchip ar-mchip${isAct ? ' active' : ''}" data-selm="${HR.E(k)}" title="${HR.E(m.fileName)} · ${m.activeCount} active / ${m.totalCount} total${ec ? ' · ' + ec + ' edited' : ''}">
          <b>${shortM} ${shortY}</b>
          <small>${m.activeCount}</small>
          ${ec ? `<small class="ar-ec-badge">${ec}✎</small>` : ''}
          <button type="button" class="ar-m-dl" data-dlm="${HR.E(k)}" title="Download ${HR.E(m.fileName)}">&darr;</button>
          <button type="button" class="ac-m-del" data-delm="${HR.E(k)}" title="Remove ${HR.E(m.monthName)} ${m.year}">&times;</button>
        </span>
      `;
    }).join('');

    renderSavePill();
  }

  function positionDropdown() {
    const box = $('#ar-suggest');
    const wrap = $('#ar-search-card');
    if (!box || !wrap || box.hidden) return;
    box.classList.remove('align-right');
    const vw = document.documentElement.clientWidth || w.innerWidth;
    const minLeft = vw > 980 ? 244 : 10;
    const maxRight = vw - 10;
    const rect = wrap.getBoundingClientRect();
    if (vw <= 720) {
      box.style.width = `${Math.max(200, rect.width)}px`;
      return;
    }
    const desired = Math.min(360, maxRight - minLeft);
    if (rect.right - desired >= minLeft) {
      box.classList.add('align-right');
      box.style.width = `${desired}px`;
    } else {
      box.style.width = `${Math.max(220, Math.min(desired, maxRight - Math.max(rect.left, minLeft)))}px`;
    }
  }

  function renderSuggestions(openDropdown = false) {
    const box = $('#ar-suggest');
    const qInput = $('#ar-q');
    const qClear = $('#ar-q-clear');
    if (!box || !qInput) return;

    const q = qInput.value;
    if (qClear) qClear.hidden = !q;

    const { monthKeys, list } = buildUnifiedIndex();
    if (!list.length || !openDropdown) {
      box.hidden = true;
      return;
    }

    const matches = getFilteredSortedList(list, q);
    const shown = matches.slice(0, 45);
    box.hidden = false;
    positionDropdown();

    if (!shown.length) {
      box.innerHTML = `<div class="ac-empty-sug">No employee matched "<b>${HR.E(q)}</b>".</div>`;
      return;
    }

    KB_IDX = 0;
    const headerTxt = q
      ? `Showing ${shown.length} of ${matches.length} matches`
      : `Quick Select (${matches.length} employees — active & edited first)`;

    box.innerHTML = `
      <div class="ac-sug-hd"><span>${HR.E(headerTxt)}</span><small class="ac-kb-hint">↑↓ · Enter</small></div>
      <div class="ac-sug-list">
        ${shown.map((e, idx) => {
          const pills = monthKeys.map((mk) => {
            const m = STORE.months[mk];
            const rec = e.byMonth[mk];
            if (!rec) return '';
            const ec = getEmpEditCountInMonth(m, e.key);
            const parts = [];
            if (rec.sum.p) parts.push(`${rec.sum.p}P`);
            if (rec.sum.ot) parts.push(`${rec.sum.ot}h`);
            if (ec) parts.push(`${ec}✎`);
            return `<span class="ac-mpill${ec ? ' ar-mpill-ed' : (!parts.length ? ' muted' : '')}">${SHORT_MONTHS[m.monthIdx]}: ${parts.join(' · ') || '0'}</span>`;
          }).join('');
          const ra = getEmpRateAdv(e);
          const raPills = (ra && (ra.rate !== null || ra.adv !== null))
            ? `${ra.rate !== null ? `<span class="ac-mpill ra-pill-rate">${HR.rateAdvance.fmtInr(ra.rate)}/d</span>` : ''}${ra.adv !== null && ra.adv > 0 ? `<span class="ac-mpill ra-pill-adv">Adv ${HR.rateAdvance.fmtInr(ra.adv)}</span>` : ''}`
            : '';
          return `
            <button type="button" class="ac-sug-item${e.key === STORE.selectedEmpKey ? ' on' : ''}${idx === KB_IDX ? ' kb-active' : ''}" data-arkey="${HR.E(e.key)}">
              <div class="ac-sug-left">
                <strong>${HR.E(e.name || 'Unnamed')}${ra?.isDuplicate ? ' <span class="ra-dup-tag">DUP</span>' : ''}</strong>
                <span><code>${HR.E(e.ep || '-')}</code> · ${HR.E(e.desig || '-')} · ${HR.E(e.sup || SUP_NONE)}</span>
              </div>
              <div class="ac-sug-right">${pills}${raPills}</div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderPaletteBar() {
    return `
      <div class="ar-palette-bar no-print" id="ar-palette-bar">
        <div class="ar-pal-tools">
          <span class="ar-pal-lbl">Mark:</span>
          ${PALETTE_TOOLS.map((t) => `
            <button type="button" class="ar-tool ${t.cls}${ACTIVE_TOOL === t.key ? ' on' : ''}" data-artool="${HR.E(t.key)}" title="${HR.E(t.title)}">
              ${HR.E(t.label)}
            </button>
          `).join('')}
        </div>
        <div class="ar-pal-right">
          <span class="ar-pal-hint">Click or Drag across days · Right-click for OT</span>
          <button type="button" class="bt g s" id="ar-sun-wo" title="Mark all empty Sundays as Weekoff for this employee">Sun &rarr; W/OFF</button>
          <button type="button" class="bt g s" id="ar-undo-btn" ${UNDO_STACK.length ? '' : 'disabled'}>${UNDO_STACK.length ? `Undo (${UNDO_STACK.length})` : 'Undo'}</button>
        </div>
      </div>
    `;
  }

  function renderMonthCard(m, rec, empKey) {
    const { monthKey, year, monthIdx, monthName, daysInMonth } = m;
    const firstDow = new Date(year, monthIdx, 1).getDay();
    const cells = [];

    for (let i = 0; i < firstDow; i++) {
      cells.push('<div class="ac-day blank"></div>');
    }

    const canEdit = !!rec;
    for (let d = 1; d <= daysInMonth; d++) {
      const code = rec?.days?.[d] || '';
      const ot = rec?.ot?.[d] || 0;
      const meta = CODE_META[code] || null;
      const dow = (firstDow + d - 1) % 7;
      const isSun = dow === 0;
      const attEdited = rec && code !== (rec.origDays?.[d] || '');
      const otEdited = rec && String(ot || '') !== String(rec.origOt?.[d] || '');
      const cls = ['ac-day', 'ar-day'];
      if (canEdit) cls.push('editable');
      if (meta) cls.push(`st-${meta.cls}`);
      else cls.push('st-empty');
      if (isSun) cls.push('sun');
      if (attEdited || otEdited) cls.push('is-edited');

      const tip = `${d} ${monthName} ${year}${meta ? ' — ' + meta.label : ''}${ot ? ' · OT: ' + ot + 'h' : ''}${attEdited || otEdited ? ' (Edited)' : ''}`;
      cells.push(`
        <div class="${cls.join(' ')}" data-mk="${HR.E(monthKey)}" data-day="${d}" data-emp="${HR.E(empKey)}" title="${HR.E(tip)}" role="button" tabindex="-1">
          <div class="ac-day-top">
            <span class="ac-dnum">${String(d).padStart(2, '0')}</span>
            <span class="ar-day-top-r">
              ${attEdited || otEdited ? '<i class="ar-ed-dot" title="Edited — saved in Excel"></i>' : ''}
              ${ot ? `<span class="ac-ot-tag">+${ot}h</span>` : ''}
            </span>
          </div>
          <div class="ac-day-mid">
            ${code ? `<span class="ac-code">${HR.E(code)}</span>` : '<span class="ac-dash">&ndash;</span>'}
          </div>
        </div>
      `);
    }

    const sum = rec?.sum || { p: 0, wo: 0, ph: 0, lv: 0, ab: 0, paid: 0, nh: 0, ot: 0 };
    const fCount = rec?.f || 0;
    const ec = rec ? getEmpEditCountInMonth(m, empKey) : 0;

    return `
      <article class="cd ac-cal-card ar-cal-card${monthKey === STORE.activeMonthKey ? ' ar-card-active' : ''}" data-cardmk="${HR.E(monthKey)}">
        <div class="ac-cal-hd">
          <div class="ar-cal-title">
            <h3>${HR.E(monthName)} ${year}</h3>
            <span class="ar-file-tag" title="Excel Row ${rec ? rec.excelRow : '-'} · Sheet: ${HR.E(m.sheetName)}">${HR.E(m.fileName)}${rec ? ` · Row ${rec.excelRow}` : ''}</span>
          </div>
          <div class="ac-cal-badges">
            ${ec ? `<span class="pl ar-pl-ed">${ec} edited</span>` : ''}
            <span class="pl ok">Paid: <b data-sum="paid">${sum.paid}</b></span>
            ${sum.ot ? `<span class="pl ac-pl-ot">OT: <b data-sum="ot">${sum.ot}h</b></span>` : ''}
            ${fCount ? `<span class="pl ac-pl-f">F: <b data-sum="f">${fCount}</b></span>` : ''}
          </div>
        </div>

        <div class="ac-dow-row">
          ${WEEKDAYS.map((wday, idx) => `<div class="ac-dow${idx === 0 ? ' sun' : ''}">${wday}</div>`).join('')}
        </div>
        <div class="ac-cal-grid ar-cal-grid" data-gridmk="${HR.E(monthKey)}">${cells.join('')}</div>

        <div class="ac-m-stats">
          <span>Present: <b data-sum="p">${sum.p}</b></span>
          <span>W/Off: <b data-sum="wo">${sum.wo}</b></span>
          <span>Leave: <b data-sum="lv">${sum.lv}</b></span>
          <span>Absent: <b data-sum="ab">${sum.ab}</b></span>
          <span>Holiday: <b data-sum="ph">${sum.ph}</b></span>
          <span>OT: <b data-sum="ot">${sum.ot}h</b></span>
          ${rec && !rec.otExcelRow ? `<span class="mu" title="No separate Overtime row detected for this employee">(No OT row)</span>` : ''}
        </div>
      </article>
    `;
  }

  function renderReport() {
    const out = $('#ar-report');
    const emptyBox = $('#ar-empty');
    if (!out) return;

    const { monthKeys, list } = buildUnifiedIndex();
    const sortedForNav = getFilteredSortedList(list, '');
    if (!STORE.selectedEmpKey && sortedForNav.length) {
      STORE.selectedEmpKey = sortedForNav[0].key;
    }
    const emp = list.find((e) => e.key === STORE.selectedEmpKey);
    if (!emp) {
      out.hidden = true;
      out.innerHTML = '';
      if (emptyBox) {
        emptyBox.hidden = false;
        const msgEl = emptyBox.querySelector('p');
        if (msgEl) {
          msgEl.innerHTML = monthKeys.length
            ? `<strong>${monthKeys.length} month(s) loaded</strong> (${list.length} employees). Search an <strong>EP Number</strong> or <strong>Name</strong> above to start live attendance entry.`
            : `Upload your Form XVI / Attendance Register <code>.xlsx</code> file using <strong>+ Upload Excel</strong> (or drag &amp; drop on the top bar).<br><small class="mu">Every click or drag on the calendar saves directly into the exact same Excel — formatting, borders, formulas, logos &amp; other sheets stay 100% unchanged.</small>`;
        }
      }
      return;
    }

    if (emptyBox) emptyBox.hidden = true;
    out.hidden = false;

    const navIdx = sortedForNav.findIndex((e) => e.key === emp.key);
    const hasPrev = navIdx > 0;
    const hasNext = navIdx >= 0 && navIdx < sortedForNav.length - 1;
    const empEdits = getEmpTotalEdits(emp.key);
    const ra = getEmpRateAdv(emp);
    const fmtInr = HR.rateAdvance?.fmtInr || ((n) => '₹' + Number(n || 0).toLocaleString('en-IN'));
    const estWages = ra?.rate ? Math.round(emp.totalPaid * ra.rate) : 0;
    const estBal = (ra?.rate && ra?.adv) ? (estWages - ra.adv) : null;
    const dupTip = ra?.isDuplicate ? HR.rateAdvance.buildDupTooltip(ra) : '';
    const initials = (emp.name || 'E').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'E';

    out.innerHTML = `
      <section class="cd ac-emp-banner ar-emp-banner">
        <div class="ac-emp-top">
          <div class="ac-emp-id">
            <div class="ac-avatar">${HR.E(initials)}</div>
            <div class="ac-emp-info">
              <div class="ac-emp-name-row">
                <h2>${HR.E(emp.name || 'Employee')}</h2>
                <code>${HR.E(emp.ep || '-')}</code>
                ${sortedForNav.length > 1 ? `<span class="ar-nav-pos">${navIdx + 1} / ${sortedForNav.length}</span>` : ''}
                ${ra?.isDuplicate ? `<button type="button" class="ra-dup-btn" id="ar-ra-dup-btn" title="${HR.E(dupTip)}">Duplicate EP (${ra.entryCount})</button>` : ''}
              </div>
              <div class="ac-emp-meta">
                <span>${HR.E(emp.desig || '-')}</span>
                <span>&middot;</span>
                <span>${HR.E(emp.sup || SUP_NONE)}</span>
                ${emp.uan ? `<span>&middot; UAN ${HR.E(emp.uan)}</span>` : ''}
                ${emp.doj ? `<span>&middot; DOJ ${HR.E(emp.doj)}</span>` : ''}
                ${ra?.masterSupplier && ra.masterSupplier.toUpperCase() !== (emp.sup || '').toUpperCase() ? `<span class="ra-meta-note">&middot; Master Sup: ${HR.E(ra.masterSupplier)}</span>` : ''}
                ${ra?.remarks ? `<span class="ra-meta-note">&middot; ${HR.E(ra.remarks)}</span>` : ''}
              </div>
            </div>
          </div>

          <div class="ac-kpi-inline">
            <div class="ac-kpi-pill"><span>Present</span><b>${emp.totalPresent}</b></div>
            <div class="ac-kpi-pill"><span>Paid</span><b>${emp.totalPaid}</b></div>
            <div class="ac-kpi-pill ot"><span>OT</span><b>${emp.totalOt}h</b></div>
            <div class="ac-kpi-pill${emp.totalFooding ? ' warn' : ''}"><span>Fooding</span><b>${emp.totalFooding}</b></div>
            ${(ra || HR.rateAdvance?.hasData?.()) ? `
              <div class="ac-kpi-pill ra-kpi-rate" title="${HR.E(ra?.rate !== null && ra?.rate !== undefined ? `Daily Rate: ${fmtInr(ra.rate)}/day${ra.source === 'wages' ? ' (from Wages Sheet)' : ''}` : 'Rate not mentioned in Rate/Advance sheet')}">
                <span>Rate</span><b>${ra?.rate !== null && ra?.rate !== undefined ? fmtInr(ra.rate) : '&mdash;'}</b>
              </div>
              <div class="ac-kpi-pill ra-kpi-adv" title="${HR.E(ra?.adv !== null && ra?.adv !== undefined ? `Supplier Advance: ${fmtInr(ra.adv)}${ra.isDuplicate ? ` (All entries total: ${fmtInr(ra.totalAdvAll)})` : ''}` : 'No advance recorded')}">
                <span>Sup. Adv</span><b>${ra?.adv !== null && ra?.adv !== undefined ? fmtInr(ra.adv) : '&mdash;'}</b>
              </div>
              ${estWages > 0 ? `<div class="ac-kpi-pill ra-kpi-est" title="Est. Wages = Paid Days (${emp.totalPaid}) × Rate (${fmtInr(ra.rate)})${estBal !== null ? ` · Balance after Adv: ${fmtInr(estBal)}` : ''}"><span>Est.</span><b>${fmtInr(estWages)}</b></div>` : ''}
            ` : ''}
            ${empEdits ? `<div class="ac-kpi-pill ar-kpi-ed"><span>Edited</span><b>${empEdits}</b></div>` : ''}
            <div class="ac-emp-actions no-print">
              <button type="button" class="bt g s" id="ar-prev-emp" ${hasPrev ? '' : 'disabled'} title="Previous Employee (Alt+Left)">&larr; Prev</button>
              <button type="button" class="bt g s" id="ar-next-emp" ${hasNext ? '' : 'disabled'} title="Next Employee (Alt+Right)">Next &rarr;</button>
              <button type="button" class="bt o s" id="ar-diff-btn" title="View all edited Excel cells">Changes (${getTotalEditCount()})</button>
            </div>
          </div>
        </div>
      </section>

      ${renderPaletteBar()}

      <div class="ac-calendars-wrap">
        ${monthKeys.map((mk) => renderMonthCard(STORE.months[mk], emp.byMonth[mk], emp.key)).join('')}
      </div>

      <div class="ac-legend-bar">
        <span><i class="ac-dot st-p">P</i> Present</span>
        <span><i class="ac-dot st-hd">H/D</i> Half Day</span>
        <span><i class="ac-dot st-ab">AB</i> Absent</span>
        <span><i class="ac-dot st-wo">W/OFF</i> Weekoff</span>
        <span><i class="ac-dot st-lv">L</i> Leave</span>
        <span><i class="ac-dot st-ph">P/H</i> Holiday</span>
        <span><i class="ac-dot st-fd">F</i> Fooding</span>
        <span><i class="ac-dot st-ot">+Xh</i> Overtime</span>
        <span class="mu" style="margin-left:auto"><i class="ar-ed-dot" style="display:inline-block;margin-right:4px"></i> Modified cell (saved in Excel)</span>
      </div>
    `;

    $('#ar-prev-emp')?.addEventListener('click', () => stepEmployee(-1));
    $('#ar-next-emp')?.addEventListener('click', () => stepEmployee(1));
    $('#ar-undo-btn')?.addEventListener('click', undoLastBatch);
    $('#ar-sun-wo')?.addEventListener('click', fillEmptySundaysWeekoff);
    $('#ar-diff-btn')?.addEventListener('click', openChangesModal);
    $('#ar-ra-dup-btn')?.addEventListener('click', () => HR.rateAdvance?.openDupModal(emp.ep, emp.name, ra));
    $('#ar-palette-bar')?.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-artool]');
      if (!tb) return;
      ACTIVE_TOOL = tb.dataset.artool;
      HR.$$('#ar-palette-bar .ar-tool').forEach((b) => b.classList.toggle('on', b.dataset.artool === ACTIVE_TOOL));
    });
  }

  function renderDashboard() {
    const dash = $('#ar-dashboard');
    if (!dash) return;
    const q = normStr($('#ar-q')?.value || '');
    const { monthKeys, list } = buildUnifiedIndex();

    // Hide dashboard when no sheets uploaded OR whenever user is searching!
    if (!monthKeys.length || q.length > 0) {
      dash.hidden = true;
      return;
    }

    dash.hidden = false;
    const fmtInr = HR.rateAdvance?.fmtInr || ((n) => '₹' + Number(n || 0).toLocaleString('en-IN'));
    const hasRA = !!HR.rateAdvance?.hasData?.();

    let totalMandays = 0, totalPaid = 0, totalOt = 0, totalF = 0;
    let totalWo = 0, totalAb = 0, totalLv = 0, totalPh = 0;
    let activeCount = 0, otManCount = 0, foodManCount = 0, editedManCount = 0;
    let ratedCount = 0, rateSum = 0, advManCount = 0, totalAdv = 0, totalEstWages = 0, dupCount = 0;

    const supMap = new Map();
    const totalEditedCells = getTotalEditCount();

    list.forEach((emp) => {
      const sKey = normStr(emp.sup) || SUP_NONE;
      if (!supMap.has(sKey)) {
        supMap.set(sKey, {
          sup: sKey, count: 0, active: 0, edited: 0,
          p: 0, paid: 0, ot: 0, f: 0, ab: 0, wo: 0,
          rated: 0, adv: 0, est: 0
        });
      }
      const sp = supMap.get(sKey);
      sp.count++;

      const isAct = emp.hasAtt || emp.hasFooding || emp.hasOt;
      if (isAct) { activeCount++; sp.active++; }
      if (emp.hasEdits) { editedManCount++; sp.edited++; }
      if (emp.hasOt) otManCount++;
      if (emp.hasFooding) foodManCount++;

      let empP = 0, empPaid = 0, empOt = 0, empF = 0, empWo = 0, empAb = 0, empLv = 0, empPh = 0;
      monthKeys.forEach((mk) => {
        const rec = emp.byMonth[mk];
        if (!rec) return;
        empP += Number(rec.sum?.p) || 0;
        empPaid += Number(rec.sum?.paid) || 0;
        empOt += Number(rec.sum?.ot) || 0;
        empF += Number(rec.f) || 0;
        empWo += Number(rec.sum?.wo) || 0;
        empAb += Number(rec.sum?.ab) || 0;
        empLv += Number(rec.sum?.lv) || 0;
        empPh += Number(rec.sum?.ph) || 0;
      });

      totalMandays += empP;
      totalPaid += empPaid;
      totalOt += empOt;
      totalF += empF;
      totalWo += empWo;
      totalAb += empAb;
      totalLv += empLv;
      totalPh += empPh;

      sp.p += empP;
      sp.paid += empPaid;
      sp.ot += empOt;
      sp.f += empF;
      sp.ab += empAb;
      sp.wo += empWo;

      const ra = getEmpRateAdv(emp);
      if (ra) {
        if (ra.isDuplicate) dupCount++;
        if (ra.rate !== null && ra.rate > 0) {
          ratedCount++;
          rateSum += ra.rate;
          const ew = Math.round(empPaid * ra.rate);
          totalEstWages += ew;
          sp.rated++;
          sp.est += ew;
        }
        if (ra.adv !== null && ra.adv > 0) {
          advManCount++;
          totalAdv += ra.adv;
          sp.adv += ra.adv;
        }
      }
    });

    const totalMan = list.length;
    const blankCount = Math.max(0, totalMan - activeCount);
    const activePct = totalMan ? Math.round((activeCount / totalMan) * 100) : 0;
    const entryPct = totalMan ? Math.round((editedManCount / totalMan) * 100) : 0;
    const avgRate = ratedCount ? Math.round(rateSum / ratedCount) : 0;
    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

    // Month-wise rows
    const monthRows = monthKeys.map((mk) => {
      const m = STORE.months[mk];
      const emps = m.employees || [];
      let p = 0, paid = 0, ot = 0, f = 0, wo = 0, ab = 0, lv = 0, ph = 0, mActive = 0, mEdEmp = 0;
      emps.forEach((e) => {
        if (hasActivity(e)) mActive++;
        if (getEmpEditCountInMonth(m, empKeyOf(e)) > 0) mEdEmp++;
        p += Number(e.sum?.p) || 0;
        paid += Number(e.sum?.paid) || 0;
        ot += Number(e.sum?.ot) || 0;
        f += Number(e.f) || 0;
        wo += Number(e.sum?.wo) || 0;
        ab += Number(e.sum?.ab) || 0;
        lv += Number(e.sum?.lv) || 0;
        ph += Number(e.sum?.ph) || 0;
      });
      return {
        label: `${SHORT_MONTHS[m.monthIdx]} ${m.year}`,
        fileName: m.fileName,
        total: emps.length,
        active: mActive,
        edEmp: mEdEmp,
        edCells: getMonthEditCount(m),
        p: r2(p), paid: r2(paid), ot: r2(ot), f, wo, ab, lv, ph
      };
    });

    const supList = Array.from(supMap.values()).sort((a, b) => b.p - a.p || b.active - a.active || a.sup.localeCompare(b.sup));
    const showMoney = hasRA || ratedCount > 0 || advManCount > 0;
    const periodTag = monthKeys.map((mk) => `${SHORT_MONTHS[STORE.months[mk].monthIdx]} ${String(STORE.months[mk].year).slice(-2)}`).join(' + ');

    dash.innerHTML = `
      <div class="cd ar-dash-card">
        <div class="ar-dash-hd">
          <div>
            <h3>${monthKeys.length >= 2 ? 'Combined Attendance Dashboard' : 'Attendance Summary Dashboard'}</h3>
            <p class="mu">${HR.E(periodTag)} &middot; ${monthKeys.length} payment sheet${monthKeys.length > 1 ? 's' : ''} loaded &middot; <span class="ar-dash-hint">Auto-hides while searching</span></p>
          </div>
          <div class="ar-dash-badges">
            <span class="pl ok">${HR.N(totalMan)} Workers</span>
            <span class="pl ac-pl-ot">${HR.N(r2(totalMandays))} Mandays</span>
            ${totalEditedCells > 0 ? `<span class="pl ar-pl-ed">${HR.N(totalEditedCells)} Entries Saved</span>` : ''}
            ${dupCount > 0 ? `<span class="pl no">${dupCount} Dup EPs</span>` : ''}
          </div>
        </div>

        <div class="ar-dash-kpis">
          <div class="ar-dk">
            <span>Total Man Count</span>
            <b>${HR.N(totalMan)}</b>
            <small>${HR.N(activeCount)} active &middot; ${HR.N(blankCount)} blank</small>
          </div>
          <div class="ar-dk k-green">
            <span>Total Mandays (Present)</span>
            <b>${HR.N(r2(totalMandays))}</b>
            <small>Total Paid Days: ${HR.N(r2(totalPaid))}</small>
          </div>
          <div class="ar-dk k-blue">
            <span>Total OT Hours</span>
            <b>${HR.N(r2(totalOt))}h</b>
            <small>${HR.N(otManCount)} worker${otManCount === 1 ? '' : 's'} with OT</small>
          </div>
          <div class="ar-dk k-amber">
            <span>Entry Done (Edited)</span>
            <b>${HR.N(editedManCount)} <small class="ar-dk-of">/ ${HR.N(totalMan)}</small></b>
            <small>${HR.N(totalEditedCells)} cell${totalEditedCells === 1 ? '' : 's'} edited (${entryPct}%)</small>
          </div>
          <div class="ar-dk k-purple">
            <span>Attendance Marked</span>
            <b>${HR.N(activeCount)} <small class="ar-dk-of">/ ${HR.N(totalMan)}</small></b>
            <small>${activePct}% workers have entries</small>
          </div>
          <div class="ar-dk k-orange">
            <span>Fooding (F) Days</span>
            <b>${HR.N(totalF)}</b>
            <small>${HR.N(foodManCount)} worker${foodManCount === 1 ? '' : 's'} with F</small>
          </div>
          <div class="ar-dk">
            <span>WO / Leave / Absent / PH</span>
            <b style="font-size:16px">${HR.N(totalWo)} / ${HR.N(totalLv)} / ${HR.N(totalAb)} / ${HR.N(totalPh)}</b>
            <small>Combined breakdown</small>
          </div>
          ${showMoney ? `
            <div class="ar-dk k-teal">
              <span>Est. Basic Wages</span>
              <b>${fmtInr(totalEstWages)}</b>
              <small>Avg Rate: ${fmtInr(avgRate)}/d &middot; ${HR.N(ratedCount)} rated</small>
            </div>
            <div class="ar-dk k-rose">
              <span>Total Supplier Advance</span>
              <b>${fmtInr(totalAdv)}</b>
              <small>${HR.N(advManCount)} worker${advManCount === 1 ? '' : 's'} with advance</small>
            </div>
          ` : `
            <div class="ar-dk k-muted-cta">
              <span>Rate &amp; Supplier Advance</span>
              <b style="font-size:14px">Not Loaded</b>
              <small>Click <b>+ Rate / Adv</b> above to attach</small>
            </div>
          `}
        </div>

        <div class="ar-dash-prog-wrap">
          <div class="ar-dash-prog-row">
            <span>Attendance Entry Progress (Marked Active Workers)</span>
            <b>${HR.N(activeCount)} / ${HR.N(totalMan)} (${activePct}%)</b>
          </div>
          <div class="ar-dash-bar"><i style="width:${activePct}%"></i></div>
          ${totalEditedCells > 0 ? `
            <div class="ar-dash-prog-row" style="margin-top:8px">
              <span>Live Edits Done in This Session</span>
              <b>${HR.N(editedManCount)} workers &middot; ${HR.N(totalEditedCells)} cells saved in Excel</b>
            </div>
            <div class="ar-dash-bar is-ed"><i style="width:${Math.min(100, Math.max(2, entryPct))}%"></i></div>
          ` : ''}
        </div>

        <div class="ar-dash-sec">
          <h4>Month-wise Summary (${monthRows.length} Sheet${monthRows.length > 1 ? 's' : ''})</h4>
          <div class="tw">
            <table>
              <thead>
                <tr>
                  <th>Month</th>
                  <th class="num">Man Count</th>
                  <th class="num">Active</th>
                  <th class="num">Entry Done (Ed.)</th>
                  <th class="num">Mandays (P)</th>
                  <th class="num">Paid Days</th>
                  <th class="num">OT Hrs</th>
                  <th class="num">Fooding (F)</th>
                  <th class="num">W/OFF</th>
                  <th class="num">Leave</th>
                  <th class="num">Absent</th>
                  <th class="num">Holiday</th>
                </tr>
              </thead>
              <tbody>
                ${monthRows.map((mr) => `
                  <tr>
                    <td><b>${HR.E(mr.label)}</b><br><small class="mu">${HR.E(mr.fileName)}</small></td>
                    <td class="num">${HR.N(mr.total)}</td>
                    <td class="num">${HR.N(mr.active)}</td>
                    <td class="num">${mr.edEmp ? `<span class="pl ar-pl-ed">${mr.edEmp} emp &middot; ${mr.edCells}</span>` : '<span class="mu">0</span>'}</td>
                    <td class="num"><b>${HR.N(mr.p)}</b></td>
                    <td class="num"><b>${HR.N(mr.paid)}</b></td>
                    <td class="num">${mr.ot ? `${HR.N(mr.ot)}h` : '0'}</td>
                    <td class="num">${HR.N(mr.f)}</td>
                    <td class="num">${HR.N(mr.wo)}</td>
                    <td class="num">${HR.N(mr.lv)}</td>
                    <td class="num">${HR.N(mr.ab)}</td>
                    <td class="num">${HR.N(mr.ph)}</td>
                  </tr>
                `).join('')}
              </tbody>
              ${monthRows.length >= 2 ? `
                <tfoot>
                  <tr class="ar-tot-row">
                    <td><b>COMBINED TOTAL</b></td>
                    <td class="num"><b>${HR.N(totalMan)} unique</b></td>
                    <td class="num"><b>${HR.N(activeCount)}</b></td>
                    <td class="num"><b>${HR.N(editedManCount)} emp &middot; ${HR.N(totalEditedCells)}</b></td>
                    <td class="num"><b>${HR.N(r2(totalMandays))}</b></td>
                    <td class="num"><b>${HR.N(r2(totalPaid))}</b></td>
                    <td class="num"><b>${HR.N(r2(totalOt))}h</b></td>
                    <td class="num"><b>${HR.N(totalF)}</b></td>
                    <td class="num"><b>${HR.N(totalWo)}</b></td>
                    <td class="num"><b>${HR.N(totalLv)}</b></td>
                    <td class="num"><b>${HR.N(totalAb)}</b></td>
                    <td class="num"><b>${HR.N(totalPh)}</b></td>
                  </tr>
                </tfoot>
              ` : ''}
            </table>
          </div>
        </div>

        <div class="ar-dash-sec">
          <h4>Supplier-wise Breakdown (${supList.length} Supplier${supList.length === 1 ? '' : 's'})</h4>
          <div class="tw" style="max-height:380px">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Supplier</th>
                  <th class="num">Man Count</th>
                  <th class="num">Active</th>
                  <th class="num">Entry Done</th>
                  <th class="num">Mandays (P)</th>
                  <th class="num">Paid Days</th>
                  <th class="num">OT Hrs</th>
                  <th class="num">Fooding (F)</th>
                  ${showMoney ? '<th class="num">Rated</th><th class="num">Sup. Adv.</th><th class="num">Est. Wages</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${supList.map((sp, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td><b>${HR.E(sp.sup)}</b></td>
                    <td class="num">${HR.N(sp.count)}</td>
                    <td class="num">${HR.N(sp.active)}</td>
                    <td class="num">${sp.edited ? `<span class="pl ar-pl-ed">${sp.edited}</span>` : '<span class="mu">0</span>'}</td>
                    <td class="num"><b>${HR.N(r2(sp.p))}</b></td>
                    <td class="num">${HR.N(r2(sp.paid))}</td>
                    <td class="num">${sp.ot ? `${HR.N(r2(sp.ot))}h` : '0'}</td>
                    <td class="num">${HR.N(sp.f)}</td>
                    ${showMoney ? `<td class="num">${sp.rated}/${sp.count}</td><td class="num">${sp.adv > 0 ? fmtInr(sp.adv) : '&mdash;'}</td><td class="num">${sp.est > 0 ? fmtInr(sp.est) : '&mdash;'}</td>` : ''}
                  </tr>
                `).join('')}
              </tbody>
              <tfoot>
                <tr class="ar-tot-row">
                  <td></td>
                  <td><b>TOTAL</b></td>
                  <td class="num"><b>${HR.N(totalMan)}</b></td>
                  <td class="num"><b>${HR.N(activeCount)}</b></td>
                  <td class="num"><b>${HR.N(editedManCount)}</b></td>
                  <td class="num"><b>${HR.N(r2(totalMandays))}</b></td>
                  <td class="num"><b>${HR.N(r2(totalPaid))}</b></td>
                  <td class="num"><b>${HR.N(r2(totalOt))}h</b></td>
                  <td class="num"><b>${HR.N(totalF)}</b></td>
                  ${showMoney ? `<td class="num"><b>${HR.N(ratedCount)}/${HR.N(totalMan)}</b></td><td class="num"><b>${fmtInr(totalAdv)}</b></td><td class="num"><b>${fmtInr(totalEstWages)}</b></td>` : ''}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function refreshEmpViewInPlace() {
    renderReport();
    renderMonthsBar();
    renderUndoBtn();
    renderDashboard();
  }

  function stepEmployee(delta) {
    const { list } = buildUnifiedIndex();
    const sorted = getFilteredSortedList(list, '');
    if (!sorted.length) return;
    const idx = sorted.findIndex((e) => e.key === STORE.selectedEmpKey);
    const next = idx < 0 ? 0 : Math.max(0, Math.min(sorted.length - 1, idx + delta));
    if (sorted[next]) {
      STORE.selectedEmpKey = sorted[next].key;
      renderReport();
    }
  }

  function fillEmptySundaysWeekoff() {
    const empKey = STORE.selectedEmpKey;
    if (!empKey) return;
    const batch = [];
    for (const [mk, m] of Object.entries(STORE.months)) {
      const emp = m.employees.find((e) => empKeyOf(e) === empKey);
      if (!emp) continue;
      const woCode = codeForMonth(m, 'W/OFF');
      for (let d = 1; d <= m.daysInMonth; d++) {
        if (new Date(m.year, m.monthIdx, d).getDay() === 0 && !emp.days[d]) {
          applyEditToCell(mk, empKey, d, 'att', woCode, batch);
        }
      }
    }
    if (!batch.length) {
      HR.toast('All Sundays already have an entry');
      return;
    }
    commitBatch(batch, `Marked ${batch.length} empty Sunday(s) as W/OFF & saved Excel`);
  }

  function ensureOtPopover() {
    if (OT_POP) return OT_POP;
    const el = document.createElement('div');
    el.id = 'ar-ot-pop';
    el.className = 'ar-ot-pop';
    el.hidden = true;
    el.innerHTML = `
      <div class="ar-ot-hd">
        <strong id="ar-ot-title">OT Hours</strong>
        <button type="button" class="ib" id="ar-ot-close" aria-label="Close">&times;</button>
      </div>
      <div class="ar-ot-quick">
        ${[1, 2, 3, 4, 6, 8].map((h) => `<button type="button" class="ar-ot-chip" data-oth="${h}">${h}h</button>`).join('')}
        <button type="button" class="ar-ot-chip clr" data-oth="0">Clear</button>
      </div>
      <div class="ar-ot-row">
        <input type="number" id="ar-ot-inp" min="0" max="24" step="0.5" placeholder="Hours (e.g. 4)">
        <button type="button" class="bt s" id="ar-ot-save">Save</button>
      </div>
    `;
    document.body.appendChild(el);
    OT_POP = el;

    el.querySelector('#ar-ot-close').onclick = hideOtPopover;
    el.querySelectorAll('.ar-ot-chip').forEach((btn) => {
      btn.onclick = () => {
        const val = Number(btn.dataset.oth);
        saveOtPopoverValue(val > 0 ? val : '');
      };
    });
    el.querySelector('#ar-ot-save').onclick = () => {
      const raw = el.querySelector('#ar-ot-inp').value.trim();
      saveOtPopoverValue(raw === '' ? '' : Number(raw));
    };
    el.querySelector('#ar-ot-inp').onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const raw = e.target.value.trim();
        saveOtPopoverValue(raw === '' ? '' : Number(raw));
      } else if (e.key === 'Escape') {
        hideOtPopover();
      }
    };
    return el;
  }

  function openOtPopover(anchorEl, monthKey, empKey, day) {
    const m = STORE.months[monthKey];
    const emp = m?.employees.find((e) => empKeyOf(e) === empKey);
    if (!m || !emp) return;
    if (!emp.otExcelRow) {
      HR.toast(`No Overtime row exists in Excel for ${emp.name || emp.ep}`, 'er');
      return;
    }
    const pop = ensureOtPopover();
    OT_TARGET = { monthKey, empKey, day };
    pop.querySelector('#ar-ot-title').textContent = `OT · ${String(day).padStart(2, '0')} ${SHORT_MONTHS[m.monthIdx]} ${m.year}`;
    const inp = pop.querySelector('#ar-ot-inp');
    inp.value = emp.ot[day] || '';
    pop.hidden = false;

    const r = anchorEl.getBoundingClientRect();
    const popW = 228;
    const popH = 128;
    let left = r.left + r.width / 2 - popW / 2;
    let top = r.bottom + 6;
    if (left < 10) left = 10;
    if (left + popW > w.innerWidth - 10) left = w.innerWidth - popW - 10;
    if (top + popH > w.innerHeight - 10) top = Math.max(10, r.top - popH - 6);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    setTimeout(() => { inp.focus(); inp.select(); }, 10);
  }

  function hideOtPopover() {
    if (OT_POP) OT_POP.hidden = true;
    OT_TARGET = null;
  }

  function saveOtPopoverValue(val) {
    if (!OT_TARGET) return;
    const { monthKey, empKey, day } = OT_TARGET;
    const batch = [];
    if (applyEditToCell(monthKey, empKey, day, 'ot', val, batch)) {
      commitBatch(batch, val ? `OT ${val}h saved to Excel` : 'OT cleared in Excel');
    }
    hideOtPopover();
  }

  function openChangesModal() {
    const modal = $('#ar-diff-modal');
    if (!modal) return;
    const rows = [];
    Object.keys(STORE.months).sort().forEach((mk) => {
      const m = STORE.months[mk];
      Object.entries(m.edits || {}).forEach(([eKey, e]) => {
        rows.push({ mk, m, eKey, e });
      });
    });
    rows.sort((a, b) => (b.e.ts || '').localeCompare(a.e.ts || ''));

    const body = $('#ar-diff-body');
    if (!rows.length) {
      body.innerHTML = `<p class="mu" style="padding:18px;text-align:center">No changes yet. Every cell in your Excel file is still identical to the original upload.</p>`;
    } else {
      body.innerHTML = `
        <div class="tw" style="max-height:56vh">
          <table>
            <thead><tr><th>Month</th><th>EP / Name</th><th>Day</th><th>Type</th><th>Cell</th><th>Original &rarr; New</th><th></th></tr></thead>
            <tbody>
              ${rows.map(({ mk, m, eKey, e }) => {
                const ref = `${HR.xlsxPatcher.colToLetter(e.col)}${e.row}`;
                return `<tr>
                  <td>${SHORT_MONTHS[m.monthIdx]} ${String(m.year).slice(-2)}</td>
                  <td><b>${HR.E(e.empName || '-')}</b><br><small class="mu">${HR.E(e.ep || '-')}</small></td>
                  <td>${String(e.day).padStart(2, '0')} ${SHORT_MONTHS[m.monthIdx]}</td>
                  <td>${e.kind === 'ot' ? 'OT Hrs' : 'Attendance'}</td>
                  <td><code>${ref}</code></td>
                  <td><span class="mu">${HR.E(e.origValue === '' ? '(blank)' : e.origValue)}</span> &rarr; <b>${HR.E(e.value === '' ? '(blank)' : e.value)}</b></td>
                  <td><button type="button" class="bt g s" data-arrev="${HR.E(mk)}|${HR.E(eKey)}">Revert</button></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
    const revAll = $('#ar-diff-reset-all');
    if (revAll) revAll.disabled = rows.length === 0;
    modal.hidden = false;
  }

  async function downloadMonthExcel(monthKey) {
    const mk = monthKey || STORE.activeMonthKey || Object.keys(STORE.months).sort().pop();
    const m = STORE.months[mk];
    if (!m) {
      HR.say('#ar-msg', 'Upload an attendance Excel file first.', 1);
      return;
    }

    // Flush any pending save before downloading so the file is 100% up-to-date
    await SAVE_QUEUE;

    try {
      const editList = Object.values(m.edits || {}).map((e) => ({
        row: e.row, col: e.col, type: e.type, value: e.value
      }));
      const bytes = await HR.xlsxPatcher.patchCells(m.origBuffer, m.sheetName, editList, {
        fullCalcOnLoad: true
      });
      m.liveBuffer = bytes;

      const base = (m.fileName || `Attendance_${m.monthKey}.xlsx`).replace(/\.(xlsx|xlsm)$/i, '');
      const extMatch = /\.(xlsm)$/i.exec(m.fileName || '');
      const ext = extMatch ? '.xlsm' : '.xlsx';
      const outName = editList.length ? `${base}_Updated${ext}` : `${base}${ext}`;
      const mime = ext === '.xlsm'
        ? 'application/vnd.ms-excel.sheet.macroEnabled.12'
        : HR.XT;
      HR.saveBlob(outName, new Blob([bytes], { type: mime }), '#ar-msg');
      HR.toast(`Downloaded "${outName}" (${editList.length} cell(s) updated, format preserved)`, 'ok');
    } catch (err) {
      HR.say('#ar-msg', 'Download failed: ' + (err.message || err), 1);
      HR.toast('Download failed', 'er');
    }
  }

  async function toggleLinkLocalFile() {
    const mk = STORE.activeMonthKey;
    const m = STORE.months[mk];
    if (!m) return;
    if (LINKED_HANDLES[mk]) {
      delete LINKED_HANDLES[mk];
      renderSavePill();
      HR.toast(`Unlinked PC auto-save for ${m.fileName}`);
      return;
    }
    if (typeof w.showSaveFilePicker !== 'function') {
      HR.toast('PC Auto-Save requires Chrome or Edge', 'er');
      return;
    }
    try {
      const isXlsm = /\.xlsm$/i.test(m.fileName || '');
      const handle = await w.showSaveFilePicker({
        suggestedName: m.fileName || `Attendance_${m.monthKey}.xlsx`,
        types: [{
          description: 'Excel Workbook',
          accept: isXlsm
            ? { 'application/vnd.ms-excel.sheet.macroEnabled.12': ['.xlsm'] }
            : { [HR.XT]: ['.xlsx'] }
        }]
      });
      LINKED_HANDLES[mk] = handle;
      scheduleExcelSave([mk]);
      HR.toast(`PC Auto-Save ON — every entry will save straight to "${handle.name}"`, 'ok');
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        HR.toast('Could not link file: ' + (err.message || err), 'er');
      }
    }
  }

  async function handleRateAdvFile(file) {
    if (!file || !HR.rateAdvance) return;
    try {
      HR.say('#ar-msg', `Reading Rate & Advance sheet "${file.name}"...`, 0);
      const parsed = await HR.rateAdvance.importFile(file);
      renderRateAdvChip();
      renderReport();
      renderDashboard();
      HR.say('#ar-msg', `Loaded Rate & Advance: ${HR.N(parsed.uniqueEpCount)} unique EPs (${HR.N(parsed.ratedCount)} rated, ${HR.N(parsed.advCount)} advances, ${HR.rateAdvance.fmtInr(parsed.totalAdvance)} total${parsed.duplicateEpCount ? `, ${parsed.duplicateEpCount} dup EPs` : ''}).`, 'ok');
      HR.toast(`Rate & Advance loaded (${HR.N(parsed.uniqueEpCount)} EPs)`, 'ok');
    } catch (err) {
      HR.say('#ar-msg', `Rate/Advance import failed: ${err.message || err}`, 1);
      HR.toast('Rate/Advance import failed', 'er');
    }
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => /\.(xlsx|xlsm|xls|csv)$/i.test(f.name));
    if (!files.length) {
      HR.say('#ar-msg', 'Please select valid .xlsx or .xlsm Attendance Register files.', 1);
      return;
    }
    if (!w.XLSX || !w.JSZip) {
      HR.say('#ar-msg', 'Excel libraries are still loading. Please try again in a second.', 1);
      return;
    }

    HR.say('#ar-msg', `Reading ${files.length} Excel file(s)...`, 0);
    const loaded = [];
    const errors = [];

    for (const file of files) {
      try {
        const buf = await file.arrayBuffer();
        const wb = w.XLSX.read(buf, { type: 'array' });
        // Auto-detect if user dropped a Rate & Supplier Advance sheet!
        if (HR.rateAdvance?.isRateAdvWorkbook?.(wb)) {
          const ra = await HR.rateAdvance.importWorkbook(wb, file.name);
          loaded.push(`Rate & Advance (${HR.N(ra.uniqueEpCount)} EPs, Adv ${HR.rateAdvance.fmtInr(ra.totalAdvance)})`);
          continue;
        }
        if (!HR.xlsxPatcher.isZipBuffer(buf)) {
          throw new Error('Old .xls binary format cannot preserve exact layout. Please re-save as .xlsx in Excel and upload again.');
        }
        const parsed = parseWorkbook(wb, buf, file.name);
        STORE.months[parsed.monthKey] = parsed;
        STORE.activeMonthKey = parsed.monthKey;
        delete LINKED_HANDLES[parsed.monthKey];
        loaded.push(`${parsed.monthName} ${parsed.year} (${parsed.totalCount} emp, Sheet: ${parsed.sheetName})`);
      } catch (err) {
        errors.push(`${file.name}: ${err.message || 'Parse error'}`);
      }
    }

    if (loaded.length && Object.keys(STORE.months).length) {
      const { list } = buildUnifiedIndex();
      if (!STORE.selectedEmpKey || !list.some((e) => e.key === STORE.selectedEmpKey)) {
        const sorted = getFilteredSortedList(list, '');
        STORE.selectedEmpKey = sorted[0]?.key || '';
      }
      SAVE_STATE = 'idle';
      await persistStoreToIDB();
    }

    renderMonthsBar();
    renderRateAdvChip();
    renderSuggestions(false);
    renderReport();
    renderDashboard();

    if (errors.length && !loaded.length) {
      HR.say('#ar-msg', errors.join(' | '), 1);
    } else if (errors.length) {
      HR.say('#ar-msg', `Loaded: ${loaded.join(', ')}. Warnings: ${errors.join(' | ')}`, 1);
    } else {
      HR.say('#ar-msg', `Loaded ${loaded.join(' & ')}. Click or drag days to enter attendance directly into Excel — every entry auto-saves.`, 'ok');
      HR.toast('Excel sheets loaded', 'ok');
    }
  }

  async function loadDemoExcel() {
    if (!w.ExcelJS || !w.XLSX) {
      HR.say('#ar-msg', 'ExcelJS is still loading. Please try again in a second.', 1);
      return;
    }
    HR.say('#ar-msg', 'Creating sample Form XVI Excel workbook with live formulas & styles...', 0);

    const wb = new w.ExcelJS.Workbook();
    const ws = wb.addWorksheet('Attendance', {
      views: [{ state: 'frozen', xSplit: 6, ySplit: 14 }]
    });

    const thin = { style: 'thin', color: { argb: 'FF94A3B8' } };
    const border = { top: thin, left: thin, bottom: thin, right: thin };

    ws.mergeCells('A1:AT1');
    const t1 = ws.getCell('A1');
    t1.value = 'FORM XVI - MUSTER ROLL / ATTENDANCE REGISTER (DEMO)';
    t1.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
    t1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
    t1.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(1).height = 26;

    ws.getCell('A11').value = 'For the Month';
    ws.getCell('C11').value = 'December';
    ws.getCell('D11').value = 2026;
    ws.getCell('A11').font = { bold: true };
    ws.getCell('C11').font = { bold: true, color: { argb: 'FF1D4ED8' } };
    ws.getCell('D11').font = { bold: true, color: { argb: 'FF1D4ED8' } };

    // Header row 13 (1-based) & Day row 14
    const hdr = ws.getRow(13);
    hdr.getCell(1).value = 'Sr No';
    hdr.getCell(2).value = 'EP Number';
    hdr.getCell(3).value = 'UAN No';
    hdr.getCell(4).value = 'Name of Workman';
    hdr.getCell(5).value = 'Attendance / Overtime';
    hdr.getCell(6).value = 'Designation';
    hdr.getCell(7).value = 'Supplier';
    hdr.getCell(8).value = 'Date of Joining';
    hdr.getCell(40).value = 'Present & Half';
    hdr.getCell(41).value = 'W/Off & C/Off';
    hdr.getCell(42).value = 'Paid Holiday';
    hdr.getCell(43).value = 'Leave Days';
    hdr.getCell(44).value = 'Absent';
    hdr.getCell(45).value = 'Total Paid Days';
    hdr.getCell(46).value = 'Over Time';

    const dayRow = ws.getRow(14);
    for (let d = 1; d <= 31; d++) {
      const col = 8 + d; // col 9 (I) = day 01
      hdr.getCell(col).value = WEEKDAYS[new Date(2026, 11, d).getDay()].slice(0, 2);
      dayRow.getCell(col).value = String(d).padStart(2, '0');
    }

    for (let c = 1; c <= 46; c++) {
      const hc = hdr.getCell(c);
      const dc = dayRow.getCell(c);
      hc.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
      hc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2A4A77' } };
      hc.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      hc.border = border;
      dc.font = { bold: true, size: 8.5 };
      dc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      dc.alignment = { vertical: 'middle', horizontal: 'center' };
      dc.border = border;
    }

    const demoEmps = [
      { ep: 'PP5800355600', uan: '100987654321', name: 'SURESH SHARMA', desig: 'Fabrication Welder', sup: 'PREM RAM', doj: '20-Nov-2026', pUntil: 12, ot: { 2: 4, 3: 4, 5: 6 } },
      { ep: 'PP5800356191', uan: '100123456789', name: 'RAJKUMAR SINGH', desig: 'Rigger', sup: 'YAKOOB', doj: '24-Nov-2026', pUntil: 10, ot: { 1: 2, 4: 4 } },
      { ep: 'PP5800357204', uan: '100555666777', name: 'MANOJ VERMA', desig: 'Pipe Fitter', sup: 'PREM RAM', doj: '01-Dec-2026', pUntil: 8, ot: { 6: 4 } }
    ];

    let curR = 15;
    demoEmps.forEach((emp, idx) => {
      const aRow = ws.getRow(curR);
      const oRow = ws.getRow(curR + 1);
      aRow.getCell(1).value = idx + 1;
      aRow.getCell(2).value = emp.ep;
      aRow.getCell(3).value = emp.uan;
      aRow.getCell(4).value = emp.name;
      aRow.getCell(5).value = 'Attendance';
      aRow.getCell(6).value = emp.desig;
      aRow.getCell(7).value = emp.sup;
      aRow.getCell(8).value = emp.doj;

      oRow.getCell(5).value = 'Overtime';

      for (let d = 1; d <= 31; d++) {
        const col = 8 + d;
        const isSun = new Date(2026, 11, d).getDay() === 0;
        if (d <= emp.pUntil) {
          aRow.getCell(col).value = isSun ? 'W/OFF' : 'P';
        }
        if (emp.ot[d]) oRow.getCell(col).value = emp.ot[d];
        aRow.getCell(col).border = border;
        aRow.getCell(col).alignment = { horizontal: 'center', vertical: 'middle' };
        aRow.getCell(col).font = { bold: true, size: 9 };
        oRow.getCell(col).border = border;
        oRow.getCell(col).alignment = { horizontal: 'center', vertical: 'middle' };
        oRow.getCell(col).font = { size: 8.5, color: { argb: 'FF1D4ED8' } };
      }

      // Real Excel summary formulas — preserved untouched by our JSZip patcher!
      const rng = `I${curR}:AM${curR}`;
      const oRng = `I${curR + 1}:AM${curR + 1}`;
      aRow.getCell(40).value = { formula: `COUNTIF(${rng},"P")+COUNTIF(${rng},"H/D")*0.5+COUNTIF(${rng},"PP")` };
      aRow.getCell(41).value = { formula: `COUNTIF(${rng},"W/OFF")+COUNTIF(${rng},"C/OFF")` };
      aRow.getCell(42).value = { formula: `COUNTIF(${rng},"P/H")` };
      aRow.getCell(43).value = { formula: `COUNTIF(${rng},"L")` };
      aRow.getCell(44).value = { formula: `COUNTIF(${rng},"AB")` };
      aRow.getCell(45).value = { formula: `SUM(AN${curR}:AQ${curR})` };
      oRow.getCell(46).value = { formula: `SUM(${oRng})` };

      for (let c = 1; c <= 46; c++) {
        aRow.getCell(c).border = border;
        oRow.getCell(c).border = border;
      }
      curR += 2;
    });

    [6, 15, 14, 22, 13, 18, 12, 13].forEach((wd, i) => { ws.getColumn(i + 1).width = wd; });
    for (let d = 1; d <= 31; d++) ws.getColumn(8 + d).width = 5.5;
    [9, 9, 9, 9, 8, 11, 9].forEach((wd, i) => { ws.getColumn(40 + i).width = wd; });

    const buf = await wb.xlsx.writeBuffer();
    const xwb = w.XLSX.read(buf, { type: 'array' });
    const parsed = parseWorkbook(xwb, buf, 'Demo_Attendance_Dec_2026.xlsx');
    STORE.months[parsed.monthKey] = parsed;
    STORE.activeMonthKey = parsed.monthKey;
    STORE.selectedEmpKey = empKeyOf(parsed.employees[0]);
    SAVE_STATE = 'idle';
    await persistStoreToIDB();

    renderMonthsBar();
    renderRateAdvChip();
    renderSuggestions(false);
    renderReport();
    renderDashboard();
    HR.say('#ar-msg', 'Demo Excel loaded with real formulas & styles. Try clicking/dragging days, then click Download Excel — formulas & formatting stay 100% intact!', 'ok');
    HR.toast('Demo Attendance Excel ready', 'ok');
  }

  function applyDragPreview(cardEl, monthKey, daysSet, codeLabel) {
    cardEl.querySelectorAll('.ar-day.drag-preview').forEach((el) => {
      el.classList.remove('drag-preview');
      el.removeAttribute('data-preview');
    });
    daysSet.forEach((d) => {
      const el = cardEl.querySelector(`.ar-day[data-mk="${monthKey}"][data-day="${d}"]`);
      if (el) {
        el.classList.add('drag-preview');
        el.setAttribute('data-preview', codeLabel || 'CLR');
      }
    });
  }

  function clearDragPreview() {
    document.querySelectorAll('.ar-day.drag-preview').forEach((el) => {
      el.classList.remove('drag-preview');
      el.removeAttribute('data-preview');
    });
  }

  function bindPointerDragEvents() {
    const host = $('#ar-report');
    if (!host) return;

    host.addEventListener('contextmenu', (e) => {
      const cell = e.target.closest('.ar-day.editable');
      if (!cell) return;
      e.preventDefault();
      openOtPopover(cell, cell.dataset.mk, cell.dataset.emp, Number(cell.dataset.day));
    });

    host.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const cell = e.target.closest('.ar-day.editable');
      if (!cell) return;
      hideOtPopover();

      const monthKey = cell.dataset.mk;
      const empKey = cell.dataset.emp;
      const day = Number(cell.dataset.day);
      const m = STORE.months[monthKey];
      if (!m) return;

      STORE.activeMonthKey = monthKey;

      if (ACTIVE_TOOL === '__OT__') {
        e.preventDefault();
        openOtPopover(cell, monthKey, empKey, day);
        return;
      }

      e.preventDefault();
      const cardEl = cell.closest('.ar-cal-card');
      const code = codeForMonth(m, ACTIVE_TOOL);
      DRAG = {
        pointerId: e.pointerId,
        monthKey,
        empKey,
        cardEl,
        startDay: day,
        lastDay: day,
        days: new Set([day]),
        code,
        moved: false
      };
      if (cardEl) applyDragPreview(cardEl, monthKey, DRAG.days, code || 'Clear');
    });

    host.addEventListener('pointermove', (e) => {
      if (!DRAG || e.pointerId !== DRAG.pointerId) return;
      const elUnder = document.elementFromPoint(e.clientX, e.clientY);
      const cell = elUnder?.closest?.('.ar-day.editable');
      if (!cell || cell.dataset.mk !== DRAG.monthKey || cell.dataset.emp !== DRAG.empKey) return;
      const d = Number(cell.dataset.day);
      if (d === DRAG.lastDay) return;
      DRAG.moved = true;
      DRAG.lastDay = d;
      // Paint BOTH exact visited cell AND contiguous range if user dragged smoothly
      DRAG.days.add(d);
      if (DRAG.cardEl) applyDragPreview(DRAG.cardEl, DRAG.monthKey, DRAG.days, DRAG.code || 'Clear');
    });

    const finishDrag = (e) => {
      if (!DRAG || (e && e.pointerId !== undefined && e.pointerId !== DRAG.pointerId)) return;
      const drag = DRAG;
      DRAG = null;
      clearDragPreview();

      const m = STORE.months[drag.monthKey];
      const emp = m?.employees.find((x) => empKeyOf(x) === drag.empKey);
      if (!m || !emp) return;

      const batch = [];
      const dayList = Array.from(drag.days).sort((a, b) => a - b);

      if (!drag.moved && dayList.length === 1) {
        // Single click toggle: if cell already has the active code, clear it!
        const d = dayList[0];
        const cur = emp.days[d] || '';
        const targetVal = (drag.code !== '' && cur === drag.code) ? '' : drag.code;
        applyEditToCell(drag.monthKey, drag.empKey, d, 'att', targetVal, batch);
      } else {
        // Drag paint: set every dragged day to the active code
        for (const d of dayList) {
          applyEditToCell(drag.monthKey, drag.empKey, d, 'att', drag.code, batch);
        }
      }

      if (batch.length) {
        SUPPRESS_NEXT_CLICK = true;
        setTimeout(() => { SUPPRESS_NEXT_CLICK = false; }, 50);
        commitBatch(batch, batch.length > 1 ? `Updated ${batch.length} days & saved Excel` : null);
      }
    };

    w.addEventListener('pointerup', finishDrag);
    w.addEventListener('pointercancel', finishDrag);
  }

  function bindEvents() {
    if (BOUND) return;
    BOUND = true;

    const drop = $('#ar-drop');
    const fileInput = $('#ar-file');

    $('#ar-pick')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) handleFiles(e.target.files);
      e.target.value = '';
    });

    const raInput = $('#ar-ra-file');
    $('#ar-ra-pick')?.addEventListener('click', () => raInput?.click());
    raInput?.addEventListener('change', (e) => {
      if (e.target.files?.[0]) handleRateAdvFile(e.target.files[0]);
      e.target.value = '';
    });

    $('#ar-ra-chip')?.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ra-clear]')) {
        await HR.rateAdvance?.clear?.();
        HR.say('#ar-msg', 'Cleared Rate & Supplier Advance sheet.', 0);
        return;
      }
      if (e.target.closest('[data-ra-info]')) {
        HR.rateAdvance?.openSummaryModal?.();
      }
    });

    HR.rateAdvance?.onChange?.(() => {
      renderRateAdvChip();
      if (Object.keys(STORE.months).length) {
        renderReport();
        renderDashboard();
      }
    });

    if (drop) {
      drop.addEventListener('dragover', (e) => {
        e.preventDefault();
        drop.classList.add('drag');
      });
      drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('drag');
        if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
      });
    }

    $('#ar-demo')?.addEventListener('click', loadDemoExcel);
    $('#ar-dl-xl')?.addEventListener('click', () => downloadMonthExcel(STORE.activeMonthKey));
    $('#ar-link-fs')?.addEventListener('click', toggleLinkLocalFile);

    $('#ar-clear')?.addEventListener('click', async () => {
      STORE = { version: 1, months: {}, selectedEmpKey: '', activeMonthKey: '' };
      LINKED_HANDLES = {};
      UNDO_STACK = [];
      SAVE_STATE = 'idle';
      await HR.idbDel?.(IDB_KEY);
      renderMonthsBar();
      renderSuggestions(false);
      renderReport();
      renderDashboard();
      HR.say('#ar-msg', 'Cleared saved Attendance Register Excel sheets.', 0);
    });

    $('#ar-months-bar')?.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-delm]');
      if (del) {
        e.stopPropagation();
        const k = del.dataset.delm;
        delete STORE.months[k];
        delete LINKED_HANDLES[k];
        if (STORE.activeMonthKey === k) {
          const rest = Object.keys(STORE.months).sort();
          STORE.activeMonthKey = rest[rest.length - 1] || '';
        }
        await persistStoreToIDB();
        renderMonthsBar();
        renderSuggestions(false);
        renderReport();
        renderDashboard();
        return;
      }
      const dl = e.target.closest('[data-dlm]');
      if (dl) {
        e.stopPropagation();
        downloadMonthExcel(dl.dataset.dlm);
        return;
      }
      const chip = e.target.closest('[data-selm]');
      if (chip) {
        STORE.activeMonthKey = chip.dataset.selm;
        renderMonthsBar();
        renderReport();
      }
    });

    function syncKbActive(items) {
      items.forEach((el, idx) => el.classList.toggle('kb-active', idx === KB_IDX));
      if (items[KB_IDX]) items[KB_IDX].scrollIntoView({ block: 'nearest' });
    }

    $('#ar-q')?.addEventListener('focus', () => renderSuggestions(true));
    $('#ar-q')?.addEventListener('input', () => {
      renderSuggestions(true);
      renderDashboard();
    });
    $('#ar-q')?.addEventListener('search', () => renderDashboard());
    $('#ar-q')?.addEventListener('keydown', (e) => {
      const box = $('#ar-suggest');
      if (e.key === 'Escape') { if (box) box.hidden = true; return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
        if (!box || box.hidden) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { renderSuggestions(true); e.preventDefault(); }
          return;
        }
        const items = HR.$$('#ar-suggest .ac-sug-item');
        if (!items.length) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          KB_IDX = (KB_IDX + 1) % items.length;
          syncKbActive(items);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          KB_IDX = KB_IDX <= 0 ? items.length - 1 : KB_IDX - 1;
          syncKbActive(items);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = items[KB_IDX >= 0 ? KB_IDX : 0];
          if (chosen?.dataset.arkey) {
            STORE.selectedEmpKey = chosen.dataset.arkey;
            box.hidden = true;
            renderReport();
          }
        }
      }
    });

    $('#ar-q-clear')?.addEventListener('click', () => {
      if ($('#ar-q')) $('#ar-q').value = '';
      renderSuggestions(true);
      renderDashboard();
      $('#ar-q')?.focus();
    });

    $('#ar-filter-sel')?.addEventListener('change', (e) => {
      ACTIVE_FILTER = e.target.value || 'all';
      renderSuggestions(true);
    });

    $('#ar-suggest')?.addEventListener('click', (e) => {
      const item = e.target.closest('[data-arkey]');
      if (!item) return;
      STORE.selectedEmpKey = item.dataset.arkey;
      const box = $('#ar-suggest');
      if (box) box.hidden = true;
      renderReport();
    });

    // Changes / Diff Modal
    $('#ar-diff-close')?.addEventListener('click', () => { $('#ar-diff-modal').hidden = true; });
    $('#ar-diff-done')?.addEventListener('click', () => { $('#ar-diff-modal').hidden = true; });
    $('#ar-diff-modal')?.addEventListener('click', (e) => { if (e.target.id === 'ar-diff-modal') $('#ar-diff-modal').hidden = true; });
    $('#ar-diff-body')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-arrev]');
      if (!btn) return;
      const [mk, eKey] = btn.dataset.arrev.split('|');
      const m = STORE.months[mk];
      const ed = m?.edits?.[eKey];
      if (!m || !ed) return;
      applyEditToCell(mk, ed.empKey, ed.day, ed.kind, ed.origValue, null);
      scheduleExcelSave([mk]);
      refreshEmpViewInPlace();
      openChangesModal();
      HR.toast('Reverted cell to original Excel value', 'ok');
    });
    $('#ar-diff-reset-all')?.addEventListener('click', () => {
      const mKeys = [];
      Object.entries(STORE.months).forEach(([mk, m]) => {
        if (!getMonthEditCount(m)) return;
        m.employees.forEach((emp) => {
          emp.days = { ...emp.origDays };
          emp.ot = { ...emp.origOt };
          calcSummary(emp);
        });
        m.edits = {};
        updateMonthCounts(m);
        mKeys.push(mk);
      });
      UNDO_STACK = [];
      if (mKeys.length) {
        scheduleExcelSave(mKeys);
        refreshEmpViewInPlace();
        openChangesModal();
        HR.toast('Reverted all changes back to original uploaded Excel', 'ok');
      }
    });

    // Global click-outside handlers
    document.addEventListener('click', (e) => {
      if (SUPPRESS_NEXT_CLICK) return;
      const wrap = $('#ar-search-card');
      const box = $('#ar-suggest');
      if (box && wrap && !wrap.contains(e.target) && e.target.id !== 'ar-filter-sel') {
        box.hidden = true;
      }
      if (OT_POP && !OT_POP.hidden && !OT_POP.contains(e.target) && !e.target.closest?.('.ar-day')) {
        hideOtPopover();
      }
    });

    // Keyboard shortcuts (only when Attendance Register live calendar pane is visible and user isn't typing in an input)
    document.addEventListener('keydown', (e) => {
      const view = $('#v-at');
      const pane = $('#at-cal-pane');
      if (!view || view.hidden || !pane || pane.hidden) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoLastBatch();
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); stepEmployee(-1); return; }
      if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); stepEmployee(1); return; }
      if (e.key === 'Escape') { hideOtPopover(); return; }

      const k = e.key.toLowerCase();
      const map = {
        p: 'P', '1': 'P',
        h: 'H/D', '2': 'H/D',
        a: 'AB', '3': 'AB',
        w: 'W/OFF', '4': 'W/OFF',
        l: 'L', '5': 'L',
        '6': 'P/H',
        f: 'F',
        o: '__OT__',
        '0': '', delete: '', backspace: ''
      };
      if (k in map) {
        ACTIVE_TOOL = map[k];
        HR.$$('#ar-palette-bar .ar-tool').forEach((b) => b.classList.toggle('on', b.dataset.artool === ACTIVE_TOOL));
      }
    });

    w.addEventListener('resize', positionDropdown);
    bindPointerDragEvents();
  }

  async function refresh() {
    bindEvents();
    await Promise.all([loadStoreFromIDB(), HR.rateAdvance?.load?.()]);
    renderMonthsBar();
    renderRateAdvChip();
    renderSuggestions(false);
    renderReport();
    renderDashboard();
  }

  HR.attRegisterCal = {
    refresh,
    parseWorkbook,
    downloadMonthExcel,
    getStore: () => STORE
  };
})(window);
